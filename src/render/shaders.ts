export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** prev * decay + src * gain — the photographic plate collecting exposures. */
export const ACCUM_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tPrev;
uniform sampler2D tSrc;
uniform float decay;
uniform float gain;
void main() {
  vec4 p = texture(tPrev, vUv) * decay;
  vec4 s = texture(tSrc, vUv) * gain;
  // Exposures add, but a plate saturates rather than blowing out.
  vec4 c = p + s * (1.0 - p * 0.55);
  gl_FragColor = min(c, vec4(1.4));
}
`;

/**
 * The darkroom: composites the live scene, the decaying strobe exposures,
 * the permanent habit plate and the Examiner's predicted pose, then develops
 * the whole frame as a silver-gelatin print with grain, halation, plate
 * edges, scratches and gate weave.
 */
export const FILM_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tScene;
uniform sampler2D tLive;
uniform sampler2D tExp;
uniform sampler2D tPlate;
uniform sampler2D tGhost;
uniform vec2 resolution;
uniform float time;
uniform float frameSeed;
uniform vec2 weave;
uniform float flash;
uniform float ghostAmt;
uniform float ghostTear;
uniform float safelight;
uniform float develop;
uniform float exposureAmt;
uniform vec4 crop;
uniform float halation;
uniform float grain;
/** 0 = full-colour film, 1 = the original silver-gelatin print. */
uniform float mono;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 uv = crop.xy + vUv * crop.zw + weave;
  vec2 px = 1.0 / resolution;

  vec3 scene = texture(tScene, uv).rgb;
  vec4 live = texture(tLive, uv);
  vec4 ex = texture(tExp, uv);
  vec4 plate = texture(tPlate, uv);

  // Exposures only read where the live body is not standing.
  float open = 1.0 - clamp(live.a, 0.0, 1.0);
  vec3 col = scene;
  vec3 ghostCol = ex.rgb * exposureAmt * open;
  col = 1.0 - (1.0 - col) * (1.0 - clamp(ghostCol, 0.0, 1.0));
  col += plate.rgb * 0.32 * open * vec3(1.0, 0.97, 0.9);

  // Halation: bright highlights bleed into the emulsion.
  if (halation > 0.5) {
    vec3 hal = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.047198 + 0.4;
      vec2 o = vec2(cos(a), sin(a)) * px * 9.0;
      hal += max(texture(tScene, uv + o).rgb - 0.62, 0.0);
      hal += max(texture(tScene, uv + o * 2.2).rgb - 0.62, 0.0) * 0.6;
    }
    col += hal * mix(0.14, 0.21, mono) * vec3(1.0, 0.86, 0.7);
  }

  // Develop: render targets hold linear light; encode, then map to a warm
  // silver-gelatin tone with a gentle S-curve.
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  float l = luma(col);
  l = clamp(l, 0.0, 1.4);
  l = l / (1.0 + l * 0.35);
  l = smoothstep(-0.04, 1.02, l);
  vec3 shadow = vec3(0.045, 0.039, 0.034);
  vec3 mid = vec3(0.47, 0.42, 0.355);
  vec3 high = vec3(0.96, 0.925, 0.85);
  vec3 silver = l < 0.5 ? mix(shadow, mid, l * 2.0) : mix(mid, high, (l - 0.5) * 2.0);
  // Let a trace of the brass and wood colour survive the toning.
  silver = mix(silver, col * 0.9, 0.12);

  // Colour film: a soft highlight shoulder, a filmic S-curve, a little extra
  // saturation, warm highlights and cool shadows.
  vec3 c = max(col, 0.0);
  c = c / (1.0 + c * 0.22) * 1.12;
  c = mix(vec3(luma(c)), c, 1.14);
  c = smoothstep(vec3(-0.035), vec3(1.04), c);
  float cl = luma(c);
  c *= mix(vec3(0.96, 1.0, 1.06), vec3(1.04, 1.0, 0.95), smoothstep(0.15, 0.85, cl));
  vec3 toned = mix(c, silver, mono);

  // The Examiner's prediction: a red outline with hatched interior, as if
  // exposed under the darkroom safelight.
  if (ghostAmt > 0.001) {
    vec2 guv = uv;
    guv.x += (hash(vec2(floor(uv.y * 90.0), frameSeed)) - 0.5) * 0.02 * ghostTear;
    float ga = texture(tGhost, guv).a;
    float edge = 0.0;
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.047198;
      edge += abs(texture(tGhost, guv + vec2(cos(a), sin(a)) * px * 2.5).a - ga);
    }
    edge = clamp(edge * 0.6, 0.0, 1.0);
    float hatch = step(0.5, fract((uv.x + uv.y) * resolution.y * 0.09));
    float tear = 1.0 - ghostTear * step(0.45, noise(uv * vec2(8.0, 40.0) + frameSeed));
    float ghost = (edge * 0.95 + ga * hatch * 0.28) * ghostAmt * tear;
    vec3 red = vec3(0.86, 0.13, 0.08);
    toned = mix(toned, red, clamp(ghost, 0.0, 0.92));
  }

  // Safelight wash when the Examiner confirms a read.
  toned = mix(toned, toned * vec3(1.25, 0.55, 0.5), safelight * 0.45);

  // Magnesium flash.
  toned = mix(toned, vec3(1.0, 0.98, 0.93), flash);

  // Grain: luminance-dependent, strongest in the mid-tones.
  float g = hash(uv * resolution + frameSeed * 13.1) - 0.5;
  float g2 = hash(uv * resolution * 0.5 + frameSeed * 7.7) - 0.5;
  float grainAmt = (0.09 * (1.0 - abs(l - 0.45) * 1.2) + 0.03) * mix(0.45, 1.0, mono);
  toned += (g * 0.6 + g2 * 0.4) * grainAmt * grain;

  // Scratches and dust.
  float sx = hash(vec2(floor(frameSeed), 3.0));
  if (sx > 0.55) {
    float x = hash(vec2(floor(frameSeed), 9.0));
    float d = abs(uv.x - x);
    toned += smoothstep(0.0012, 0.0, d) * 0.18 * (0.5 + 0.5 * noise(vec2(uv.y * 30.0, frameSeed)));
  }
  float dust = step(0.9993, hash(floor(uv * resolution / 3.0) + floor(frameSeed) * 1.37));
  toned = mix(toned, vec3(0.02), dust * 0.8);

  // Plate edge: rounded corners, uneven emulsion, deep vignette.
  vec2 q = vUv * 2.0 - 1.0;
  q.x *= resolution.x / resolution.y;
  vec2 aspect = vec2(resolution.x / resolution.y, 1.0);
  vec2 d2 = abs(q) - (aspect - 0.06);
  float box = length(max(d2, 0.0)) + min(max(d2.x, d2.y), 0.0) - 0.04;
  float rough = (noise(vUv * vec2(60.0, 60.0)) - 0.5) * 0.02;
  float inside = smoothstep(0.012, -0.004, box + rough);
  float vig = smoothstep(1.9, 0.55, length(q * vec2(0.62, 0.95)));
  toned *= mix(mix(0.66, 0.45, mono), 1.0, vig);
  toned = mix(vec3(0.018, 0.016, 0.014), toned, inside);

  // Developing: frames fade in from the black of the tray.
  toned *= develop;
  // Exposure flicker.
  toned *= 1.0 + (hash(vec2(floor(frameSeed), 1.0)) - 0.5) * 0.035;

  gl_FragColor = vec4(clamp(toned, 0.0, 1.0), 1.0);
}
`;
