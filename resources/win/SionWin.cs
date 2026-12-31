// Ayudante de ventanas de S.I.O.N. (C#, lo compila PowerShell la primera vez; sin dependencias externas).
// Solo hace: listar ventanas visibles, colocar (izquierda, derecha, maximizar, minimizar, restaurar, otra pantalla),
// pedir cierre normal (WM_CLOSE: el programa puede preguntar si guardar), traer al frente y teclas de volumen.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

public static class SionWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);

  static string Esc(string s) {
    var b = new StringBuilder();
    foreach (var c in s) {
      if (c == '"' || c == '\\') b.Append('\\').Append(c);
      else if (c < 32) b.Append(' ');
      else b.Append(c);
    }
    return b.ToString();
  }

  /** Ventanas principales visibles: [{"h":..,"title":"..","proc":"..","pid":..,"min":true}] */
  public static string List() {
    var outp = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true; // con dueño = diálogo
      if ((GetWindowLong(h, -20) & 0x80) != 0) return true; // WS_EX_TOOLWINDOW
      int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true; // oculta por Windows
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      var title = sb.ToString();
      if (title.Length == 0) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      string proc = "";
      try { proc = Process.GetProcessById((int)pid).ProcessName; } catch { }
      outp.Add("{\"h\":" + h.ToInt64() + ",\"title\":\"" + Esc(title) + "\",\"proc\":\"" + Esc(proc) + "\",\"pid\":" + pid + ",\"min\":" + (IsIconic(h) ? "true" : "false") + "}");
      return true;
    }, IntPtr.Zero);
    return "[" + string.Join(",", outp) + "]";
  }

  public static string Place(long hv, string where) {
    var h = new IntPtr(hv);
    if (where == "min") { ShowWindow(h, 6); return "ok"; }
    if (where == "restore") { ShowWindow(h, 9); SetForegroundWindow(h); return "ok"; }
    var screens = Screen.AllScreens;
    var cur = Screen.FromHandle(h);
    var target = cur;
    if (where == "other-screen") {
      if (screens.Length < 2) return "una-pantalla";
      for (int i = 0; i < screens.Length; i++) if (screens[i].DeviceName == cur.DeviceName) { target = screens[(i + 1) % screens.Length]; break; }
    }
    var a = target.WorkingArea;
    ShowWindow(h, 9); // restaurar antes de mover
    if (where == "left") SetWindowPos(h, IntPtr.Zero, a.Left, a.Top, a.Width / 2, a.Height, 0x0044);
    else if (where == "right") SetWindowPos(h, IntPtr.Zero, a.Left + a.Width / 2, a.Top, a.Width - a.Width / 2, a.Height, 0x0044);
    else {
      SetWindowPos(h, IntPtr.Zero, a.Left + 40, a.Top + 40, Math.Max(400, a.Width - 80), Math.Max(300, a.Height - 80), 0x0044);
      ShowWindow(h, 3); // maximizar (también al llegar a la otra pantalla)
    }
    SetForegroundWindow(h);
    return "ok";
  }

  public static string Close(long hv) { PostMessage(new IntPtr(hv), 0x0010, IntPtr.Zero, IntPtr.Zero); return "ok"; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  /** Trae la ventana al frente. Windows bloquea SetForegroundWindow desde segundo plano: se suelta con una pulsación
   *  de Alt y uniendo la entrada al hilo de la ventana de delante. Devuelve "ok" solo si de verdad quedó delante. */
  public static string Focus(long hv) {
    var h = new IntPtr(hv);
    if (IsIconic(h)) ShowWindow(h, 9); else ShowWindow(h, 5);
    for (int i = 0; i < 3 && GetForegroundWindow() != h; i++) {
      uint pid; var fg = GetForegroundWindow();
      uint fgT = GetWindowThreadProcessId(fg, out pid), me = GetCurrentThreadId();
      keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
      bool att = fgT != 0 && fgT != me && AttachThreadInput(me, fgT, true);
      BringWindowToTop(h); SetForegroundWindow(h);
      if (att) AttachThreadInput(me, fgT, false);
      System.Threading.Thread.Sleep(120);
    }
    return GetForegroundWindow() == h ? "ok" : "no";
  }

  /** Escribe texto en la ventana (la trae al frente primero). Caracteres especiales de SendKeys escapados. */
  public static string Type(long hv, string text) {
    var h = new IntPtr(hv);
    if (IsIconic(h)) ShowWindow(h, 9);
    SetForegroundWindow(h);
    System.Threading.Thread.Sleep(250);
    var b = new StringBuilder();
    foreach (var c in text) {
      if ("+^%~(){}[]".IndexOf(c) >= 0) b.Append('{').Append(c).Append('}');
      else if (c == '\n') b.Append("{ENTER}");
      else if (c != '\r') b.Append(c);
    }
    SendKeys.SendWait(b.ToString());
    return "ok";
  }

  static void Key(byte vk, int n) { for (int i = 0; i < n; i++) { keybd_event(vk, 0, 1, UIntPtr.Zero); keybd_event(vk, 0, 3, UIntPtr.Zero); } }
  /** Volumen con las teclas multimedia de Windows (cada pulsación = 2 %). */
  public static string Volume(string op, int value) {
    if (op == "up") Key(0xAF, 5);
    else if (op == "down") Key(0xAE, 5);
    else if (op == "mute") Key(0xAD, 1);
    else if (op == "unmute") { Key(0xAF, 1); Key(0xAE, 1); } // subir quita el silencio en Windows; luego se deja igual
    else if (op == "set") { Key(0xAE, 50); Key(0xAF, Math.Max(0, Math.Min(100, value)) / 2); }
    return "ok";
  }

  // ---- volumen de UN programa (el mezclador de volumen de Windows), con Core Audio ----
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCo { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator { int NotImpl1(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 { int NotImpl1(); int NotImpl2(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    int NotImpl0(); int NotImpl1(); int NotImpl2(); int NotImpl3(); int NotImpl4(); int NotImpl5(); int NotImpl6(); int NotImpl7(); int NotImpl8();
    int NotImpl9(); int NotImpl10(); [PreserveSig] int GetProcessId(out uint pid);
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float v, ref Guid ctx); [PreserveSig] int GetMasterVolume(out float v);
    [PreserveSig] int SetMute(bool m, ref Guid ctx); [PreserveSig] int GetMute(out bool m);
  }

  /**
   * Sube/baja/pone/silencia el volumen de los programas cuyo proceso se llama como alguno de «procs» (p. ej. chrome,msedge).
   * Devuelve {"found":n,"level":0-100,"muted":bool} (found 0 = ese programa no está sonando ni tiene sonido abierto).
   */
  public static string AppVolume(string procs, string op, int value) {
    var names = new HashSet<string>(procs.ToLowerInvariant().Split(','));
    var en = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo();
    IMMDevice dev; en.GetDefaultAudioEndpoint(0, 1, out dev);
    var iid = typeof(IAudioSessionManager2).GUID; object o; dev.Activate(ref iid, 23, IntPtr.Zero, out o);
    var mgr = (IAudioSessionManager2)o;
    IAudioSessionEnumerator se; mgr.GetSessionEnumerator(out se);
    int n; se.GetCount(out n);
    int found = 0; float level = 0; bool muted = false; var g = Guid.Empty;
    for (int i = 0; i < n; i++) {
      IAudioSessionControl2 s; se.GetSession(i, out s);
      uint pid; s.GetProcessId(out pid);
      string name = "";
      try { name = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { continue; }
      if (!names.Contains(name)) continue;
      var vol = (ISimpleAudioVolume)s;
      float v; vol.GetMasterVolume(out v);
      if (op == "up") v = Math.Min(1f, v + 0.15f);
      else if (op == "down") v = Math.Max(0f, v - 0.15f);
      else if (op == "set") v = Math.Max(0, Math.Min(100, value)) / 100f;
      if (op == "up" || op == "down" || op == "set") { vol.SetMasterVolume(v, ref g); vol.SetMute(false, ref g); }
      if (op == "mute") vol.SetMute(true, ref g);
      if (op == "unmute") vol.SetMute(false, ref g);
      vol.GetMasterVolume(out level); vol.GetMute(out muted);
      found++;
    }
    return "{\"found\":" + found + ",\"level\":" + (int)Math.Round(level * 100) + ",\"muted\":" + (muted ? "true" : "false") + "}";
  }

  /** Trae la ventana al frente y pulsa teclas (formato SendKeys, p. ej. «{UP}{UP}»). */
  public static string Keys(long hv, string keys) {
    var h = new IntPtr(hv);
    if (IsIconic(h)) ShowWindow(h, 9);
    SetForegroundWindow(h);
    System.Threading.Thread.Sleep(250);
    SendKeys.SendWait(keys);
    return "ok";
  }

  /** Teclas multimedia (pausa/reproducir = 0xB3, siguiente = 0xB0, anterior = 0xB1): Chrome y Edge las pasan a YouTube. */
  public static string MediaKey(string op) {
    if (op == "pause" || op == "play") Key(0xB3, 1);
    else if (op == "next") Key(0xB0, 1);
    else if (op == "prev") Key(0xB1, 1);
    return "ok";
  }
}