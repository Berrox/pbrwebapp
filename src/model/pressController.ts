// Verbindet Druck und Loslassen (Antippen, Tasten, MIDI) mit den Auslöse-Modi. Ohne Browser, daher testbar.
import type { PadConfig } from "../storage/db";
import { HeldTracker, onPress, onRelease, type TriggerAction } from "./trigger";

export interface PressDeps {
  isPlaying(id: string): boolean;
  /** Lädt den Sound und startet das Pad. true = es läuft jetzt. */
  start(p: PadConfig): Promise<boolean>;
  stop(id: string, fast: boolean): void;
}

export class PressController {
  private held = new HeldTracker();
  private starting = new Set<string>(); // Sound wird noch geladen
  private late = new Map<string, TriggerAction>(); // Loslassen, bevor das Pad gestartet war: wird nach dem Start nachgeholt
  private deps: PressDeps;
  private find: (id: string) => PadConfig | undefined;

  constructor(deps: PressDeps, find: (id: string) => PadConfig | undefined) {
    this.deps = deps;
    this.find = find;
  }

  /** Druck auf ein belegtes Pad im Live-Modus. source z. B. "touch:3", "key:KeyQ", "midi:60". */
  async press(p: PadConfig, source: string): Promise<void> {
    this.held.press(p.id, source);
    if (this.starting.has(p.id)) return; // lädt schon: weitere Drücke ignorieren
    const act = onPress(p.triggerMode, this.deps.isPlaying(p.id));
    if (act === "ignore") return;
    if (act === "stop") { this.deps.stop(p.id, false); return; }
    this.starting.add(p.id);
    try {
      const started = await this.deps.start(p);
      const late = this.late.get(p.id);
      this.late.delete(p.id);
      if (started && late) this.deps.stop(p.id, late === "stopFast"); // schon losgelassen, bevor der Ton lief
    } finally { this.starting.delete(p.id); }
  }
  release(p: PadConfig, source: string): void { if (this.held.release(p.id, source)) this.finish(p); }
  releaseSource(source: string): void {
    for (const id of this.held.releaseSource(source)) { const p = this.find(id); if (p) this.finish(p); }
  }
  /** Fenster verliert den Fokus, Moduswechsel: alles loslassen (Gate und Hold enden, nichts bleibt hängen). */
  releaseAll(): void {
    for (const id of this.held.clear()) { const p = this.find(id); if (p) this.finish(p); }
  }
  /** STOP ALL: alles vergessen, es läuft ohnehin nichts mehr. */
  forget(): void { this.held.clear(); this.late.clear(); }

  private finish(p: PadConfig): void {
    const act = onRelease(p.triggerMode);
    if (act === "ignore") return;
    if (this.starting.has(p.id)) { this.late.set(p.id, act); return; }
    if (this.deps.isPlaying(p.id)) this.deps.stop(p.id, act === "stopFast");
  }
}
