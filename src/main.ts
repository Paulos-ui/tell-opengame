import './style.css';
import { watchInputKind } from './device';
import { Game } from './game';
import { MotionCursor } from './ui/cursor';

function webgl2Available(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

watchInputKind();
const canvas = document.getElementById('stage') as HTMLCanvasElement;

if (!webgl2Available()) {
  document.body.innerHTML =
    '<p style="font:1.2rem Georgia,serif;color:#e9e1cf;padding:3rem;max-width:40em">' +
    'TELL needs WebGL2, which this browser has turned off or does not support. ' +
    'Try a current version of Chrome, Edge or Firefox with hardware acceleration enabled.</p>';
} else {
  // Fonts are bundled; wait for them so canvas-drawn labels use the right face.
  const faces = ['26px "IM Fell English SC"', '26px "IM Fell English"', '20px "Special Elite"'];
  void Promise.all(faces.map((f) => document.fonts.load(f).catch(() => [])))
    .then(() => {
      new Game(canvas);
      new MotionCursor();
    });
}
