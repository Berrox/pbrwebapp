/**
 * Größter Betrag je Spalte (über alle Kanäle) für die Wellenform-Anzeige. Werte 0 bis 1.
 * Optional nur für einen Ausschnitt (from bis to, in Samples), das braucht der Zoom im Sample-Editor.
 */
export function computePeaks(channels: Float32Array[], buckets: number, from = 0, to?: number): Float32Array {
  const peaks = new Float32Array(buckets);
  const len = channels[0]?.length ?? 0;
  const end = Math.min(len, to ?? len), start = Math.max(0, Math.min(from, end));
  const total = end - start;
  if (total <= 0) return peaks;
  const per = total / buckets;
  for (let b = 0; b < buckets; b++) {
    const a = start + Math.floor(b * per);
    const z = Math.max(a + 1, start + Math.floor((b + 1) * per));
    let m = 0;
    for (const ch of channels) for (let i = a; i < z && i < end; i++) { const v = Math.abs(ch[i]); if (v > m) m = v; }
    peaks[b] = Math.min(1, m);
  }
  return peaks;
}
