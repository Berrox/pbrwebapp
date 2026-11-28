import type { AudioEngine } from "../audio/AudioEngine";
import { computePeaks } from "../audio/waveform";
import { setEnd, setStart, type Region } from "../model/region";
import { fitView, formatTick, niceStep, nudgeRegion, nudgeStep, panView, viewAround, zoomLevel, zoomView, type View } from "../model/zoom";

const PREVIEW_ID = "__preview__"; // läuft über die Engine, daher stoppt auch STOP ALL die Vorschau

interface EditorOptions {
  engine: AudioEngine; buffer: AudioBuffer; region: Region; volume: number;
  onApply: (region: Region | null) => void; // null = ganzes Sample
}

/** Baut beim ersten Öffnen die Zoom-Bedienung unter die Wellenform (feste Texte, kein Benutzertext). */
function ensureZoomUi(canvas: HTMLCanvasElement): void {
  if (!document.getElementById("zoomStyles")) {
    const st = document.createElement("style");
    st.id = "zoomStyles";
    st.textContent = `#eScroll{width:100%;height:32px;accent-color:var(--accent,#3b82f6);margin:4px 0}
#eZoomBlock .zrow{margin:6px 0;align-items:center}
#eZoomBlock .mu{color:var(--muted,#9aa0aa);font-size:.85rem}
#eZoomBlock button[aria-pressed="true"]{background:var(--accent,#3b82f6);color:#fff}
#wave:focus-visible{outline:3px solid #fff;outline-offset:2px}`;
    document.head.append(st);
  }
  if (document.getElementById("eZoomBlock")) return;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Wellenform. Pfeiltasten verschieben die gewählte Linie, Plus und Minus zoomen.");
  const block = document.createElement("div");
  block.id = "eZoomBlock";
  block.innerHTML = `
    <input id="eScroll" type="range" min="0" max="1000" value="0" disabled aria-label="Sichtbaren Ausschnitt verschieben" />
    <div class="row wrap zrow">
      <button type="button" id="eZoomOut" aria-label="Herauszoomen">−</button>
      <button type="button" id="eZoomIn" aria-label="Hineinzoomen">+</button>
      <button type="button" id="eZoomFit">Alles</button>
      <button type="button" id="eZoomSel">Auswahl</button>
      <span id="eZoomInfo" class="mu"></span>
    </div>
    <div class="row wrap zrow">
      <span class="mu">Feinabstimmung:</span>
      <button type="button" id="eSelS" aria-pressed="true">Start</button>
      <button type="button" id="eSelE" aria-pressed="false">Ende</button>
      <button type="button" id="eNudgeL" aria-label="Gewählte Linie nach links">←</button>
      <button type="button" id="eNudgeR" aria-label="Gewählte Linie nach rechts">→</button>
    </div>
    <p class="mu">Zoomen mit + und −, mit zwei Fingern oder Strg und Mausrad. Mit dem Schieber verschiebst du den Ausschnitt.</p>`;
  canvas.insertAdjacentElement("afterend", block);
}

export function openSampleEditor(o: EditorOptions): void {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const dlg = $<HTMLDialogElement>("editorDialog"), canvas = $<HTMLCanvasElement>("wave"), info = $("waveInfo");
  ensureZoomUi(canvas);
  const zinfo = $("eZoomInfo"), scroll = $<HTMLInputElement>("eScroll");
  const dur = o.buffer.duration;
  let r: Region = { ...o.region };
  let view: View = fitView(dur);
  let sel: "s" | "e" = "s"; // Linie für die Feinabstimmung
  let drag: "s" | "e" | null = null;

  dlg.returnValue = "";
  dlg.showModal(); // erst anzeigen, dann Größe messen
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(300, Math.floor(canvas.clientWidth * dpr)), h = Math.max(100, Math.floor(canvas.clientHeight * dpr));
  canvas.width = w; canvas.height = h;
  const channels = Array.from({ length: o.buffer.numberOfChannels }, (_, i) => o.buffer.getChannelData(i));
  let peaks: Float32Array = new Float32Array(0);

  const span = () => view.end - view.start;
  const x = (t: number) => ((t - view.start) / span()) * w;
  const timeAtX = (clientX: number): number => {
    const b = canvas.getBoundingClientRect();
    return view.start + Math.min(1, Math.max(0, (clientX - b.left) / b.width)) * span();
  };
  const fmt = (t: number) => t.toFixed(2).replace(".", ",");

  function draw(): void {
    const c = canvas.getContext("2d")!, sp = span();
    c.clearRect(0, 0, w, h);
    // Zeitraster
    const step = niceStep(sp, w / dpr, 90);
    c.font = `${11 * dpr}px system-ui, sans-serif`; c.strokeStyle = "#2b2e36"; c.fillStyle = "#9aa0aa"; c.lineWidth = 1;
    for (let i = Math.ceil(view.start / step); i * step <= view.end; i++) {
      const px = x(i * step);
      c.beginPath(); c.moveTo(px, 0); c.lineTo(px, h); c.stroke();
      c.fillText(formatTick(i * step, step), px + 3 * dpr, 12 * dpr);
    }
    // Wellenform des sichtbaren Ausschnitts
    c.fillStyle = "#3b82f6";
    peaks.forEach((p, i) => { const half = (p * h) / 2; c.fillRect(i, h / 2 - half, 1, Math.max(1, half * 2)); });
    // außerhalb der Auswahl abdunkeln
    const xs = x(r.start), xe = x(r.end), cl = (v: number) => Math.min(w, Math.max(0, v));
    c.fillStyle = "rgba(0,0,0,0.65)";
    c.fillRect(0, 0, cl(xs), h); c.fillRect(cl(xe), 0, w - cl(xe), h);
    // Linien (die gewählte in Orange)
    for (const [t, key] of [[r.start, "s"], [r.end, "e"]] as const) {
      const px = x(t);
      if (px < -4 * dpr || px > w + 4 * dpr) continue;
      c.fillStyle = key === sel ? "#f59e0b" : "#fff";
      c.fillRect(px - 2 * dpr, 0, 4 * dpr, h);
    }
    info.textContent = `Start ${fmt(r.start)} s · Ende ${fmt(r.end)} s · Länge ${fmt(r.end - r.start)} s von ${fmt(dur)} s`;
  }
  /** Wellenform für den sichtbaren Ausschnitt neu berechnen (nur bei Zoom und Verschieben, nicht beim Ziehen einer Linie). */
  function rebuild(): void {
    const n = channels[0].length;
    peaks = computePeaks(channels, w, Math.floor((view.start / dur) * n), Math.ceil((view.end / dur) * n));
    const range = dur - span(), level = zoomLevel(view, dur);
    scroll.disabled = range <= 1e-9;
    scroll.value = range > 1e-9 ? String(Math.round((view.start / range) * 1000)) : "0";
    zinfo.textContent = `Ansicht ${fmt(view.start)} bis ${fmt(view.end)} s · ${level.toFixed(level < 10 ? 1 : 0).replace(".", ",")}-fach`;
    draw();
  }
  const setView = (v: View) => { view = v; rebuild(); };
  const showSel = () => {
    $("eSelS").setAttribute("aria-pressed", String(sel === "s"));
    $("eSelE").setAttribute("aria-pressed", String(sel === "e"));
  };
  const ensureVisible = (t: number) => { if (t < view.start || t > view.end) setView(viewAround(t, dur, span())); else draw(); };
  const nudge = (dir: -1 | 1, factor = 1) => {
    r = nudgeRegion(r, sel, dir * nudgeStep(view) * factor, dur);
    ensureVisible(sel === "s" ? r.start : r.end);
  };
  const focusLine = (which: "s" | "e") => { // Linie wählen und den Ausschnitt auf sie zentrieren (höchstens 2 s breit)
    sel = which; showSel();
    setView(viewAround(which === "s" ? r.start : r.end, dur, Math.min(span(), 2)));
  };

  // Zuweisung über on...-Eigenschaften: bei erneutem Öffnen entstehen keine doppelten Listener
  const ptrs = new Map<number, number>(); // aktive Finger/Zeiger -> x-Position (für Zwei-Finger-Zoom)
  let pinch = 0;
  const move = (e: PointerEvent) => { const t = timeAtX(e.clientX); r = drag === "s" ? setStart(r, t) : setEnd(r, t, dur); draw(); };
  canvas.onpointerdown = (e) => {
    ptrs.set(e.pointerId, e.clientX);
    if (ptrs.size === 2) { drag = null; const [a, b] = [...ptrs.values()]; pinch = Math.abs(a - b); return; }
    const t = timeAtX(e.clientX);
    drag = Math.abs(t - r.start) <= Math.abs(t - r.end) ? "s" : "e"; // nächste Linie greifen
    sel = drag; showSel();
    canvas.setPointerCapture(e.pointerId); move(e);
  };
  canvas.onpointermove = (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, e.clientX);
    if (ptrs.size === 2) { // Zwei-Finger-Zoom um die Mitte zwischen den Fingern
      const [a, b] = [...ptrs.values()], d = Math.abs(a - b);
      if (pinch > 20 && d > 20) setView(zoomView(view, dur, d / pinch, timeAtX((a + b) / 2)));
      pinch = d;
      return;
    }
    if (drag) move(e);
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0; drag = null; };
  canvas.onwheel = (e) => { // Strg/Cmd + Rad oder Trackpad-Pinch: zoomen; waagerechtes Wischen: verschieben
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); setView(zoomView(view, dur, e.deltaY < 0 ? 1.25 : 0.8, timeAtX(e.clientX))); }
    else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); setView(panView(view, dur, (e.deltaX / canvas.clientWidth) * span())); }
  };
  canvas.onkeydown = (e) => { // Tastatur: Pfeile feinabstimmen (Umschalt = grob), + und - zoomen
    const k = e.key;
    if (k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); nudge(k === "ArrowLeft" ? -1 : 1, e.shiftKey ? 10 : 1); }
    else if (k === "+" || k === "=") { e.preventDefault(); setView(zoomView(view, dur, 2)); }
    else if (k === "-") { e.preventDefault(); setView(zoomView(view, dur, 0.5)); }
  };
  scroll.oninput = () => {
    const range = dur - span(), start = (Number(scroll.value) / 1000) * range;
    setView({ start, end: start + span() });
  };
  $("eZoomIn").onclick = () => setView(zoomView(view, dur, 2));
  $("eZoomOut").onclick = () => setView(zoomView(view, dur, 0.5));
  $("eZoomFit").onclick = () => setView(fitView(dur));
  $("eZoomSel").onclick = () => setView(viewAround((r.start + r.end) / 2, dur, (r.end - r.start) * 1.2));
  $("eSelS").onclick = () => focusLine("s");
  $("eSelE").onclick = () => focusLine("e");
  $("eNudgeL").onclick = () => nudge(-1);
  $("eNudgeR").onclick = () => nudge(1);

  const preview = (reg: Region) => o.engine.play(PREVIEW_ID, o.buffer, { volume: o.volume, loop: false, start: reg.start, end: reg.end });
  $("eAll").onclick = () => preview({ start: 0, end: dur });
  $("eSel").onclick = () => preview(r);
  $("eStop").onclick = () => o.engine.stop(PREVIEW_ID);
  $("eReset").onclick = () => { r = { start: 0, end: dur }; draw(); };
  $("eCancel").onclick = () => dlg.close("cancel");
  $("eOk").onclick = () => dlg.close("apply");
  dlg.onclose = () => {
    o.engine.stop(PREVIEW_ID);
    if (dlg.returnValue !== "apply") return; // verwerfen oder Esc: nichts speichern
    const whole = r.start <= 0.001 && r.end >= dur - 0.001;
    o.onApply(whole ? null : r);
  };
  showSel();
  rebuild();
}
