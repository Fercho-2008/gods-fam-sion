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
  /**
   * CAUSA de que Brave (y otros) «se escondieran» al bajar el volumen, pausar o escribir (medido el 1-1-2027):
   * este ayudante se arranca INVISIBLE, y Windows aplica ese «invisible» a la PRIMERA llamada a ShowWindow del
   * proceso, sea de la ventana que sea (regla de STARTUPINFO: «nCmdShow se ignora la primera vez»). Así, traer Brave
   * al frente lo ocultaba (probado: con el ayudante invisible, Brave quedaba oculto; con uno visible, no).
   * Se gasta esa primera vez en una ventana propia y escondida antes de tocar ninguna del usuario.
   */
  static SionWin() {
    try {
      using (var f = new Form()) {
        ShowWindow(f.Handle, 0);
      }
    } catch { }
  }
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
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }

  static string Esc(string s) {
    var b = new StringBuilder();
    foreach (var c in s) {
      if (c == '"' || c == '\\') b.Append('\\').Append(c);
      else if (c < 32) b.Append(' ');
      else b.Append(c);
    }
    return b.ToString();
  }

  /**
   * Saca una ventana principal OCULTA de un programa ya abierto (p. ej. GOD'S FAM, que a veces sigue abierto con la
   * ventana escondida y no deja abrir otra copia). Solo de esos procesos, sin dueño, de tamaño normal, cuyo título es
   * exactamente `prefix` y no contiene `not`. Devuelve su número de ventana o 0 si no hay ninguna.
   */
  public static string ShowHidden(string procs, string prefix, string not) {
    var names = new HashSet<string>(procs.ToLowerInvariant().Split(','));
    long found = 0;
    EnumWindows((h, l) => {
      if (IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      var title = sb.ToString();
      if (!string.Equals(title.Trim(), prefix, StringComparison.OrdinalIgnoreCase)) return true; // título EXACTO (nunca «— Proyección», «MEDIA»…)
      if (not.Length > 0 && title.IndexOf(not, StringComparison.OrdinalIgnoreCase) >= 0) return true;
      RECT r; GetWindowRect(h, out r);
      if (r.R - r.L < 300 || r.B - r.T < 200) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      string proc = "";
      try { proc = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { }
      if (!names.Contains(proc)) return true;
      found = h.ToInt64();
      return false;
    }, IntPtr.Zero);
    if (found == 0) return "0";
    var w = new IntPtr(found);
    ShowWindow(w, 5);
    if (IsIconic(w)) ShowWindow(w, 9);
    SetForegroundWindow(w);
    return found.ToString();
  }
  /**
   * Vuelve a mostrar las ventanas de esos programas que se han quedado OCULTAS (abiertas, con vídeo sonando pero sin
   * salir en la barra de tareas: pasó con Brave el 1-1-2027; el usuario pidió que NADA de lo que abra se esconda). Sin quitarle el foco a lo que esté usando (SW_SHOWNA).
   * Solo ventanas principales (sin dueño), con título y de tamaño normal. Devuelve cuántas ha sacado.
   */
  /**
   * Vigila durante `ms` las ventanas de esos programas y, en cuanto una sale escondida, la muestra (sin quitar el foco).
   * Para encontrar por qué Brave a veces se abre oculto: devuelve {"shown":n,"first":ms desde el inicio o -1}.
   */
  public static string WatchShow(string procs, int ms) {
    var sw = Stopwatch.StartNew();
    int shown = 0; long first = -1;
    while (sw.ElapsedMilliseconds < ms) {
      int n = ShowHiddenOf(procs);
      if (n > 0) { shown += n; if (first < 0) first = sw.ElapsedMilliseconds; }
      System.Threading.Thread.Sleep(150);
    }
    return "{\"shown\":" + shown + ",\"first\":" + first + "}";
  }

  public static int ShowHiddenOf(string procs) {
    var names = new HashSet<string>(procs.ToLowerInvariant().Replace(".exe", "").Split(','));
    // nunca los motores compartidos: GOD'S FAM y S.I.O.N. (electron) tienen ventanas ocultas A PROPÓSITO (proyección, esfera)
    foreach (var skip in new[] { "electron", "explorer", "applicationframehost", "godsfam", "godsfamsion", "powershell", "cmd" }) names.Remove(skip);
    var hits = new List<IntPtr>();
    EnumWindows((h, l) => {
      if (IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      var title = sb.ToString();
      if (title.Length == 0 || title == "Default IME" || title == "MSCTFIME UI") return true;
      RECT r; GetWindowRect(h, out r);
      if (r.R - r.L < 300 || r.B - r.T < 200) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      string proc = "";
      try { proc = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { }
      if (names.Contains(proc)) hits.Add(h);
      return true;
    }, IntPtr.Zero);
    foreach (var h in hits) ShowWindow(h, 8);
    return hits.Count;
  }
  /** Ventanas principales visibles: [{"h":..,"title":"..","proc":"..","pid":..,"min":true}] */
  [StructLayout(LayoutKind.Sequential)] struct GUITHREADINFO { public int cbSize, flags; public IntPtr hwndActive, hwndFocus, hwndCapture, hwndMenuOwner, hwndMoveSize, hwndCaret; public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint tid, ref GUITHREADINFO gi);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, string l, uint flags, uint timeout, out IntPtr res);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr res);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  delegate bool ChildProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, ChildProc f, IntPtr l);
  static string ClassOf(IntPtr h) { var sb = new StringBuilder(64); GetClassName(h, sb, 64); return sb.ToString(); }
  static bool IsEditClass(string c) { return c == "Edit" || c.StartsWith("RichEdit") || c.StartsWith("WindowsForms10.EDIT") || c.StartsWith("WindowsForms10.RichEdit"); }
  static int TextLen(IntPtr h) { IntPtr r; SendMessageTimeout(h, 0x000E, IntPtr.Zero, IntPtr.Zero, 2, 2000, out r); return r.ToInt32(); }

  /**
   * Escribe texto en un programa SIN traerlo al frente ni usar el teclado (el usuario puede seguir con lo suyo):
   * lo pone donde está el cursor del cuadro de texto del programa (EM_REPLACESEL, lo que usan las herramientas de
   * accesibilidad). Solo cuadros de texto normales y nunca uno de contraseña. Devuelve "ok" o "" si no se puede.
   * (Idea de escribir en segundo plano comprobándolo después: Freefall, MIT, github.com/walidboulanouar/freefall.)
   */
  public static string TypeBack(long hv, string text) {
    var top = new IntPtr(hv);
    uint pid; uint tid = GetWindowThreadProcessId(top, out pid);
    IntPtr target = IntPtr.Zero;
    var gi = new GUITHREADINFO(); gi.cbSize = Marshal.SizeOf(gi);
    if (GetGUIThreadInfo(tid, ref gi) && gi.hwndFocus != IntPtr.Zero && IsEditClass(ClassOf(gi.hwndFocus))) target = gi.hwndFocus;
    if (target == IntPtr.Zero) {
      var found = new List<IntPtr>();
      EnumChildWindows(top, (c, l) => { if (IsEditClass(ClassOf(c)) && IsWindowVisible(c)) found.Add(c); return true; }, IntPtr.Zero);
      if (found.Count == 1) target = found[0]; // con varios cuadros no se adivina en cuál
    }
    if (target == IntPtr.Zero) return "";
    if ((GetWindowLong(target, -16) & 0x20) != 0) return ""; // ES_PASSWORD: nunca
    int before = TextLen(target);
    IntPtr r;
    var t = text.Replace("\r\n", "\n").Replace("\n", "\r\n");
    SendMessageTimeout(target, 0x00C2, new IntPtr(1), t, 2, 3000, out r); // EM_REPLACESEL (se puede deshacer)
    return TextLen(target) > before ? "ok" : "";
  }

  [DllImport("user32.dll")] static extern IntPtr GetMenu(IntPtr h);
  [DllImport("user32.dll")] static extern int GetMenuItemCount(IntPtr m);
  [DllImport("user32.dll")] static extern IntPtr GetSubMenu(IntPtr m, int pos);
  [DllImport("user32.dll")] static extern uint GetMenuItemID(IntPtr m, int pos);
  [DllImport("user32.dll")] static extern uint GetMenuState(IntPtr m, uint id, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetMenuString(IntPtr m, uint id, StringBuilder s, int n, uint flags);
  static string JsonStr(string s) { return "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\t", " ") + "\""; }
  static void MenuWalk(IntPtr top, IntPtr m, string path, int depth, StringBuilder sb) {
    // el programa pone las marcas (✓) y lo que está gris al prepararse el menú: se le avisa como si se fuera a abrir
    IntPtr r; SendMessageTimeout(top, 0x0117, m, IntPtr.Zero, 2, 500, out r); // WM_INITMENUPOPUP
    int n = GetMenuItemCount(m);
    for (int i = 0; i < n && i < 80; i++) {
      var t = new StringBuilder(160); GetMenuString(m, (uint)i, t, 160, 0x400);
      string name = t.ToString().Replace("&", "").Trim();
      if (name.Length == 0) continue; // separador
      int tab = name.IndexOf('\t'); string keys = tab >= 0 ? name.Substring(tab + 1) : ""; if (tab >= 0) name = name.Substring(0, tab);
      string p = path.Length > 0 ? path + " > " + name : name;
      IntPtr sub = GetSubMenu(m, i);
      if (sub != IntPtr.Zero) { if (depth < 3) MenuWalk(top, sub, p, depth + 1, sb); continue; }
      uint id = GetMenuItemID(m, i); if (id == 0 || id == 0xFFFFFFFF) continue;
      uint st = GetMenuState(m, (uint)i, 0x400);
      if (sb.Length > 1) sb.Append(',');
      sb.Append("{\"p\":" + JsonStr(p) + ",\"id\":" + id + ",\"c\":" + ((st & 0x8) != 0 ? 1 : 0) + ",\"g\":" + ((st & 0x3) != 0 ? 1 : 0) + ",\"k\":" + JsonStr(keys) + "}");
    }
  }
  /**
   * Menús clásicos de Windows (Bloc de notas, Notepad++, muchos programas de siempre): la lista de sus opciones
   * («Formato > Ajuste de línea», con ✓ si está marcada). Se leen SIN abrir el menú ni traer el programa al frente.
   */
  public static string Menus(long hv) {
    var top = new IntPtr(hv); var m = GetMenu(top);
    var sb = new StringBuilder("[");
    if (m != IntPtr.Zero) {
      // muchos programas (el Bloc de notas) ponen las ✓ al recibir WM_INITMENU: sin esto se leían marcas viejas (medido el 1-1-2027)
      IntPtr r; SendMessageTimeout(top, 0x0116, m, IntPtr.Zero, 2, 500, out r);
      MenuWalk(top, m, "", 0, sb);
    }
    return sb.Append(']').ToString();
  }
  /** Da la orden de una opción de menú clásico directamente al programa (WM_COMMAND): por detrás, sin abrir el menú. */
  public static string MenuDo(long hv, int id) {
    return PostMessage(new IntPtr(hv), 0x0111, new IntPtr(id), IntPtr.Zero) ? "ok" : "el programa no ha aceptado la orden";
  }

  /**
   * Escape POR DETRÁS (sin traer el programa al frente ni tocar el teclado del usuario): se deja en la cola de la
   * ventana y de sus hijas (en los programas hechos con Chromium la tecla la recoge la hija «Chrome_RenderWidgetHostHWND»).
   * Sirve para cerrar el menú o el cuadro que S.I.O.N. ha abierto al estudiar un programa.
   */
  public static string EscBack(long hv) {
    var top = new IntPtr(hv);
    var list = new List<IntPtr> { top };
    EnumChildWindows(top, (c, l) => { list.Add(c); return true; }, IntPtr.Zero);
    foreach (var w in list) {
      PostMessage(w, 0x0100, new IntPtr(0x1B), new IntPtr(0x00010001));          // WM_KEYDOWN VK_ESCAPE
      PostMessage(w, 0x0101, new IntPtr(0x1B), new IntPtr(unchecked((int)0xC0010001))); // WM_KEYUP
    }
    return "ok";
  }

  /** La ventana que tiene delante el usuario ahora mismo (para devolvérsela después de abrir algo por detrás). */
  public static long Fg() { return GetForegroundWindow().ToInt64(); }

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

  [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float peak); }

  /** Sesiones de sonido de esos programas (el mezclador de Windows). */
  static List<IAudioSessionControl2> Sessions(string procs) {
    var names = new HashSet<string>(procs.ToLowerInvariant().Split(','));
    var en = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo();
    IMMDevice dev; en.GetDefaultAudioEndpoint(0, 1, out dev);
    var iid = typeof(IAudioSessionManager2).GUID; object o; dev.Activate(ref iid, 23, IntPtr.Zero, out o);
    IAudioSessionEnumerator se; ((IAudioSessionManager2)o).GetSessionEnumerator(out se);
    int n; se.GetCount(out n);
    var list = new List<IAudioSessionControl2>();
    for (int i = 0; i < n; i++) {
      IAudioSessionControl2 s; se.GetSession(i, out s);
      uint pid; s.GetProcessId(out pid);
      try { if (names.Contains(Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant())) list.Add(s); } catch { }
    }
    return list;
  }
  /** ¿Sale sonido de verdad? El pico más alto en ms milisegundos (0 = silencio: vídeo silenciado o en pausa). */
  static float Peak(List<IAudioSessionControl2> ss, int ms) {
    float max = 0;
    var sw = Stopwatch.StartNew();
    while (sw.ElapsedMilliseconds < ms) {
      foreach (var s in ss) { try { float p; ((IAudioMeterInformation)s).GetPeakValue(out p); if (p > max) max = p; } catch { } }
      if (max > 0.002f) break;
      System.Threading.Thread.Sleep(40);
    }
    return max;
  }
  /** Pulsa teclas en una ventana y devuelve el foco a la que estaba delante (el usuario sigue con lo suyo). */
  static void KeysBack(IntPtr h, string keys) {
    var prev = GetForegroundWindow();
    if (Focus(h.ToInt64()) != "ok") return;
    SendKeys.SendWait(keys);
    System.Threading.Thread.Sleep(60);
    if (prev != IntPtr.Zero && prev != h) Focus(prev.ToInt64());
  }

  /**
   * Volumen de lo que suena en el navegador (YouTube), todo en un solo paso:
   * - mezclador de Windows del navegador (up/down/set/mute/unmute);
   * - si debería sonar y NO sale sonido (vídeo silenciado en YouTube, p. ej. al abrirse solo), pulsa «m» en la ventana de
   *   YouTube (yt) y lo comprueba; si sigue sin sonar, lo deja como estaba (estará en pausa);
   * - si el navegador ya está al 100 % y se pide más, sube la barra de YouTube (flecha arriba = +5 % cada una).
   * Devuelve JSON: found, level, muted, ytUnmuted, ytUp, silent.
   */
  public static string MediaVolume(string procs, long yt, string op, int value, int ytVol) {
    var ss = Sessions(procs);
    var h0 = new IntPtr(yt);
    bool early = false;
    if (ss.Count == 0) {
      // YouTube silenciado: el navegador ni abre el sonido. Se le quita el silencio y se mira si aparece.
      if (yt == 0 || !(op == "up" || op == "unmute" || op == "set")) return "{\"found\":0}";
      if (ytVol >= 0) return "{\"found\":1," + YtByBar(h0, op, ytVol, true).Substring(1);
      KeysBack(h0, "m");
      var sw0 = Stopwatch.StartNew();
      while (sw0.ElapsedMilliseconds < 2500 && (ss = Sessions(procs)).Count == 0) System.Threading.Thread.Sleep(150);
      if (ss.Count == 0 || Peak(ss, 1200) < 0.002f) { KeysBack(h0, "m"); return "{\"found\":1,\"level\":0,\"muted\":false,\"ytUnmuted\":false,\"ytUp\":false,\"silent\":true}"; }
      early = true;
    }
    var g = Guid.Empty;
    float level = 0; bool muted = false, wantUp = false;
    foreach (var s in ss) {
      var vol = (ISimpleAudioVolume)s;
      float v; vol.GetMasterVolume(out v);
      if (op == "up") { if (early) v = Math.Max(v, 0.6f); else if (v >= 0.995f) wantUp = true; else v = Math.Min(1f, v + 0.2f); }
      else if (op == "down") v = Math.Max(0f, v - 0.15f);
      else if (op == "set") v = Math.Max(0, Math.Min(100, value)) / 100f;
      vol.SetMasterVolume(v, ref g);
      vol.SetMute(op == "mute", ref g);
      vol.GetMasterVolume(out level); vol.GetMute(out muted);
    }
    bool ytUnmuted = early, ytUp = false, silent = false;
    var h = new IntPtr(yt);
    if (yt != 0 && ytVol >= 0 && (op == "up" || op == "unmute" || op == "set")) {
      var j = YtByBar(h0, op, ytVol, wantUp);
      return "{\"found\":" + ss.Count + ",\"level\":" + (int)Math.Round(level * 100) + "," + j.Substring(1);
    }
    if (yt != 0 && (op == "up" || op == "unmute" || op == "set")) {
      if (!early && Peak(ss, 700) < 0.002f) {
        KeysBack(h, "m");
        if (Peak(ss, 1200) >= 0.002f) ytUnmuted = true;
        else { KeysBack(h, "m"); silent = true; } // no era eso (estará en pausa): se deja como estaba
      }
      if (wantUp && !silent) { KeysBack(h, "{UP}{UP}{UP}{UP}"); ytUp = true; }
    }
    return "{\"found\":" + ss.Count + ",\"level\":" + (int)Math.Round(level * 100) + ",\"muted\":" + (muted ? "true" : "false") +
      ",\"ytUnmuted\":" + (ytUnmuted ? "true" : "false") + ",\"ytUp\":" + (ytUp ? "true" : "false") + ",\"silent\":" + (silent ? "true" : "false") + "}";
  }

  /** Con la barra de YouTube a la vista: a 0 = silenciado → «m»; y si se pide más con el navegador al máximo, flecha arriba. */
  static string YtByBar(IntPtr h, string op, int ytVol, bool more) {
    bool un = false, up = false;
    if (ytVol == 0) { KeysBack(h, "m"); un = true; }
    else if (op == "up" && more) { KeysBack(h, "{UP}{UP}{UP}{UP}"); up = true; }
    return "{\"ytUnmuted\":" + (un ? "true" : "false") + ",\"ytUp\":" + (up ? "true" : "false") + ",\"silent\":false}";
  }
  /**
   * Teclas del reproductor de YouTube para cambiar SU volumen (flecha = 5 %, «m» = silencio). El mezclador de Windows
   * NO se toca nunca (petición del usuario, 1-1-2027). before = volumen de su barra (-1 = no se puede leer).
   */
  public static string YtVolumeKeys(string op, int value, int before) {
    if (op == "mute") return before == 0 ? "" : "m";
    if (op == "unmute") return before == 0 ? "m" : "";
    if (op == "up" && before == 0) return "m";
    int n = 3; string k;
    if (op == "up") k = "{UP}";
    else if (op == "down") k = "{DOWN}";
    else if (op == "set") {
      if (value <= 0) return before == 0 ? "" : "m";
      if (before == 0) return "m";
      if (before < 0) return "";
      int diff = value - before;
      n = Math.Min(20, (int)Math.Round(Math.Abs(diff) / 5.0));
      k = diff > 0 ? "{UP}" : "{DOWN}";
    } else return "";
    var sb = new System.Text.StringBuilder();
    for (int i = 0; i < n; i++) sb.Append(k);
    return sb.ToString();
  }
  /** Pulsar teclas en una ventana y devolver el foco (para el ayudante). */
  public static string KeysTo(long hv, string keys) { KeysBack(new IntPtr(hv), keys); return "ok"; }

  /** Teclas multimedia (pausa/reproducir = 0xB3, siguiente = 0xB0, anterior = 0xB1): Chrome y Edge las pasan a YouTube. */
  public static string MediaKey(string op) {
    if (op == "pause" || op == "play") Key(0xB3, 1);
    else if (op == "next") Key(0xB0, 1);
    else if (op == "prev") Key(0xB1, 1);
    return "ok";
  }
}