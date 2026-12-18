import * as THREE from 'three';
import { HANDHELD } from '../device';
import type { Extra, Look, Skin } from '../roster';
import { JOINTS, clonePose, lerpPose, POSES, type Joint, type Pose } from './poses';

const DEG = Math.PI / 180;

interface Materials {
  body: THREE.Material;
  joint: THREE.Material;
  accent: THREE.Material;
  detail: THREE.Material;
  cloth: THREE.Material;
  glass: THREE.Material;
  /** Human: shirt, trousers, hair. Alias the body when a look has none. */
  top: THREE.Material;
  legs: THREE.Material;
  hair: THREE.Material;
  /** Brass for the diving helmet; emissive for alien glow. */
  brass: THREE.Material;
  glow: THREE.Material;
}

/** Procedural surface: grain, stitching, brushed metal or glaze, drawn once per skin. */
function surface(skin: Skin, seed: number, stripes: boolean, stripeColor: number): THREE.CanvasTexture {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, N, N);

  if (skin === 'wood') {
    for (let i = 0; i < 140; i++) {
      const y = rnd() * N;
      g.strokeStyle = `rgba(110,82,56,${0.04 + rnd() * 0.14})`;
      g.lineWidth = 0.6 + rnd() * 2.4;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= N; x += 16) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 4 + (rnd() - 0.5) * 2);
      g.stroke();
    }
  } else if (skin === 'brass' || skin === 'iron') {
    for (let i = 0; i < 400; i++) {
      const y = rnd() * N;
      g.strokeStyle = `rgba(60,50,30,${0.03 + rnd() * 0.06})`;
      g.lineWidth = 0.5 + rnd();
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(N, y + (rnd() - 0.5) * 6);
      g.stroke();
    }
    // Rivets and panel seams.
    g.fillStyle = 'rgba(40,30,15,0.35)';
    for (let i = 0; i < 6; i++) {
      const y = (i + 0.5) * (N / 6);
      g.fillRect(0, y, N, 2);
      for (let x = 12; x < N; x += 42) {
        g.beginPath();
        g.arc(x, y + 9, 3.2, 0, Math.PI * 2);
        g.fill();
      }
    }
  } else if (skin === 'leather' || skin === 'linen') {
    const weave = skin === 'linen' ? 3 : 7;
    for (let y = 0; y < N; y += weave) {
      g.fillStyle = `rgba(90,70,50,${0.03 + rnd() * 0.05})`;
      g.fillRect(0, y, N, 1);
    }
    for (let x = 0; x < N; x += weave) {
      g.fillStyle = `rgba(90,70,50,${0.02 + rnd() * 0.04})`;
      g.fillRect(x, 0, 1, N);
    }
    // Stitched seam down the middle.
    g.strokeStyle = 'rgba(70,50,30,0.5)';
    g.setLineDash([7, 6]);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(N / 2, 0);
    g.lineTo(N / 2, N);
    g.stroke();
    g.setLineDash([]);
  } else if (skin === 'flesh') {
    // Skin: soft blotches of warmth and fine pores, nothing that reads as a pattern.
    for (let i = 0; i < 260; i++) {
      const x = rnd() * N;
      const y = rnd() * N;
      const r = 8 + rnd() * 40;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const warm = rnd() < 0.5;
      grad.addColorStop(0, warm ? `rgba(200,90,80,${0.03 + rnd() * 0.04})` : `rgba(120,90,70,${0.02 + rnd() * 0.03})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = `rgba(90,60,50,${0.04 + rnd() * 0.05})`;
      g.fillRect(rnd() * N, rnd() * N, 1, 1);
    }
  } else if (skin === 'chitin') {
    // Overlapping hexagonal plates.
    const R = 22;
    for (let row = -1; row < N / (R * 1.5) + 1; row++) {
      for (let col = -1; col < N / (R * 1.73) + 1; col++) {
        const cx = col * R * 1.73 + (row % 2 ? R * 0.87 : 0);
        const cy = row * R * 1.5;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          g.lineTo(cx + Math.cos(a) * R * 0.94, cy + Math.sin(a) * R * 0.94);
        }
        g.closePath();
        g.fillStyle = `rgba(20,40,40,${0.05 + rnd() * 0.12})`;
        g.fill();
        g.strokeStyle = 'rgba(10,20,20,0.45)';
        g.lineWidth = 2;
        g.stroke();
      }
    }
  } else {
    // Porcelain and bone: fine crazing in the glaze.
    for (let i = 0; i < 90; i++) {
      let x = rnd() * N;
      let y = rnd() * N;
      g.strokeStyle = `rgba(80,70,60,${0.05 + rnd() * 0.08})`;
      g.lineWidth = 0.6;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rnd() - 0.5) * 50;
        y += (rnd() - 0.5) * 50;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }

  if (stripes) {
    const col = new THREE.Color(stripeColor);
    g.fillStyle = `rgba(${col.r * 255 | 0},${col.g * 255 | 0},${col.b * 255 | 0},0.85)`;
    for (let y = 0; y < N; y += 64) g.fillRect(0, y, N, 30);
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function materials(look: Look): Materials {
  const [body, joint, accent, detail] = look.colors;
  const skin = look.skin;
  const metal = skin === 'brass' || skin === 'iron';
  const rough = skin === 'porcelain' ? 0.24 : skin === 'bone' ? 0.42 : metal ? 0.32 : skin === 'wood' ? 0.48 : skin === 'flesh' ? 0.55 : skin === 'chitin' ? 0.3 : 0.7;
  const stripes = look.extras.includes('stripes');
  const seed = look.head.length * 977 + Math.round(look.scale * 100);
  const map = surface(skin, seed, stripes, accent);
  // The grain, weave and crazing double as fine relief under the light.
  const bump = surface(skin, seed, false, accent);
  bump.colorSpace = THREE.NoColorSpace;
  const fabric = skin === 'leather' || skin === 'linen';
  const lacquer = skin === 'wood' || skin === 'porcelain' || skin === 'bone';
  const cloth = (c: number | undefined, sheen = 0.7) => c === undefined ? null :
    new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.82, metalness: 0, sheen, sheenRoughness: 0.55, sheenColor: new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.35), bumpMap: weave, bumpScale: 0.8 });
  const weave = surface('linen', seed + 7, false, accent);
  weave.colorSpace = THREE.NoColorSpace;
  let bodyMat: THREE.MeshPhysicalMaterial;
  if (skin === 'flesh') {
    // Skin: a soft sheen for the fine hairs and a faint oily coat.
    bodyMat = new THREE.MeshPhysicalMaterial({
      color: body, map, bumpMap: bump, bumpScale: 0.35, roughness: rough, metalness: 0,
      sheen: 0.35, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xffd6c4), clearcoat: 0.08, clearcoatRoughness: 0.5,
    });
  } else if (skin === 'chitin') {
    // Alien shell: wet clearcoat over thin-film colour that shifts with the angle.
    bodyMat = new THREE.MeshPhysicalMaterial({
      color: body, map, bumpMap: bump, bumpScale: 1.6, roughness: rough, metalness: 0.15,
      clearcoat: 1, clearcoatRoughness: 0.12, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 620],
    });
  } else {
    bodyMat = new THREE.MeshPhysicalMaterial({
      color: body, map, bumpMap: bump, bumpScale: metal ? 0.6 : 1.4,
      roughness: rough, metalness: metal ? 0.9 : 0.02,
      clearcoat: lacquer ? (skin === 'porcelain' ? 0.9 : 0.55) : metal ? 0.35 : 0,
      clearcoatRoughness: skin === 'porcelain' ? 0.06 : 0.22,
      sheen: fabric ? 0.6 : 0, sheenRoughness: 0.55, sheenColor: new THREE.Color(body).lerp(new THREE.Color(0xffffff), 0.4),
    });
  }
  return {
    body: bodyMat,
    top: cloth(look.top) ?? bodyMat,
    legs: cloth(look.legs) ?? bodyMat,
    hair: look.hair === undefined ? bodyMat : new THREE.MeshPhysicalMaterial({ color: look.hair, roughness: 0.5, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(look.hair).lerp(new THREE.Color(0xffffff), 0.5), bumpMap: weave, bumpScale: 1.2 }),
    brass: new THREE.MeshPhysicalMaterial({ color: 0xc9a35c, roughness: 0.28, metalness: 0.92, clearcoat: 0.4, bumpMap: bump, bumpScale: 0.4 }),
    glow: new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 2.2, roughness: 0.4 }),
    joint: new THREE.MeshPhysicalMaterial({
      color: joint, roughness: metal ? 0.24 : 0.36, metalness: metal || look.head === 'camera' ? 0.9 : 0.05,
      clearcoat: lacquer ? 0.7 : 0.2, clearcoatRoughness: 0.15,
    }),
    accent: new THREE.MeshPhysicalMaterial({ color: accent, roughness: 0.55, metalness: 0.05, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(accent).lerp(new THREE.Color(0xffffff), 0.35) }),
    detail: new THREE.MeshPhysicalMaterial({ color: detail, roughness: 0.22, metalness: look.head === 'camera' ? 0.9 : 0.1, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
    cloth: new THREE.MeshPhysicalMaterial({ color: accent, roughness: 0.88, metalness: 0, side: THREE.DoubleSide, sheen: 0.8, sheenRoughness: 0.6, sheenColor: new THREE.Color(accent).lerp(new THREE.Color(0xffffff), 0.3) }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x101418, roughness: 0.02, metalness: 1, emissive: 0x3a0804, clearcoat: 1 }),
  };
}

/** Roundness of every limb. A phone draws the figures small, so it gets about a quarter of the triangles. */
const SEG = HANDHELD
  ? { cap: 5, radial: 14, sphW: 18, sphH: 13, lathe: 26 }
  : { cap: 10, radial: 28, sphW: 36, sphH: 26, lathe: 48 };

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function seg(len: number, r: number, mat: THREE.Material, down = true): THREE.Mesh {
  const m = mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 2), SEG.cap, SEG.radial), mat);
  m.position.y = down ? -len / 2 : len / 2;
  return m;
}

/** A tapered limb: wide at the joint, narrower at the far end — reads far better than a plain capsule. */
function taper(len: number, r0: number, r1: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(r0, r1, len - (r0 + r1) * 0.5, SEG.radial, 1, true), mat);
  body.position.y = -len / 2;
  g.add(body);
  const top = mesh(new THREE.SphereGeometry(r0, SEG.sphW, SEG.sphH), mat);
  top.position.y = -r0 * 0.5;
  const end = mesh(new THREE.SphereGeometry(r1, SEG.sphW, SEG.sphH), mat);
  end.position.y = -len + r1 * 0.5;
  g.add(top, end);
  return g;
}

function ball(r: number, mat: THREE.Material): THREE.Mesh {
  return mesh(new THREE.SphereGeometry(r, SEG.sphW, SEG.sphH), mat);
}

function egg(rx: number, ry: number, rz: number, mat: THREE.Material): THREE.Mesh {
  const m = ball(1, mat);
  m.scale.set(rx, ry, rz);
  return m;
}

function cyl(rTop: number, rBot: number, h: number, mat: THREE.Material, open = false): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(rTop, rBot, h, SEG.radial * 2, 1, open), mat);
}

function lathe(points: [number, number][], mat: THREE.Material): THREE.Mesh {
  return mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), SEG.lathe), mat);
}

/**
 * An articulated figure built from primitives. Each character's Look changes
 * its proportions, surface and costume; the skeleton (and so every pose) is
 * shared, which keeps the animation system and the strobe passes cheap.
 */
export class Mannequin {
  readonly root = new THREE.Group();
  readonly bones = {} as Record<Joint, THREE.Object3D>;
  readonly current: Pose = clonePose(POSES.stance);
  readonly meshes: THREE.Mesh[] = [];
  private readonly scale: number;
  /** Recoil from the last blow: snaps the head and chest back, then settles. */
  private kick = 0;
  /** Skin that shows wear (sweat sheen) as the fight goes on, with its fresh values. */
  private skin: THREE.MeshPhysicalMaterial | null = null;
  private skinBase = { clearcoat: 0, clearcoatRoughness: 0, roughness: 0 };

  constructor(readonly look: Look, override?: THREE.Material) {
    const M = materials(look);
    if (!override && (look.skin === 'flesh' || look.skin === 'chitin') && M.body instanceof THREE.MeshPhysicalMaterial) {
      this.skin = M.body;
      this.skinBase = { clearcoat: M.body.clearcoat, clearcoatRoughness: M.body.clearcoatRoughness, roughness: M.body.roughness };
    }
    if (override) M.body = M.joint = M.accent = M.detail = M.cloth = M.glass = M.top = M.legs = M.hair = M.brass = M.glow = override;
    const human = look.body === 'human';
    const alien = look.body === 'alien';
    // Humans hide their joints inside clothes and muscle: each ball takes the
    // material of the region around it.
    const torsoM = human ? M.top : M.body;
    const legM = human ? M.legs : M.body;
    const jTorso = human ? M.top : M.joint;
    const jLeg = human ? M.legs : M.joint;
    const jArm = human ? M.body : M.joint;
    const has = (e: Extra) => look.extras.includes(e);
    const b = look.build;
    const sh = look.shoulders;
    this.scale = look.scale;

    const node = (name: Joint, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const o = new THREE.Group();
      o.name = name;
      o.position.set(x, y, z);
      parent.add(o);
      this.bones[name] = o;
      return o;
    };

    // ---- pelvis and torso
    const hips = node('hips', this.root, 0, 0.95, 0);
    hips.add(egg(0.13 * b, 0.11, 0.17 * Math.max(1, b * 0.9), legM));
    const spine = node('spine', hips, 0, 0.07, 0);
    spine.add(ball(0.072 * b, jTorso));
    const waist = taper(0.22, 0.1 * b, 0.085 * b, torsoM);
    waist.rotation.z = Math.PI;
    spine.add(waist);
    const chest = node('chest', spine, 0, 0.2, 0);
    const torso = egg(0.145 * b, 0.21, 0.2 * sh * Math.max(1, b * 0.92), torsoM);
    torso.position.y = 0.15;
    chest.add(torso);
    // Pectoral / breastplate shaping.
    const plate = egg(0.12 * b, 0.12, 0.17 * sh, look.skin === 'brass' ? M.joint : torsoM);
    plate.position.set(0.05 * b, 0.21, 0);
    chest.add(plate);
    const neck = seg(0.12, 0.036 * Math.max(1, b * 0.9), human || alien ? M.body : M.joint, false);
    neck.position.y += 0.3;
    chest.add(neck);
    const head = node('head', chest, 0, 0.4, 0);
    this.buildHead(head, M, look);

    // ---- costume on the torso
    if (has('belt')) {
      const belt = mesh(new THREE.TorusGeometry(0.15 * b, 0.022, 12, 48), M.accent);
      belt.rotation.x = Math.PI / 2;
      belt.scale.set(1, 1.1 * Math.max(1, b * 0.9), 1);
      belt.position.y = 0.06;
      hips.add(belt);
      const buckle = mesh(new THREE.BoxGeometry(0.02, 0.06, 0.07), M.joint);
      buckle.position.set(0.15 * b, 0.06, 0);
      hips.add(buckle);
    }
    if (has('bib')) {
      const bib = lathe([[0.0, 0.0], [0.06, 0.0], [0.12, 0.08], [0.15, 0.2], [0.14, 0.26]], M.detail);
      bib.position.y = 0.06;
      chest.add(bib);
    }
    if (has('skirt')) {
      const skirt = lathe([[0.15 * b, 0.0], [0.17 * b, -0.08], [0.22 * b, -0.22], [0.25 * b, -0.3]], M.cloth);
      skirt.scale.z = 1.15;
      skirt.position.y = 0.02;
      hips.add(skirt);
    }
    if (has('tails')) {
      for (const z of [0.05, -0.05]) {
        const tail = mesh(new THREE.BoxGeometry(0.02, 0.42, 0.11), M.accent);
        tail.position.set(-0.13, -0.17, z);
        tail.rotation.z = -0.12;
        hips.add(tail);
      }
      const coat = egg(0.155 * b, 0.22, 0.215 * sh, M.accent);
      coat.position.y = 0.13;
      coat.scale.multiplyScalar(1.02);
      chest.add(coat);
    }
    if (has('scarf')) {
      const scarf = mesh(new THREE.TorusGeometry(0.075, 0.03, 12, 32), M.accent);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 0.33;
      chest.add(scarf);
      const end = mesh(new THREE.BoxGeometry(0.03, 0.26, 0.06), M.accent);
      end.position.set(-0.06, 0.2, 0.06);
      end.rotation.z = 0.35;
      chest.add(end);
    }
    if (has('key')) {
      const shaft = cyl(0.015, 0.015, 0.12, M.joint);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.set(-0.2 * b, 0.18, 0);
      chest.add(shaft);
      for (const z of [0.05, -0.05]) {
        const wing = mesh(new THREE.TorusGeometry(0.04, 0.012, 10, 24), M.joint);
        wing.position.set(-0.27 * b, 0.18, z);
        wing.rotation.x = Math.PI / 2;
        wing.rotation.y = Math.PI / 2;
        chest.add(wing);
      }
    }
    if (has('gears')) {
      const gear = mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12), M.detail);
      gear.position.set(0.14 * b, 0.12, 0.06);
      gear.rotation.y = Math.PI / 2;
      chest.add(gear);
      const gear2 = mesh(new THREE.TorusGeometry(0.035, 0.01, 6, 10), M.detail);
      gear2.position.set(0.15 * b, 0.21, -0.05);
      gear2.rotation.y = Math.PI / 2;
      chest.add(gear2);
    }

    if (has('shawl')) {
      const shawl = lathe([[0.0, 0.42], [0.09, 0.4], [0.19 * sh, 0.32], [0.24 * sh, 0.2], [0.22 * sh, 0.1]], M.cloth);
      shawl.scale.x = 0.75 * b;
      chest.add(shawl);
    }
    if (has('glow')) {
      // Bioluminescent seams down the chest and along each forearm.
      const seam = mesh(new THREE.CapsuleGeometry(0.012, 0.3, 4, 8), M.glow);
      seam.position.set(0.14 * b, 0.12, 0);
      chest.add(seam);
    }

    // ---- limbs
    for (const side of ['N', 'F'] as const) {
      const z = (side === 'N' ? 0.21 : -0.21) * sh;
      const shoulder = new THREE.Group();
      shoulder.position.set(0, 0.27, z);
      chest.add(shoulder);
      shoulder.add(ball(0.062 * b, jTorso));
      if (has('epaulettes')) {
        const ep = cyl(0.075, 0.06, 0.03, M.detail);
        ep.position.y = 0.06;
        shoulder.add(ep);
        const fringe = cyl(0.078, 0.078, 0.05, M.joint, true);
        fringe.position.y = 0.025;
        shoulder.add(fringe);
      }
      const ua = node(`uArm${side}`, shoulder, 0, 0, 0);
      ua.add(taper(0.3, 0.06 * b, 0.049 * b, torsoM));
      const fa = node(`fArm${side}`, ua, 0, -0.3, 0);
      fa.add(ball(0.05 * b, jArm));
      fa.add(taper(0.27, 0.05 * b, 0.039 * b, M.body));
      if (has('gloves')) {
        const glove = egg(0.075, 0.08, 0.065, M.accent);
        glove.position.y = -0.31;
        fa.add(glove);
        const cuff = cyl(0.05, 0.055, 0.04, M.detail);
        cuff.position.y = -0.245;
        fa.add(cuff);
      } else if (alien) {
        // Long, narrow hands with a darker palm.
        const hand = egg(0.03, 0.115, 0.024, M.body);
        hand.position.y = -0.34;
        fa.add(hand);
        const palm = egg(0.026, 0.05, 0.02, M.joint);
        palm.position.set(0.006, -0.31, 0);
        fa.add(palm);
      } else {
        const hand = egg(0.045, 0.068, 0.03, M.body);
        hand.position.y = -0.3;
        fa.add(hand);
        const thumb = egg(0.016, 0.034, 0.016, M.body);
        thumb.position.set(0.02, -0.285, side === 'N' ? 0.025 : -0.025);
        thumb.rotation.z = 0.5;
        fa.add(thumb);
      }

      if (has('glow')) {
        const s2 = mesh(new THREE.CapsuleGeometry(0.008, 0.2, 4, 8), M.glow);
        s2.position.set(0.035 * b, -0.15, 0);
        fa.add(s2);
      }
      const hz = (side === 'N' ? 0.095 : -0.095) * Math.max(1, b * 0.85);
      const th = node(`thigh${side}`, hips, 0, -0.06, hz);
      th.add(ball(0.078 * b, jLeg));
      th.add(taper(0.44, 0.086 * b, 0.064 * b, legM));
      const shin = node(`shin${side}`, th, 0, -0.44, 0);
      shin.add(ball(0.064 * b, jLeg));
      shin.add(taper(0.42, 0.066 * b, 0.047 * b, legM));
      const foot = mesh(new THREE.CapsuleGeometry(0.042, 0.13, 6, 16), human ? M.detail : look.skin === 'wood' || look.skin === 'porcelain' || look.skin === 'bone' || alien ? M.body : M.accent);
      foot.rotation.z = Math.PI / 2;
      foot.position.set(0.05, -0.45, 0);
      shin.add(foot);
    }

    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) this.meshes.push(o);
    });
    this.applyPose(this.current);
    this.root.scale.setScalar(this.scale);
  }

  private buildHead(head: THREE.Object3D, M: Materials, look: Look): void {
    const has = (e: Extra) => look.extras.includes(e);
    const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
      m.position.set(x, y, z);
      head.add(m);
      return m;
    };
    if (look.head === 'camera') {
      add(mesh(new THREE.BoxGeometry(0.2, 0.18, 0.17), M.accent), 0, 0.08, 0);
      const bellows = mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.07, 4, 4), M.accent);
      bellows.rotation.z = Math.PI / 2;
      bellows.rotation.x = Math.PI / 4;
      add(bellows, 0.12, 0.08, 0);
      const bezel = cyl(0.068, 0.074, 0.05, M.joint);
      bezel.rotation.z = Math.PI / 2;
      add(bezel, 0.17, 0.08, 0);
      const lens = cyl(0.05, 0.06, 0.07, M.detail);
      lens.rotation.z = Math.PI / 2;
      add(lens, 0.2, 0.08, 0);
      const glass = ball(0.046, M.glass);
      glass.scale.x = 0.35;
      add(glass, 0.235, 0.08, 0);
      add(mesh(new THREE.BoxGeometry(0.08, 0.04, 0.08), M.joint), -0.03, 0.19, 0);
      const flash = cyl(0.012, 0.012, 0.1, M.joint);
      add(flash, -0.06, 0.25, 0);
      return;
    }

    if (look.head === 'alien') {
      // A long cranium swept back, a narrow jaw and two great dark eyes.
      const cranium = egg(0.12, 0.2, 0.105, M.body);
      cranium.rotation.z = 0.55;
      add(cranium, -0.05, 0.16, 0);
      const face = egg(0.07, 0.1, 0.075, M.body);
      add(face, 0.05, 0.05, 0);
      add(egg(0.03, 0.035, 0.03, M.body), 0.08, -0.03, 0);
      for (const z of [0.042, -0.042]) {
        const eye = egg(0.022, 0.036, 0.03, M.glass);
        eye.rotation.x = z > 0 ? -0.35 : 0.35;
        eye.rotation.z = -0.25;
        add(eye, 0.1, 0.08, z);
      }
      if (has('crest')) {
        for (let i = 0; i < 3; i++) {
          const fin = mesh(new THREE.ConeGeometry(0.018, 0.12 - i * 0.02, 8), i === 0 ? M.glow : M.joint);
          fin.rotation.z = 1.1 + i * 0.15;
          add(fin, -0.14 - i * 0.04, 0.28 - i * 0.05, 0);
        }
      }
      return;
    }
    if (look.head === 'diving') {
      // A copper-and-brass diving helmet: a great dome with three portholes.
      add(ball(0.18, M.brass), 0, 0.09, 0);
      const collar = cyl(0.16, 0.2, 0.06, M.brass);
      add(collar, 0, -0.06, 0);
      for (const [y, z, ry] of [[0.09, 0, 0], [0.09, 0.12, 0.9], [0.09, -0.12, -0.9]] as const) {
        const port = cyl(0.05, 0.05, 0.03, M.brass);
        port.rotation.z = Math.PI / 2;
        port.rotation.y = ry;
        add(port, Math.cos(ry) * 0.17, y, z);
        const pane = ball(0.042, M.glass);
        pane.scale.x = 0.3;
        pane.rotation.y = ry;
        add(pane, Math.cos(ry) * 0.185, y, z);
      }
      for (const z of [0.1, -0.1]) add(ball(0.018, M.brass), -0.05, -0.04, z);
      return;
    }

    const human = look.body === 'human';
    const skull = egg(0.1, 0.13, 0.095, M.body);
    add(skull, 0.01, 0.08, 0);
    if (human) {
      // Eyes, ears and brows, so the face reads as a person at fighting distance.
      for (const z of [0.036, -0.036]) {
        add(egg(0.012, 0.009, 0.014, M.glass), 0.096, 0.1, z);
        add(egg(0.02, 0.03, 0.012, M.body), -0.005, 0.08, z * 2.65);
        const brow = egg(0.008, 0.006, 0.024, M.hair);
        add(brow, 0.103, 0.123, z);
      }
      const lips = egg(0.01, 0.008, 0.026, M.joint);
      add(lips, 0.098, 0.02, 0);
    }
    // A suggestion of brow and nose so the profile reads in silhouette.
    const brow = egg(0.03, 0.022, 0.07, M.body);
    add(brow, 0.09, 0.12, 0);
    const nose = egg(0.025, 0.032, 0.018, M.body);
    add(nose, 0.105, 0.075, 0);
    const jaw = egg(0.07, 0.05, 0.075, M.body);
    add(jaw, 0.045, 0.0, 0);

    switch (look.head) {
      case 'bowler': {
        const crown = ball(0.105, M.accent);
        crown.scale.set(1, 0.8, 1);
        add(crown, 0.0, 0.17, 0);
        add(cyl(0.16, 0.16, 0.012, M.accent), 0.0, 0.14, 0);
        add(cyl(0.106, 0.106, 0.022, M.detail), 0.0, 0.155, 0);
        break;
      }
      case 'tophat': {
        add(cyl(0.085, 0.09, 0.2, M.accent), 0, 0.27, 0);
        add(cyl(0.15, 0.15, 0.012, M.accent), 0, 0.17, 0);
        break;
      }
      case 'mask': {
        // Fencing mask: a dark mesh dome over the face, a pale padded back.
        const mesh_ = ball(0.122, M.accent);
        mesh_.scale.set(0.9, 1.12, 1.0);
        add(mesh_, 0.045, 0.08, 0);
        const back = ball(0.112, M.detail);
        back.scale.set(0.8, 1.05, 1.02);
        add(back, -0.03, 0.09, 0);
        const rim = mesh(new THREE.TorusGeometry(0.112, 0.012, 10, 48), M.detail);
        rim.rotation.y = Math.PI / 2;
        rim.scale.set(1, 1.12, 1);
        add(rim, 0.012, 0.08, 0);
        break;
      }
      case 'helmet': {
        const dome = ball(0.12, M.joint);
        dome.scale.set(1, 0.95, 1);
        add(dome, 0.0, 0.13, 0);
        add(cyl(0.13, 0.13, 0.02, M.joint), 0, 0.09, 0);
        const visor = mesh(new THREE.BoxGeometry(0.06, 0.02, 0.2), M.detail);
        add(visor, 0.1, 0.1, 0);
        const spike = mesh(new THREE.ConeGeometry(0.02, 0.1, 16), M.joint);
        add(spike, 0, 0.27, 0);
        if (has('plume')) {
          const plume = egg(0.12, 0.05, 0.03, M.accent);
          plume.rotation.z = -0.4;
          add(plume, -0.08, 0.27, 0);
        }
        break;
      }
      case 'hood': {
        const hood = lathe([[0.0, 0.3], [0.08, 0.28], [0.13, 0.2], [0.14, 0.06], [0.13, -0.06], [0.16, -0.1]], M.accent);
        hood.scale.x = 1.05;
        hood.rotation.z = 0.08;
        add(hood, -0.015, 0.0, 0);
        break;
      }
      case 'cap': {
        const cap = ball(0.103, M.accent);
        cap.scale.set(1, 0.55, 1);
        add(cap, 0.0, 0.15, 0);
        const peak = mesh(new THREE.BoxGeometry(0.08, 0.01, 0.12), M.accent);
        add(peak, 0.1, 0.135, 0);
        break;
      }
      case 'crop': {
        // Close-cropped hair over the crown and the back of the head.
        const hair = ball(0.106, M.hair);
        hair.scale.set(1, 0.72, 1.02);
        add(hair, -0.008, 0.125, 0);
        break;
      }
      case 'bun': {
        const hair = ball(0.108, M.hair);
        hair.scale.set(1, 0.78, 1.04);
        add(hair, -0.01, 0.12, 0);
        add(ball(0.06, M.hair), -0.1, 0.17, 0);
        break;
      }
      case 'veil': {
        const hair = ball(0.106, M.hair);
        hair.scale.set(1, 0.75, 1.03);
        add(hair, -0.01, 0.12, 0);
        const veil = lathe([[0.0, 0.26], [0.07, 0.25], [0.12, 0.18], [0.13, 0.05], [0.14, -0.08], [0.18, -0.16]], M.cloth);
        veil.rotation.z = 0.12;
        add(veil, -0.03, 0.0, 0);
        add(cyl(0.11, 0.11, 0.018, M.detail), -0.005, 0.2, 0);
        break;
      }
      case 'egg':
        break;
    }
    // Hair showing beneath a hat.
    if (human && look.hair !== undefined && (look.head === 'bowler' || look.head === 'cap' || look.head === 'tophat')) {
      const hair = ball(0.1, M.hair);
      hair.scale.set(0.9, 0.7, 1.02);
      add(hair, -0.03, 0.09, 0);
    }
    if (has('moustache')) {
      for (const z of [0.025, -0.025]) {
        const m = egg(0.016, 0.012, 0.035, M.detail);
        m.rotation.x = z > 0 ? 0.5 : -0.5;
        add(m, 0.105, 0.045, z * 1.4);
      }
    }
    if (has('beard')) {
      const beard = egg(0.06, 0.06, 0.07, M.detail);
      add(beard, 0.07, -0.02, 0);
    }
    if (has('goggles')) {
      for (const z of [0.035, -0.035]) {
        const lens = cyl(0.025, 0.025, 0.02, M.detail);
        lens.rotation.z = Math.PI / 2;
        add(lens, 0.1, 0.12, z);
      }
    }
  }

  private saved: THREE.Material[] | null = null;
  private static shadowMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9, metalness: 0 });

  /** Sealed subjects are shown only as a black silhouette. */
  silhouette(on: boolean): void {
    if (on === (this.saved !== null)) return;
    if (on) {
      this.saved = this.meshes.map((m) => m.material as THREE.Material);
      for (const m of this.meshes) m.material = Mannequin.shadowMat;
    } else {
      this.meshes.forEach((m, i) => { m.material = this.saved![i]; });
      this.saved = null;
    }
  }

  setLayer(layer: number): void {
    this.root.traverse((o) => o.layers.set(layer));
  }

  /** Ease the current pose toward `target`. */
  chase(target: Pose, stiffness: number): void {
    lerpPose(this.current, target, stiffness, this.current);
    this.applyPose(this.current);
    if (this.kick > 0.002) {
      const k = this.kick;
      this.bones.head.rotation.z += k * 22 * DEG;
      this.bones.chest.rotation.z += k * 11 * DEG;
      this.bones.hips.rotation.z += k * 4 * DEG;
      this.bones.hips.position.x -= k * 0.06;
      this.kick *= 0.8;
    } else this.kick = 0;
  }

  /** A blow landed: `amount` around 0.4 for a jab, 1 for a heavy. */
  recoil(amount: number): void {
    this.kick = Math.min(1.3, this.kick + amount);
  }

  /** 0 fresh, 1 spent: sweat builds up as a wet coat over the skin. */
  setWear(w: number): void {
    const s = this.skin;
    if (!s) return;
    const b = this.skinBase;
    const t = Math.max(0, Math.min(1, w));
    s.clearcoat = b.clearcoat + (0.75 - b.clearcoat) * t * (b.clearcoat < 0.75 ? 1 : 0);
    s.clearcoatRoughness = b.clearcoatRoughness * (1 - 0.7 * t);
    s.roughness = b.roughness * (1 - 0.35 * t);
  }

  applyPose(p: Pose): void {
    for (const k of JOINTS) {
      const r = p.j[k];
      this.bones[k].rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG);
    }
    const hips = this.bones.hips;
    hips.position.set(p.rx, 0.95 + p.ry, 0);
    hips.rotation.z += p.tilt * DEG;
  }

  place(x: number, facing: 1 | -1): void {
    this.root.position.x = x;
    this.root.scale.set(facing * this.scale, this.scale, this.scale);
  }

  dispose(): void {
    const mats = new Set<THREE.Material>();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material as THREE.Material;
        mats.add(m);
      }
    });
    if (this.saved) for (const m of this.saved) mats.add(m);
    mats.delete(Mannequin.shadowMat);
    for (const m of mats) {
      const map = (m as THREE.MeshStandardMaterial).map;
      map?.dispose();
      m.dispose();
    }
    this.root.removeFromParent();
  }
}
