import * as THREE from 'three';
import { Examiner, type ExaminerEvent } from './ai/examiner';
import { HabitModel, ReadMeter } from './ai/habits';
import { LINES, habitCount, habitSentence, pick, type LineGroup } from './ai/notes';
import { Sound } from './audio/sound';
import { HANDHELD, goWide, isTouch } from './device';
import { Input } from './input';
import { isUnlocked, loadProfile, saveProfile, unlockedIds, type Profile } from './profile';
import { buildArena, LOCATIONS, type Arena, type LocationId } from './render/arena';
import { ChronoRenderer, LAYER, QUALITY, SHEET_FRAMES, VIEWS } from './render/chrono';
import { Mannequin } from './render/mannequin';
import { Impacts } from './render/impact';
import { POSES, clonePose, predictionPose, targetPose, type Pose } from './render/poses';
import { CHAR, HOME, LADDER, ROSTER, unlockText, type CharId, type Character } from './roster';
import { Match } from './sim/match';
import { NO_INTENT, type Intent, type SimEvent } from './sim/types';
import { TouchPad } from './ui/touch';
import { Hud, ROMAN, escapeHtml, type StripGroup } from './ui/hud';
import { loadFile, saveFile, type SaveFile } from './save';
import type { Material } from './audio/sound';
import { Lockstep, packIntent } from './net/lockstep';
import { Link, NET_VERSION, cleanCode, type NetMsg } from './net/link';
import { DAILY_FIGHTS, dailyCard, dayKey, fightScore, parseCode, resultCode } from './daily';

type Mode = 'front' | 'play' | 'pause' | 'sheet' | 'print';
type Screen = 'title' | 'menu' | 'select' | 'ladder' | 'versus' | 'settings' | 'global' | 'online';
type SelectFor = 'random' | 'ladder' | 'versus1' | 'versus2' | 'host' | 'join' | 'daily';

/** What is being played: who fights whom, and who controls them. */
interface Session {
  kind: 'random' | 'ladder' | 'versus' | 'online' | 'daily';
  chars: [CharId, CharId];
  /** Player two is the Examiner's AI. */
  ai: boolean;
  skill: number;
  rung: number;
  /** Daily examination: which fight of the day, and points so far. */
  fight?: number;
  score?: number;
}

/** A live online match: the data channel, the lockstep clock and rematch handshake. */
interface Net {
  link: Link;
  lock: Lockstep;
  /** The host is fighter 0 and picks the stage; the guest is fighter 1. */
  host: boolean;
  epoch: number;
  stash: { e: number; f: number; v: number }[];
  stall: number;
  hashes: Map<number, number>;
  desynced: boolean;
  rematch: [boolean, boolean];
}

const STEP = 1 / 60;
/** Development only: `?bot` lets a random bot play the subject, for visual checks. */
const DEV_BOT = import.meta.env.DEV && new URLSearchParams(location.search).has('bot');
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const FRONT_SCREENS: Screen[] = ['title', 'menu', 'select', 'ladder', 'versus', 'settings', 'global', 'online'];
const ALL_SCREENS = [...FRONT_SCREENS, 'sheet', 'pause', 'print'];

interface Fx {
  flash: number;
  shake: number;
  safelight: number;
  ghost: number;
  ghostTear: number;
  develop: number;
  developTarget: number;
}

interface MatchStats {
  confirmed: number;
  broken: number;
  observations: number;
  habitsFound: number;
}

/** A sparring partner: presses random buttons. Used for dev visual checks. */
function demoBot(frame: number, rng: () => number): Intent {
  if (frame % 18 !== 0) return NO_INTENT;
  const r = rng();
  if (r < 0.18) return { ...NO_INTENT, strike: true };
  if (r < 0.28) return { ...NO_INTENT, heavy: true };
  if (r < 0.38) return { ...NO_INTENT, sweep: true };
  if (r < 0.48) return { ...NO_INTENT, dash: true, dir: rng() < 0.5 ? 1 : -1 };
  if (r < 0.6) return { ...NO_INTENT, block: true };
  return { ...NO_INTENT, dir: rng() < 0.5 ? 1 : -1 };
}

/** The portrait subject performs its repertoire in place, so the strobe can fan it out. */
const SHOWCASE: ('strike' | 'heavy' | 'sweep' | 'parry' | 'rest')[] = ['rest', 'strike', 'rest', 'heavy', 'rest', 'sweep', 'rest', 'strike', 'strike', 'rest', 'parry', 'rest'];

export class Game {
  private chrono: ChronoRenderer;
  private arena: Arena;
  private figs: [Mannequin, Mannequin];
  /** Sparks, sweat and dust thrown off by blows. */
  private impacts = new Impacts(LAYER.subject);
  /** Frames left on the knockout close-up, and whose fall it watches. */
  private koCam = 0;
  private koWho: 0 | 1 = 1;
  private figChars: [CharId, CharId] = ['subject', 'examiner'];
  private ghostFig: Mannequin;
  private ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private ghostTarget: Pose = clonePose(POSES.stance);
  private poseScratch: [Pose, Pose] = [clonePose(POSES.stance), clonePose(POSES.stance)];
  private input: Input;
  private pad: TouchPad;
  /** The player chose to fight with the phone held upright. */
  private uprightOk = false;
  private sound = new Sound();
  private hud = new Hud();

  private file: SaveFile;
  private profile: Profile;
  private model: HabitModel;
  private meter = new ReadMeter();
  private match!: Match;
  private examiner: Examiner;
  private mode: Mode = 'front';
  private screen: Screen = 'title';
  private session: Session | null = null;
  private demoRng = Math.random;

  // Front-end state
  private featured: CharId = 'subject';
  private pendingFeature: CharId | null = null;
  private titleCycle = 0;
  private showStep = 0;
  private showNext = 0;
  private selectFor: SelectFor = 'random';
  private selectIdx = 0;
  private versusP1: CharId = 'subject';
  private net: Net | null = null;
  private sheetUntil = 0;
  private sheetAt = 0;
  private resetTimer = 0;
  private room: { destroy(): void } | null = null;
  private onlineChar: CharId = 'subject';
  private backStack: Screen[] = [];

  private acc = 0;
  private last = performance.now();
  private frame = 0;
  private time = 0;
  private fx: Fx = { flash: 0, shake: 0, safelight: 0, ghost: 0, ghostTear: 0, develop: 0, developTarget: 1 };
  private burnNext = false;
  private burnAt = 0;
  private snapNext = false;
  private stats: MatchStats = { confirmed: 0, broken: 0, observations: 0, habitsFound: 0 };
  private announced = new Set<string>();
  private figNo = 0;
  private lastLineAt = -10;
  private lastHabitAt = -10;
  private sheetShown = false;
  private decisiveFrame = -1;
  private framesSinceStrobe = 0;
  private hintCount = 0;
  private perfFrames = 0;
  private perfTime = 0;
  private pendingStrobe = false;
  /** Snapshots still to take after the round is decided. */
  private afterSnaps = 0;
  private snapCounter = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.chrono = new ChronoRenderer(canvas);
    this.arena = buildArena(this.chrono.scene);
    this.chrono.onShadowSize = (size) => {
      const sh = this.arena.key.shadow;
      if (sh.mapSize.x === size) return;
      sh.mapSize.set(size, size);
      sh.map?.dispose();
      (sh as { map: THREE.WebGLRenderTarget | null }).map = null;
    };
    this.input = new Input(canvas);
    this.pad = new TouchPad(this.input, () => this.pause());
    this.file = loadFile();
    this.profile = loadProfile();
    this.model = HabitModel.restore(this.file.model);
    this.examiner = new Examiner(new HabitModel());

    this.figs = [new Mannequin(CHAR.subject.look), new Mannequin(CHAR.examiner.look)];
    this.ghostFig = new Mannequin(CHAR.subject.look, this.ghostMat);
    this.mountFigures();

    if (HANDHELD && this.profile.settings.quality === 'auto') this.chrono.setQuality(2);
    // Auto opens at true 4K only on a big, sharp screen; anyone can pick Ultra (4K) in Settings.
    else if (this.profile.settings.quality === 'auto' && window.innerWidth * (window.devicePixelRatio || 1) < 2560) this.chrono.setQuality(1);
    this.applySettings();
    this.buildFrontEnd();
    this.featured = this.profile.lastChar;
    this.setFigures([this.featured, 'examiner']);
    this.enterShowcase();
    this.chrono.setView(VIEWS.portrait, true);
    this.go('title');

    window.addEventListener('resize', () => this.chrono.resize());
    void this.sound.loadVoices();
    if (import.meta.env.DEV) (window as unknown as { __tell: Game }).__tell = this;
    requestAnimationFrame(this.loop);
  }

  // ================================================================ figures

  private mountFigures(): void {
    this.figs[0].setLayer(LAYER.subject);
    this.figs[1].setLayer(LAYER.examiner);
    this.ghostFig.setLayer(LAYER.ghost);
    for (const f of [...this.figs, this.ghostFig]) this.chrono.scene.add(f.root);
    if (!this.impacts.points.parent) this.chrono.scene.add(this.impacts.points);
  }

  /** Rebuild the two bodies (and the prediction ghost) for the given characters. */
  private setFigures(chars: [CharId, CharId]): void {
    if (chars[0] === this.figChars[0] && chars[1] === this.figChars[1] && this.figs[0].root.parent) return;
    for (const f of [...this.figs, this.ghostFig]) f.dispose();
    this.figs = [new Mannequin(CHAR[chars[0]].look), new Mannequin(CHAR[chars[1]].look)];
    this.ghostFig = new Mannequin(CHAR[chars[0]].look, this.ghostMat);
    this.figChars = [...chars];
    this.mountFigures();
  }

  // ================================================================ showcase (menus)

  private enterShowcase(): void {
    const c = CHAR[this.featured];
    this.setFigures([this.featured, this.figChars[1]]);
    this.match = new Match([c.stats, c.stats]);
    this.match.phase = 'fight';
    this.match.timer = Number.MAX_SAFE_INTEGER;
    const [a, b] = this.match.fighters;
    a.x = 0;
    b.x = -3.05;
    this.figs[1].root.visible = false;
    this.figs[0].root.visible = true;
    this.figs[0].silhouette(this.screen === 'select' && !isUnlocked(c, this.profile));
    this.arena.setLocation(HOME[this.featured]);
    this.examiner = new Examiner(new HabitModel());
    this.showStep = 0;
    this.showNext = this.frame + 50;
    this.fx.ghost = 0;
    this.chrono.clearExposures();
    this.chrono.clearPlate();
  }

  /** Change the portrait subject with a short darkroom fade. */
  private feature(id: CharId): void {
    if (id === this.featured && !this.pendingFeature) return;
    if (id === this.pendingFeature) return;
    this.pendingFeature = id;
    this.fx.developTarget = 0;
  }

  private showcaseIntent(): Intent {
    const f = this.match.fighters[0];
    if (f.actionable && Math.abs(f.x) > 0.01) f.x += (0 - f.x) * 0.09;
    // Only perform from the mark, so lunges never drift over the menus.
    if (this.frame < this.showNext || Math.abs(f.x) > 0.12) return NO_INTENT;
    const a = SHOWCASE[this.showStep % SHOWCASE.length];
    this.showStep++;
    this.showNext = this.frame + (a === 'rest' ? 70 : 42);
    if (a === 'rest') return NO_INTENT;
    return { ...NO_INTENT, [a]: true };
  }

  // ================================================================ front end

  private buildFrontEnd(): void {
    $('title').addEventListener('click', () => this.leaveTitle());
    for (const b of document.querySelectorAll<HTMLElement>('[data-go]')) {
      b.addEventListener('click', () => this.onMenu(b.dataset.go!));
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') b.focus({ preventScroll: true }); });
    }
    $('sheet').addEventListener('click', () => {
      // A short wait, so the last blow of the round does not also turn the page.
      if (this.mode === 'sheet' && this.session?.kind !== 'online' && performance.now() - this.sheetAt > 600) this.leaveSheet();
    });
    $('btn-upright').addEventListener('click', () => { this.uprightOk = true; });
    $('btn-resume').addEventListener('click', () => this.resume());
    $('btn-quit').addEventListener('click', () => this.toMenu());
    $('btn-again').addEventListener('click', () => this.printPrimary());
    $('btn-title').addEventListener('click', () => this.toMenu());
    $('btn-save').addEventListener('click', () => this.savePrint());
    $('btn-select-ok').addEventListener('click', () => this.confirmSelect());
    $('btn-ladder-go').addEventListener('click', () => this.selectChar('ladder'));
    this.buildRoster();
    this.buildSettings();

    window.addEventListener('keydown', (e) => this.frontKeys(e));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'play' && !DEV_BOT && this.session?.kind !== 'online') this.pause();
    });
  }

  private onMenu(action: string): void {
    this.sound.unlock();
    this.sound.startAmbience();
    if (this.mode === 'front') this.sound.music('menu');
    this.sound.tick(false);
    switch (action) {
      case 'random': this.selectChar('random'); break;
      case 'ladder': this.showLadder(); break;
      case 'versus': this.go('versus'); break;
      case 'versus-local': this.selectChar('versus1'); break;
      case 'settings': this.go('settings'); break;
      case 'global': this.showGlobal(); break;
      case 'versus-host': this.selectChar('host'); break;
      case 'versus-join': this.selectChar('join'); break;
      case 'online-connect': void this.joinRoom(); break;
      case 'online-cancel': this.leaveOnline(); this.go('versus', false); break;
      case 'daily': this.selectChar('daily'); break;
      case 'copy-code': this.copyCode(); break;
      case 'add-rival': this.addRival(); break;
      case 'clear-rivals': this.profile.rivals = []; saveProfile(this.profile); this.showGlobal(); break;
      case 'back': this.back(); break;
      case 'burn': this.forget(); break;
      case 'reset-progress': this.resetProgress(); break;
    }
  }

  private go(s: Screen, push = true): void {
    if (push && this.screen !== s && this.mode === 'front' && s !== 'title') this.backStack.push(this.screen);
    this.screen = s;
    this.mode = 'front';
    this.showScreen(s);
    this.chrono.setView(VIEWS.portrait);
    if (s === 'menu') {
      this.backStack = [];
      this.refreshMenu();
      this.feature(this.profile.lastChar);
    }
    if (s === 'title') {
      this.backStack = [];
      this.refreshTitle();
    }
    // Focus the first control so keyboard players can start at once.
    const first = document.querySelector<HTMLElement>(`#${s} [data-nav]:not([disabled])`);
    if (s !== 'title') first?.focus({ preventScroll: true });
  }

  private back(): void {
    const prev = this.backStack.pop();
    if (prev) this.go(prev, false);
    else this.go('menu', false);
  }

  private leaveTitle(): void {
    if (this.screen !== 'title') return;
    void goWide();
    this.sound.unlock();
    this.sound.startAmbience();
    this.sound.music('menu');
    this.sound.shutter();
    this.go('menu');
  }

  private showScreen(id: string | null): void {
    for (const s of ALL_SCREENS) $(s).classList.toggle('hidden', s !== id);
  }

  private frontKeys(e: KeyboardEvent): void {
    if (this.mode !== 'front') return;
    if (this.screen === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.leaveTitle();
      }
      return;
    }
    const typing = (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'checkbox' && (e.target as HTMLInputElement).type !== 'range';
    if (e.code === 'Escape' || (e.code === 'Backspace' && !typing)) {
      e.preventDefault();
      if (this.screen === 'menu') this.go('title');
      else if (this.screen === 'online') { this.leaveOnline(); this.go('versus', false); }
      else this.back();
      return;
    }
    if (typing) {
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        const id = (e.target as HTMLElement).id;
        if (id === 'online-input') void this.joinRoom();
        else if (id === 'rival-input') this.addRival();
      }
      return;
    }
    const nav = [...document.querySelectorAll<HTMLElement>(`#${this.screen} [data-nav]`)].filter((el) => el.offsetParent !== null);
    if (nav.length === 0) return;
    const i = nav.indexOf(document.activeElement as HTMLElement);
    const grid = this.screen === 'select' && (document.activeElement as HTMLElement)?.classList.contains('card');
    const cols = getComputedStyle($('roster')).gridTemplateColumns.split(' ').length;
    let next = -1;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') next = grid ? Math.min(i + cols, nav.length - 1) : i + 1;
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') next = grid ? Math.max(i - cols, 0) : i - 1;
    else if (grid && (e.code === 'ArrowRight' || e.code === 'KeyD')) next = i + 1;
    else if (grid && (e.code === 'ArrowLeft' || e.code === 'KeyA')) next = i - 1;
    else if (e.code === 'Enter' && this.screen === 'select' && grid) {
      e.preventDefault();
      this.confirmSelect();
      return;
    }
    if (next !== -1 || (i === -1 && /Arrow|Key[WS]/.test(e.code))) {
      e.preventDefault();
      if (i === -1) next = 0;
      nav[(next + nav.length) % nav.length].focus({ preventScroll: true });
      this.sound.tick(false);
    }
  }

  private refreshTitle(): void {
    $('plate-no').textContent = String(this.file.plates + 1).padStart(4, '0');
    this.paintNameplate(this.featured);
  }

  private paintNameplate(id: CharId): void {
    const c = CHAR[id];
    $('np-no').textContent = `Subject No. ${c.no}`;
    $('np-name').textContent = c.name;
    $('np-epithet').textContent = c.epithet;
  }

  private refreshMenu(): void {
    const p = this.profile;
    const n = unlockedIds(p).length;
    $('menu-profile').innerHTML =
      `<span><b>${p.wins}</b> wins</span><span><b>${p.parries}</b> parries</span>` +
      `<span>Ladder best <b>${ROMAN[p.bestRung + 1] ?? p.bestRung + 1}</b></span><span><b>${n}</b> of ${ROSTER.length} subjects</span>` +
      `<span>File <b>${this.model.observations}</b> obs.</span>`;
    $('menu-ladder-desc').textContent = p.rung > 0
      ? `Rung ${ROMAN[p.rung + 1]} of VIII. Lose once and you climb again from the bottom.`
      : 'Eight rungs, eight subjects, a sharper Examiner at every step. Lose once and start again.';
  }

  // ---------------------------------------------------------------- character select

  private buildRoster(): void {
    const grid = $('roster');
    grid.innerHTML = '';
    ROSTER.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'card';
      b.dataset.nav = '';
      b.dataset.idx = String(i);
      b.innerHTML = `<span class="card-no num">${c.no}</span><span class="card-name">${escapeHtml(c.name)}</span><span class="card-lock">${escapeHtml(unlockText(c.unlock))}</span>`;
      b.addEventListener('focus', () => this.highlight(i));
      // A first tap reads the file; a second tap on the same card chooses it.
      let chosen = false;
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') b.focus({ preventScroll: true }); });
      b.addEventListener('pointerdown', () => { chosen = this.selectIdx === i; });
      b.addEventListener('click', (e) => {
        if (chosen || e.detail === 0) this.confirmSelect();
        else {
          b.focus({ preventScroll: true });
          this.highlight(i);
        }
      });
      grid.appendChild(b);
    });
  }

  private selectChar(f: SelectFor): void {
    this.selectFor = f;
    $('select-step').textContent =
      f === 'versus1' ? 'Player one — choose your subject' :
      f === 'versus2' ? 'Player two — choose your subject' :
      f === 'ladder' ? `The Ladder — who climbs?` :
      f === 'host' ? 'Host online — choose your subject' :
      f === 'join' ? 'Join online — choose your subject' :
      f === 'daily' ? "Today's examination — choose your subject" : 'Random match — choose your subject';
    const cards = [...document.querySelectorAll<HTMLButtonElement>('#roster .card')];
    ROSTER.forEach((c, i) => cards[i].classList.toggle('locked', !isUnlocked(c, this.profile)));
    const start = f === 'versus2' ? this.versusP1 : this.profile.lastChar;
    this.selectIdx = -1;
    this.go('select');
    const i = Math.max(0, ROSTER.findIndex((c) => c.id === start));
    cards[i].focus({ preventScroll: true });
    this.highlight(i);
  }

  private highlight(i: number): void {
    if (i === this.selectIdx) return;
    this.selectIdx = i;
    const c = ROSTER[i];
    const open = isUnlocked(c, this.profile);
    for (const card of document.querySelectorAll('#roster .card')) card.classList.toggle('on', Number((card as HTMLElement).dataset.idx) === i);
    $('dos-no').textContent = `No. ${c.no}`;
    $('dos-name').textContent = c.name;
    $('dos-epithet').textContent = c.epithet;
    $('dos-bio').textContent = open ? c.bio : 'The file is sealed. ' + c.bio.split('.')[0] + '.';
    $('dos-ability').innerHTML = `${escapeHtml(c.ability)}<br><b class="dos-power">Power · ${escapeHtml(c.power.name)}</b> — ${escapeHtml(c.power.text)}`;
    const bars = $('dos-bars');
    bars.innerHTML = (['power', 'speed', 'reach', 'guard'] as const)
      .map((k) => `<div class="bar"><span>${k}</span><i>${'<b></b>'.repeat(c.rating[k])}${'<u></u>'.repeat(5 - c.rating[k])}</i></div>`)
      .join('');
    $('dos-lock').textContent = open ? '' : `Sealed — ${unlockText(c.unlock)}`;
    if (c.id === this.featured && !this.pendingFeature) this.figs[0].silhouette(!open);
    const ok = $<HTMLButtonElement>('btn-select-ok');
    ok.disabled = !open;
    ok.innerHTML = open ? 'Choose this subject <kbd>Enter</kbd>' : 'Sealed';
    this.feature(c.id);
  }

  private confirmSelect(): void {
    const c = ROSTER[this.selectIdx];
    if (!c || !isUnlocked(c, this.profile)) {
      this.sound.block();
      return;
    }
    this.sound.stamp();
    if (this.selectFor !== 'versus2') {
      this.profile.lastChar = c.id;
      saveProfile(this.profile);
    }
    switch (this.selectFor) {
      case 'random': {
        const pool = ROSTER.map((r) => r.id);
        const opp = pool[Math.floor(Math.random() * pool.length)];
        this.start({ kind: 'random', chars: [c.id, opp], ai: true, skill: 0.4 + Math.random() * 0.3, rung: 0 });
        break;
      }
      case 'ladder': {
        const r = LADDER[this.profile.rung];
        this.start({ kind: 'ladder', chars: [c.id, r.id], ai: true, skill: r.skill, rung: this.profile.rung });
        break;
      }
      case 'versus1':
        this.versusP1 = c.id;
        this.selectChar('versus2');
        break;
      case 'versus2':
        this.start({ kind: 'versus', chars: [this.versusP1, c.id], ai: false, skill: 0, rung: 0 });
        break;
      case 'host':
        this.onlineChar = c.id;
        void this.openRoom();
        break;
      case 'join':
        this.onlineChar = c.id;
        this.showJoin();
        break;
      case 'daily': {
        const card = dailyCard(dayKey());
        this.profile.daily = this.todayRecord();
        this.profile.daily.tries++;
        saveProfile(this.profile);
        this.start({ kind: 'daily', chars: [c.id, card[0].id], ai: true, skill: card[0].skill, rung: 0, fight: 0, score: 0 });
        break;
      }
    }
  }

  // ---------------------------------------------------------------- ladder

  private showLadder(): void {
    const p = this.profile;
    const list = $('ladder-list');
    list.innerHTML = '';
    // Top rung first, like a ladder seen from below.
    for (let i = LADDER.length - 1; i >= 0; i--) {
      const c = CHAR[LADDER[i].id];
      const li = document.createElement('li');
      li.className = i < p.rung ? 'done' : i === p.rung ? 'now' : '';
      li.innerHTML = `<span class="rung num">${ROMAN[i + 1]}</span><span class="who">${escapeHtml(c.name)}</span><span class="ep">${escapeHtml(c.epithet)}</span>`;
      list.appendChild(li);
    }
    $('ladder-note').textContent = p.ladderCleared
      ? 'You have cleared the Ladder. The Examiner\'s own body is yours to wear. Climb again to prove it was no accident.'
      : p.rung > 0 ? `You stand on rung ${ROMAN[p.rung + 1]}. Lose once and you start again at the bottom.` : 'Win a match to climb a rung. Lose once and you start again at the bottom.';
    $('btn-ladder-go').innerHTML = `Fight rung ${ROMAN[p.rung + 1]} — ${escapeHtml(CHAR[LADDER[p.rung].id].name)} <kbd>Enter</kbd>`;
    this.feature(LADDER[p.rung].id);
    this.go('ladder');
  }

  // ---------------------------------------------------------------- settings

  private buildSettings(): void {
    const q = $<HTMLSelectElement>('set-quality');
    q.innerHTML = `<option value="auto">Auto (adapts to your device)</option>` + QUALITY.map((t, i) => `<option value="${i}">${t.name}</option>`).join('');
    const s = this.profile.settings;
    q.value = String(s.quality);
    $<HTMLInputElement>('set-volume').value = String(Math.round(s.volume * 100));
    $<HTMLInputElement>('set-music').value = String(Math.round(s.music * 100));
    $<HTMLInputElement>('set-voice').checked = s.voice;
    $<HTMLInputElement>('set-grain').checked = s.grain;
    $<HTMLInputElement>('set-silver').checked = s.silver;
    $<HTMLInputElement>('set-hints').checked = s.hints;
    const save = () => {
      s.quality = q.value === 'auto' ? 'auto' : (Number(q.value) as 0 | 1 | 2 | 3 | 4);
      s.volume = Number($<HTMLInputElement>('set-volume').value) / 100;
      s.music = Number($<HTMLInputElement>('set-music').value) / 100;
      s.voice = $<HTMLInputElement>('set-voice').checked;
      s.grain = $<HTMLInputElement>('set-grain').checked;
      s.silver = $<HTMLInputElement>('set-silver').checked;
      s.hints = $<HTMLInputElement>('set-hints').checked;
      saveProfile(this.profile);
      this.applySettings();
    };
    for (const id of ['set-quality', 'set-volume', 'set-music', 'set-voice', 'set-grain', 'set-silver', 'set-hints']) $(id).addEventListener('input', save);
  }

  private applySettings(): void {
    const s = this.profile.settings;
    this.chrono.setQuality(s.quality === 'auto' ? this.chrono.quality : s.quality);
    this.chrono.filmMat.uniforms.grain.value = s.grain ? 1 : 0.25;
    this.chrono.filmMat.uniforms.mono.value = s.silver ? 1 : 0;
    this.sound.setVolume(s.volume);
    this.sound.setMusicVolume(s.music);
    this.sound.voiceOn = s.voice;
    const label = QUALITY[this.chrono.quality];
    $('set-quality-now').textContent = `Rendering at ${label.name}: ${this.chrono.pixelSize()}`;
  }

  private forget(): void {
    this.model = new HabitModel();
    this.file.model = this.model.snapshot();
    saveFile(this.file);
    this.hud.caption('The file is burned. You are a stranger again.', { ms: 2600 });
    this.refreshMenu();
  }

  private resetProgress(): void {
    // Ask on the button itself: a page inside another site's frame may not open dialogs.
    const btn = $('btn-reset');
    window.clearTimeout(this.resetTimer);
    const ask = () => { btn.textContent = 'Reset progress'; delete btn.dataset.sure; };
    if (!btn.dataset.sure) {
      btn.dataset.sure = '1';
      btn.textContent = 'Erase wins and unlocks?';
      this.resetTimer = window.setTimeout(ask, 4000);
      return;
    }
    ask();
    const settings = this.profile.settings;
    this.profile = { ...loadProfile(), wins: 0, losses: 0, parries: 0, rung: 0, bestRung: 0, ladderCleared: false, lastChar: 'subject', seen: [], settings };
    saveProfile(this.profile);
    this.hud.caption('Progress reset. The catalogue is sealed again.', { ms: 2600 });
  }

  private persist(): void {
    this.file.model = this.model.snapshot();
    saveFile(this.file);
  }

  // ================================================================ fight flow

  private start(session: Session): void {
    this.sound.unlock();
    this.sound.startAmbience();
    this.sound.music('fight');
    this.session = session;
    void goWide();
    const [a, b] = session.chars.map((id) => CHAR[id]) as [Character, Character];
    this.pendingFeature = null;
    this.setFigures(session.chars);
    // The opponent's home ground. The final rung is always fought in the Examiner's laboratory.
    // A neutral place that is neither fighter's home; landing a power drags the fight home.
    this.arena.setLocation(session.kind === 'ladder' && session.rung === LADDER.length - 1 ? 'studio' : neutralGround(session.chars));
    this.figs[0].root.visible = this.figs[1].root.visible = true;
    this.figs[0].silhouette(false);
    this.match = new Match([a.stats, b.stats]);
    this.examiner = new Examiner(this.model, Math.random, session.skill);
    this.meter = new ReadMeter();
    this.stats = { confirmed: 0, broken: 0, observations: 0, habitsFound: 0 };
    this.announced.clear();
    for (const h of this.model.habits()) this.announced.add(`${h.key}>${h.action}`);
    this.figNo = 0;
    this.chrono.setView(VIEWS.fight);
    this.chrono.clearExposures();
    this.chrono.clearPlate();
    this.chrono.clearSheet();
    this.fx.develop = 0;
    this.fx.developTarget = 1;
    this.fx.ghost = 0;
    this.sheetShown = false;
    this.mode = 'play';
    this.input.enabled = true;
    this.input.clearMenu();
    this.showScreen(null);
    this.hud.show(true);
    const host = this.net?.host ?? true;
    const names: [string, string] =
      session.kind === 'versus' ? [`P1 · ${a.name}`, `P2 · ${b.name}`] :
      session.kind === 'online' ? [`${host ? 'You' : 'Rival'} · ${a.name}`, `${host ? 'Rival' : 'You'} · ${b.name}`] :
      session.kind === 'daily' ? [a.name, `${b.name} · ${(session.fight ?? 0) + 1}/${DAILY_FIGHTS}`] : [a.name, b.name];
    this.hud.setFighters(names, [a.stats.hp, b.stats.hp], session.ai);
    this.hud.resetHp();
    const keys = isTouch() ? ['', ''] : session.kind === 'versus' ? ['R', ';'] : session.kind === 'online' ? ['I', 'I'] : ['I', ''];
    for (const i of [0, 1] as const) {
      const p = [a, b][i].power;
      const name = this.match.fighters[i].special !== [a, b][i].stats.special ? `${p.name} · ${this.match.fighters[i].special}` : p.name;
      this.hud.setPowerName(i, keys[i] ? `${name} — ${keys[i]}` : name);
      this.hud.setMeter(i, 0);
    }
    this.hud.setWins([0, 0]);
    this.hud.setRead(0, 0);
    this.hud.setObservations(this.model.observations);
    this.hintCount = 0;
    const hints = this.profile.settings.hints;
    this.hud.hint(hints && isTouch() && this.model.observations < 30 ? 'Left thumb: slide to move · pull down to guard · push twice to dash' : null);
    this.hud.setKeys(hints && !isTouch() ? stripFor(session.kind === 'versus' ? 'versus' : 'solo', session.kind === 'online' && !host ? 1 : 0) : null);
    this.match.drainEvents();
    this.onRoundStart(1);
  }

  /** What a landed blow does to the picture: recoil, sparks, sweat and a camera kick. */
  private blowFx(who: 0 | 1, x: number, move: string, power: number): void {
    const away = this.match.fighters[who === 0 ? 1 : 0].facing;
    const y = move === 'sweep' ? 0.35 : move === 'strike' ? 1.55 : 1.25;
    this.figs[who].recoil(power);
    this.impacts.emit('spark', x, y, away, Math.round(10 + power * 16));
    this.impacts.emit('sweat', x, y + 0.05, away, Math.round(8 + power * 26));
    this.chrono.punch = Math.max(this.chrono.punch, power * 0.9);
  }

  /** The material a fighter's body is made of, for impact sounds. */
  private materialOf(who: 0 | 1): Material {
    const id = this.session?.chars[who] ?? this.featured;
    const skin = CHAR[id].look.skin;
    // Flesh lands like leather; an alien shell rings a little like porcelain.
    return skin === 'flesh' ? 'leather' : skin === 'chitin' ? 'porcelain' : skin;
  }

  private toMenu(): void {
    this.sound.music('menu');
    this.leaveOnline();
    this.session = null;
    this.input.enabled = false;
    this.hud.show(false);
    this.hud.hint(null);
    this.hud.clearCaption();
    this.hud.clearBanner();
    this.fx.developTarget = 1;
    this.enterShowcase();
    this.go('menu');
  }

  private pause(): void {
    if (this.mode !== 'play') return;
    this.mode = 'pause';
    this.showScreen('pause');
    $('btn-resume').focus({ preventScroll: true });
  }

  private resume(): void {
    if (this.mode !== 'pause') return;
    this.mode = 'play';
    this.input.clearMenu();
    this.input.consume();
    this.showScreen(null);
  }

  // ================================================================ loop

  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    const dt = Math.min(0.1, raw);
    this.last = now;
    this.watchPerformance(raw);
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 4) {
      this.fixedStep();
      this.acc -= STEP;
      steps++;
    }
    if (steps === 4) this.acc = 0;
    this.chrono.updateCamera(dt);
    this.renderFrame();
  };

  /**
   * In auto quality, if frames run long for a sustained stretch, step the
   * renderer down a tier. Never steps back up, to avoid oscillating.
   */
  private watchPerformance(dt: number): void {
    if (this.profile.settings.quality !== 'auto') return;
    if (document.hidden || dt <= 0 || dt > 0.5) return;
    this.perfFrames++;
    this.perfTime += dt;
    if (this.perfFrames < 90 && this.perfTime < 2) return;
    const avg = this.perfTime / this.perfFrames;
    this.perfFrames = 0;
    this.perfTime = 0;
    if (avg > 1 / 45 && this.chrono.quality < QUALITY.length - 1) {
      this.chrono.setQuality(this.chrono.quality + 1);
      this.applySettings();
    }
  }

  private fixedStep(): void {
    this.frame++;
    this.time += STEP;
    this.menuKeys();
    if (this.held()) return;

    if (this.mode === 'play' || this.mode === 'front') {
      const m = this.match;
      const advancing = m.willAdvance();
      const s = this.session;
      let pi: Intent;
      let ai: Intent = NO_INTENT;
      if (this.mode === 'play' && s?.kind === 'online' && this.net) {
        this.onlineStep();
        this.animate();
        return;
      }
      if (this.mode === 'front') {
        pi = this.showcaseIntent();
      } else if (s && !s.ai) {
        pi = this.input.intent('p1');
        ai = this.input.intent('p2');
      } else {
        pi = DEV_BOT ? demoBot(this.frame, this.demoRng) : this.input.intent();
        if (advancing) ai = this.examiner.think(m);
      }
      if (m.step([pi, ai])) this.input.consume();
      if (this.mode === 'front') {
        for (const f of m.fighters) f.hp = f.maxHp;
        m.drainEvents();
        this.examiner.events.length = 0;
      } else {
        this.handleEvents(m.drainEvents());
        this.handleExaminer(this.examiner.events.splice(0));
        this.updateRound();
      }
    }
    this.animate();
  }

  /** Touch pad on or off, and the request to turn the phone. True while the fight should wait. */
  private held(): boolean {
    const touch = isTouch() && this.mode === 'play';
    const turn = touch && !this.uprightOk && window.innerHeight > window.innerWidth;
    this.pad.show(touch && !turn);
    $('turn').classList.toggle('hidden', !turn);
    return turn && this.session?.kind !== 'online';
  }

  private menuKeys(): void {
    const i = this.input;
    switch (this.mode) {
      case 'play':
        if (i.takeMenu('Escape') || i.takeMenu('KeyP')) this.pause();
        if (i.takeMenu('KeyM')) this.sound.setMuted(!this.sound.muted);
        break;
      case 'pause':
        if (i.takeMenu('Escape') || i.takeMenu('KeyP')) this.resume();
        break;
      case 'sheet':
        // Online, both plates turn over on their own so neither player waits on the other.
        if (this.session?.kind === 'online') {
          if (performance.now() >= this.sheetUntil) this.leaveSheet();
        } else if (i.takeMenu('Enter') || i.takeMenu('Space')) this.leaveSheet();
        break;
      case 'print':
        if (i.takeMenu('Enter')) this.printPrimary();
        if (i.takeMenu('Escape')) this.toMenu();
        break;
      default:
        i.clearMenu();
    }
  }

  // ================================================================ events

  private get vsAi(): boolean {
    return this.session?.ai ?? false;
  }

  private nameOf(who: 0 | 1): string {
    const s = this.session;
    return s ? CHAR[s.chars[who]].name : '';
  }

  private say(group: LineGroup, force = false): void {
    if (!force && this.time - this.lastLineAt < 2.4) return;
    const line = pick(LINES[group]);
    this.lastLineAt = this.time;
    this.hud.caption(line.text, { speaker: 'The Examiner', ms: 2600 });
    this.sound.say(line.id);
  }

  private onRoundStart(round: number): void {
    this.koCam = 0;
    this.impacts.clear();
    const title = `Plate ${ROMAN[round] ?? round}`;
    const s = this.session;
    const vs = s ? `${CHAR[s.chars[0]].name}  ·  ${CHAR[s.chars[1]].name}` : '';
    if (round === 1) {
      this.hud.banner(title, s?.kind === 'ladder' ? `rung ${ROMAN[s.rung + 1]} — ${vs}` : vs || 'exposure begins', 1900);
      this.say(this.vsAi && this.model.observations >= 20 ? 'returning' : 'firstPlate', true);
    } else {
      this.hud.banner(title, round >= 3 ? 'final exposure' : 'the plate is fresh', 1800);
      this.say(round === 2 ? 'plate2' : round === 3 ? 'plate3' : 'plateN', true);
    }
    this.hud.resetHp();
    this.chrono.clearExposures();
    this.chrono.clearSheet();
    this.decisiveFrame = -1;
  }

  private screenOf(x: number, y: number): [number, number] {
    const v = new THREE.Vector3(x, y, 0).project(this.chrono.camera);
    return [(v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight];
  }

  private handleEvents(events: SimEvent[]): void {
    const m = this.match;
    const ai = this.vsAi;
    for (const e of events) {
      switch (e.type) {
        case 'decision': {
          if (e.who !== 0 || !ai) break;
          if (this.model.observations >= 4) {
            const pred = this.model.predict(e.ctx);
            // Every predictable decision is burned into the habit plate a few
            // frames in, once the body has committed to the move.
            if (this.meter.score(pred.top, e.action) && e.action !== 'wait') this.burnAt = this.frame + 9;
          }
          this.examiner.onPlayerDecision(e.action);
          this.model.record(e.ctx, e.action, e.delay);
          this.stats.observations++;
          this.hud.setObservations(this.model.observations);
          this.hud.setRead(this.meter.rate, this.meter.calls);
          if (this.model.observations % 10 === 0) this.persist();
          if (++this.hintCount === 8) this.hud.hint(null);
          this.noticeHabits();
          break;
        }
        case 'attackStart':
          this.sound.whoosh(e.move === 'heavy' || e.move === 'riposte');
          break;
        case 'dash':
          this.sound.whoosh(false);
          break;
        case 'hit': {
          const big = e.move === 'heavy' || e.move === 'riposte';
          this.blowFx(e.who, e.x, e.move, big ? 1 : e.move === 'sweep' ? 0.7 : 0.45);
          this.sound.hit(big ? 1 : e.move === 'sweep' ? 0.6 : 0.3, this.materialOf(e.who));
          this.fx.shake = Math.max(this.fx.shake, big ? 1 : 0.5);
          if (big) {
            this.fx.flash = Math.max(this.fx.flash, 0.55);
            this.sound.flash();
          }
          this.decisiveFrame = this.chrono.sheetCount;
          break;
        }
        case 'block':
          this.impacts.emit('spark', e.x, 1.3, m.fighters[e.who === 0 ? 1 : 0].facing, 8);
          this.figs[e.who].recoil(0.12);
          this.sound.block();
          this.fx.shake = Math.max(this.fx.shake, 0.25);
          break;
        case 'armor':
          this.sound.block();
          this.sound.hit(0.2);
          break;
        case 'parry':
          this.impacts.emit('spark', e.x, 1.35, m.fighters[e.who === 0 ? 1 : 0].facing, 22);
          this.chrono.punch = Math.max(this.chrono.punch, 0.5);
          this.sound.parry();
          this.fx.flash = Math.max(this.fx.flash, 0.8);
          if (e.who === 0 || !ai) {
            this.profile.parries++;
            saveProfile(this.profile);
          }
          if (ai) this.say(e.who === 1 ? 'parried' : 'wasParried', true);
          break;
        case 'knockdown':
          this.impacts.emit('dust', m.fighters[e.who].x, 0.05, m.fighters[e.who].facing === 1 ? -1 : 1, 40);
          this.sound.hit(0.8, this.materialOf(e.who));
          break;
        case 'meter':
          this.sound.stamp();
          break;
        case 'special': {
          const c = CHAR[this.session?.chars[e.who] ?? this.featured];
          this.hud.banner(c.power.name, `${this.nameOf(e.who)} spends the plate`, 1100);
          this.fx.flash = Math.max(this.fx.flash, e.kind === 'flash' ? 1 : 0.45);
          this.fx.shake = Math.max(this.fx.shake, 0.6);
          this.sound.flash();
          this.sound.whoosh(true);
          break;
        }
        case 'blink':
          this.fx.flash = Math.max(this.fx.flash, 0.5);
          this.sound.whoosh(false);
          break;
        case 'drain':
          this.fx.safelight = Math.max(this.fx.safelight, 0.7);
          break;
        case 'shift': {
          // The flash hides the cut: the fight is now on this fighter's ground.
          const id = this.session?.chars[e.who];
          if (!id) break;
          const loc = HOME[id];
          if (this.arena.location !== loc) {
            this.arena.setLocation(loc);
            this.fx.flash = 1;
            this.fx.shake = Math.max(this.fx.shake, 1);
            this.sound.flash();
            this.chrono.clearExposures();
          }
          this.hud.caption(`The fight moves to ${LOCATIONS[loc].name} — ${CHAR[id].name}'s ground. Their blows land harder here.`, { ms: 3200 });
          break;
        }
        case 'ko':
          this.koCam = 110;
          this.koWho = e.who;
          this.chrono.punch = 1.3;
          this.impacts.emit('sweat', m.fighters[e.who].x, 1.5, m.fighters[e.who].facing === 1 ? -1 : 1, 45);
          this.fx.flash = 1;
          this.sound.flash();
          this.decisiveFrame = this.chrono.sheetCount;
          break;
        case 'roundEnd':
          this.afterSnaps = 4;
          this.hud.setWins(m.wins);
          if (e.winner === -1) this.hud.banner('Double exposure', 'no clear image — the plate is retaken', 2400);
          else {
            const sub = e.winner === 1 && ai ? 'the Examiner takes the plate' : `${this.nameOf(e.winner)} takes the plate`;
            this.hud.banner(e.timeout ? 'Time' : `${this.nameOf(e.winner)} prevails`, sub, 2400);
            if (ai) this.say(e.winner === 1 ? 'roundWon' : 'roundLost', true);
          }
          this.persist();
          break;
        case 'roundStart':
          this.onRoundStart(e.round);
          break;
        default:
          break;
      }
    }
    this.hud.setHp(0, m.fighters[0].hp);
    this.hud.setHp(1, m.fighters[1].hp);
    this.hud.setMeter(0, m.fighters[0].meter);
    this.hud.setMeter(1, m.fighters[1].meter);
    this.pad.setPower(m.fighters[this.net && !this.net.host ? 1 : 0].meter);
    const low = Math.min(...m.fighters.map((f) => f.hp / f.maxHp));
    this.sound.setIntensity(Math.min(1, (1 - low) * 1.1 + (m.wins[0] + m.wins[1]) * 0.12));
    if (m.phase === 'fight' && this.hud.setTimer(m.timer) && m.timer <= 600) this.sound.tick(true);
  }

  private noticeHabits(): void {
    if (this.time - this.lastHabitAt < 5) return;
    for (const h of this.model.habits(4, 0.6)) {
      const id = `${h.key}>${h.action}`;
      if (this.announced.has(id)) continue;
      this.announced.add(id);
      this.lastHabitAt = this.time;
      this.lastLineAt = this.time;
      this.stats.habitsFound++;
      this.figNo++;
      this.hud.caption(habitSentence(h), { fig: this.figNo, count: habitCount(h), ms: 4200 });
      this.sound.say(pick(LINES.newHabit).id);
      this.sound.stamp();
      return;
    }
  }

  private handleExaminer(events: ExaminerEvent[]): void {
    if (!this.vsAi) return;
    for (const e of events) {
      if (e.type === 'readCommitted') {
        // The phantom steps out of the subject's body.
        this.ghostFig.chase(this.figs[0].current, 1);
        predictionPose(e.read.predicted, this.ghostTarget);
        this.fx.ghostTear = 0;
        this.sound.tick(false);
      } else if (e.read.outcome === 'confirmed') {
        this.stats.confirmed++;
        this.fx.safelight = 1;
        this.burnAt = this.frame + 6;
        const f = this.match.fighters[0];
        const [sx, sy] = this.screenOf(f.x, 2.15);
        this.hud.stamp(sx, sy, 'Observed');
        this.sound.stamp();
        this.say('readConfirmed');
      } else {
        this.stats.broken++;
        this.fx.ghostTear = 1;
        this.sound.tear();
        this.say('readBroken');
      }
    }
  }

  private updateRound(): void {
    const m = this.match;
    if (m.phase === 'roundOver' && m.phaseFrame > 150 && !this.sheetShown) {
      this.sheetShown = true;
      this.showSheet();
    }
  }

  // ================================================================ contact sheet & print

  private showSheet(): void {
    const m = this.match;
    const frames = this.chrono.sheetImages();
    const grid = $('sheet-grid');
    grid.innerHTML = '';
    const decisiveIdx = this.decisiveFrame < 0 ? -1 : frames.length - (this.chrono.sheetCount - this.decisiveFrame);
    frames.forEach((c, i) => {
      const fig = document.createElement('figure');
      fig.style.animationDelay = `${i * 70}ms`;
      if (i === decisiveIdx) fig.classList.add('decisive');
      fig.appendChild(c);
      const cap = document.createElement('figcaption');
      cap.textContent = String(i + 1);
      fig.appendChild(cap);
      grid.appendChild(fig);
    });
    const w = m.roundWinner;
    $('sheet-title').textContent = `Plate ${ROMAN[m.round] ?? m.round} — ${w === -1 ? 'Double exposure' : `${this.nameOf(w)} prevails`}`;
    $('sheet-sub').textContent = `The last ${Math.min(frames.length, SHEET_FRAMES)} exposures before the decision. Score ${m.wins[0]}–${m.wins[1]}.`;
    this.mode = 'sheet';
    this.sheetAt = performance.now();
    this.sheetUntil = this.sheetAt + 4500;
    $('sheet-foot').innerHTML = this.session?.kind === 'online' ? 'Next plate in a moment…' : '<span class="kb-only"><kbd>Enter</kbd> or click to continue</span><span class="touch-only">Tap to continue</span>';
    this.input.clearMenu();
    this.showScreen('sheet');
    this.sound.shutter();
  }

  private leaveSheet(): void {
    this.showScreen(null);
    this.sheetShown = false;
    if (this.match.matchWinner !== -1) {
      this.showPrint();
      return;
    }
    this.mode = 'play';
    this.input.consume();
    this.match.nextRound();
    this.handleEvents(this.match.drainEvents());
  }

  /** Record the result and return the subjects it unlocked. */
  private recordResult(p1Won: boolean): Character[] {
    const s = this.session!;
    const p = this.profile;
    const before = new Set(unlockedIds(p));
    const localWon = s.kind === 'online' && this.net && !this.net.host ? !p1Won : p1Won;
    if (s.ai || s.kind === 'online') {
      if (localWon) p.wins++;
      else p.losses++;
    }
    if (s.kind === 'ladder') {
      if (p1Won) {
        p.rung++;
        p.bestRung = Math.max(p.bestRung, p.rung);
        if (p.rung >= LADDER.length) {
          p.ladderCleared = true;
          p.rung = 0;
        }
      } else {
        p.rung = 0;
      }
    }
    saveProfile(p);
    return ROSTER.filter((c) => !before.has(c.id) && isUnlocked(c, p));
  }

  private showPrint(): void {
    const m = this.match;
    const s = this.session!;
    const p1Won = m.matchWinner === 0;
    const rungBefore = s.rung;
    const unlocked = this.recordResult(p1Won);
    this.file.plates++;
    this.persist();

    // Develop a clean plate: the empty laboratory and every burned habit.
    for (const f of this.figs) f.root.visible = false;
    this.chrono.clearExposures();
    this.chrono.render({
      strobe: false, burn: false, snapshot: false, exposureDecay: 1, exposureAmt: 0,
      ghostAmt: 0, ghostTear: 0, flash: 0, safelight: 0, develop: 1, weave: [0, 0], time: this.time,
    });
    ($('print-img') as HTMLImageElement).src = this.chrono.capture();
    for (const f of this.figs) f.root.visible = true;

    if (s.ai) this.say(p1Won ? 'matchLost' : 'matchWon', true);
    $('print-no').textContent = String(this.file.plates).padStart(4, '0');
    const winner = this.nameOf(p1Won ? 0 : 1);
    let title: string;
    let primary: string;
    let code = '';
    if (s.kind === 'versus') {
      title = `Player ${p1Won ? 'one' : 'two'} prevails — ${winner}`;
      primary = 'Rematch';
    } else if (s.kind === 'online') {
      const iWon = this.net?.host ? p1Won : !p1Won;
      title = iWon ? `You prevail — ${winner}` : `Your rival prevails — ${winner}`;
      primary = 'Rematch';
      if (this.net) this.net.rematch = [false, false];
    } else if (s.kind === 'daily') {
      const fight = s.fight ?? 0;
      if (p1Won) {
        const f = m.fighters[0];
        s.score = (s.score ?? 0) + fightScore(f.hp, f.maxHp, m.timer / 60, m.wins[1]);
        s.fight = fight + 1;
      }
      const done = !p1Won || (s.fight ?? 0) >= DAILY_FIGHTS;
      if (done) {
        const rec = this.todayRecord();
        const score = s.score ?? 0;
        if (score > rec.best) rec.best = score;
        this.profile.daily = rec;
        saveProfile(this.profile);
        code = resultCode(rec.key, score);
        title = p1Won ? `Today's examination complete — ${score} points` : `Examination ended at fight ${fight + 1} — ${score} points`;
        primary = 'To the Championship';
      } else {
        const next = CHAR[dailyCard(dayKey())[s.fight ?? 0].id];
        title = `Fight ${fight + 1} of ${DAILY_FIGHTS} won — ${s.score} points`;
        primary = `Next: ${next.name}`;
      }
    } else if (s.kind === 'ladder') {
      if (p1Won && this.profile.ladderCleared && this.profile.rung === 0) {
        title = 'The Ladder is cleared';
        primary = 'Climb again';
      } else if (p1Won) {
        title = `Rung ${ROMAN[rungBefore + 1]} taken`;
        primary = `Climb to rung ${ROMAN[this.profile.rung + 1]}`;
      } else {
        title = `Fallen from rung ${ROMAN[rungBefore + 1]}`;
        primary = 'Climb again from rung I';
      }
    } else {
      title = p1Won ? 'A Study of the Subject — Inconclusive' : 'A Study of the Subject — Complete';
      primary = 'Another match';
    }
    $('print-title').textContent = title;
    $('btn-again').innerHTML = `${escapeHtml(primary)} <kbd>Enter</kbd>`;
    $('print-unlock').innerHTML = unlocked.map((c) => `<p>New subject unsealed: <b>${escapeHtml(c.name)}</b>, ${escapeHtml(c.epithet)}.</p>`).join('') +
      (code ? `<p>Your result code: <b class="code num">${escapeHtml(code)}</b> — send it to your rivals.</p>` : '');

    const figs = $('print-figs');
    figs.innerHTML = '';
    const habits = s.ai ? this.model.habits(4, 0.55).slice(0, 6) : [];
    if (habits.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = s.ai ? 'No reliable habit recorded. The subject is, for now, illegible.' : 'Two subjects, no Examiner: nothing was written down.';
      figs.appendChild(li);
    }
    for (const h of habits) {
      const li = document.createElement('li');
      li.innerHTML = `${escapeHtml(habitSentence(h))} <span class="count">(${habitCount(h)})</span>`;
      figs.appendChild(li);
    }

    const pct = this.meter.calls >= 3 ? `${Math.round(this.meter.rate * 100)}%` : '—';
    const rows: [string, string, boolean?][] = s.ai
      ? [
        ['Result', `${winner} prevailed`],
        ['Plates', `${m.wins[0]}–${m.wins[1]}`],
        ['Decisions observed', String(this.stats.observations)],
        ['Predictability', pct, true],
        ['Reads confirmed', String(this.stats.confirmed), true],
        ['Reads broken', String(this.stats.broken)],
        ['Career', `${this.profile.wins}W · ${this.profile.losses}L`],
      ]
      : [['Result', `${winner} prevailed`], ['Plates', `${m.wins[0]}–${m.wins[1]}`], ['Career', `${this.profile.wins}W · ${this.profile.losses}L`]];
    $('print-stats').innerHTML = rows
      .map(([k, v, red]) => `<dt>${escapeHtml(k)}</dt><dd${red ? ' class="red"' : ''}>${escapeHtml(v)}</dd>`)
      .join('');

    this.mode = 'print';
    this.input.enabled = false;
    this.input.clearMenu();
    this.hud.show(false);
    this.hud.hint(null);
    this.showScreen('print');
  }

  private printPrimary(): void {
    const s = this.session;
    if (!s) return this.toMenu();
    if (s.kind === 'ladder') {
      const r = LADDER[this.profile.rung];
      this.start({ ...s, chars: [s.chars[0], r.id], skill: r.skill, rung: this.profile.rung });
    } else if (s.kind === 'online') {
      this.askRematch();
    } else if (s.kind === 'daily') {
      const fight = s.fight ?? 0;
      if (this.match.matchWinner !== 0 || fight >= DAILY_FIGHTS) {
        this.session = null;
        this.toMenu();
        this.showGlobal();
        return;
      }
      const next = dailyCard(dayKey())[fight];
      this.start({ ...s, chars: [s.chars[0], next.id], skill: next.skill });
    } else if (s.kind === 'random') {
      const opp = ROSTER[Math.floor(Math.random() * ROSTER.length)].id;
      this.start({ ...s, chars: [s.chars[0], opp], skill: 0.4 + Math.random() * 0.3 });
    } else {
      this.start(s);
    }
  }

  // ================================================================ online

  private onlineUi(o: { title: string; code?: string; status: string; join?: boolean; busy?: boolean }): void {
    $('online-title').textContent = o.title;
    $('online-code').textContent = o.code ?? '';
    $('online-code').classList.toggle('hidden', !o.code);
    $('online-status').textContent = o.status;
    $('online-join').classList.toggle('hidden', !o.join);
    $<HTMLButtonElement>('btn-online-connect').disabled = !!o.busy;
  }

  private async openRoom(): Promise<void> {
    this.leaveOnline();
    this.go('online');
    this.onlineUi({ title: 'Host online', status: 'Opening a room with the matchmaker…' });
    try {
      const { code, peer, connected } = await Link.host();
      this.room = peer;
      if (this.screen !== 'online') { peer.destroy(); return; }
      this.onlineUi({ title: 'Host online', code, status: `Send this code to your friend. Waiting for them to join… You fight as ${CHAR[this.onlineChar].name}.` });
      const link = await connected;
      this.room = null;
      if (this.screen !== 'online') { link.close(); return; }
      this.onlineUi({ title: 'Host online', code, status: 'A rival has arrived. Exchanging papers…' });
      link.onMessage = (msg) => {
        if (msg.t !== 'hello') return;
        if (msg.v !== NET_VERSION) {
          link.send({ t: 'bye' });
          this.onlineUi({ title: 'Host online', code, status: 'Your rival is running a different version of TELL. Both of you should reload the page.' });
          return;
        }
        const chars: [CharId, CharId] = [this.onlineChar, msg.char];
        link.send({ t: 'start', chars });
        this.beginOnline(link, true, chars);
      };
      link.onClose = () => this.onlineUi({ title: 'Host online', status: 'Your rival left before the match began.' });
    } catch {
      this.onlineUi({ title: 'Host online', status: 'Could not reach the matchmaker. Check your internet connection and try again.' });
    }
  }

  private showJoin(): void {
    this.leaveOnline();
    this.go('online');
    this.onlineUi({ title: 'Join online', status: `Type the six-letter code your friend sent you. You fight as ${CHAR[this.onlineChar].name}.`, join: true });
    const input = $<HTMLInputElement>('online-input');
    input.value = '';
    input.focus();
  }

  private async joinRoom(): Promise<void> {
    const code = cleanCode($<HTMLInputElement>('online-input').value);
    if (code.length !== 6) {
      this.onlineUi({ title: 'Join online', status: 'A room code is six letters, like KQXMRT.', join: true });
      return;
    }
    this.onlineUi({ title: 'Join online', status: `Looking for room ${code}…`, join: true, busy: true });
    try {
      const link = await Link.join(code);
      if (this.screen !== 'online') { link.close(); return; }
      link.onMessage = (msg) => {
        if (msg.t === 'start') this.beginOnline(link, false, msg.chars);
        if (msg.t === 'bye') this.onlineUi({ title: 'Join online', status: 'The host is running a different version of TELL. Both of you should reload the page.', join: true });
      };
      link.onClose = () => this.onlineUi({ title: 'Join online', status: 'The room closed before the match began.', join: true });
      link.send({ t: 'hello', v: NET_VERSION, char: this.onlineChar });
      this.onlineUi({ title: 'Join online', status: 'Connected. Waiting for the host to begin…', join: true, busy: true });
    } catch {
      this.onlineUi({ title: 'Join online', status: `No room ${code} answered. Check the code, or ask your friend to host again. Some strict networks block direct connections.`, join: true });
    }
  }

  private beginOnline(link: Link, host: boolean, chars: [CharId, CharId]): void {
    this.net = { link, lock: new Lockstep(5), host, epoch: 0, stash: [], stall: 0, hashes: new Map(), desynced: false, rematch: [false, false] };
    link.onMessage = (msg) => this.onNet(msg);
    link.onClose = () => {
      if (this.session?.kind !== 'online') return;
      this.net = null;
      this.toMenu();
      this.hud.caption('Your rival has left the laboratory.', { ms: 3600 });
    };
    this.start({ kind: 'online', chars, ai: false, skill: 0, rung: 0 });
  }

  private onNet(msg: NetMsg): void {
    const n = this.net;
    if (!n) return;
    switch (msg.t) {
      case 'in':
        if (msg.e === n.epoch) n.lock.receive(msg.f, msg.v);
        else if (msg.e > n.epoch) n.stash.push({ e: msg.e ?? 0, f: msg.f, v: msg.v });
        break;
      case 'hash': {
        const mine = n.hashes.get(msg.f);
        if (mine !== undefined && mine !== msg.h && !n.desynced) this.reportDesync();
        else if (mine === undefined) n.hashes.set(-msg.f - 1, msg.h);
        break;
      }
      case 'rematch':
        n.rematch[1] = true;
        if (n.rematch[0]) this.restartOnline();
        else this.hud.caption('Your rival wants a rematch.', { ms: 3000 });
        break;
      case 'bye':
        n.link.close();
        break;
      default:
        break;
    }
  }

  private askRematch(): void {
    const n = this.net;
    if (!n) return this.toMenu();
    n.rematch[0] = true;
    n.link.send({ t: 'rematch' });
    if (n.rematch[1]) this.restartOnline();
    else $('btn-again').innerHTML = 'Waiting for your rival…';
  }

  private restartOnline(): void {
    const n = this.net!;
    n.epoch++;
    n.lock = new Lockstep(5);
    n.hashes.clear();
    n.rematch = [false, false];
    const early = n.stash.filter((x) => x.e === n.epoch);
    n.stash = n.stash.filter((x) => x.e > n.epoch);
    this.start(this.session!);
    for (const x of early) n.lock.receive(x.f, x.v);
  }

  private stateHash(): number {
    let h = 17;
    for (const f of this.match.fighters) {
      h = Math.imul(h ^ Math.round(f.x * 10000), 31) >>> 0;
      h = Math.imul(h ^ f.hp, 31) >>> 0;
      h = Math.imul(h ^ f.frame, 31) >>> 0;
    }
    return h;
  }

  private reportDesync(): void {
    if (!this.net) return;
    this.net.desynced = true;
    this.hud.caption('The two plates no longer match (a desync). Finish the round, then rematch.', { ms: 5000 });
  }

  /** One frame of an online match: send our input, step only when both inputs are in. */
  private onlineStep(): void {
    const n = this.net!;
    const L = n.lock;
    if (L.canSample()) {
      const v = packIntent(this.input.intent());
      this.input.consume();
      n.link.send({ t: 'in', e: n.epoch, f: L.push(v), v });
    }
    if (!L.ready()) {
      if (++n.stall === 40) this.hud.hint('Waiting for your rival…');
      return;
    }
    if (n.stall >= 40) this.hud.hint(null);
    n.stall = 0;
    const [mine, theirs] = L.take();
    this.match.step(n.host ? [mine, theirs] : [theirs, mine]);
    if (L.frame % 120 === 0) {
      const h = this.stateHash();
      n.hashes.set(L.frame, h);
      n.link.send({ t: 'hash', f: L.frame, h });
      const theirsH = n.hashes.get(-L.frame - 1);
      if (theirsH !== undefined && theirsH !== h && !n.desynced) this.reportDesync();
    }
    this.handleEvents(this.match.drainEvents());
    this.updateRound();
  }

  private leaveOnline(): void {
    this.room?.destroy();
    this.room = null;
    const n = this.net;
    this.net = null;
    if (n) {
      n.link.onClose = () => {};
      n.link.send({ t: 'bye' });
      n.link.close();
    }
  }

  // ================================================================ global championship

  private todayRecord(): { key: string; best: number; tries: number } {
    const key = dayKey();
    const d = this.profile.daily;
    return d && d.key === key ? d : { key, best: 0, tries: 0 };
  }

  private showGlobal(): void {
    const key = dayKey();
    const card = dailyCard(key);
    const rec = this.todayRecord();
    const date = new Date(Date.UTC(+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6, 8)));
    $('global-date').textContent = date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    $('global-card').innerHTML = card.map((f, i) => {
      const c = CHAR[f.id];
      return `<li><span class="rung num">${ROMAN[i + 1]}</span><span class="who">${escapeHtml(c.name)}</span><span class="ep">${escapeHtml(c.epithet)}</span></li>`;
    }).join('');
    const code = rec.best > 0 ? resultCode(key, rec.best) : '';
    $('global-best').innerHTML = rec.best > 0
      ? `Your best today: <b>${rec.best}</b> points · <span class="code num" id="global-code">${escapeHtml(code)}</span>`
      : rec.tries > 0 ? `No points yet today after ${rec.tries} attempt${rec.tries > 1 ? 's' : ''}.` : 'You have not sat today\'s examination.';
    $('btn-copy-code').classList.toggle('hidden', !code);
    const rivals = this.profile.rivals.filter((r) => r.key === key);
    const rows = [...rivals.map((r) => ({ name: r.name, score: r.score, me: false })), ...(rec.best > 0 ? [{ name: 'You', score: rec.best, me: true }] : [])]
      .sort((a, b) => b.score - a.score);
    $('global-board').innerHTML = rows.length
      ? rows.map((r, i) => `<li class="${r.me ? 'me' : ''}"><span class="rung num">${i + 1}</span><span class="who">${escapeHtml(r.name)}</span><span class="pts num">${r.score}</span></li>`).join('')
      : '<li class="empty">Paste a rival\'s code below to rank against them.</li>';
    this.feature(card[0].id);
    this.go('global');
  }

  private copyCode(): void {
    const code = document.getElementById('global-code')?.textContent ?? '';
    if (!code) return;
    void navigator.clipboard?.writeText(code).then(
      () => this.hud.caption('Code copied. Send it to your rivals.', { ms: 2200 }),
      () => this.hud.caption(code, { ms: 6000 }),
    );
  }

  private addRival(): void {
    const input = $<HTMLInputElement>('rival-input');
    const raw = input.value.trim();
    const m = raw.match(/^(.*?)[\s,:]*(TELL-\S+)$/i);
    const parsed = m ? parseCode(m[2]) : null;
    if (!m || !parsed) {
      this.hud.caption('That code does not check out. It looks like TELL-20261213-3412-9QK.', { ms: 3200 });
      return;
    }
    if (parsed.key !== dayKey()) {
      this.hud.caption("That code is from another day's examination.", { ms: 3000 });
      return;
    }
    const name = (m[1] || 'Rival').slice(0, 24);
    this.profile.rivals = this.profile.rivals.filter((r) => !(r.key === parsed.key && r.name === name));
    this.profile.rivals.push({ name, key: parsed.key, score: parsed.score });
    saveProfile(this.profile);
    input.value = '';
    this.showGlobal();
  }

  private savePrint(): void {
    const img = $('print-img') as HTMLImageElement;
    const W = 1600;
    const pad = 70;
    const imgH = Math.round((W - pad * 2) * (img.naturalHeight / Math.max(1, img.naturalWidth)));
    const figs = [...$('print-figs').querySelectorAll('li')].map((li) => li.textContent ?? '');
    const H = pad * 2 + 90 + imgH + 50 + figs.length * 40 + 60;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e9e1cf';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#141210';
    g.textAlign = 'center';
    g.font = '44px "IM Fell English SC", Georgia, serif';
    g.fillText($('print-title').textContent ?? '', W / 2, pad + 40);
    g.font = '20px "Special Elite", monospace';
    g.fillText(`TELL · Plate ${$('print-no').textContent}`, W / 2, pad + 76);
    g.drawImage(img, pad, pad + 100, W - pad * 2, imgH);
    g.textAlign = 'left';
    g.font = '26px "IM Fell English", Georgia, serif';
    figs.forEach((t, i) => g.fillText(`Fig. ${i + 1}. — ${t}`, pad, pad + 100 + imgH + 60 + i * 40));
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `tell-plate-${$('print-no').textContent}.png`;
    a.click();
  }

  // ================================================================ visuals

  private animate(): void {
    const m = this.match;
    for (let i = 0; i < 2; i++) {
      const f = m.fighters[i];
      const fig = this.figs[i];
      const { pose, stiffness } = targetPose(f, this.time, this.poseScratch[i]);
      // During hit-stop the figures freeze mid-motion, like a plate.
      if (!m.frozen) fig.chase(pose, stiffness);
      fig.place(f.x, f.facing);
      fig.setWear(this.mode === 'front' ? 0 : 1 - f.hp / f.maxHp);
    }
    this.impacts.update(STEP);
    if (this.mode !== 'front' && this.session) {
      const [a, b] = m.fighters;
      if (this.koCam > 0) {
        this.koCam--;
        this.chrono.follow(m.fighters[this.koWho].x, 1.2, true);
      } else this.chrono.follow((a.x + b.x) / 2, Math.abs(b.x - a.x));
    }

    // Swap the portrait subject once the plate has faded to black.
    if (this.pendingFeature && this.fx.develop < 0.08) {
      this.featured = this.pendingFeature;
      this.pendingFeature = null;
      if (this.mode === 'front') this.enterShowcase();
      if (this.screen === 'title') this.paintNameplate(this.featured);
      this.fx.developTarget = 1;
    }
    if (this.mode === 'front' && this.screen === 'title' && this.frame - this.titleCycle > 60 * 7) {
      this.titleCycle = this.frame;
      const i = ROSTER.findIndex((c) => c.id === this.featured);
      this.feature(ROSTER[(i + 1) % ROSTER.length].id);
    }

    // The prediction ghost.
    const read = this.examiner.read;
    const pl = m.fighters[0];
    let target = 0;
    if (read && this.mode !== 'front' && this.vsAi) {
      if (read.outcome === 'pending') target = 0.95;
      else if (read.outcome === 'confirmed') target = 0;
      else target = this.fx.ghostTear > 0.15 ? 0.8 : 0;
    }
    this.fx.ghost += (target - this.fx.ghost) * (target > this.fx.ghost ? 0.25 : 0.12);
    this.ghostFig.chase(this.ghostTarget, 0.2);
    const ahead = read && (read.predicted === 'dashIn' || read.predicted === 'advance') ? 0.5 :
      read && (read.predicted === 'dashOut' || read.predicted === 'retreat') ? -0.5 : 0.12;
    this.ghostFig.place(pl.x + pl.facing * ahead, pl.facing);

    if (this.burnAt > 0 && this.frame >= this.burnAt) {
      this.burnAt = 0;
      this.burnNext = true;
    }
    this.fx.flash *= 0.86;
    this.fx.shake *= 0.85;
    this.fx.safelight *= 0.94;
    this.fx.ghostTear *= 0.93;
    const rate = this.fx.developTarget < this.fx.develop ? 0.14 : 0.05;
    this.fx.develop += (this.fx.developTarget - this.fx.develop) * rate;
    this.arena.setPortrait(this.mode === 'front' ? 1 : 0);
    this.arena.update(this.time);

    // Strobe cadence: 20 exposures a second, faster during hit-stop and
    // slow motion so the decisive moments are densely recorded.
    this.framesSinceStrobe++;
    const fast = m.frozen || m.slowmo > 0;
    const every = fast ? 2 : 3;
    if (this.framesSinceStrobe >= every) {
      this.framesSinceStrobe = 0;
      this.pendingStrobe = true;
      const recording = m.phase === 'fight' || (m.phase === 'roundOver' && this.afterSnaps > 0);
      if (this.mode === 'play' && recording) {
        // The contact sheet records every other strobe, every strobe in slow motion.
        this.snapCounter = (this.snapCounter + 1) % 2;
        if (this.snapCounter === 0 || fast) {
          this.snapNext = true;
          if (m.phase === 'roundOver') this.afterSnaps--;
        }
      }
      if (this.mode === 'play') this.sound.shutter();
    }
  }

  /** Frame the contact-sheet snapshot on the two fighters, at 16:9. */
  private sheetCrop(): [number, number, number, number] {
    const [a, b] = this.match.fighters;
    const [ax] = this.chrono.uvOf(a.x, 1);
    const [bx] = this.chrono.uvOf(b.x, 1);
    const [, footY] = this.chrono.uvOf(0, -0.1);
    const w = Math.min(1, Math.max(0.42, Math.abs(bx - ax) + 0.26));
    const h = w;
    const cx = Math.min(1 - w / 2, Math.max(w / 2, (ax + bx) / 2));
    const y0 = Math.min(1 - h, Math.max(0, footY - 0.02));
    return [cx - w / 2, y0, w, h];
  }

  private renderFrame(): void {
    const s = this.fx.shake;
    const weave: [number, number] = [
      (Math.sin(this.time * 13.1) * 0.0004 + (Math.random() - 0.5) * 0.0005) + (Math.random() - 0.5) * s * 0.012,
      (Math.sin(this.time * 9.7) * 0.0006) + (Math.random() - 0.5) * s * 0.012,
    ];
    const frozen = this.mode === 'pause' || this.mode === 'sheet' || this.mode === 'print';
    const front = this.mode === 'front';
    this.chrono.render({
      strobe: this.pendingStrobe && !frozen,
      burn: this.burnNext,
      snapshot: this.snapNext && !frozen,
      exposureDecay: front ? 0.82 : 0.7,
      exposureAmt: 1,
      ghostAmt: this.fx.ghost,
      ghostTear: this.fx.ghostTear,
      flash: this.fx.flash,
      safelight: this.fx.safelight,
      develop: this.fx.develop,
      weave,
      time: this.time,
      crop: this.sheetCrop(),
    });
    this.pendingStrobe = false;
    this.burnNext = false;
    this.snapNext = false;
  }
}

/** The bottom key guide for one player on the whole keyboard, or two sharing it. */
function stripFor(layout: 'solo' | 'versus', me: 0 | 1): StripGroup[] {
  const pause = { caps: ['Esc'], codes: ['Escape', 'KeyP'], does: 'Pause' };
  if (layout === 'solo') {
    return [{
      keys: [
        { caps: ['A', 'D'], codes: ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'], does: 'Move' },
        { caps: ['Shift'], codes: ['ShiftLeft', 'ShiftRight'], does: 'Dash · or tap twice' },
        { caps: ['S'], codes: ['KeyS', 'ArrowDown'], does: 'Guard' },
        { caps: ['J'], codes: ['KeyJ'], does: 'Strike' },
        { caps: ['K'], codes: ['KeyK'], does: 'Heavy' },
        { caps: ['L'], codes: ['KeyL'], does: 'Sweep' },
        { caps: ['Space'], codes: ['Space'], does: 'Parry' },
        { caps: ['I'], codes: ['KeyI', 'KeyE'], does: 'Power', power: me },
        pause,
      ],
    }];
  }
  return [
    {
      label: 'P1',
      keys: [
        { caps: ['A', 'D'], codes: ['KeyA', 'KeyD'], does: 'Move' },
        { caps: ['Q'], codes: ['KeyQ', 'ShiftLeft'], does: 'Dash' },
        { caps: ['S'], codes: ['KeyS'], does: 'Guard' },
        { caps: ['F', 'G', 'H'], codes: ['KeyF', 'KeyG', 'KeyH'], does: 'Strike · Heavy · Sweep' },
        { caps: ['W'], codes: ['KeyW'], does: 'Parry' },
        { caps: ['R'], codes: ['KeyR', 'KeyE'], does: 'Power', power: 0 },
      ],
    },
    { keys: [pause] },
    {
      label: 'P2',
      keys: [
        { caps: ['←', '→'], codes: ['ArrowLeft', 'ArrowRight'], does: 'Move' },
        { caps: ['R-Shift'], codes: ['ShiftRight', 'Numpad0'], does: 'Dash' },
        { caps: ['↓'], codes: ['ArrowDown'], does: 'Guard' },
        { caps: [',', '.', '/'], codes: ['Comma', 'Period', 'Slash', 'Numpad1', 'Numpad2', 'Numpad3'], does: 'Strike · Heavy · Sweep' },
        { caps: ['↑'], codes: ['ArrowUp'], does: 'Parry' },
        { caps: [';'], codes: ['Semicolon', 'Quote', 'Numpad4'], does: 'Power', power: 1 },
      ],
    },
  ];
}

/** A photographed place that is home to neither fighter, so a power has somewhere to drag the fight. */
function neutralGround(chars: [CharId, CharId] | CharId[]): LocationId {
  const homes = new Set(chars.map((c) => HOME[c]));
  const open = (['street', 'club', 'rooftop'] as LocationId[]).filter((l) => !homes.has(l));
  return open.length ? open[(chars[0].length + chars[1].length) % open.length] : HOME[chars[1]];
}
