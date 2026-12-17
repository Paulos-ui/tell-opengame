import * as THREE from 'three';
import { HANDHELD } from '../device';

/**
 * The motion-study laboratory: a black backdrop ruled with a white grid
 * (the classic way of measuring a moving body), a plank floor with a
 * measured track, arc lamps, and a plate camera on a tripod.
 */

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function backdropTexture(): THREE.CanvasTexture {
  const W = 2048;
  const H = 896;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(11);
  g.fillStyle = '#131211';
  g.fillRect(0, 0, W, H);
  // Uneven painted cloth.
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(255,250,240,${r() * 0.018})`;
    g.fillRect(r() * W, r() * H, 20 + r() * 120, 2 + r() * 30);
  }
  const cell = 64;
  g.lineCap = 'round';
  const line = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    g.strokeStyle = `rgba(232,224,206,${0.5 + r() * 0.25})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0 + (r() - 0.5) * 2, y0 + (r() - 0.5) * 2);
    const midX = (x0 + x1) / 2 + (r() - 0.5) * 3;
    const midY = (y0 + y1) / 2 + (r() - 0.5) * 3;
    g.quadraticCurveTo(midX, midY, x1 + (r() - 0.5) * 2, y1 + (r() - 0.5) * 2);
    g.stroke();
  };
  for (let x = 0; x <= W; x += cell) line(x, 0, x, H, (x / cell) % 5 === 0 ? 3.2 : 1.6);
  for (let y = H; y >= 0; y -= cell) line(0, y, W, y, ((H - y) / cell) % 5 === 0 ? 3.2 : 1.6);
  g.fillStyle = 'rgba(232,224,206,0.85)';
  g.font = '600 26px "IM Fell English SC", Georgia, serif';
  g.textAlign = 'center';
  for (let i = 0; i <= W / cell; i += 2) g.fillText(String(i), i * cell + cell / 2, 34);
  g.textAlign = 'left';
  for (let j = 1; j < H / cell; j += 2) g.fillText(String(j), 10, H - j * cell + 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function floorTexture(): THREE.CanvasTexture {
  const W = 2048;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(23);
  // Planks run left-right, along the track.
  const plank = 64;
  for (let y = 0; y < H; y += plank) {
    const v = 26 + Math.floor(r() * 12);
    g.fillStyle = `rgb(${v + 6},${v + 2},${v - 2})`;
    g.fillRect(0, y, W, plank);
    for (let k = 0; k < 30; k++) {
      g.strokeStyle = `rgba(0,0,0,${0.1 + r() * 0.15})`;
      g.lineWidth = 1;
      const yy = y + r() * plank;
      g.beginPath();
      g.moveTo(0, yy);
      g.lineTo(W, yy + (r() - 0.5) * 6);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(0, y, W, 2);
    // Staggered butt joints.
    const jx = r() * W;
    g.fillRect(jx, y, 2, plank);
  }
  // The measured track: a chalk strip with tick marks every 10 cm.
  const ty = H * 0.5;
  g.fillStyle = 'rgba(222,212,190,0.12)';
  g.fillRect(0, ty - 70, W, 140);
  g.strokeStyle = 'rgba(232,224,206,0.55)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, ty - 70);
  g.lineTo(W, ty - 70);
  g.moveTo(0, ty + 70);
  g.lineTo(W, ty + 70);
  g.stroke();
  const perMetre = W / 14;
  for (let i = 0; i <= 140; i++) {
    const x = i * (perMetre / 10);
    const major = i % 10 === 0;
    g.lineWidth = major ? 3 : 1.5;
    g.beginPath();
    g.moveTo(x, ty + 70);
    g.lineTo(x, ty + 70 - (major ? 40 : 16));
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function brass(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0xa8854a, metalness: 0.9, roughness: 0.35 });
}

function tripodCamera(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 0.55 });
  const black = new THREE.MeshStandardMaterial({ color: 0x141312, roughness: 0.6 });
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.5, 8), wood);
    const a = (i / 3) * Math.PI * 2;
    leg.position.set(Math.cos(a) * 0.22, 0.72, Math.sin(a) * 0.22);
    leg.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
    g.add(leg);
  }
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.32), wood);
  body.position.y = 1.58;
  g.add(body);
  const bellows = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.3, 4, 1, true), black);
  bellows.rotation.set(0, Math.PI / 4, Math.PI / 2);
  bellows.position.set(0.3, 1.58, 0);
  g.add(bellows);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.14, 20), brass());
  lens.rotation.z = Math.PI / 2;
  lens.position.set(0.5, 1.58, 0);
  g.add(lens);
  g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return g;
}

function arcLamp(): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x1c1b19, roughness: 0.5, metalness: 0.6 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 3.2, 10), iron);
  pole.position.y = 1.6;
  g.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.06, 16), iron);
  base.position.y = 0.03;
  g.add(base);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.32, 20, 1, true), iron);
  hood.position.set(0, 3.15, 0.15);
  hood.rotation.x = -1.2;
  g.add(hood);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff4dc }),
  );
  glow.position.set(0, 3.08, 0.22);
  g.add(glow);
  return g;
}

/** Numbered placards hung above the backdrop, as in the motion-study sheds. */
function placards(): THREE.Group {
  const g = new THREE.Group();
  let n = 0;
  for (let i = 1; i <= 12; i++) {
    // Leave the centre clear for the instruments.
    if (i === 6 || i === 7) continue;
    n++;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#e8e0ce';
    x.fillRect(0, 0, 96, 128);
    x.strokeStyle = '#1a1816';
    x.lineWidth = 6;
    x.strokeRect(6, 6, 84, 116);
    x.fillStyle = '#1a1816';
    x.font = '600 64px "IM Fell English SC", Georgia, serif';
    x.textAlign = 'center';
    x.fillText(String(n), 48, 86);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.24), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
    card.position.set(-3.85 + (i - 1) * 0.7, 2.62, -1.75);
    card.rotation.z = (Math.sin(i * 7.1) * 0.04);
    g.add(card);
  }
  return g;
}

export type LocationId = 'studio' | 'street' | 'club' | 'rooftop';

interface LocationDef {
  name: string;
  /** Backdrop photograph in public/arenas, or null for the built studio. */
  image: string | null;
  /** Height of the horizon in the image, from the top (0–1). */
  horizon: number;
  key: [number, number];
  keyPos: [number, number, number];
  rim: [number, number];
  sky: number;
  ground: number;
  hemi: number;
  dust: number;
  shadow: number;
}

/** The four places a fight can happen. Lights are matched to each photograph. */
export const LOCATIONS: Record<LocationId, LocationDef> = {
  studio: { name: 'The Laboratory', image: null, horizon: 0.5, key: [0xfff1d8, 220], keyPos: [-4, 7.5, 7], rim: [0xdfe6ff, 1.6], sky: 0x9a8f80, ground: 0x0b0a09, hemi: 0.35, dust: 0xfff2dc, shadow: 0.5 },
  street: { name: 'Gaslight Row', image: 'arenas/street.jpg', horizon: 0.57, key: [0xffb36b, 190], keyPos: [-5, 6.5, 6], rim: [0x6f8cff, 3.2], sky: 0x2b3d70, ground: 0x1c120a, hemi: 0.75, dust: 0xbfd0ff, shadow: 0.55 },
  club: { name: 'The Blackfriars Club', image: 'arenas/club.jpg', horizon: 0.6, key: [0xffc27c, 230], keyPos: [-3, 7.5, 6.5], rim: [0x8aa6ff, 1.6], sky: 0x7a5236, ground: 0x24140a, hemi: 0.7, dust: 0xffe2b8, shadow: 0.6 },
  rooftop: { name: 'The Rooftops', image: 'arenas/rooftop.jpg', horizon: 0.4, key: [0xffa765, 200], keyPos: [6, 5, -2], rim: [0xffc690, 3.6], sky: 0xc89ab8, ground: 0x6a4030, hemi: 1.35, dust: 0xffd8b0, shadow: 0.5 },
};

export interface Arena {
  group: THREE.Group;
  key: THREE.SpotLight;
  dust: THREE.Points;
  location: LocationId;
  /** Swap the setting: photograph, floor and the colour of every light. */
  setLocation(id: LocationId): void;
  update(time: number): void;
  /** 0 = fight lighting, 1 = studio portrait lighting for the menus. */
  setPortrait(amount: number): void;
}

/** Full 4K backdrops would cost a phone over 130 MB of video memory; 1080p is enough for its screen. */
function halfSize(url: string): THREE.Texture {
  const t = new THREE.Texture();
  new THREE.ImageLoader().load(url, (img) => {
    const c = document.createElement('canvas');
    c.width = 1920;
    c.height = 1080;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    t.image = c;
    t.needsUpdate = true;
  });
  return t;
}

export function buildArena(scene: THREE.Scene): Arena {
  const group = new THREE.Group();

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 7),
    new THREE.MeshStandardMaterial({ map: backdropTexture(), roughness: 1 }),
  );
  backdrop.position.set(0, 3.2, -1.9);
  backdrop.receiveShadow = true;
  group.add(backdrop);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 8),
    new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.82 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 2);
  floor.receiveShadow = true;
  group.add(floor);

  const cam = tripodCamera();
  cam.position.set(-5.3, 0, 2.6);
  cam.rotation.y = -0.5;
  group.add(cam);

  const lampL = arcLamp();
  lampL.position.set(-4.7, 0, -0.9);
  lampL.rotation.y = 0.5;
  group.add(lampL);
  const lampR = arcLamp();
  lampR.position.set(4.7, 0, -0.9);
  lampR.rotation.y = -0.5;
  group.add(lampR);

  group.add(placards());
  scene.add(group);

  // Photographed locations: a 4K backdrop far behind the fighters, with the
  // image's own ground showing through and a shadow catcher on the floor.
  const BACK_Z = -8;
  const BACK_W = 22;
  const BACK_H = BACK_W * 9 / 16;
  const EYE = 1.6;
  const photoGroup = new THREE.Group();
  const backMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(BACK_W, BACK_H), backMat);
  photo.position.z = BACK_Z;
  photoGroup.add(photo);
  const catcherMat = new THREE.ShadowMaterial({ opacity: 0.5 });
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), catcherMat);
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.set(0, 0.002, 1);
  catcher.receiveShadow = true;
  photoGroup.add(catcher);
  photoGroup.visible = false;
  scene.add(photoGroup);
  const loader = new THREE.TextureLoader();
  const textures = new Map<string, THREE.Texture>();
  const photoTexture = (url: string): THREE.Texture => {
    let t = textures.get(url);
    if (!t) {
      t = HANDHELD ? halfSize(url) : loader.load(url);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      textures.set(url, t);
    }
    return t;
  };
  // Warm the cache so the first switch is instant.
  for (const l of Object.values(LOCATIONS)) if (l.image) photoTexture(l.image);

  // Lighting: hard key from upper front-left (casts the shadows that sell
  // the figures as solid), a cool rim from behind to separate them from the
  // black cloth, and very little fill — the look of an arc-lit studio.
  const key = new THREE.SpotLight(0xfff1d8, 220, 30, 0.55, 0.45, 1.6);
  key.position.set(-4, 7.5, 7);
  key.target.position.set(0, 0.8, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);

  const rim = new THREE.DirectionalLight(0xdfe6ff, 1.6);
  rim.position.set(3, 4, -6);
  scene.add(rim);

  const fill = new THREE.HemisphereLight(0x9a8f80, 0x0b0a09, 0.35);
  scene.add(fill);

  const lampGlow = new THREE.PointLight(0xffe7c0, 6, 7, 2);
  lampGlow.position.set(4.6, 3, -0.6);
  scene.add(lampGlow);
  const lampGlow2 = lampGlow.clone();
  lampGlow2.position.x = -4.6;
  scene.add(lampGlow2);

  // Portrait lighting for the menus: a narrow beauty spot from camera right and a
  // hard back light that draws a bright line around the silhouette.
  const beauty = new THREE.SpotLight(0xfff4e2, 0, 14, 0.32, 0.55, 1.4);
  beauty.position.set(2.6, 3.6, 4.2);
  beauty.target.position.set(0, 1.15, 0);
  scene.add(beauty, beauty.target);
  const back = new THREE.SpotLight(0xe8eeff, 0, 12, 0.4, 0.6, 1.2);
  back.position.set(-1.6, 3.2, -1.4);
  back.target.position.set(0, 1.2, 0);
  scene.add(back, back.target);
  let portrait = 0;

  for (const l of [key, rim, fill, lampGlow, lampGlow2, beauty, back]) l.layers.enableAll();

  // Dust drifting through the lamp light.
  const N = 380;
  const pos = new Float32Array(N * 3);
  const r = rng(5);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (r() - 0.5) * 10;
    pos[i * 3 + 1] = r() * 4;
    pos[i * 3 + 2] = (r() - 0.5) * 4 + 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: 0xfff2dc, size: 0.018, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  scene.add(dust);

  let location: LocationId = 'studio';
  let keyBase = 220;
  const setLocation = (id: LocationId) => {
    location = id;
    const L = LOCATIONS[id];
    group.visible = !L.image;
    photoGroup.visible = !!L.image;
    if (L.image) {
      backMat.map = photoTexture(L.image);
      backMat.needsUpdate = true;
      // Put the photograph's horizon at the camera's eye height.
      photo.position.y = EYE + L.horizon * BACK_H - BACK_H / 2;
      catcherMat.opacity = L.shadow;
    }
    key.color.setHex(L.key[0]);
    keyBase = L.key[1];
    key.position.set(...L.keyPos);
    rim.color.setHex(L.rim[0]);
    rim.intensity = L.rim[1];
    fill.color.setHex(L.sky);
    fill.groundColor.setHex(L.ground);
    fill.intensity = L.hemi;
    lampGlow.visible = lampGlow2.visible = !L.image;
    (dust.material as THREE.PointsMaterial).color.setHex(L.dust);
  };

  return {
    group,
    key,
    dust,
    get location() {
      return location;
    },
    setLocation,
    update(time: number) {
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < N; i++) {
        let y = p.getY(i) + 0.0012 + Math.sin(time * 0.7 + i) * 0.0006;
        if (y > 4) y = 0;
        p.setY(i, y);
        p.setX(i, p.getX(i) + Math.sin(time * 0.3 + i * 1.7) * 0.0009);
      }
      p.needsUpdate = true;
      // Arc lamps never burn perfectly steady.
      const flicker = 1 + Math.sin(time * 37) * 0.012 + Math.sin(time * 91) * 0.008;
      key.intensity = keyBase * flicker * (1 - portrait * 0.45);
      const soft = photoGroup.visible ? 0.45 : 1;
      beauty.intensity = 140 * portrait * flicker * soft;
      back.intensity = 160 * portrait * soft;
    },
    setPortrait(amount: number) {
      portrait += (amount - portrait) * 0.05;
    },
  };
}
