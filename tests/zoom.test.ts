import { describe, expect, it } from "vitest";
import { computePeaks } from "../src/audio/waveform";
import { MIN_SPAN, clampView, fitView, formatTick, niceStep, nudgeRegion, nudgeStep, panView, viewAround, zoomLevel, zoomView } from "../src/model/zoom";

describe("Zoom im Sample-Editor", () => {
  it("der Ausschnitt bleibt in der Datei und hat mindestens 50 ms", () => {
    expect(clampView({ start: -5, end: 3 }, 10)).toEqual({ start: 0, end: 8 });
    expect(clampView({ start: 8, end: 14 }, 10)).toEqual({ start: 4, end: 10 });
    expect(clampView({ start: 3, end: 3.001 }, 10).end - 3).toBeCloseTo(MIN_SPAN, 10);
    expect(clampView({ start: 0, end: 0.02 }, 0.02)).toEqual({ start: 0, end: 0.02 }); // sehr kurze Datei
  });
  it("Hineinzoomen hält den Ankerpunkt an derselben Bildschirmstelle", () => {
    const v = zoomView(fitView(10), 10, 2, 2); // Anker bei 2 s von 0 bis 10 s
    expect(v.end - v.start).toBeCloseTo(5, 10);
    expect((2 - v.start) / (v.end - v.start)).toBeCloseTo(0.2, 10);
    expect(zoomView(fitView(10), 10, 2)).toEqual({ start: 2.5, end: 7.5 }); // ohne Anker: Mitte
  });
  it("Zoom ist nach unten (50 ms) und nach oben (ganze Datei) begrenzt, hinein und heraus führt zurück", () => {
    let v = fitView(10);
    for (let i = 0; i < 20; i++) v = zoomView(v, 10, 2);
    expect(v.end - v.start).toBeCloseTo(MIN_SPAN, 10);
    for (let i = 0; i < 20; i++) v = zoomView(v, 10, 0.5);
    expect(v).toEqual(fitView(10));
    expect(zoomLevel(zoomView(fitView(10), 10, 4), 10)).toBeCloseTo(4, 10);
  });
  it("Verschieben und Zentrieren bleiben in der Datei", () => {
    expect(panView({ start: 2, end: 4 }, 10, 100)).toEqual({ start: 8, end: 10 });
    expect(panView({ start: 2, end: 4 }, 10, -100)).toEqual({ start: 0, end: 2 });
    expect(viewAround(5, 10, 2)).toEqual({ start: 4, end: 6 });
    expect(viewAround(0.2, 10, 2)).toEqual({ start: 0, end: 2 });
    expect(viewAround(9.9, 10, 2)).toEqual({ start: 8, end: 10 });
  });
  it("Feinabstimmung: Schrittweite folgt dem Zoom, Linien bleiben gültig", () => {
    expect(nudgeStep({ start: 0, end: 10 })).toBeCloseTo(0.05, 10);
    expect(nudgeStep({ start: 0, end: 0.05 })).toBe(0.001); // mindestens 1 ms
    const r = { start: 2, end: 4 };
    expect(nudgeRegion(r, "s", 0.1, 10)).toEqual({ start: 2.1, end: 4 });
    expect(nudgeRegion(r, "e", -0.5, 10).end).toBeCloseTo(3.5, 10);
    expect(nudgeRegion(r, "s", 99, 10).start).toBeLessThan(4); // nicht hinter die Endlinie
    expect(nudgeRegion(r, "s", -99, 10).start).toBe(0);
    expect(nudgeRegion(r, "e", 99, 10).end).toBe(10);
  });
  it("Zeitraster: schöne Abstände und lesbare Beschriftung", () => {
    expect(niceStep(10, 800, 90)).toBe(2);
    expect(niceStep(0.05, 800, 90)).toBe(0.01);
    expect(niceStep(100000, 800, 90)).toBe(300);
    expect(formatTick(12, 2)).toBe("12 s");
    expect(formatTick(1.5, 0.5)).toBe("1,5");
    expect(formatTick(0.123, 0.001)).toBe("0,123");
  });
  it("Wellenform für einen Ausschnitt: nur die sichtbaren Samples, ohne Angabe wie vorher", () => {
    const data = new Float32Array([0, 0.1, 0.2, 0.9, 0.3, 0.2, 0.1, 0]);
    const p = computePeaks([data], 2, 3, 5);
    expect(p[0]).toBeCloseTo(0.9, 5);
    expect(p[1]).toBeCloseTo(0.3, 5);
    expect(Array.from(computePeaks([data], 2)).map((v) => Math.round(v * 10))).toEqual([9, 3]);
    expect(Array.from(computePeaks([data], 3, 7, 7))).toEqual([0, 0, 0]); // leerer Ausschnitt
    const l = new Float32Array([0, 0.5, 0, -0.25]), r = new Float32Array([0, 0, -0.75, 0]);
    expect(Array.from(computePeaks([l, r], 2))).toEqual([0.5, 0.75]); // altes Verhalten (Test aus M3)
  });
});
