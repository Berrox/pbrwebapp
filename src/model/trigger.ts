// Auslöse-Modi eines Pads (Trigger, Toggle, Gate, One Shot, Hold). Reine Logik, ohne Browser.
// Gilt für Antippen, Tasten und MIDI: "Druck" = Antippen/Taste runter/Note an, "Loslassen" = Finger weg/Taste hoch/Note aus.

export type TriggerMode = "toggle" | "trigger" | "gate" | "oneshot" | "hold";
export const TRIGGER_MODES: TriggerMode[] = ["toggle", "trigger", "gate", "oneshot", "hold"];
export const DEFAULT_TRIGGER: TriggerMode = "toggle"; // so verhalten sich alle bisherigen Pads
export const isTriggerMode = (v: unknown): v is TriggerMode => typeof v === "string" && (TRIGGER_MODES as string[]).includes(v);

export const TRIGGER_LABEL: Record<TriggerMode, string> = {
  toggle: "Toggle", trigger: "Trigger", gate: "Gate", oneshot: "One Shot", hold: "Hold",
};
export const TRIGGER_HELP: Record<TriggerMode, string> = {
  toggle: "Erster Druck startet, zweiter Druck stoppt. Ideal für Loops und Dauerklänge.",
  trigger: "Jeder Druck startet das Sample neu. Es läuft bis zum Ende durch, auch wenn du loslässt.",
  gate: "Spielt nur, solange du drückst. Beim Loslassen stoppt es sofort.",
  oneshot: "Spielt einmal komplett ab. Erneutes Drücken unterbricht es nicht. Loop wird bei diesem Modus ignoriert.",
  hold: "Läuft, solange du hältst. Beim Loslassen wird es mit der Ausblendzeit des Pads ausgeblendet.",
};

/** Was mit dem Pad passieren soll. stopFast = sofort (kurz ausgeblendet), stop = mit der Ausblendzeit des Pads. */
export type TriggerAction = "start" | "stop" | "stopFast" | "ignore";

/** Reaktion auf einen Druck. `playing` = das Pad läuft gerade. */
export function onPress(mode: TriggerMode | undefined, playing: boolean): TriggerAction {
  switch (mode ?? DEFAULT_TRIGGER) {
    case "toggle": return playing ? "stop" : "start";
    case "oneshot": return playing ? "ignore" : "start";
    default: return "start"; // trigger, gate, hold: jeder Druck startet (neu)
  }
}
/** Reaktion auf das Loslassen (nur wenn dies die letzte gehaltene Quelle war, siehe HeldTracker). */
export function onRelease(mode: TriggerMode | undefined): TriggerAction {
  switch (mode ?? DEFAULT_TRIGGER) {
    case "gate": return "stopFast";
    case "hold": return "stop";
    default: return "ignore"; // toggle, trigger, oneshot: Loslassen ändert nichts
  }
}
/** One Shot spielt immer genau einmal, auch wenn "Loop" am Pad eingeschaltet ist. */
export const effectiveLoop = (mode: TriggerMode | undefined, loop: boolean): boolean => (mode === "oneshot" ? false : loop);

/**
 * Merkt sich, welche Quellen (Finger, Taste, MIDI-Note) ein Pad gerade halten.
 * Gate und Hold enden erst, wenn die letzte Quelle losgelassen hat.
 */
export class HeldTracker {
  private held = new Map<string, Set<string>>();
  press(padId: string, source: string): void {
    let s = this.held.get(padId);
    if (!s) { s = new Set(); this.held.set(padId, s); }
    s.add(source);
  }
  /** true = die letzte Quelle wurde losgelassen. Unbekannte Quellen (z. B. doppeltes Loslassen) ergeben false. */
  release(padId: string, source: string): boolean {
    const s = this.held.get(padId);
    if (!s || !s.delete(source)) return false;
    if (s.size > 0) return false;
    this.held.delete(padId);
    return true;
  }
  /** Lässt eine Quelle (z. B. "key:KeyQ") bei allen Pads los. Liefert die Pads, die dadurch frei wurden. */
  releaseSource(source: string): string[] {
    const freed: string[] = [];
    for (const [id, s] of this.held) if (s.delete(source) && s.size === 0) freed.push(id);
    for (const id of freed) this.held.delete(id);
    return freed;
  }
  isHeld(padId: string): boolean { return this.held.has(padId); }
  /** Alle gehaltenen Pads freigeben (Fenster verliert den Fokus, STOP ALL). Liefert deren IDs. */
  clear(): string[] { const ids = [...this.held.keys()]; this.held.clear(); return ids; }
}
