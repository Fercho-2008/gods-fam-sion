// Vigilante del ordenador de S.I.O.N. (docs/JARVIS.md, Fase D). Programa aparte, pequeño (~10 MB), sin PowerShell:
// cada 2 s mira las ventanas de nivel superior (EnumWindows, microsegundos) y SOLO escribe lo que cambia,
// una línea JSON por suceso: abierta, cerrada, colgada (IsHungAppWindow: no responde desde hace 5 s) y vuelve a responder.
// Por la entrada recibe órdenes: «procs» (memoria y procesador por programa, medido en ese momento), «list», «quit».
// Se cierra solo si S.I.O.N. se cierra (la entrada se acaba). Nunca toca ninguna ventana: solo mira.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class SionWatch
{
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO p);
    static IntPtr LastFg = IntPtr.Zero;
    static int LastAway = -1;

    // Fase E: qué programa tiene delante el usuario y si está en el ordenador (5 min sin tocar nada = fuera)
    static void Presence()
    {
        var fg = GetForegroundWindow();
        if (fg != LastFg && fg != IntPtr.Zero)
        {
            LastFg = fg;
            uint pid; GetWindowThreadProcessId(fg, out pid);
            var sb = new StringBuilder(GetWindowTextLength(fg) + 1);
            GetWindowText(fg, sb, sb.Capacity);
            Say("{\"e\":\"fg\",\"h\":" + fg.ToInt64() + ",\"pid\":" + pid + ",\"proc\":\"" + Esc(ProcName(pid)) + "\",\"title\":\"" + Esc(sb.ToString()) + "\"}");
        }
        var li = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO)) };
        if (GetLastInputInfo(ref li))
        {
            uint idle = (uint)Environment.TickCount - li.dwTime;
            int away = idle >= 300000 ? 1 : 0;
            if (away != LastAway) { LastAway = away; Say("{\"e\":\"input\",\"away\":" + away + ",\"idle\":" + (idle / 1000) + "}"); }
        }
    }

    class Win { public uint Pid; public string Proc; public string Title; public bool Min; public int HungScans; public bool HungSaid; }

    static readonly object Out = new object();
    static readonly Dictionary<long, Win> Known = new Dictionary<long, Win>();
    static readonly Dictionary<uint, string> Names = new Dictionary<uint, string>();

    static string Esc(string s)
    {
        var b = new StringBuilder(s.Length + 8);
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') { b.Append('\\').Append(c); }
            else if (c < 32) { b.Append("\\u").Append(((int)c).ToString("x4")); }
            else b.Append(c);
        }
        return b.ToString();
    }
    static void Say(string json) { lock (Out) { Console.Out.WriteLine(json); Console.Out.Flush(); } }
    static string WinJson(string e, long h, Win w)
    {
        return "{\"e\":\"" + e + "\",\"h\":" + h + ",\"pid\":" + w.Pid + ",\"proc\":\"" + Esc(w.Proc) + "\",\"title\":\"" + Esc(w.Title) + "\"" + (w.Min ? ",\"min\":1" : "") + "}";
    }

    static string ProcName(uint pid)
    {
        string n;
        if (Names.TryGetValue(pid, out n)) return n;
        try { n = Process.GetProcessById((int)pid).ProcessName; } catch { n = "?"; }
        Names[pid] = n;
        return n;
    }

    static Dictionary<long, Win> Scan()
    {
        var now = new Dictionary<long, Win>();
        EnumWindows((h, l) =>
        {
            if (!IsWindowVisible(h)) return true;
            int len = GetWindowTextLength(h);
            if (len == 0) return true;
            if (GetWindow(h, 4) != IntPtr.Zero) return true;            // con dueño: cuadros de un programa, no ventanas suyas
            if ((GetWindowLong(h, -20) & 0x80) != 0) return true;      // WS_EX_TOOLWINDOW
            int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true; // apps ocultas de Windows
            var sb = new StringBuilder(len + 1);
            GetWindowText(h, sb, sb.Capacity);
            uint pid; GetWindowThreadProcessId(h, out pid);
            now[h.ToInt64()] = new Win { Pid = pid, Proc = ProcName(pid), Title = sb.ToString(), Min = IsIconic(h) };
            return true;
        }, IntPtr.Zero);
        return now;
    }

    static void Tick(bool first)
    {
        var now = Scan();
        lock (Known)
        {
            foreach (var kv in now)
            {
                Win old;
                if (!Known.TryGetValue(kv.Key, out old))
                {
                    Known[kv.Key] = kv.Value;
                    if (!first) Say(WinJson("open", kv.Key, kv.Value));
                    old = kv.Value;
                }
                else { old.Title = kv.Value.Title; old.Min = kv.Value.Min; }
                // colgada: Windows ya espera 5 s antes de decir que no responde; se pide en dos vueltas seguidas (≈7 s)
                if (IsHungAppWindow(new IntPtr(kv.Key))) { old.HungScans++; if (old.HungScans >= 2 && !old.HungSaid) { old.HungSaid = true; Say(WinJson("hung", kv.Key, old)); } }
                else { if (old.HungSaid) Say(WinJson("unhung", kv.Key, old)); old.HungScans = 0; old.HungSaid = false; }
            }
            var gone = new List<long>();
            foreach (var kv in Known) if (!now.ContainsKey(kv.Key)) gone.Add(kv.Key);
            foreach (var h in gone) { var w = Known[h]; Known.Remove(h); Say(WinJson(w.HungSaid ? "closehung" : "close", h, w)); }
            // nombres de procesos que ya no existen: fuera (un pid nuevo puede ser otro programa)
            var live = new HashSet<uint>(); foreach (var w in Known.Values) live.Add(w.Pid);
            var dead = new List<uint>(); foreach (var p in Names.Keys) if (!live.Contains(p)) dead.Add(p);
            foreach (var p in dead) Names.Remove(p);
        }
    }

    static void List()
    {
        var b = new StringBuilder("{\"e\":\"list\",\"wins\":[");
        lock (Known)
        {
            bool c = false;
            foreach (var kv in Known) { if (c) b.Append(','); c = true; b.Append(WinJson("w", kv.Key, kv.Value)); }
        }
        Say(b.Append("]}").ToString());
    }

    // memoria y procesador por programa (sumando todos sus procesos), medido en 1 s: solo cuando se pide
    static void Procs(string id)
    {
        var t0 = new Dictionary<int, TimeSpan>();
        foreach (var p in Process.GetProcesses()) { try { t0[p.Id] = p.TotalProcessorTime; } catch { } }
        var sw = Stopwatch.StartNew();
        Thread.Sleep(1000);
        double ms = sw.Elapsed.TotalMilliseconds * Environment.ProcessorCount;
        var agg = new Dictionary<string, double[]>(StringComparer.OrdinalIgnoreCase); // n, ws MB, privadas MB, cpu %
        foreach (var p in Process.GetProcesses())
        {
            try
            {
                double[] a; if (!agg.TryGetValue(p.ProcessName, out a)) { a = new double[4]; agg[p.ProcessName] = a; }
                a[0]++; a[1] += p.WorkingSet64 / 1048576.0; a[2] += p.PrivateMemorySize64 / 1048576.0;
                TimeSpan before; if (t0.TryGetValue(p.Id, out before)) a[3] += (p.TotalProcessorTime - before).TotalMilliseconds / ms * 100.0;
            }
            catch { }
        }
        var rows = new List<KeyValuePair<string, double[]>>(agg);
        rows.Sort((x, y) => y.Value[1].CompareTo(x.Value[1]));
        var b = new StringBuilder("{\"e\":\"procs\",\"id\":\"" + Esc(id) + "\",\"list\":[");
        for (int i = 0; i < rows.Count && i < 40; i++)
        {
            var a = rows[i].Value;
            if (i > 0) b.Append(',');
            b.Append("{\"p\":\"" + Esc(rows[i].Key) + "\",\"n\":" + (int)a[0] + ",\"ws\":" + (int)a[1] + ",\"priv\":" + (int)a[2] + ",\"cpu\":" + Math.Round(a[3], 1).ToString(System.Globalization.CultureInfo.InvariantCulture) + "}");
        }
        Say(b.Append("]}").ToString());
    }

    public static void Main()
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.InputEncoding = Encoding.UTF8;
        Tick(true);
        Say("{\"e\":\"ready\",\"wins\":" + Known.Count + "}");
        var timer = new Timer(_ => { try { Tick(false); Presence(); } catch (Exception ex) { Say("{\"e\":\"error\",\"msg\":\"" + Esc(ex.Message) + "\"}"); } }, null, 2000, 2000);
        string line;
        while ((line = Console.In.ReadLine()) != null)
        {
            line = line.Trim();
            if (line == "quit") break;
            if (line == "list") List();
            else if (line.StartsWith("procs")) { var id = line.Length > 6 ? line.Substring(6) : ""; ThreadPool.QueueUserWorkItem(_ => { try { Procs(id); } catch (Exception ex) { Say("{\"e\":\"error\",\"msg\":\"" + Esc(ex.Message) + "\"}"); } }); }
        }
        timer.Dispose();
    }
}
