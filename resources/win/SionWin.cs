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
  public static string Focus(long hv) { var h = new IntPtr(hv); if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h); return "ok"; }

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
}
