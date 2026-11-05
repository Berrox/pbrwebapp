// Zoom und Verschieben im Sample-Editor sowie Feinabstimmung der Schnittlinien. Reine Logik, ohne Browser.
import { setEnd, setStart, type Region } from "./region";

/** Sichtbarer Ausschnitt in Sekunden. */
export interface View { start: number; end: number }
export const MIN_SPAN = 0.05; // kleinster sichtbarer Ausschnitt: 50 ms

export function clampView(v: View, dur: number): View {
  const span = Math.min(dur, Math.max(Math.min(MIN_SPAN, dur), v.end - v.start));
  const start = Math.max(0, Math.min(v.start, dur - span));
  return { start, end: start + span };
}
export const fitView = (dur: number): View => ({ start: 0, end: dur });
/** Zoom um den Faktor (>1 hinein, <1 heraus); der Punkt `anchor` bleibt an derselben Stelle auf dem Bildschirm. */
export function zoomView(v: View, dur: number, factor: number, anchor?: number): View {
  const span = v.end - v.start, a = anchor ?? v.start + span / 2;
  const next = Math.min(dur, Math.max(Math.min(MIN_SPAN, dur), span / factor));
  const rel = span > 0 ? (a - v.start) / span : 0.5;
  const start = a - rel * next;
  return clampView({ start, end: start + next }, dur);
}
export const panView = (v: View, dur: number, deltaSec: number): View => clampView({ start: v.start + deltaSec, end: v.end + deltaSec }, dur);
/** Ausschnitt mit der Breite `span`, zentriert auf `t` (am Rand verschoben). */
export const viewAround = (t: number, dur: number, span: number): View => clampView({ start: t - span / 2, end: t + span / 2 }, dur);
export const zoomLevel = (v: View, dur: number): number => (v.end > v.start ? dur / (v.end - v.start) : 1);

/** Schrittweite der Feinabstimmung: 0,5 % des sichtbaren Ausschnitts, mindestens 1 ms. */
export const nudgeStep = (v: View): number => Math.max(0.001, (v.end - v.start) / 200);
/** Verschiebt die Start- (s) oder Endlinie (e) um delta Sekunden; Grenzen und Reihenfolge bleiben gültig. */
export function nudgeRegion(r: Region, which: "s" | "e", delta: number, dur: number): Region {
  return which === "s" ? setStart(r, r.start + delta) : setEnd(r, r.end + delta, dur);
}

const STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300];
/** Abstand der Zeitmarken (Sekunden): die nächste "schöne" Zahl, bei der die Marken mindestens minPx auseinander liegen. */
export function niceStep(span: number, widthPx: number, minPx: number): number {
  const raw = (span / Math.max(1, widthPx)) * minPx;
  return STEPS.find((s) => s >= raw) ?? STEPS[STEPS.length - 1];
}
export function formatTick(t: number, step: number): string {
  const d = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return t.toFixed(d).replace(".", ",") + (step >= 1 ? " s" : "");
}
