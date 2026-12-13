import { Music } from './music';

export type Material = 'wood' | 'porcelain' | 'brass' | 'linen' | 'iron' | 'bone' | 'leather';

/**
 * All sound is synthesised at runtime with Web Audio — no samples to load.
 * The palette is a 19th-century studio: shutter clicks, magnesium flash,
 * clockwork, the hum of arc lamps. Voice lines are optional audio files.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private room!: ConvolverNode;
  private roomSend!: GainNode;
  private ambience: GainNode | null = null;
  private noiseBuf!: AudioBuffer;
  private voice: HTMLAudioElement | null = null;
  private voices = new Set<string>();
  private voiceIn: AudioNode | null = null;
  muted = false;
  /** Speak the Examiner's lines (captions are always shown). */
  voiceOn = true;
  private volume = 0.8;
  private musicVol = 0.6;
  private track: 'menu' | 'fight' | 'off' = 'off';
  private score: Music | null = null;

  /** Must be called from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);

    // A small, hard-walled room.
    const len = Math.floor(ctx.sampleRate * 1.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.room = ctx.createConvolver();
    this.room.buffer = ir;
    this.roomSend = ctx.createGain();
    this.roomSend.gain.value = 0.22;
    this.sfx.connect(this.roomSend);
    this.roomSend.connect(this.room);
    this.room.connect(this.master);

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this.score = new Music(ctx, this.master, this.noiseBuf);
    this.score.setVolume(this.musicVol);
    this.score.play(this.track);
  }

  /** Switch the score: the waltz in menus, the tango in fights. */
  music(track: 'menu' | 'fight' | 'off'): void {
    this.track = track;
    this.score?.play(track);
  }

  setMusicVolume(v: number): void {
    this.musicVol = v;
    this.score?.setVolume(v);
  }

  /** 0 calm – 1 both fighters nearly out: adds layers to the fight music. */
  setIntensity(v: number): void {
    if (this.score) this.score.intensity += (v - this.score.intensity) * 0.05;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v)) * 0.9;
    if (this.ctx && !this.muted) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
    if (this.voice) this.voice.muted = m;
  }

  private noise(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number, dest: AudioNode = this.sfx): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private tone(t: number, dur: number, f0: number, f1: number, gain: number, type: OscillatorType = 'sine'): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private get now(): number | null {
    return this.ctx && !this.muted ? this.ctx.currentTime : null;
  }

  shutter(): void {
    const t = this.now;
    if (t === null) return;
    this.noise(t, 0.012, 'highpass', 3500, 0.7, 0.07);
    this.noise(t + 0.028, 0.01, 'highpass', 2500, 0.7, 0.05);
  }

  whoosh(heavy = false): void {
    const t = this.now;
    if (t === null) return;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(heavy ? 250 : 500, t);
    f.frequency.exponentialRampToValueAtTime(heavy ? 1400 : 2600, t + (heavy ? 0.22 : 0.12));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(heavy ? 0.22 : 0.14, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (heavy ? 0.3 : 0.16));
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t);
    src.stop(t + 0.35);
  }

  hit(strength: number, mat: Material = 'wood'): void {
    const t = this.now;
    if (t === null) return;
    this.tone(t, 0.16 + strength * 0.12, 140, 42, 0.5 + strength * 0.3);
    this.noise(t, 0.07 + strength * 0.05, 'lowpass', 1400, 0.8, 0.45);
    this.noise(t, 0.03, 'highpass', 4000, 0.5, 0.12);
    // Every body answers in its own material.
    const k = 0.35 + strength * 0.4;
    switch (mat) {
      case 'wood': // hollow knock of a lay figure
        this.noise(t, 0.06, 'bandpass', 620, 9, 0.5 * k);
        this.tone(t, 0.09, 310, 290, 0.18 * k, 'triangle');
        break;
      case 'brass': // a struck bell plate
      case 'iron':
        for (const [f, g] of [[523, 0.12], [1187, 0.07], [1904, 0.05], [2843, 0.03]] as const) this.tone(t, 0.9, f * (mat === 'iron' ? 0.7 : 1), f * 0.99, g * k);
        break;
      case 'porcelain': // a sharp clink
      case 'bone':
        this.tone(t, 0.25, 2600, 2550, 0.08 * k, 'sine');
        this.tone(t, 0.18, 3900, 3860, 0.05 * k, 'sine');
        this.noise(t, 0.02, 'highpass', 6000, 1, 0.2 * k);
        break;
      case 'leather': // a heavy glove on a body
        this.noise(t, 0.1, 'lowpass', 500, 1.2, 0.7 * k);
        this.tone(t, 0.12, 90, 50, 0.3 * k);
        break;
      case 'linen': // cloth snap
        this.noise(t, 0.05, 'bandpass', 2200, 1.5, 0.45 * k);
        break;
    }
  }

  block(): void {
    const t = this.now;
    if (t === null) return;
    this.noise(t, 0.07, 'bandpass', 900, 7, 0.9);
    this.tone(t, 0.08, 420, 300, 0.18, 'triangle');
  }

  parry(): void {
    const t = this.now;
    if (t === null) return;
    for (const [f, g] of [[1240, 0.12], [1862, 0.08], [2735, 0.05], [3710, 0.03]] as const) this.tone(t, 1.4, f, f * 0.995, g);
    this.noise(t, 0.02, 'highpass', 5000, 0.5, 0.2);
  }

  flash(): void {
    const t = this.now;
    if (t === null) return;
    this.noise(t, 0.35, 'bandpass', 1800, 0.6, 0.35);
    this.noise(t, 0.6, 'lowpass', 300, 0.7, 0.25);
    this.tone(t, 0.3, 90, 40, 0.35);
  }

  tick(loud = false): void {
    const t = this.now;
    if (t === null) return;
    this.noise(t, 0.015, 'bandpass', loud ? 3200 : 2400, 6, loud ? 0.5 : 0.18);
  }

  stamp(): void {
    const t = this.now;
    if (t === null) return;
    this.noise(t, 0.09, 'lowpass', 700, 1, 0.7);
    this.tone(t, 0.12, 110, 60, 0.4);
  }

  tear(): void {
    const t = this.now;
    if (t === null) return;
    for (let i = 0; i < 7; i++) this.noise(t + i * 0.018 + Math.random() * 0.01, 0.02, 'highpass', 2000 + Math.random() * 3000, 1, 0.12);
  }

  /** Low drone of the arc lamps plus a slow clockwork escapement. */
  startAmbience(): void {
    if (!this.ctx || this.ambience) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
    g.connect(this.master);
    this.ambience = g;
    for (const [f, a] of [[60, 0.035], [120, 0.022], [180, 0.008]] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = a;
      o.connect(og).connect(g);
      o.start();
    }
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.noiseBuf;
    hiss.loop = true;
    const hf = ctx.createBiquadFilter();
    hf.type = 'bandpass';
    hf.frequency.value = 3000;
    hf.Q.value = 0.4;
    const hg = ctx.createGain();
    hg.gain.value = 0.012;
    hiss.connect(hf).connect(hg).connect(g);
    hiss.start();
  }

  /** Load the list of recorded voice lines. Missing or empty is fine: captions still show. */
  async loadVoices(): Promise<void> {
    try {
      const r = await fetch('voice/manifest.json');
      if (!r.ok) return;
      const ids: unknown = await r.json();
      if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') this.voices.add(id);
    } catch {
      // Offline or no voice pack: text captions only.
    }
  }

  get hasVoice(): boolean {
    return this.voices.size > 0;
  }

  /** Play a recorded voice line if there is one. */
  say(id: string): void {
    if (!this.voiceOn || !this.voices.has(id) || !this.ctx) return;
    const ctx = this.ctx;
    if (this.voice) {
      this.voice.pause();
      this.voice = null;
    }
    const a = new Audio(`voice/${id}.mp3`);
    a.muted = this.muted;
    // The Examiner speaks through the laboratory's phonograph horn: a narrow
    // band, a little presence, and the room around it.
    if (!this.voiceIn) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 140;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6500;
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2400;
      presence.gain.value = 4;
      const out = ctx.createGain();
      out.gain.value = 1.15;
      hp.connect(presence).connect(lp).connect(out);
      out.connect(this.master);
      const send = ctx.createGain();
      send.gain.value = 0.18;
      out.connect(send).connect(this.room);
      this.voiceIn = hp;
    }
    ctx.createMediaElementSource(a).connect(this.voiceIn);
    // Lamps and clockwork step back while he speaks.
    if (this.ambience) {
      const t = ctx.currentTime;
      this.ambience.gain.setTargetAtTime(0.35, t, 0.08);
      const restore = () => this.ambience?.gain.setTargetAtTime(1, ctx.currentTime, 0.4);
      a.addEventListener('ended', restore, { once: true });
      a.addEventListener('pause', restore, { once: true });
    }
    a.play().catch(() => this.voices.delete(id));
    this.voice = a;
  }
}
