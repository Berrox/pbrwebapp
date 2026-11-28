import { describe, expect, it } from "vitest";
import { PressController } from "../src/model/pressController";
import { defaultPad } from "../src/model/banks";
import type { PadConfig } from "../src/storage/db";

function setup() {
  const pads = new Map<string, PadConfig>(), playing = new Set<string>(), log: string[] = [];
  let slow = false, open: (() => void) | null = null;
  const c = new PressController({
    isPlaying: (id) => playing.has(id),
    start: async (p) => {
      log.push("start " + p.id);
      if (slow) await new Promise<void>((r) => { open = r; }); // Sound wird noch geladen
      playing.add(p.id);
      return true;
    },
    stop: (id, fast) => { log.push(`stop ${id}${fast ? " fast" : ""}`); playing.delete(id); },
  }, (id) => pads.get(id));
  const pad = (id: string, mode?: PadConfig["triggerMode"]) => { const p = { ...defaultPad(id), soundId: "s", triggerMode: mode }; pads.set(id, p); return p; };
  return { c, pad, log, playing, setSlow: (v: boolean) => { slow = v; }, finishLoading: () => open?.() };
}

describe("Auslöse-Modi im Zusammenspiel von Druck und Loslassen", () => {
  it("Toggle: Start, zweiter Druck stoppt, Loslassen ändert nichts", async () => {
    const t = setup(), p = t.pad("a");
    await t.c.press(p, "touch:1"); t.c.release(p, "touch:1");
    await t.c.press(p, "touch:1"); t.c.release(p, "touch:1");
    expect(t.log).toEqual(["start a", "stop a"]);
  });
  it("Trigger: jeder Druck startet neu, Loslassen stoppt nicht", async () => {
    const t = setup(), p = t.pad("a", "trigger");
    await t.c.press(p, "key:KeyQ"); t.c.releaseSource("key:KeyQ");
    await t.c.press(p, "key:KeyQ"); t.c.releaseSource("key:KeyQ");
    expect(t.log).toEqual(["start a", "start a"]);
    expect(t.playing.has("a")).toBe(true);
  });
  it("Gate: Loslassen stoppt sofort", async () => {
    const t = setup(), p = t.pad("a", "gate");
    await t.c.press(p, "touch:1");
    expect(t.playing.has("a")).toBe(true);
    t.c.release(p, "touch:1");
    expect(t.log).toEqual(["start a", "stop a fast"]);
  });
  it("Hold: Loslassen stoppt mit der Ausblendzeit des Pads (nicht sofort)", async () => {
    const t = setup(), p = t.pad("a", "hold");
    await t.c.press(p, "midi:60");
    t.c.releaseSource("midi:60");
    expect(t.log).toEqual(["start a", "stop a"]);
  });
  it("One Shot: erneuter Druck während des Spielens wird ignoriert", async () => {
    const t = setup(), p = t.pad("a", "oneshot");
    await t.c.press(p, "touch:1"); t.c.release(p, "touch:1");
    await t.c.press(p, "touch:2"); t.c.release(p, "touch:2");
    expect(t.log).toEqual(["start a"]);
  });
  it("Loslassen, bevor der Ton geladen ist: wird nach dem Start nachgeholt (nichts bleibt hängen)", async () => {
    const t = setup(), p = t.pad("a", "gate");
    t.setSlow(true);
    const pr = t.c.press(p, "touch:1");
    t.c.release(p, "touch:1"); // Finger war schon weg
    expect(t.log).toEqual(["start a"]); // noch nicht gestoppt, es läuft ja noch nichts
    t.finishLoading();
    await pr;
    expect(t.log).toEqual(["start a", "stop a fast"]);
    expect(t.playing.has("a")).toBe(false);
  });
  it("zweiter Druck während des Ladens startet nicht doppelt", async () => {
    const t = setup(), p = t.pad("a", "trigger");
    t.setSlow(true);
    const pr = t.c.press(p, "touch:1");
    await t.c.press(p, "key:KeyQ");
    t.finishLoading();
    await pr;
    expect(t.log).toEqual(["start a"]);
  });
  it("Finger und Taste halten ein Gate-Pad: es endet erst, wenn beide losgelassen haben", async () => {
    const t = setup(), p = t.pad("a", "gate");
    await t.c.press(p, "touch:1");
    await t.c.press(p, "key:KeyQ");
    t.c.release(p, "touch:1");
    expect(t.log.filter((l) => l.startsWith("stop"))).toEqual([]);
    t.c.releaseSource("key:KeyQ");
    expect(t.log.filter((l) => l.startsWith("stop"))).toEqual(["stop a fast"]);
  });
  it("Fokusverlust lässt alle gehaltenen Pads los, nur Gate und Hold enden", async () => {
    const t = setup(), g = t.pad("g", "gate"), h = t.pad("h", "hold"), tg = t.pad("t", "toggle");
    await t.c.press(g, "touch:1"); await t.c.press(h, "touch:2"); await t.c.press(tg, "touch:3");
    t.c.releaseAll();
    expect(t.playing.has("g")).toBe(false);
    expect(t.playing.has("h")).toBe(false);
    expect(t.playing.has("t")).toBe(true);
    t.c.releaseAll();
    expect(t.log.filter((l) => l.startsWith("stop"))).toHaveLength(2); // zweites Mal passiert nichts
  });
  it("STOP ALL: danach löst spätes Loslassen nichts mehr aus", async () => {
    const t = setup(), p = t.pad("a", "gate");
    await t.c.press(p, "touch:1");
    t.playing.clear(); t.c.forget(); // STOP ALL hat alles beendet
    t.c.release(p, "touch:1");
    expect(t.log).toEqual(["start a"]);
  });
  it("Loslassen eines Pads, das schon von anderswo gestoppt wurde, stoppt nichts", async () => {
    const t = setup(), p = t.pad("a", "gate");
    await t.c.press(p, "touch:1");
    t.playing.delete("a"); // z. B. von einer Stop-Regel beendet
    t.c.release(p, "touch:1");
    expect(t.log).toEqual(["start a"]);
  });
});
