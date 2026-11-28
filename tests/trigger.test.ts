import { describe, expect, it } from "vitest";
import { HeldTracker, TRIGGER_MODES, effectiveLoop, isTriggerMode, onPress, onRelease } from "../src/model/trigger";

describe("Auslöse-Modi", () => {
  it("ohne Angabe gilt Toggle (so verhalten sich bisherige Pads)", () => {
    expect(onPress(undefined, false)).toBe("start");
    expect(onPress(undefined, true)).toBe("stop");
    expect(onRelease(undefined)).toBe("ignore");
  });
  it("Toggle: erster Druck startet, zweiter stoppt, Loslassen ändert nichts", () => {
    expect(onPress("toggle", false)).toBe("start");
    expect(onPress("toggle", true)).toBe("stop");
    expect(onRelease("toggle")).toBe("ignore");
  });
  it("Trigger: jeder Druck startet neu, Loslassen ändert nichts (läuft bis zum Ende)", () => {
    expect(onPress("trigger", false)).toBe("start");
    expect(onPress("trigger", true)).toBe("start");
    expect(onRelease("trigger")).toBe("ignore");
  });
  it("Gate: Druck startet, Loslassen stoppt sofort", () => {
    expect(onPress("gate", false)).toBe("start");
    expect(onPress("gate", true)).toBe("start");
    expect(onRelease("gate")).toBe("stopFast");
  });
  it("Hold: Druck startet, Loslassen stoppt mit der Ausblendzeit des Pads", () => {
    expect(onPress("hold", false)).toBe("start");
    expect(onRelease("hold")).toBe("stop");
  });
  it("One Shot: läuft komplett, erneuter Druck unterbricht nicht, Loop wird ignoriert", () => {
    expect(onPress("oneshot", false)).toBe("start");
    expect(onPress("oneshot", true)).toBe("ignore");
    expect(onRelease("oneshot")).toBe("ignore");
    expect(effectiveLoop("oneshot", true)).toBe(false);
    expect(effectiveLoop("toggle", true)).toBe(true);
    expect(effectiveLoop(undefined, false)).toBe(false);
  });
  it("Gate und Hold unterscheiden sich nur beim Loslassen, alle fünf Modi sind erkennbar", () => {
    expect(onRelease("gate")).not.toBe(onRelease("hold"));
    expect(TRIGGER_MODES).toHaveLength(5);
    for (const m of TRIGGER_MODES) expect(isTriggerMode(m)).toBe(true);
    expect(isTriggerMode("kaputt")).toBe(false);
    expect(isTriggerMode(undefined)).toBe(false);
  });
});

describe("Gehaltene Pads", () => {
  it("die letzte Quelle beendet das Halten, früher Loslassen nicht", () => {
    const t = new HeldTracker();
    t.press("a", "touch:1"); t.press("a", "key");
    expect(t.release("a", "touch:1")).toBe(false);
    expect(t.isHeld("a")).toBe(true);
    expect(t.release("a", "key")).toBe(true);
    expect(t.isHeld("a")).toBe(false);
  });
  it("doppeltes oder unbekanntes Loslassen löst nichts aus, Pads sind unabhängig", () => {
    const t = new HeldTracker();
    t.press("a", "midi"); t.press("b", "midi");
    expect(t.release("a", "midi")).toBe(true);
    expect(t.release("a", "midi")).toBe(false);
    expect(t.release("zzz", "midi")).toBe(false);
    expect(t.isHeld("b")).toBe(true);
  });
  it("eine Quelle bei allen Pads loslassen (Taste hoch, Note aus)", () => {
    const t = new HeldTracker();
    t.press("a", "key:KeyQ"); t.press("b", "key:KeyQ"); t.press("b", "touch:1");
    expect(t.releaseSource("key:KeyQ")).toEqual(["a"]); // b wird noch vom Finger gehalten
    expect(t.isHeld("b")).toBe(true);
    expect(t.releaseSource("key:KeyQ")).toEqual([]);
  });
  it("clear gibt alle gehaltenen Pads frei (Fenster verliert den Fokus, STOP ALL)", () => {
    const t = new HeldTracker();
    t.press("a", "key"); t.press("b", "touch:2"); t.press("b", "midi");
    expect(t.clear().sort()).toEqual(["a", "b"]);
    expect(t.isHeld("a")).toBe(false);
    expect(t.clear()).toEqual([]);
  });
});
