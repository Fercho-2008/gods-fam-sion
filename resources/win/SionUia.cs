// S.I.O.N.: manejar programas POR DENTRO con UI Automation (lo que usan los lectores de pantalla para ciegos).
// Lee botones, menús, casillas y cuadros de texto de las ventanas de un programa y los pulsa o rellena SIN mover el
// ratón ni quitarle el teclado al usuario. Solo patrones de automatización (Invoke, Value, Toggle, SelectionItem,
// ExpandCollapse): nunca clics simulados. Los cuadros de contraseña no se leen ni se rellenan.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;

public static class SionUia {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  /** ¿Está delante alguna ventana de ese programa? (los menús de Qt, como los de VLC, solo se abren con el programa delante) */
  /** nombre del programa de la ventana (chrome, msedge…) */
  public static string ProcName(long hv) { uint p; GetWindowThreadProcessId(new IntPtr(hv), out p); try { return Process.GetProcessById((int)p).ProcessName.ToLowerInvariant(); } catch { return ""; } }
  public static long ForegroundHandle() { return GetForegroundWindow().ToInt64(); }
  public static bool IsFront(long hv) {
    uint a, b; GetWindowThreadProcessId(new IntPtr(hv), out a); GetWindowThreadProcessId(GetForegroundWindow(), out b);
    return a != 0 && a == b;
  }
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint flags, uint ms, out IntPtr res);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")] static extern IntPtr SendMessageTimeoutSb(IntPtr h, uint m, IntPtr w, StringBuilder l, uint flags, uint ms, out IntPtr res);
  static string NativeText(AutomationElement e) {
    try { var sb = new StringBuilder(2000); IntPtr r; SendMessageTimeoutSb(new IntPtr(e.Current.NativeWindowHandle), 0x000D, new IntPtr(2000), sb, 2, 1000, out r); return sb.ToString(); } catch { return ""; }
  }

  // 320 no llegaba en YouTube Studio (el botón «Guardar» del cuadro de editar quedaba fuera, medido el 1-1-2027)
  const int MAX = 900;

  static string Esc(string s) {
    if (s == null) return "";
    var b = new StringBuilder();
    foreach (var c in s) {
      if (c == '"' || c == '\\') b.Append('\\').Append(c);
      else if (c < ' ') b.Append(' ');
      else b.Append(c);
    }
    return b.ToString();
  }

  static string Short(ControlType t) {
    var n = t.ProgrammaticName; // «ControlType.Button»
    return n.StartsWith("ControlType.") ? n.Substring(12) : n;
  }
  static bool NativeEdit(AutomationElement e) {
    try { var cls = e.Current.ClassName ?? ""; return e.Current.NativeWindowHandle != 0 && (cls == "Edit" || cls.StartsWith("RichEdit") || cls == "Scintilla"); } catch { return false; }
  }
  /** Tipo del elemento; los cuadros de texto clásicos (a veces salen como «Pane») son siempre «Edit». */
  static string TypeOf(AutomationElement e) {
    if (NativeEdit(e)) return "Edit";
    try { return Short(e.Current.ControlType); } catch { return ""; }
  }

  /** Ventanas visibles del programa (la principal primero; los menús y diálogos abiertos son ventanas aparte). */
  static List<AutomationElement> Roots(long hv) {
    var main = new IntPtr(hv);
    uint pid; GetWindowThreadProcessId(main, out pid);
    var hs = new List<IntPtr> { main };
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && h != main && IsWindowVisible(h)) hs.Add(h);
      return true;
    }, IntPtr.Zero);
    var list = new List<AutomationElement>();
    foreach (var h in hs) { try { list.Add(AutomationElement.FromHandle(h)); } catch { } }
    return list;
  }

  /** Recorre en el MISMO orden siempre (así el número de cada elemento vale entre una llamada y la siguiente). */
  static List<AutomationElement> Walk(long hv) { List<int> p; return Walk(hv, out p); }
  static List<AutomationElement> Walk(long hv, out List<int> parents) {
    var outp = new List<AutomationElement>();
    parents = new List<int>();
    var w = TreeWalker.ControlViewWalker;
    var sw = Stopwatch.StartNew();
    foreach (var root in Roots(hv)) {
      var stack = new Stack<KeyValuePair<AutomationElement, int>>();
      var pstack = new Stack<int>();
      stack.Push(new KeyValuePair<AutomationElement, int>(root, 0));
      pstack.Push(-1);
      while (stack.Count > 0 && outp.Count < MAX && sw.ElapsedMilliseconds < 6000) {
        var kv = stack.Pop();
        var e = kv.Key;
        var me = outp.Count;
        parents.Add(pstack.Pop());
        outp.Add(e);
        if (kv.Value > 30) continue;
        var kids = new List<AutomationElement>();
        try {
          var c = w.GetFirstChild(e);
          while (c != null && kids.Count < 200) { kids.Add(c); c = w.GetNextSibling(c); }
        } catch { }
        for (int i = kids.Count - 1; i >= 0; i--) { stack.Push(new KeyValuePair<AutomationElement, int>(kids[i], kv.Value + 1)); pstack.Push(me); }
      }
    }
    return outp;
  }

  static string Pats(AutomationElement e) {
    var s = new StringBuilder();
    object o;
    if (e.TryGetCurrentPattern(InvokePattern.Pattern, out o)) s.Append('I');
    if (e.TryGetCurrentPattern(ValuePattern.Pattern, out o)) s.Append('V');
    if (e.TryGetCurrentPattern(TogglePattern.Pattern, out o)) s.Append('T');
    if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out o)) s.Append('S');
    if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out o)) s.Append('E');
    return s.ToString();
  }

  /** Lista para el cerebro: número, tipo, nombre, valor/estado y qué se puede hacer con él. Solo lo útil. */
  public static string Snapshot(long hv) {
    List<int> par;
    var all = Walk(hv, out par);
    var b = new StringBuilder("[");
    bool first = true;
    for (int i = 0; i < all.Count; i++) {
      var e = all[i];
      try {
        var c = e.Current;
        var pats = Pats(e);
        // fuera de la vista (p. ej. más abajo en una página web): solo lo que se puede usar; al usarlo se desplaza hasta él
        bool off = c.IsOffscreen && i > 0;
        if (off && (pats.Length == 0 || (c.Name ?? "").Trim().Length == 0)) continue;
        if (NativeEdit(e) && pats.IndexOf('V') < 0) pats += "V";
        var name = (c.Name ?? "").Trim();
        if (name.Length > 80) name = name.Substring(0, 80);
        var type = TypeOf(e);
        bool useful = pats.Length > 0 || ((type == "Text" || type == "Window" || type == "TabItem" || type == "Group") && name.Length > 0);
        if (!useful) continue;
        string val = "";
        object o;
        if (c.IsPassword) val = "(contraseña)";
        else if (NativeEdit(e)) val = NativeText(e);
        else if (e.TryGetCurrentPattern(ValuePattern.Pattern, out o)) { try { val = ((ValuePattern)o).Current.Value ?? ""; } catch { } }
        if (val.Length > 60) val = val.Substring(0, 60) + "…";
        string st = "";
        if (e.TryGetCurrentPattern(TogglePattern.Pattern, out o)) { try { st = ((TogglePattern)o).Current.ToggleState.ToString(); } catch { } }
        if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out o)) { try { if (((SelectionItemPattern)o).Current.IsSelected) st += (st.Length > 0 ? "," : "") + "Selected"; } catch { } }
        if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out o)) { try { st += (st.Length > 0 ? "," : "") + ((ExpandCollapsePattern)o).Current.ExpandCollapseState; } catch { } }
        if (off) st += (st.Length > 0 ? "," : "") + "FueraDeVista";
        // dónde está: el contenedor con nombre más cercano (p. ej. «Fuente», «Portapapeles»), para distinguir cuadros iguales
        string g = "";
        for (int k = par[i], hop = 0; k >= 0 && hop < 6 && g.Length == 0; k = par[k], hop++) {
          try {
            var pc = all[k].Current;
            var pn = (pc.Name ?? "").Trim();
            if (pn.Length > 0 && k != 0 && pn != name) g = pn.Length > 40 ? pn.Substring(0, 40) : pn;
          } catch { }
        }
        string sz = "", pos = "";
        // dónde está en la pantalla (píxeles reales): la guía lo usa para llevar el ratón del usuario («más a la derecha…»)
        try { var r = c.BoundingRectangle; if (!r.IsEmpty) { sz = ((int)r.Width) + "x" + ((int)r.Height); pos = ((int)r.X) + "," + ((int)r.Y) + "," + ((int)r.Width) + "," + ((int)r.Height); } } catch { }
        if (!first) b.Append(',');
        first = false;
        b.Append("{\"i\":").Append(i).Append(",\"t\":\"").Append(Esc(type)).Append("\",\"n\":\"").Append(Esc(name))
          .Append("\",\"a\":\"").Append(Esc(c.AutomationId ?? "")).Append("\",\"p\":\"").Append(pats)
          .Append("\",\"v\":\"").Append(Esc(val)).Append("\",\"s\":\"").Append(Esc(st))
          .Append("\",\"g\":\"").Append(Esc(g)).Append("\",\"z\":\"").Append(sz).Append("\",\"r\":\"").Append(pos)
          .Append("\",\"c\":\"").Append(Esc(c.ClassName ?? ""))
          .Append("\",\"en\":").Append(c.IsEnabled ? "true" : "false").Append("}");
      } catch { }
    }
    return b.Append("]").ToString();
  }

  /**
   * Para cerrar con Escape un cuadro de un programa hecho con Chromium (GOD'S FAM): la tecla solo la recoge el
   * cuadro de texto que tiene el foco (medido el 1-1-2027: «Buscar en todo» no se cerraba de otra forma). Pone el foco
   * en el cuadro de texto del último cuadro abierto (o en el del nombre dado). El Escape y devolver la ventana, el que llama.
   */
  public static string FocusDialogEdit(long hv) {
    var all = Walk(hv);
    AutomationElement dlg = null;
    for (int k = 1; k < all.Count; k++) { try { if (all[k].Current.ControlType == ControlType.Window) dlg = all[k]; } catch { } }
    if (dlg == null) return "sin cuadro";
    try {
      var ed = dlg.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
      (ed ?? dlg).SetFocus();
      return "ok";
    } catch (Exception ex) { return "falló: " + ex.Message; }
  }

  /** Busca el elemento: por número si sigue siendo el mismo (nombre y tipo), si no por nombre y tipo. */
  static AutomationElement Find(long hv, int i, string name, string type) {
    var all = Walk(hv);
    Func<AutomationElement, bool> same = (e) => {
      try { var c = e.Current; return (c.Name ?? "").Trim().StartsWith(name ?? "") && (string.IsNullOrEmpty(type) || TypeOf(e) == type); } catch { return false; }
    };
    if (i >= 0 && i < all.Count && same(all[i])) return all[i];
    if (string.IsNullOrEmpty(name)) {
      // sin nombre (cuadros de texto): el del mismo tipo más cercano a donde estaba
      AutomationElement best = null; int bd = int.MaxValue;
      for (int k = 0; k < all.Count; k++) {
        try { if (TypeOf(all[k]) == type && Math.Abs(k - i) < bd) { bd = Math.Abs(k - i); best = all[k]; } } catch { }
      }
      return best;
    }
    foreach (var e in all) { try { if ((e.Current.Name ?? "").Trim() == name && (string.IsNullOrEmpty(type) || TypeOf(e) == type)) return e; } catch { } }
    foreach (var e in all) if (same(e)) return e;
    return null;
  }

  /** Pulsar puede quedarse esperando si abre un diálogo (los programas Win32 lo hacen así): se espera 3 s como mucho. */
  static string Invoke(InvokePattern p) {
    string err = null;
    var t = new System.Threading.Thread(() => { try { p.Invoke(); } catch (Exception ex) { err = ex.Message; } });
    t.IsBackground = true;
    t.Start();
    t.Join(3000);
    return err == null ? "ok" : "falló: " + err;
  }

  /** Hace una acción en un elemento. Devuelve «ok» o el motivo del fallo (en español, para el cerebro). */
  static void ScrollTo(AutomationElement e) {
    object so;
    try { if (e.Current.IsOffscreen && e.TryGetCurrentPattern(ScrollItemPattern.Pattern, out so)) { ((ScrollItemPattern)so).ScrollIntoView(); System.Threading.Thread.Sleep(300); } } catch { }
  }
  /** Pone el foco en el elemento (para escribir con el teclado en los editores de las webs, que no aceptan el texto de golpe). */
  public static string FocusEl(long hv, int i, string name, string type) {
    var e = Find(hv, i, name, type);
    if (e == null) return "no encuentro «" + name + "»";
    ScrollTo(e);
    try { e.SetFocus(); return "ok"; } catch (Exception ex) { return "falló: " + ex.Message; }
  }

  public static string Act(long hv, int i, string name, string type, string act, string text) {
    var e = Find(hv, i, name, type);
    if (e == null) return "no encuentro «" + name + "»";
    ScrollTo(e);
    object o;
    try {
      if (!e.Current.IsEnabled) return "«" + name + "» está desactivado";
      if (e.Current.IsPassword) return "es un cuadro de contraseña: no lo toco";
      switch (act) {
        case "click":
          if (e.TryGetCurrentPattern(InvokePattern.Pattern, out o)) { return Invoke((InvokePattern)o); }
          if (e.TryGetCurrentPattern(TogglePattern.Pattern, out o)) { ((TogglePattern)o).Toggle(); return "ok"; }
          if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out o)) { ((SelectionItemPattern)o).Select(); return "ok"; }
          if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out o)) { var x = (ExpandCollapsePattern)o; if (x.Current.ExpandCollapseState == ExpandCollapseState.Expanded) x.Collapse(); else x.Expand(); return "ok"; }
          return "«" + name + "» no se puede pulsar";
        case "type":
          if (e.TryGetCurrentPattern(ValuePattern.Pattern, out o)) {
            var v = (ValuePattern)o;
            if (!v.Current.IsReadOnly) { v.SetValue(text ?? ""); return "ok"; }
          }
          // cuadros clásicos de Windows (el Bloc de notas): su texto se cambia con un mensaje, también sin foco
          // (a veces el cuadro con texto es hijo del panel que tiene la ventana nativa: se sube hasta ella)
          var hw = IntPtr.Zero;
          var cur = e;
          for (int up = 0; up < 3 && cur != null && hw == IntPtr.Zero; up++) {
            try {
              var cls = cur.Current.ClassName ?? "";
              if (cur.Current.NativeWindowHandle != 0 && (cls == "Edit" || cls.StartsWith("RichEdit") || cls == "Scintilla")) hw = new IntPtr(cur.Current.NativeWindowHandle);
              cur = TreeWalker.ControlViewWalker.GetParent(cur);
            } catch { cur = null; }
          }
          if (hw != IntPtr.Zero) {
            IntPtr r; SendMessageTimeout(hw, 0x000C, IntPtr.Zero, text ?? "", 2, 2000, out r); // WM_SETTEXT
            return "ok";
          }
          return "en «" + name + "» no se puede escribir";
        case "toggle":
          if (e.TryGetCurrentPattern(TogglePattern.Pattern, out o)) { ((TogglePattern)o).Toggle(); return "ok"; }
          return "«" + name + "» no es una casilla";
        case "select":
          if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out o)) { ((SelectionItemPattern)o).Select(); return "ok"; }
          if (e.TryGetCurrentPattern(InvokePattern.Pattern, out o)) { return Invoke((InvokePattern)o); }
          return "«" + name + "» no se puede elegir";
        case "expand":
          if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out o)) { ((ExpandCollapsePattern)o).Expand(); return "ok"; }
          if (e.TryGetCurrentPattern(InvokePattern.Pattern, out o)) { return Invoke((InvokePattern)o); }
          return "«" + name + "» no se despliega";
        case "collapse":
          if (e.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out o)) { ((ExpandCollapsePattern)o).Collapse(); return "ok"; }
          return "«" + name + "» no se pliega";
      }
      return "acción desconocida: " + act;
    } catch (Exception ex) {
      return "falló: " + ex.Message;
    }
  }

  /**
   * Busca, en TODA la página (sin el límite de 320 de Snapshot: una web como WhatsApp tiene miles de elementos), el primer
   * elemento cuyo nombre empiece por alguno de `names` (separados por «|», sin distinguir mayúsculas) y, si `type` no va vacío,
   * de ese tipo. Reintenta hasta `ms` milisegundos (la página puede estar cargando). Devuelve el nombre encontrado o "".
   */
  static AutomationElement Seek(long hv, string names, string type, int ms, out string found) {
    found = "";
    var want = (names ?? "").Split('|');
    var sw = Stopwatch.StartNew();
    do {
      foreach (var root in Roots(hv)) {
        var w = TreeWalker.ControlViewWalker;
        var stack = new Stack<AutomationElement>();
        stack.Push(root);
        int seen = 0;
        while (stack.Count > 0 && seen < 20000 && sw.ElapsedMilliseconds < ms + 4000) {
          var e = stack.Pop();
          seen++;
          try {
            var c = e.Current;
            var n = (c.Name ?? "").Trim();
            if (n.Length > 0 && (string.IsNullOrEmpty(type) || TypeOf(e) == type)) {
              foreach (var x in want) {
                if (x.Length > 0 && n.StartsWith(x, StringComparison.OrdinalIgnoreCase)) { found = n; return e; }
              }
            }
          } catch { }
          var kids = new List<AutomationElement>();
          try { var k = w.GetFirstChild(e); while (k != null && kids.Count < 500) { kids.Add(k); k = w.GetNextSibling(k); } } catch { }
          for (int i = kids.Count - 1; i >= 0; i--) stack.Push(kids[i]);
        }
      }
      if (sw.ElapsedMilliseconds >= ms) break;
      System.Threading.Thread.Sleep(700);
    } while (true);
    return null;
  }

  /**
   * La barra «Volumen» del reproductor de YouTube (o de otro reproductor web): 0-100, o -1 si no se ve.
   * Chrome/Brave/Edge solo enseñan el interior de la página cuando alguien lo pide: la primera vez puede tardar un poco.
   */
  public static int YtVolume(long hv) {
    var cond = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Slider);
    var sw = Stopwatch.StartNew();
    do {
      try {
        var w = AutomationElement.FromHandle(new IntPtr(hv));
        foreach (AutomationElement s in w.FindAll(TreeScope.Descendants, cond)) {
          var n = (s.Current.Name ?? "").ToLowerInvariant();
          object o;
          if ((n.StartsWith("volum") || n.StartsWith("volume")) && s.TryGetCurrentPattern(RangeValuePattern.Pattern, out o)) {
            var r = (RangeValuePattern)o;
            var max = r.Current.Maximum > 0 ? r.Current.Maximum : 100;
            return (int)Math.Round(r.Current.Value * 100 / max);
          }
        }
      } catch { }
      System.Threading.Thread.Sleep(250);
    } while (sw.ElapsedMilliseconds < 1500);
    return -1;
  }

  /**
   * Pone la barra de volumen de YouTube en `target` % POR DENTRO (sin teclas ni foco: se puede seguir usando el PC).
   * Devuelve el volumen que queda (-1 si no hay barra o no se deja mover).
   */
  public static int YtSetVolume(long hv, int target) {
    try {
      var w = AutomationElement.FromHandle(new IntPtr(hv));
      var cond = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Slider);
      foreach (AutomationElement s in w.FindAll(TreeScope.Descendants, cond)) {
        var n = (s.Current.Name ?? "").ToLowerInvariant();
        object o;
        if (!n.StartsWith("volum") || !s.TryGetCurrentPattern(RangeValuePattern.Pattern, out o)) continue;
        var r = (RangeValuePattern)o;
        if (r.Current.IsReadOnly) return -1;
        var max = r.Current.Maximum > 0 ? r.Current.Maximum : 100;
        r.SetValue(Math.Max(0, Math.Min(100, target)) * max / 100.0);
        System.Threading.Thread.Sleep(300);
        return (int)Math.Round(r.Current.Value * 100 / max);
      }
    } catch { }
    return -1;
  }

  /**
   * ¿El vídeo de YouTube de esa ventana se está reproduciendo? "playing", "paused" o "" (no se sabe).
   * 1.º el botón de YouTube («Pausa (k)» = suena, «Reproducir (k)» = en pausa); si no lo deja claro (reproductor pequeño),
   * 2.º si la barra de progreso avanza en 1,2 s.
   */
  public static string YtPlay(long hv) {
    AutomationElement w;
    try { w = AutomationElement.FromHandle(new IntPtr(hv)); } catch { return ""; }
    var sw = Stopwatch.StartNew();
    AutomationElement prog = null;
    do {
      try {
        // el botón grande del reproductor (por su clase): sonando se llama «Pausa combinación de teclas k» y en pausa
        // «Botón de reproducción combinación de teclas k» (medido en Brave el 1-1-2027); antes «Pausa (k)» / «Reproducir (k)»
        var pb = w.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ClassNameProperty, "ytp-play-button ytp-button"));
        if (pb != null) {
          var pn = (pb.Current.Name ?? "").Trim().ToLowerInvariant();
          if (pn.StartsWith("pausa") || pn.StartsWith("pause")) return "playing";
          if (pn.StartsWith("reproduc") || pn.StartsWith("play") || pn.StartsWith("botón de reproducción") || pn.StartsWith("boton de reproduccion")) return "paused";
        }
        var bc = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button);
        foreach (AutomationElement b in w.FindAll(TreeScope.Descendants, bc)) {
          var n = (b.Current.Name ?? "").Trim().ToLowerInvariant();
          if (!n.EndsWith("(k)") && !n.EndsWith("teclas k")) continue;
          if (n.StartsWith("pausa") || n.StartsWith("pause")) return "playing";
          if (n.StartsWith("reproducir") || n.StartsWith("play")) return "paused";
        }
        // desde 2027 YouTube llama al botón «Botón de reproducción (k)» tanto sonando como en pausa: se mira la barra
        prog = w.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ClassNameProperty, "ytp-progress-bar"));
        if (prog == null) {
          var sc = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Slider);
          foreach (AutomationElement s in w.FindAll(TreeScope.Descendants, sc)) {
            var n = (s.Current.Name ?? "").ToLowerInvariant();
            object o;
            if (!n.StartsWith("volum") && s.TryGetCurrentPattern(RangeValuePattern.Pattern, out o) && ((RangeValuePattern)o).Current.Maximum > 5) { prog = s; break; }
          }
        }
        if (prog != null) break;
      } catch { }
      System.Threading.Thread.Sleep(250);
    } while (sw.ElapsedMilliseconds < 1500);
    if (prog == null) return "";
    try {
      // la barra solo cambia de segundo en segundo (medido el 1-1-2027): hacen falta más de 2 s para verla avanzar
      var r = (RangeValuePattern)prog.GetCurrentPattern(RangeValuePattern.Pattern);
      var a = r.Current.Value;
      System.Threading.Thread.Sleep(2300);
      return r.Current.Value > a ? "playing" : "paused";
    } catch { return ""; }
  }

  /**
   * Pulsa un botón del reproductor de YouTube POR DENTRO (sin teclas ni foco: la tecla «k» acababa en el buscador o
   * en la barra de direcciones). what = "play" (reproducir/pausa) o "next". Devuelve "ok" o "" si no está el botón.
   */
  public static string YtButton(long hv, string what) {
    try {
      var w = AutomationElement.FromHandle(new IntPtr(hv));
      var cls = what == "next" ? "ytp-next-button ytp-button" : what == "mute" ? "ytp-volume-icon ytp-button" : "ytp-play-button ytp-button";
      var b = w.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ClassNameProperty, cls));
      if (b == null && what == "mute") b = w.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ClassNameProperty, "ytp-mute-button ytp-button"));
      // el YouTube nuevo (2027) ya no tiene botón «siguiente» en el reproductor: se abre el primer vídeo sugerido
      // (la columna de la derecha, lo mismo que pondría la reproducción automática)
      if (b == null && what == "next") {
        var hl = new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Hyperlink);
        foreach (AutomationElement a in w.FindAll(TreeScope.Descendants, hl)) {
          if ((a.Current.ClassName ?? "").IndexOf("LockupMetadataViewModelTitle", StringComparison.OrdinalIgnoreCase) < 0) continue;
          object vp;
          if (!a.TryGetCurrentPattern(ValuePattern.Pattern, out vp) || ((ValuePattern)vp).Current.Value.IndexOf("watch?v=", StringComparison.Ordinal) < 0) continue;
          object ip;
          if (!a.TryGetCurrentPattern(InvokePattern.Pattern, out ip)) continue;
          ((InvokePattern)ip).Invoke();
          return "ok";
        }
      }
      if (b == null) return "";
      ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
      return "ok";
    } catch { return ""; }
  }

  /** ¿Hay en la ventana algún elemento con uno de esos nombres? Devuelve el nombre encontrado o "" (espera hasta ms). */
  public static string Wait(long hv, string names, string type, int ms) {
    string f;
    Seek(hv, names, type, ms, out f);
    return f;
  }

  /** Busca por nombre en toda la página y hace la acción (pulsar o escribir). «ok» o el motivo. */
  public static string SeekAct(long hv, string names, string type, string act, string text, int ms) {
    string f;
    var e = Seek(hv, names, type, ms, out f);
    if (e == null) return "no encuentro «" + names.Replace("|", "» ni «") + "»";
    object o;
    try {
      if (!e.Current.IsEnabled) return "«" + f + "» está desactivado";
      if (act == "click") {
        if (e.TryGetCurrentPattern(InvokePattern.Pattern, out o)) return Invoke((InvokePattern)o);
        return "«" + f + "» no se puede pulsar";
      }
      if (act == "type") {
        if (e.TryGetCurrentPattern(ValuePattern.Pattern, out o) && !((ValuePattern)o).Current.IsReadOnly) { ((ValuePattern)o).SetValue(text ?? ""); return "ok"; }
        return "en «" + f + "» no se puede escribir";
      }
      return "acción desconocida: " + act;
    } catch (Exception ex) {
      return "falló: " + ex.Message;
    }
  }
}
