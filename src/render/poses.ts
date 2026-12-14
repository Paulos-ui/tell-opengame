import type { Fighter } from '../sim/fighter';
import { DASH, KNOCKDOWN_FRAMES, PARRY, moveTotal } from '../sim/moves';

/**
 * Poses for the lay-figure mannequins.
 *
 * The figure is built facing +x. Rotations are in degrees about each joint.
 * Z rotation swings a limb in the walking plane: for a limb hanging down,
 * +z swings it forward; for the spine (pointing up) -z leans forward.
 * "n" joints are the near side (towards the camera), "f" the far side.
 */

export const JOINTS = [
  'hips', 'spine', 'chest', 'head',
  'uArmN', 'fArmN', 'uArmF', 'fArmF',
  'thighN', 'shinN', 'thighF', 'shinF',
] as const;
export type Joint = (typeof JOINTS)[number];

export interface Pose {
  /** Root offset in metres (x forward, y up) and whole-body tilt (deg, z). */
  rx: number;
  ry: number;
  tilt: number;
  j: Record<Joint, [number, number, number]>;
}

type PartialPose = { rx?: number; ry?: number; tilt?: number; j?: Partial<Record<Joint, [number, number, number]>> };

const Z: [number, number, number] = [0, 0, 0];

function base(): Pose {
  const j = {} as Record<Joint, [number, number, number]>;
  for (const k of JOINTS) j[k] = [...Z];
  return { rx: 0, ry: 0, tilt: 0, j };
}

function pose(p: PartialPose, from: Pose = STANCE): Pose {
  const out: Pose = { rx: p.rx ?? from.rx, ry: p.ry ?? from.ry, tilt: p.tilt ?? from.tilt, j: { ...from.j } };
  if (p.j) for (const k of Object.keys(p.j) as Joint[]) out.j[k] = p.j[k]!;
  return out;
}

const STANCE: Pose = (() => {
  const b = base();
  return pose({
    ry: -0.07,
    j: {
      hips: [0, -20, 0], spine: [0, 10, -6], chest: [0, 10, -4], head: [0, -25, 4],
      uArmN: [-10, 0, 40], fArmN: [0, 0, 95],
      uArmF: [10, 0, 55], fArmF: [0, 0, 105],
      thighN: [-6, 0, 24], shinN: [0, 0, -26],
      thighF: [6, 0, -14], shinF: [0, 0, -22],
    },
  }, b);
})();

export const POSES = {
  stance: STANCE,
  stanceBreath: pose({ ry: -0.09, j: { chest: [0, 10, -7], uArmN: [-10, 0, 44], uArmF: [10, 0, 58] } }),
  walkA: pose({ j: { thighN: [-6, 0, 38], shinN: [0, 0, -12], thighF: [6, 0, -24], shinF: [0, 0, -40] } }),
  walkB: pose({ j: { thighN: [-6, 0, 6], shinN: [0, 0, -40], thighF: [6, 0, 6], shinF: [0, 0, -10] } }),
  block: pose({
    ry: -0.12,
    j: {
      spine: [0, 0, 2], chest: [0, 0, 4], head: [0, 0, 18],
      uArmN: [-20, 0, 80], fArmN: [0, 0, 130], uArmF: [20, 0, 75], fArmF: [0, 0, 135],
    },
  }),
  strikeWind: pose({
    j: { hips: [0, -30, 0], chest: [0, 25, -2], uArmN: [-10, 0, 30], fArmN: [0, 0, 120] },
  }),
  strikeHit: pose({
    rx: 0.14,
    j: {
      hips: [0, 10, 0], spine: [0, -10, -12], chest: [0, -25, -10], head: [0, 10, 0],
      uArmN: [-5, 0, 92], fArmN: [0, 0, 4],
      thighN: [-6, 0, 34], shinN: [0, 0, -18], thighF: [6, 0, -26],
    },
  }),
  heavyWind: pose({
    rx: -0.12, ry: -0.04,
    j: {
      hips: [0, -40, 0], spine: [0, 20, 14], chest: [0, 30, 10], head: [0, -30, 0],
      uArmF: [30, 0, -50], fArmF: [0, 0, 70], uArmN: [-10, 0, 60], fArmN: [0, 0, 60],
      thighN: [-6, 0, 30], thighF: [6, 0, -22],
    },
  }),
  heavyHit: pose({
    rx: 0.38, ry: -0.1,
    j: {
      hips: [0, 25, 0], spine: [0, -20, -26], chest: [0, -30, -16], head: [0, 20, -6],
      uArmF: [10, 0, 102], fArmF: [0, 0, 8], uArmN: [-20, 0, -20], fArmN: [0, 0, 40],
      thighN: [-6, 0, 50], shinN: [0, 0, -14], thighF: [6, 0, -36], shinF: [0, 0, -6],
    },
  }),
  sweepWind: pose({
    ry: -0.35,
    j: {
      spine: [0, 0, -24], chest: [0, 0, -8], head: [0, 0, 20],
      thighN: [-6, 0, 70], shinN: [0, 0, -110], thighF: [6, 0, -30], shinF: [0, 0, -110],
      uArmN: [-10, 0, 20], fArmN: [0, 0, 60], uArmF: [10, 0, -10], fArmF: [0, 0, 40],
    },
  }),
  sweepHit: pose({
    rx: 0.1, ry: -0.52, tilt: 0,
    j: {
      hips: [0, 10, 0], spine: [0, 0, -38], chest: [0, 0, -8], head: [0, 0, 30],
      thighN: [-6, 0, 88], shinN: [0, 0, -4], thighF: [6, 0, -40], shinF: [0, 0, -125],
      uArmN: [-10, 0, -30], fArmN: [0, 0, 20], uArmF: [10, 0, -50], fArmF: [0, 0, 20],
    },
  }),
  parry: pose({
    rx: 0.04, ry: -0.1,
    j: {
      spine: [0, -5, -4], chest: [0, -20, 0], head: [0, 0, 6],
      uArmN: [-15, 0, 78], fArmN: [0, 0, 38], uArmF: [10, 0, 20], fArmF: [0, 0, 70],
    },
  }),
  parryWhiff: pose({
    rx: -0.05, ry: -0.03,
    j: {
      spine: [0, 0, 16], chest: [0, 0, 8], head: [0, 0, -12],
      uArmN: [-40, 0, 30], fArmN: [0, 0, 10], uArmF: [40, 0, -30], fArmF: [0, 0, 10],
    },
  }),
  hit: pose({
    rx: -0.12,
    j: {
      spine: [0, 0, 24], chest: [0, 0, 14], head: [0, 0, -24],
      uArmN: [-30, 0, -30], fArmN: [0, 0, 30], uArmF: [30, 0, -40], fArmF: [0, 0, 20],
      thighN: [-6, 0, 30], shinN: [0, 0, -30],
    },
  }),
  parried: pose({
    rx: -0.08, ry: -0.04,
    j: {
      spine: [0, 0, 30], chest: [0, 0, 10], head: [0, 0, -30],
      uArmN: [-30, 0, 140], fArmN: [0, 0, 20], uArmF: [30, 0, -40], fArmF: [0, 0, 20],
    },
  }),
  down: pose({
    rx: -0.5, ry: -0.82, tilt: 84,
    j: {
      spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, -10],
      uArmN: [-40, 0, 160], fArmN: [0, 0, 10], uArmF: [40, 0, 150], fArmF: [0, 0, 10],
      thighN: [-6, 0, 10], shinN: [0, 0, -40], thighF: [6, 0, 0], shinF: [0, 0, -10],
    },
  }),
  rising: pose({
    ry: -0.45, rx: -0.1,
    j: {
      spine: [0, 0, -30], chest: [0, 0, -10], head: [0, 0, 20],
      thighN: [-6, 0, 100], shinN: [0, 0, -120], thighF: [6, 0, 20], shinF: [0, 0, -130],
      uArmN: [-10, 0, 30], fArmN: [0, 0, 40], uArmF: [10, 0, -20], fArmF: [0, 0, 20],
    },
  }),
  dashIn: pose({
    rx: 0.05, ry: -0.1,
    j: {
      spine: [0, 0, -24], chest: [0, 0, -10], head: [0, 0, 16],
      thighN: [-6, 0, 50], shinN: [0, 0, -50], thighF: [6, 0, -40], shinF: [0, 0, -30],
      uArmN: [-10, 0, 30], fArmN: [0, 0, 100], uArmF: [10, 0, -30], fArmF: [0, 0, 60],
    },
  }),
  dashOut: pose({
    rx: -0.05, ry: -0.06,
    j: {
      spine: [0, 0, 18], chest: [0, 0, 6], head: [0, 0, -6],
      thighN: [-6, 0, 30], shinN: [0, 0, -10], thighF: [6, 0, -30], shinF: [0, 0, -50],
      uArmN: [-10, 0, 60], fArmN: [0, 0, 110], uArmF: [10, 0, 50], fArmF: [0, 0, 110],
    },
  }),
  win: pose({
    ry: 0,
    j: {
      hips: [0, -10, 0], spine: [0, 0, 2], chest: [0, 0, 0], head: [0, -10, -8],
      uArmN: [-6, 0, 4], fArmN: [0, 0, 8], uArmF: [6, 0, 30], fArmF: [0, 0, 130],
      thighN: [-4, 0, 4], shinN: [0, 0, -2], thighF: [4, 0, -4], shinF: [0, 0, -2],
    },
  }),
} satisfies Record<string, Pose>;

export type PoseName = keyof typeof POSES;

export function lerpPose(a: Pose, b: Pose, t: number, out: Pose = base()): Pose {
  out.rx = a.rx + (b.rx - a.rx) * t;
  out.ry = a.ry + (b.ry - a.ry) * t;
  out.tilt = a.tilt + (b.tilt - a.tilt) * t;
  for (const k of JOINTS) {
    const x = a.j[k];
    const y = b.j[k];
    const o = out.j[k] ?? (out.j[k] = [0, 0, 0]);
    o[0] = x[0] + (y[0] - x[0]) * t;
    o[1] = x[1] + (y[1] - x[1]) * t;
    o[2] = x[2] + (y[2] - x[2]) * t;
  }
  return out;
}

export function clonePose(p: Pose): Pose {
  return lerpPose(p, p, 0);
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/**
 * Target pose for a fighter's current state, plus how quickly the rendered
 * pose should chase it (1 = snap).
 */
export function targetPose(f: Fighter, time: number, out: Pose): { pose: Pose; stiffness: number } {
  const P = POSES;
  switch (f.state) {
    case 'idle': {
      const b = (Math.sin(time * 2.4 + f.id) + 1) / 2;
      return { pose: lerpPose(P.stance, P.stanceBreath, b, out), stiffness: 0.2 };
    }
    case 'walk': {
      const s = (Math.sin(f.frame * 0.24) + 1) / 2;
      return { pose: lerpPose(P.walkA, P.walkB, s, out), stiffness: 0.3 };
    }
    case 'block':
    case 'blockstun':
      return { pose: lerpPose(P.block, P.block, 0, out), stiffness: 0.45 };
    case 'dash': {
      const t = clamp01(f.frame / DASH.frames);
      const src = f.dashDir === f.facing ? P.dashIn : P.dashOut;
      return { pose: lerpPose(src, P.stance, smooth(Math.max(0, t - 0.5) * 2), out), stiffness: 0.4 };
    }
    case 'attack': {
      const m = f.move!;
      const fr = f.frame;
      const look = m.id === 'special' ? m.pose ?? 'heavy' : m.id;
      const [wind, hitP] =
        look === 'strike' ? [P.strikeWind, P.strikeHit] :
        look === 'sweep' ? [P.sweepWind, P.sweepHit] :
        [P.heavyWind, P.heavyHit];
      if (fr < m.startup) {
        // Hold the wind-up, then snap into the hit just before it lands.
        const t = clamp01(fr / Math.max(1, m.startup - 2));
        return { pose: lerpPose(P.stance, wind, smooth(t), out), stiffness: m.id === 'riposte' ? 0.8 : 0.5 };
      }
      if (fr < m.startup + m.active) return { pose: lerpPose(hitP, hitP, 0, out), stiffness: 0.85 };
      const t = clamp01((fr - m.startup - m.active) / Math.max(1, moveTotal(m) - m.startup - m.active));
      return { pose: lerpPose(hitP, P.stance, smooth(t), out), stiffness: 0.25 };
    }
    case 'parry':
      return { pose: lerpPose(P.parry, P.parry, 0, out), stiffness: 0.7 };
    case 'parryWhiff':
      return { pose: lerpPose(P.parryWhiff, P.stance, smooth(clamp01(f.frame / PARRY.whiffRecovery)), out), stiffness: 0.3 };
    case 'hitstun':
      return { pose: lerpPose(P.hit, P.stance, smooth(clamp01(f.frame / Math.max(1, f.stun))), out), stiffness: f.frame < 3 ? 0.8 : 0.25 };
    case 'parried':
      return { pose: lerpPose(P.parried, P.stance, smooth(clamp01((f.frame - 18) / 16)), out), stiffness: 0.5 };
    case 'knockdown': {
      const fr = f.frame;
      if (fr < KNOCKDOWN_FRAMES - 16) return { pose: lerpPose(P.down, P.down, 0, out), stiffness: fr < 8 ? 0.35 : 0.2 };
      return { pose: lerpPose(P.rising, P.stance, smooth(clamp01((fr - (KNOCKDOWN_FRAMES - 16)) / 16)), out), stiffness: 0.3 };
    }
    case 'ko':
      return { pose: lerpPose(P.down, P.down, 0, out), stiffness: 0.16 };
    case 'win':
      return { pose: lerpPose(P.win, P.win, 0, out), stiffness: 0.06 };
  }
}

/** Pose used to show what the Examiner expects the player to do next. */
export function predictionPose(action: string, out: Pose): Pose {
  const P = POSES;
  const src =
    action === 'strike' ? P.strikeHit :
    action === 'heavy' ? P.heavyHit :
    action === 'sweep' ? P.sweepHit :
    action === 'block' ? P.block :
    action === 'parry' ? P.parry :
    action === 'dashIn' || action === 'advance' ? P.dashIn :
    action === 'dashOut' || action === 'retreat' ? P.dashOut :
    P.stance;
  return lerpPose(src, src, 0, out);
}
