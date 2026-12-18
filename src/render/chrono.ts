import * as THREE from 'three';
import { HANDHELD } from '../device';
import { ACCUM_FRAG, FILM_FRAG, FULLSCREEN_VERT } from './shaders';

const DEG = Math.PI / 180;

export const LAYER = { scene: 0, subject: 1, ghost: 2, examiner: 3 } as const;

export interface FrameParams {
  /** Fire the strobe: add the current pose of both figures to the plate. */
  strobe: boolean;
  /** Burn the subject's current pose into the permanent habit plate. */
  burn: boolean;
  /** Keep a small copy of this frame for the contact sheet. */
  snapshot: boolean;
  exposureDecay: number;
  exposureAmt: number;
  ghostAmt: number;
  ghostTear: number;
  flash: number;
  safelight: number;
  develop: number;
  weave: [number, number];
  time: number;
  /** Region of the frame (uv x, y, w, h) the contact-sheet snapshot keeps. */
  crop?: [number, number, number, number];
}

export const SHEET_FRAMES = 12;

/**
 * Quality tiers. Tier 0 renders at the display's native resolution up to a
 * device pixel ratio of 2 — a full 3840×2160 frame on a 4K screen.
 */
export const QUALITY = [
  // Ultra renders a full 3840-pixel-wide frame on any screen and scales it down.
  { name: 'Ultra (4K)', maxDpr: 2, samples: 4, halation: true, shadow: 4096, width: 3840 },
  { name: 'High', maxDpr: 1.5, samples: 4, halation: true, shadow: 2048, width: 0 },
  { name: 'Medium', maxDpr: 1.0, samples: 4, halation: true, shadow: 1024, width: 0 },
  { name: 'Low', maxDpr: 0.85, samples: 0, halation: false, shadow: 1024, width: 0 },
  { name: 'Lowest', maxDpr: 0.65, samples: 0, halation: false, shadow: 512, width: 0 },
];

export interface CameraView {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
}

/** The fight is shot wide from the gallery; menus close in on one subject like a studio portrait. */
export const VIEWS = {
  fight: { pos: [0, 1.6, 10.6], look: [0, 1.1, 0], fov: 21 } as CameraView,
  portrait: { pos: [-1.0, 1.1, 6.5], look: [-1.0, 0.98, 0], fov: 24 } as CameraView,
};

function rt(w: number, h: number, opts: { samples?: number; float?: boolean } = {}): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    type: opts.float ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: opts.samples ?? 0,
    depthBuffer: true,
  });
}

/**
 * Chronophotographic renderer.
 *
 * Each frame the lab is rendered with both figures, and separately the
 * figures alone. On every strobe tick the figures-only image is added to a
 * slowly fading exposure buffer — so a fast motion leaves a fan of discrete
 * past poses, as on Marey's plates. A second buffer never fades: it collects
 * every moment the subject repeated a habit. The film pass composites all of
 * it and develops the result as an old photographic print.
 */
export class ChronoRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private w = 1;
  private h = 1;
  private rtScene!: THREE.WebGLRenderTarget;
  private rtLive!: THREE.WebGLRenderTarget;
  private rtSubject!: THREE.WebGLRenderTarget;
  private rtGhost!: THREE.WebGLRenderTarget;
  private exp: THREE.WebGLRenderTarget[] = [];
  private plate: THREE.WebGLRenderTarget[] = [];
  readonly sheet: THREE.WebGLRenderTarget[] = [];
  private sheetIndex = 0;
  sheetCount = 0;

  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private accumMat: THREE.ShaderMaterial;
  readonly filmMat: THREE.ShaderMaterial;
  private frameSeed = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = true;

    this.camera = new THREE.PerspectiveCamera(21, 16 / 9, 0.1, 60);
    this.camera.position.set(0, 1.6, 10.6);
    this.camera.lookAt(0, 1.1, 0);

    this.accumMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: ACCUM_FRAG,
      uniforms: { tPrev: { value: null }, tSrc: { value: null }, decay: { value: 1 }, gain: { value: 1 } },
      depthTest: false,
      depthWrite: false,
    });
    this.filmMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FILM_FRAG,
      uniforms: {
        tScene: { value: null }, tLive: { value: null }, tExp: { value: null }, tPlate: { value: null }, tGhost: { value: null },
        resolution: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, frameSeed: { value: 0 },
        weave: { value: new THREE.Vector2() }, flash: { value: 0 }, ghostAmt: { value: 0 }, ghostTear: { value: 0 },
        safelight: { value: 0 }, develop: { value: 1 }, exposureAmt: { value: 1 }, mono: { value: 0 },
        crop: { value: new THREE.Vector4(0, 0, 1, 1) }, halation: { value: 1 }, grain: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.filmMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    for (let i = 0; i < SHEET_FRAMES; i++) this.sheet.push(rt(480, 270));
    this.resize();
  }

  /** 0 = native 4K … 4 = lightest. Lowered automatically on slow machines when set to auto. */
  quality = 0;
  /** Called when the shadow map size should change for the new tier. */
  onShadowSize: ((size: number) => void) | null = null;

  setQuality(q: number): void {
    const next = Math.max(0, Math.min(QUALITY.length - 1, q));
    if (next === this.quality && this.w > 1) return;
    this.quality = next;
    const Q = QUALITY[next];
    this.filmMat.uniforms.halation.value = Q.halation ? 1 : 0;
    this.onShadowSize?.(Q.shadow);
    this.w = this.h = 0;
    this.resize();
  }

  /** The size of the frame actually being rendered, for the settings screen. */
  pixelSize(): string {
    return `${this.w} × ${this.h}`;
  }

  // ---- camera

  private view: CameraView = VIEWS.fight;
  private camPos = new THREE.Vector3(...VIEWS.fight.pos);
  private camLook = new THREE.Vector3(...VIEWS.fight.look);
  private camFov = VIEWS.fight.fov;
  /** Kick toward the subject on a heavy blow; decays by itself. */
  punch = 0;

  /**
   * The fight camera follows the pair like a camera operator: it closes in
   * when they trade blows up close, pulls out when they separate, and never
   * pans past the photographed set.
   */
  follow(mid: number, gap: number, close = false): void {
    const g = Math.max(1.2, Math.min(6.2, gap));
    const z = close ? 7.4 : 8.9 + g * 0.5;
    const aspect = this.h > 0 ? Math.min(1.78, this.w / this.h) : 1.78;
    const half = Math.tan((VIEWS.fight.fov / 2) * DEG) * z * aspect;
    const lim = Math.max(0, 3.55 - half);
    const x = Math.max(-lim, Math.min(lim, mid));
    this.view = { pos: [x + 0.4, close ? 1.15 : 1.5, z], look: [x, close ? 0.75 : 1.02, 0], fov: VIEWS.fight.fov };
  }

  setView(v: CameraView, instant = false): void {
    this.view = v;
    if (instant) {
      this.camPos.set(...v.pos);
      this.camLook.set(...v.look);
      this.camFov = v.fov;
    }
  }

  /** Glide toward the current view; narrow windows widen the lens so the subject stays in frame. */
  updateCamera(dt: number): void {
    const k = 1 - Math.exp(-dt * 3.2);
    const aspect = this.w / this.h;
    const v = this.view;
    const shift = v === VIEWS.portrait && aspect < 1.25 ? 0.95 : 0;
    const tp = new THREE.Vector3(v.pos[0] + shift, v.pos[1], v.pos[2]);
    const tl = new THREE.Vector3(v.look[0] + shift, v.look[1], v.look[2]);
    this.camPos.lerp(tp, k);
    this.camLook.lerp(tl, k);
    this.camFov += (v.fov - this.camFov) * k;
    this.camera.position.copy(this.camPos);
    if (this.punch > 0.001) {
      this.camera.position.lerp(this.camLook, this.punch * 0.14);
      this.punch *= Math.exp(-dt * 7);
    }
    this.camera.lookAt(this.camLook);
    const fov = aspect < 1.7 ? this.camFov * (1.7 / aspect) ** 0.85 : this.camFov;
    if (Math.abs(this.camera.fov - fov) > 1e-4) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(): void {
    const Q = QUALITY[this.quality];
    // A phone has few CSS pixels, so it can afford a higher ratio at every tier.
    let dpr = Math.min(window.devicePixelRatio || 1, Q.maxDpr * (HANDHELD ? 1.3 : 1));
    if (Q.width && !HANDHELD) dpr = Math.max(dpr, Math.min(2.5, Q.width / Math.max(1, window.innerWidth)));
    const w = Math.max(320, Math.floor(window.innerWidth * dpr));
    const h = Math.max(180, Math.floor(window.innerHeight * dpr));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateCamera(0);

    for (const t of [this.rtScene, this.rtLive, this.rtSubject, this.rtGhost, ...this.exp, ...this.plate]) t?.dispose();
    this.rtScene = rt(w, h, { samples: Q.samples });
    // Figures-only passes feed soft ghosts, so half resolution is plenty.
    const hw = Math.floor(w / 2);
    const hh = Math.floor(h / 2);
    this.rtLive = rt(hw, hh);
    this.rtSubject = rt(hw, hh);
    this.rtGhost = rt(hw, hh);
    this.exp = [rt(hw, hh, { float: true }), rt(hw, hh, { float: true })];
    this.plate = [rt(hw, hh, { float: true }), rt(hw, hh, { float: true })];
    this.clearExposures();
    this.clearPlate();
  }

  private clear(t: THREE.WebGLRenderTarget): void {
    this.renderer.setRenderTarget(t);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, true, true);
  }

  clearExposures(): void {
    for (const t of this.exp) this.clear(t);
    this.renderer.setRenderTarget(null);
  }

  clearPlate(): void {
    for (const t of this.plate) this.clear(t);
    this.renderer.setRenderTarget(null);
  }

  clearSheet(): void {
    for (const t of this.sheet) this.clear(t);
    this.sheetIndex = 0;
    this.sheetCount = 0;
    this.renderer.setRenderTarget(null);
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  private accumulate(pair: THREE.WebGLRenderTarget[], src: THREE.Texture, decay: number, gain: number): void {
    const u = this.accumMat.uniforms;
    u.tPrev.value = pair[0].texture;
    u.tSrc.value = src;
    u.decay.value = decay;
    u.gain.value = gain;
    this.pass(this.accumMat, pair[1]);
    pair.reverse();
  }

  private renderLayers(target: THREE.WebGLRenderTarget, layers: number[], clear: number, alpha: number): void {
    this.camera.layers.disableAll();
    for (const l of layers) this.camera.layers.enable(l);
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(clear, alpha);
    this.renderer.render(this.scene, this.camera);
  }

  render(p: FrameParams): void {
    const r = this.renderer;
    r.shadowMap.needsUpdate = true;
    this.renderLayers(this.rtScene, [LAYER.scene, LAYER.subject, LAYER.examiner], 0x0c0b0a, 1);
    this.renderLayers(this.rtLive, [LAYER.subject, LAYER.examiner], 0x000000, 0);

    if (p.strobe) this.accumulate(this.exp, this.rtLive.texture, p.exposureDecay, 0.5);
    if (p.burn) {
      this.renderLayers(this.rtSubject, [LAYER.subject], 0x000000, 0);
      this.accumulate(this.plate, this.rtSubject.texture, 1, 0.3);
    }
    if (p.ghostAmt > 0.001) this.renderLayers(this.rtGhost, [LAYER.ghost], 0x000000, 0);
    else this.clear(this.rtGhost);

    if (p.strobe) this.frameSeed = (this.frameSeed + 1) % 1000;
    const u = this.filmMat.uniforms;
    u.tScene.value = this.rtScene.texture;
    u.tLive.value = this.rtLive.texture;
    u.tExp.value = this.exp[0].texture;
    u.tPlate.value = this.plate[0].texture;
    u.tGhost.value = this.rtGhost.texture;
    u.time.value = p.time;
    u.frameSeed.value = this.frameSeed + Math.floor(p.time * 24) * 0.37;
    u.weave.value.set(p.weave[0], p.weave[1]);
    u.flash.value = p.flash;
    u.ghostAmt.value = p.ghostAmt;
    u.ghostTear.value = p.ghostTear;
    u.safelight.value = p.safelight;
    u.develop.value = p.develop;
    u.exposureAmt.value = p.exposureAmt;

    if (p.snapshot) {
      u.resolution.value.set(480, 270);
      const c = p.crop ?? [0, 0, 1, 1];
      u.crop.value.set(c[0], c[1], c[2], c[3]);
      this.pass(this.filmMat, this.sheet[this.sheetIndex]);
      u.crop.value.set(0, 0, 1, 1);
      this.sheetIndex = (this.sheetIndex + 1) % SHEET_FRAMES;
      this.sheetCount++;
    }
    u.resolution.value.set(this.w, this.h);
    this.pass(this.filmMat, null);
  }

  /** Contact-sheet frames as canvases, oldest first. */
  sheetImages(): HTMLCanvasElement[] {
    const out: HTMLCanvasElement[] = [];
    const n = Math.min(this.sheetCount, SHEET_FRAMES);
    const buf = new Uint8Array(480 * 270 * 4);
    for (let i = 0; i < n; i++) {
      const idx = (this.sheetIndex - n + i + SHEET_FRAMES * 2) % SHEET_FRAMES;
      this.renderer.readRenderTargetPixels(this.sheet[idx], 0, 0, 480, 270, buf);
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 270;
      const g = c.getContext('2d')!;
      const img = g.createImageData(480, 270);
      // WebGL rows run bottom-up.
      for (let y = 0; y < 270; y++) img.data.set(buf.subarray((269 - y) * 480 * 4, (270 - y) * 480 * 4), y * 480 * 4);
      g.putImageData(img, 0, 0);
      out.push(c);
    }
    return out;
  }

  /** Screen-space uv of a world point. */
  uvOf(x: number, y: number): [number, number] {
    const v = new THREE.Vector3(x, y, 0).project(this.camera);
    return [v.x * 0.5 + 0.5, v.y * 0.5 + 0.5];
  }

  /** Read the canvas as an image. Call straight after render() in the same frame. */
  capture(): string {
    return this.renderer.domElement.toDataURL('image/jpeg', 0.9);
  }
}
