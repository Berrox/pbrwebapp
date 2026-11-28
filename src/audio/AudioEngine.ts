// Audio-Engine: kennt keine Oberfläche. Meldet nur Änderungen über onChange.
import { EQ_FREQS, isFlat, type Fx, type ReverbSize } from "../model/fx";
import { clampRegion } from "../model/region";
import { generateIR } from "./reverbIR";
import { createFxChain, generateCrackle, generateNoise, type FxChain } from "./effectsChain";
import { KINDS, activeKinds, defaultProfile, hasActiveEffects, type EffectProfile } from "../model/effects";

/** start/end in Sekunden (nicht destruktiv). fadeIn/fadeOut in Sekunden. Fehlen start und end, läuft das ganze Sample. */
export interface PlayOptions {
  volume: number; loop: boolean; start?: number; end?: number; stopIds?: string[];
  fadeIn?: number; fadeOut?: number;
  fx?: Fx; // EQ und Hall; fehlt oder alles aus = keine zusätzlichen Audio-Knoten
  forceChain?: boolean; // Effektkette auch bei "alles aus" aufbauen (Probehören: spätere Änderungen ohne Umbau)
  fxProfile?: EffectProfile; // Soundeffekte & Filter (Tape, Radio); fehlt oder alles aus = keine zusätzlichen Knoten
  forceFx?: boolean; // Effektkette auch bei "alles aus" aufbauen (Probehören, A/B-Vergleich)
}
interface Voice {
  src: AudioBufferSourceNode; gain: GainNode;
  fadeOutSec: number;  // Ausblendzeit beim Stoppen
  autoFadeSec: number; // Ausblendzeit am natürlichen Ende (nur One-Shot), bereits begrenzt
  t0: number; len: number; loop: boolean; endAt?: number;
  chain?: Chain;
  fx?: FxChain; // Soundeffekte & Filter dieser Wiedergabe
}
/** Effektkette eines Pads: Gain -> Tiefen -> Mitten -> Höhen -> Dry -> Master, plus Send -> Hall-Bus. */
interface Chain { low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode; dry: GainNode; send: GainNode; size: ReverbSize; connected: boolean }

const FADE_SECONDS = 0.03; // kurzes Ausblenden gegen Klickgeräusche
const MAX_FADE = 30;
const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const clampFade = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) ? Math.min(MAX_FADE, Math.max(0, v)) : 0);

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private masterVol = 1;
  private voices = new Map<string, Voice>(); // genau eine aktive Wiedergabe pro Pad
  private fading = new Set<Voice>();         // gestoppte Pads, die noch ausblenden (STOP ALL erfasst sie)
  private buses = new Map<ReverbSize, { conv: ConvolverNode; out: GainNode }>(); // gemeinsamer Hall je Größe
  private noiseBuf: AudioBuffer | null = null;
  private crackleBuf: AudioBuffer | null = null;
  private tails = new Set<FxChain>(); // Ketten beendeter Wiedergaben, deren Echo noch ausklingt
  private listeners = new Set<() => void>();

  private getCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain(); // Master-Lautstärke: alle Pads laufen darüber
      this.master.gain.value = this.masterVol;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }
  /** Aus einer Benutzeraktion aufrufen. Wartet bewusst nicht: auf iOS kann resume() lange hängen. */
  unlock(): void {
    const c = this.getCtx();
    if (c.state !== "running") void c.resume().catch(() => { /* wird beim nächsten Tippen erneut versucht */ });
  }
  /** Bei jeder Berührung/Taste aufrufen: iOS erlaubt das Fortsetzen nach Standby oft erst bei touchend/click. */
  gestureResume(): void {
    if (this.ctx && this.ctx.state !== "running") void this.ctx.resume().catch(() => { /* egal */ });
  }
  get running(): boolean { return this.ctx?.state === "running"; }
  decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return this.getCtx().decodeAudioData(data);
  }
  onChange(fn: () => void): void { this.listeners.add(fn); }
  private emit(): void { this.listeners.forEach((fn) => fn()); }

  isPlaying(padId: string): boolean { return this.voices.has(padId); }
  playingIds(): string[] { return [...this.voices.keys()]; }

  get masterVolume(): number { return this.masterVol; }
  /** Master-Lautstärke 0 bis 1, wirkt sofort auf alles, auch auf ausblendende Sounds. */
  setMasterVolume(v: number): void {
    this.masterVol = clamp01(v);
    if (this.master && this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.masterVol, t, 0.01);
    }
  }

  /** Fortschritt eines laufenden Pads in Sekunden (total ist bei Loops unbekannt/unendlich). */
  progress(padId: string): { elapsed: number; total: number; loop: boolean } | null {
    const v = this.voices.get(padId);
    if (!v || !this.ctx) return null;
    return { elapsed: Math.max(0, this.ctx.currentTime - v.t0), total: v.len, loop: v.loop };
  }

  play(padId: string, buffer: AudioBuffer, o: PlayOptions): void {
    const ctx = this.getCtx();
    if (ctx.state !== "running") void ctx.resume().catch(() => { /* egal */ });
    for (const id of o.stopIds ?? []) if (id !== padId) this.stop(id); // Stop-Regeln des Pads, einmal pro Start
    this.killNow(padId); // nie doppelt: alte Wiedergabe sofort beenden
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = o.loop;
    src.connect(gain);

    const region = o.start !== undefined || o.end !== undefined ? clampRegion(o.start, o.end, buffer.duration) : null;
    const len = region ? region.end - region.start : buffer.duration;
    const known = !o.loop && Number.isFinite(len);
    const t0 = ctx.currentTime;
    const vol = clamp01(o.volume);
    let fadeIn = clampFade(o.fadeIn);
    const fadeOut = clampFade(o.fadeOut);
    const autoOut = known ? Math.min(fadeOut, len / 2) : 0; // One-Shot: Ein- und Ausblenden überlappen nie
    if (known) fadeIn = Math.min(fadeIn, len / 2);
    const g = gain.gain;
    if (fadeIn > 0) { g.setValueAtTime(0, t0); g.linearRampToValueAtTime(vol, t0 + fadeIn); } else g.value = vol;
    const endAt = known ? t0 + len : undefined;
    if (endAt !== undefined && autoOut > 0) {
      g.setValueAtTime(vol, Math.max(t0 + fadeIn, endAt - autoOut));
      g.linearRampToValueAtTime(0, endAt);
    }

    const voice: Voice = { src, gain, fadeOutSec: fadeOut, autoFadeSec: autoOut, t0, len: Number.isFinite(len) ? len : NaN, loop: o.loop, endAt };
    this.voices.set(padId, voice);
    if (o.fxProfile && (o.forceFx || hasActiveEffects(o.fxProfile))) voice.fx = createFxChain(ctx, o.fxProfile, gain, this.fxRes(), o.forceFx ? KINDS : activeKinds(o.fxProfile));
    if (o.fx && (o.forceChain || !isFlat(o.fx))) this.buildChain(voice, o.fx);
    else if (voice.fx) this.route(voice);
    else gain.connect(this.master!); // ohne Effekte direkt zum Master, wie bisher
    src.onended = () => {
      src.disconnect(); gain.disconnect();
      if (voice.chain) for (const n of [voice.chain.low, voice.chain.mid, voice.chain.high, voice.chain.dry, voice.chain.send]) n.disconnect();
      this.endFx(voice.fx); // Rauschen, Knistern und Schwankungen dieser Wiedergabe beenden
      this.fading.delete(voice);
      if (this.voices.get(padId) === voice) { this.voices.delete(padId); this.emit(); }
    };
    if (region) {
      if (o.loop) { src.loopStart = region.start; src.loopEnd = region.end; src.start(0, region.start); }
      else src.start(0, region.start, region.end - region.start);
    } else src.start();
    this.emit();
  }

  /** Stoppt ein Pad (mit seiner Ausblendzeit, mindestens kurz). Der Status wird sofort zurückgesetzt. */
  /** fast = sofort (kurz ausgeblendet, z. B. Gate), sonst mit der Ausblendzeit des Pads. */
  stop(padId: string, fast = false): void {
    const v = this.voices.get(padId);
    if (!v || !this.ctx) return;
    this.voices.delete(padId);
    this.fadeOut(v, fast ? FADE_SECONDS : Math.max(FADE_SECONDS, v.fadeOutSec));
    this.emit();
  }

  /** Ändert die Lautstärke eines laufenden Pads sofort und weich (ohne Knacken). Andere Pads bleiben unberührt. */
  setVolume(padId: string, volume: number): void {
    const v = this.voices.get(padId);
    if (!v || !this.ctx) return;
    const t = this.ctx.currentTime;
    const vol = clamp01(volume);
    const g = v.gain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(vol, t, 0.01);
    if (v.endAt !== undefined && v.autoFadeSec > 0) { // Ausblenden am Ende mit neuer Lautstärke neu planen
      const s = Math.max(t + 0.05, v.endAt - v.autoFadeSec);
      if (s < v.endAt) { g.setValueAtTime(vol, s); g.linearRampToValueAtTime(0, v.endAt); }
    }
  }

  /** Verbindet Pad-Lautstärke -> [Soundeffekte] -> [EQ/Hall] -> Master neu. */
  private route(v: Voice): void {
    v.gain.disconnect();
    v.fx?.output.disconnect();
    const target: AudioNode = v.chain ? v.chain.low : this.master!;
    if (v.fx) { v.gain.connect(v.fx.input); v.fx.output.connect(target); } else v.gain.connect(target);
  }
  /** Gemeinsame Rausch- und Knistermuster für alle Wiedergaben (werden nur einmal erzeugt). */
  private fxRes(): { noise: AudioBuffer; crackle: AudioBuffer } {
    const ctx = this.ctx!;
    const make = (data: Float32Array) => { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data.slice(), 0); return b; };
    if (!this.noiseBuf) this.noiseBuf = make(generateNoise(ctx.sampleRate));
    if (!this.crackleBuf) this.crackleBuf = make(generateCrackle(ctx.sampleRate));
    return { noise: this.noiseBuf, crackle: this.crackleBuf };
  }
  /** Ende einer Wiedergabe: Quellen sofort beenden, ein Echo-Nachhall klingt noch kurz aus (STOP ALL beendet ihn sofort). */
  private endFx(fx: FxChain | undefined): void {
    if (!fx) return;
    fx.release();
    const t = fx.tail();
    if (t <= 0) { fx.dispose(); return; }
    this.tails.add(fx);
    setTimeout(() => { fx.dispose(); this.tails.delete(fx); }, t * 1000);
  }
  /**
   * Soundeffekte eines laufenden Pads ändern (weich, ohne Neustart). null = Original (Effekte neutral).
   * Hat das Pad noch keine Effektkette, wird sie bei Bedarf eingebaut.
   */
  setProfile(padId: string, profile: EffectProfile | null): void {
    const v = this.voices.get(padId);
    if (!v || !this.ctx) return;
    const p = profile ?? defaultProfile();
    if (v.fx) {
      const need = activeKinds(p);
      if (need.every((k) => v.fx!.modules.has(k))) { v.fx.update(p); return; }
      // Ein noch nicht gebauter Effekt wird eingeschaltet: Kette einmal neu aufbauen (bisherige Effekte bleiben erhalten)
      const old = v.fx, kinds = KINDS.filter((k) => old.modules.has(k) || need.includes(k));
      v.fx = createFxChain(this.ctx, p, v.gain, this.fxRes(), kinds);
      this.route(v);
      old.dispose();
      return;
    }
    if (profile && hasActiveEffects(profile)) { v.fx = createFxChain(this.ctx, profile, v.gain, this.fxRes(), activeKinds(profile)); this.route(v); }
  }

  /** EQ und Hall eines laufenden Pads ändern (weich). Hat es noch keine Effektkette, wird sie bei Bedarf eingebaut. */
  setEffects(padId: string, fx: Fx): void {
    const v = this.voices.get(padId);
    if (!v || !this.ctx) return;
    if (v.chain) this.applyFx(v, fx);
    else if (!isFlat(fx)) this.buildChain(v, fx);
  }
  private buildChain(v: Voice, fx: Fx): void {
    const ctx = this.ctx!;
    const filter = (type: BiquadFilterType, freq: number, db: number, q: number) => {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = db;
      return f;
    };
    const low = filter("lowshelf", EQ_FREQS.low, fx.low, 0.7);
    const mid = filter("peaking", EQ_FREQS.mid, fx.mid, 0.8);
    const high = filter("highshelf", EQ_FREQS.high, fx.high, 0.7);
    const dry = ctx.createGain(), send = ctx.createGain();
    send.gain.value = fx.reverb;
    low.connect(mid); mid.connect(high); high.connect(dry); dry.connect(this.master!);
    high.connect(send);
    const chain: Chain = { low, mid, high, dry, send, size: fx.size, connected: false };
    if (fx.reverb > 0) { send.connect(this.bus(fx.size).conv); chain.connected = true; } // Hall-Bus nur bei Bedarf
    v.chain = chain;
    this.route(v);
  }
  private applyFx(v: Voice, fx: Fx): void {
    const c = v.chain!, t = this.ctx!.currentTime;
    const set = (p: AudioParam, val: number) => { p.cancelScheduledValues(t); p.setTargetAtTime(val, t, 0.02); };
    set(c.low.gain, fx.low); set(c.mid.gain, fx.mid); set(c.high.gain, fx.high); set(c.send.gain, fx.reverb);
    if (fx.reverb <= 0 && c.connected) { c.send.disconnect(); c.connected = false; }
    else if (fx.reverb > 0 && (!c.connected || fx.size !== c.size)) {
      if (c.connected) c.send.disconnect();
      c.send.connect(this.bus(fx.size).conv);
      c.connected = true;
    }
    c.size = fx.size;
  }
  /** Gemeinsamer Hall-Raum je Größe, wird beim ersten Bedarf erzeugt. */
  private bus(size: ReverbSize): { conv: ConvolverNode; out: GainNode } {
    let b = this.buses.get(size);
    if (!b) {
      const ctx = this.ctx!;
      const ir = generateIR(ctx.sampleRate, size);
      const buf = ctx.createBuffer(2, ir.left.length, ctx.sampleRate);
      buf.copyToChannel(ir.left.slice(), 0);
      buf.copyToChannel(ir.right.slice(), 1);
      const conv = ctx.createConvolver();
      conv.buffer = buf;
      const out = ctx.createGain();
      conv.connect(out); out.connect(this.master!);
      b = { conv, out };
      this.buses.set(size, b);
    }
    return b;
  }

  /** STOP ALL: global, sofort (kurz ausgeblendet), erfasst auch Pads, die gerade ausblenden. */
  stopAll(): void {
    if (!this.ctx) return;
    const all = [...this.voices.values(), ...this.fading];
    this.voices.clear();
    all.forEach((v) => this.fadeOut(v, FADE_SECONDS));
    const t = this.ctx.currentTime;
    for (const b of this.buses.values()) { // Hallfahne sofort abschalten: Bus ausblenden und beim nächsten Start neu aufbauen
      b.out.gain.cancelScheduledValues(t);
      b.out.gain.setValueAtTime(b.out.gain.value, t);
      b.out.gain.linearRampToValueAtTime(0, t + FADE_SECONDS);
      setTimeout(() => { try { b.conv.disconnect(); b.out.disconnect(); } catch { /* egal */ } }, 250);
    }
    this.buses.clear();
    for (const f of this.tails) f.dispose(); // auch ausklingendes Echo sofort beenden
    this.tails.clear();
    this.emit();
  }

  private fadeOut(v: Voice, seconds: number): void {
    const t = this.ctx!.currentTime;
    const g = v.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + seconds);
    v.src.loop = false;
    this.fading.add(v);
    try { v.src.stop(t + seconds + 0.005); } catch { /* schon beendet */ }
  }
  private killNow(padId: string): void {
    const v = this.voices.get(padId);
    if (!v) return;
    this.voices.delete(padId);
    try { v.src.stop(); } catch { /* schon beendet */ }
  }
}
