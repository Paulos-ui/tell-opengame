/**
 * An original score, synthesised and sequenced live in D minor.
 *
 *  - "The Darkroom Waltz" (menus): a music box over a bowed drone, 3/4 at 84.
 *  - "Clockwork Tango" (fights): habanera pizzicato bass, a kick and shutter
 *    hats, and a bandoneon reed line that only enters as the fight gets
 *    close. `intensity` (0–1) adds layers, so the music follows the health bars.
 *
 * Nothing is sampled: every note is an oscillator scheduled a little ahead of
 * time on the audio clock, so tempo stays steady even when frames drop.
 */

type Track = 'menu' | 'fight' | 'off';

const D = 146.83; // D3
const semi = (n: number) => D * Math.pow(2, n / 12);

// Chords as semitones from D3: i, VI, III, VII (waltz); i, iv, V7, i (tango).
const WALTZ = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
const TANGO = [[0, 3, 7], [5, 8, 12], [7, 11, 14, 17], [0, 3, 7]];
// Melody fragments (semitones from D4 = 12), one per bar; null = rest.
const WALTZ_TUNE: (number | null)[][] = [
  [19, 15, 12], [15, 14, 12], [22, 19, 15], [17, null, 14],
  [19, 22, 24], [20, 19, 15], [15, 17, 19], [14, null, null],
];
const TANGO_TUNE: (number | null)[][] = [
  [12, null, 15, 14, 12, null, 10, 12], [17, null, 15, 13, 12, null, null, null],
  [19, null, 18, 16, 15, 13, 12, 10], [12, null, null, null, 7, null, 12, null],
];

export class Music {
  private out: GainNode;
  private bus: GainNode;
  private track: Track = 'off';
  private timer = 0;
  private next = 0;
  private step = 0;
  private drone: { stop(): void } | null = null;
  intensity = 0;

  constructor(private ctx: AudioContext, dest: AudioNode, private noise: AudioBuffer) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.5;
    this.out.connect(dest);
    // A gentle tape saturation and roll-off so everything sits "on record".
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6200;
    this.bus = ctx.createGain();
    this.bus.connect(lp).connect(this.out);
  }

  setVolume(v: number): void {
    this.out.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) * 0.7, this.ctx.currentTime, 0.1);
  }

  play(t: Track): void {
    if (t === this.track) return;
    this.track = t;
    window.clearInterval(this.timer);
    this.drone?.stop();
    this.drone = null;
    if (t === 'off') return;
    this.step = 0;
    this.next = this.ctx.currentTime + 0.12;
    if (t === 'menu') this.drone = this.startDrone();
    this.timer = window.setInterval(() => this.schedule(), 30);
  }

  private schedule(): void {
    const ahead = this.ctx.currentTime + 0.15;
    while (this.next < ahead) {
      if (this.track === 'menu') this.waltzStep(this.next);
      else if (this.track === 'fight') this.tangoStep(this.next);
      this.next += this.track === 'menu' ? 60 / 84 / 2 : 60 / 112 / 2; // eighth notes
      this.step++;
    }
  }

  // ------------------------------------------------------------- waltz

  private waltzStep(t: number): void {
    const bar = Math.floor(this.step / 6);
    const e = this.step % 6;
    const chord = WALTZ[bar % 4];
    // Music-box arpeggio on every eighth.
    const arp = [0, 1, 2, 1, 2, 1][e];
    this.box(t, semi(chord[arp] + 12), 0.05);
    // The tune on beats.
    if (e % 2 === 0) {
      const n = WALTZ_TUNE[bar % 8][e / 2];
      if (n !== null) this.box(t, semi(n + 12), 0.09);
    }
    // A bass pluck on the downbeat.
    if (e === 0) this.pluck(t, semi(chord[0] - 12), 0.16, 1.2);
    // Record crackle.
    if (Math.random() < 0.5) this.click(t + Math.random() * 0.3, 0.012 + Math.random() * 0.02);
  }

  private startDrone(): { stop(): void } {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.05, ctx.currentTime, 2);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    f.Q.value = 3;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 160;
    lfo.connect(lg).connect(f.frequency);
    const oscs = [semi(-12), semi(-12) * 1.004, semi(-5)].map((fr) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.connect(f);
      o.start();
      return o;
    });
    f.connect(g).connect(this.bus);
    lfo.start();
    return {
      stop: () => {
        const t = ctx.currentTime;
        g.gain.setTargetAtTime(0, t, 0.4);
        for (const o of [...oscs, lfo]) o.stop(t + 2);
      },
    };
  }

  // ------------------------------------------------------------- tango

  private tangoStep(t: number): void {
    const bar = Math.floor(this.step / 8);
    const e = this.step % 8; // eighths in 4/4
    const chord = TANGO[bar % 4];
    const I = this.intensity;
    // Habanera bass: dotted-eighth, sixteenth, eighth, eighth (per half bar).
    const half = e % 4;
    if (half === 0) this.pluck(t, semi(chord[0] - 12), 0.22, 0.5);
    if (half === 1) this.pluck(t + 60 / 112 / 4, semi(chord[2 % chord.length] - 12), 0.15, 0.35);
    if (half === 2) this.pluck(t, semi(chord[1] - 12), 0.17, 0.4);
    if (half === 3) this.pluck(t, semi(chord[0] - 12), 0.13, 0.35);
    // Kick on 1 and 3, a hard accent on the "and" of 4 for the tango drag.
    if (e === 0 || e === 4) this.kick(t, 0.5);
    if (e === 7 && I > 0.25) this.kick(t, 0.28);
    // Shutter hats on every eighth, louder off the beat.
    this.click(t, e % 2 ? 0.07 : 0.035, 7000);
    // Snare (a cloth slap) on 2 and 4 once things heat up.
    if ((e === 2 || e === 6) && I > 0.35) this.slap(t, 0.12 + I * 0.1);
    // String stabs on the chord.
    if ((e === 0 || e === 3 || e === 6) && I > 0.15) for (const n of chord) this.stab(t, semi(n), 0.03 + I * 0.02);
    // The reed lead only when it is close.
    if (I > 0.55) {
      const n = TANGO_TUNE[bar % 4][e];
      if (n !== null) this.reed(t, semi(n), 60 / 112 / 2 * 0.95, 0.05 + (I - 0.55) * 0.12);
    }
  }

  // ------------------------------------------------------------- instruments

  private env(t: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.bus);
    return g;
  }

  private osc(t: number, type: OscillatorType, f: number, dur: number, to: AudioNode): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.connect(to);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  /** Music box tine: sine with an inharmonic shimmer. */
  private box(t: number, f: number, a: number): void {
    const g = this.env(t, a, 0.004, 1.3);
    this.osc(t, 'sine', f * 2, 1.35, g);
    const g2 = this.env(t, a * 0.25, 0.002, 0.35);
    this.osc(t, 'sine', f * 2 * 2.76, 0.4, g2);
  }

  /** Plucked gut string: triangle through a closing filter. */
  private pluck(t: number, f: number, a: number, dur: number): void {
    const ctx = this.ctx;
    const g = this.env(t, a, 0.005, dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + dur * 0.7);
    lp.connect(g);
    this.osc(t, 'triangle', f, dur, lp);
    this.osc(t, 'sawtooth', f * 1.002, dur * 0.5, lp).detune.value = 4;
  }

  private stab(t: number, f: number, a: number): void {
    const ctx = this.ctx;
    const g = this.env(t, a, 0.01, 0.18);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f * 3;
    bp.Q.value = 0.8;
    bp.connect(g);
    this.osc(t, 'sawtooth', f, 0.2, bp);
  }

  /** Bandoneon-like reed: two detuned pulses, a vowel-ish band, a little vibrato. */
  private reed(t: number, f: number, dur: number, a: number): void {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(a, t + 0.03);
    g.gain.setValueAtTime(a, t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    g.connect(this.bus);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1300;
    bp.Q.value = 0.9;
    bp.connect(g);
    for (const d of [-7, 7]) {
      const o = this.osc(t, 'square', f * 2, dur + 0.1, bp);
      o.detune.value = d;
    }
  }

  private kick(t: number, a: number): void {
    const ctx = this.ctx;
    const g = this.env(t, a, 0.002, 0.28);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.2);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.32);
  }

  private noiseHit(t: number, a: number, type: BiquadFilterType, f: number, q: number, dur: number): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bf = ctx.createBiquadFilter();
    bf.type = type;
    bf.frequency.value = f;
    bf.Q.value = q;
    const g = this.env(t, a, 0.002, dur);
    src.connect(bf).connect(g);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private click(t: number, a: number, f = 4500): void {
    this.noiseHit(t, a, 'highpass', f, 0.7, 0.02);
  }

  private slap(t: number, a: number): void {
    this.noiseHit(t, a, 'bandpass', 1500, 0.9, 0.12);
  }
}
