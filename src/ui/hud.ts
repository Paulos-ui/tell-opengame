import { ROUNDS_TO_WIN } from '../sim/match';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SVG = 'http://www.w3.org/2000/svg';

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** One entry on the control strip: the keycaps shown, the key codes that light them, and what they do. */
export interface StripKey {
  caps: string[];
  codes: string[];
  does: string;
  /** Lights up when this fighter's power meter is full. */
  power?: 0 | 1;
}

export interface StripGroup {
  label?: string;
  keys: StripKey[];
}

export interface CaptionOpts {
  speaker?: string;
  fig?: number;
  count?: string;
  ms?: number;
}

/** The instrument panel and on-screen text. Everything here is DOM. */
export class Hud {
  private root = $('hud');
  private hp = [$('hp0'), $('hp1')];
  private power = [$('mt0'), $('mt1')];
  private powerName = [$('pw0'), $('pw1')];
  private wins = [$('wins0'), $('wins1')];
  private watch = $('watch') as unknown as SVGSVGElement;
  private watchHand = $('watch-hand') as unknown as SVGLineElement;
  private watchNum = $('watch-num') as unknown as SVGTextElement;
  private needle = $('gauge-needle') as unknown as SVGLineElement;
  private gaugeRed = $('gauge-red') as unknown as SVGPathElement;
  private readPct = $('read-pct');
  private obs = $('obs-count');
  private captionEl = $('caption');
  private bannerEl = $('banner');
  private stampEl = $('stamp');
  private hintEl = $('hint');
  private stripEl = $('keystrip');
  private stripOn = false;
  private captionTimer = 0;
  private bannerTimer = 0;
  private lastHp = [100, 100];
  private maxHp = [100, 100];
  private names = [$('name0'), $('name1')];
  private readBox = document.querySelector('#hud .read') as HTMLElement;
  private lastSecond = -1;

  constructor() {
    window.addEventListener('keydown', (e) => { if (!e.repeat) this.pressKey(e.code, true); });
    window.addEventListener('keyup', (e) => this.pressKey(e.code, false));
    window.addEventListener('blur', () => this.stripEl.querySelectorAll('.on').forEach((el) => el.classList.remove('on')));
    const ticks = $('watch-ticks');
    for (let i = 0; i < 60; i += 5) {
      const a = (i / 60) * Math.PI * 2;
      const l = document.createElementNS(SVG, 'line');
      const r0 = i % 15 === 0 ? 34 : 38;
      l.setAttribute('x1', String(50 + Math.sin(a) * r0));
      l.setAttribute('y1', String(50 - Math.cos(a) * r0));
      l.setAttribute('x2', String(50 + Math.sin(a) * 43));
      l.setAttribute('y2', String(50 - Math.cos(a) * 43));
      l.setAttribute('class', i % 15 === 0 ? 'tick major' : 'tick');
      ticks.appendChild(l);
    }
    const gt = $('gauge-ticks');
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      const l = document.createElementNS(SVG, 'line');
      const r0 = i % 5 === 0 ? 40 : 44;
      l.setAttribute('x1', String(60 + Math.cos(a) * r0));
      l.setAttribute('y1', String(58 + Math.sin(a) * r0));
      l.setAttribute('x2', String(60 + Math.cos(a) * 49));
      l.setAttribute('y2', String(58 + Math.sin(a) * 49));
      l.setAttribute('class', 'tick');
      gt.appendChild(l);
    }
    this.gaugeRed.style.strokeDasharray = '160';
  }

  show(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
    const strip = v && this.stripOn;
    this.stripEl.classList.toggle('hidden', !strip);
    document.body.classList.toggle('strip', strip);
  }

  /** The always-visible key guide along the bottom of the fight; null hides it. */
  setKeys(groups: StripGroup[] | null): void {
    this.stripOn = !!groups;
    this.stripEl.replaceChildren();
    for (const g of groups ?? []) {
      const box = document.createElement('div');
      box.className = 'ks-group';
      if (g.label) {
        const l = document.createElement('span');
        l.className = 'ks-label';
        l.textContent = g.label;
        box.appendChild(l);
      }
      for (const k of g.keys) {
        const item = document.createElement('span');
        item.className = 'ks-key';
        item.dataset.codes = ` ${k.codes.join(' ')} `;
        if (k.power !== undefined) item.dataset.power = String(k.power);
        for (const c of k.caps) {
          const cap = document.createElement('kbd');
          cap.textContent = c;
          item.appendChild(cap);
        }
        const d = document.createElement('span');
        d.className = 'ks-does';
        d.textContent = k.does;
        item.appendChild(d);
        box.appendChild(item);
      }
      this.stripEl.appendChild(box);
    }
    const shown = !this.root.classList.contains('hidden');
    this.stripEl.classList.toggle('hidden', !(shown && this.stripOn));
    document.body.classList.toggle('strip', shown && this.stripOn);
  }

  /** Light the strip entry for a key while it is held. */
  private pressKey(code: string, down: boolean): void {
    if (!this.stripOn) return;
    for (const el of this.stripEl.querySelectorAll<HTMLElement>('.ks-key')) {
      if (el.dataset.codes?.includes(` ${code} `)) el.classList.toggle('on', down);
    }
  }

  setWins(w: [number, number]): void {
    for (let i = 0; i < 2; i++) {
      const el = this.wins[i];
      el.innerHTML = '';
      for (let k = 0; k < ROUNDS_TO_WIN; k++) {
        const s = document.createElement('span');
        if (k < w[i]) s.className = 'won';
        el.appendChild(s);
      }
    }
  }

  setFighters(names: [string, string], maxHp: [number, number], showRead: boolean): void {
    this.names[0].textContent = names[0];
    this.names[1].textContent = names[1];
    this.maxHp = [...maxHp];
    this.readBox.classList.toggle('hidden', !showRead);
    this.obs.classList.toggle('hidden', !showRead);
  }

  setHp(i: 0 | 1, hp: number): void {
    const el = this.hp[i];
    el.style.transform = `scaleX(${Math.max(0, hp) / this.maxHp[i]})`;
    if (hp < this.lastHp[i]) {
      el.classList.add('hurt');
      window.setTimeout(() => el.classList.remove('hurt'), 120);
    }
    this.lastHp[i] = hp;
  }

  /** The power meter under each health bar; `label` names the power, `key` how to fire it. */
  setPowerName(i: 0 | 1, label: string): void {
    this.powerName[i].textContent = label;
  }

  setMeter(i: 0 | 1, meter: number): void {
    this.power[i].style.transform = `scaleX(${Math.min(1, meter / 100)})`;
    this.power[i].parentElement!.classList.toggle('full', meter >= 100);
    this.stripEl.querySelector(`[data-power="${i}"]`)?.classList.toggle('ready', meter >= 100);
  }

  resetHp(): void {
    this.lastHp = [...this.maxHp];
    this.setHp(0, this.maxHp[0]);
    this.setHp(1, this.maxHp[1]);
  }

  /** Returns true when a new second ticked over. */
  setTimer(framesLeft: number): boolean {
    const s = Math.ceil(framesLeft / 60);
    const frac = framesLeft / (60 * 60);
    this.watchHand.setAttribute('transform', `rotate(${(1 - frac) * 360} 50 50)`);
    if (s === this.lastSecond) return false;
    this.lastSecond = s;
    this.watchNum.textContent = String(s);
    this.watch.classList.toggle('urgent', s <= 10);
    return true;
  }

  setRead(rate: number, calls: number): void {
    const p = Math.max(0, Math.min(1, rate));
    this.needle.style.transform = `rotate(${-90 + p * 180}deg)`;
    this.gaugeRed.style.strokeDashoffset = String(160 * (1 - p));
    this.readPct.textContent = calls < 3 ? '—' : `${Math.round(p * 100)}%`;
  }

  setObservations(n: number): void {
    this.obs.textContent = n > 0 ? `· file ${n}` : '';
  }

  caption(text: string, o: CaptionOpts = {}): void {
    let html = '';
    if (o.speaker) html += `<span class="speaker">${escapeHtml(o.speaker)}</span>`;
    if (o.fig !== undefined) html += `<span class="fig">Fig. ${o.fig}. —</span>`;
    html += escapeHtml(text);
    if (o.count) html += `<span class="count">(${escapeHtml(o.count)})</span>`;
    this.captionEl.innerHTML = html;
    window.clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => { this.captionEl.innerHTML = ''; }, o.ms ?? 3200);
  }

  clearCaption(): void {
    window.clearTimeout(this.captionTimer);
    this.captionEl.innerHTML = '';
  }

  banner(title: string, sub = '', ms = 1700): void {
    this.bannerEl.innerHTML = escapeHtml(title) + (sub ? `<small>${escapeHtml(sub)}</small>` : '');
    this.bannerEl.classList.remove('hidden', 'show');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('show');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.bannerEl.classList.add('hidden'), ms);
  }

  clearBanner(): void {
    window.clearTimeout(this.bannerTimer);
    this.bannerEl.classList.add('hidden');
  }

  stamp(x: number, y: number, text: string): void {
    const el = this.stampEl;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.classList.remove('hidden', 'show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  hint(text: string | null): void {
    this.hintEl.classList.toggle('hidden', !text);
    if (text) this.hintEl.textContent = text;
  }
}
