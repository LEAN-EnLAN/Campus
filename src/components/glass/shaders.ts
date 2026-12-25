/**
 * The cloth behind everything, and the two materials in front of it: a pane and a
 * ball with liquid in it.
 *
 * The model (rounded-rect distance field, a bevel that bends what is behind it,
 * a different bend per colour channel, light on the rim) is adapted from
 * LiquidGlass by ybouane, MIT. The pane's edge (Snell's
 * law over a quarter-round rim, twelve wavelengths, the inner lip) is adapted from
 * Glass Icon Reveal by zanwei, MIT. See THIRD_PARTY_NOTICES.md. LiquidGlass photographs the
 * page to know what is behind the glass; here it is always our own scene, so there
 * is nothing to capture and nothing runs while nothing moves.
 */
export const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_px;
uniform vec2 u_size;
void main() {
  v_px = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5) * u_size;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}`

/** Folded cloth: a warped height field, its normal, one lamp and a little grain. */
export const SCENE = `
precision highp float;
varying vec2 v_px;
uniform vec2 u_size;
uniform vec2 u_tone;
uniform vec3 u_lamp;
uniform vec3 u_tint;
uniform float u_depth;
uniform float u_dark;

${NOISE}
float cloth(vec2 p) {
  p = mat2(0.80, -0.60, 0.60, 0.80) * p + vec2(0.35, 0.2);
  p += (vec2(noise(p * vec2(0.9, 1.3) + 3.1), noise(p * 1.1 + vec2(8.4, 1.7))) - 0.5) * 0.95;
  float swell = noise(p * vec2(0.55, 0.9) + 31.0);
  float wide = sin(p.y * 9.5 + 2.6 * noise(p * vec2(0.6, 1.2) + 5.0));
  float fine = sin(p.y * 19.0 + p.x * 1.6 + 3.2 * noise(p * vec2(0.9, 1.8) + 11.0));
  // Sharper on the crest than in the valley.
  wide = 1.0 - pow(1.0 - (0.5 + 0.5 * wide), 1.5);
  return 0.34 * wide * (0.3 + swell) + 0.108 * fine * swell * swell;
}

void main() {
  vec2 p = (v_px - u_size * 0.5) / 900.0;
  float e = 0.003;
  float h = cloth(p);
  vec3 n = normalize(vec3((h - cloth(p + vec2(e, 0.0))) / e, (h - cloth(p + vec2(0.0, e))) / e, 1.25));
  vec3 lamp = normalize(u_lamp);
  float lit = max(dot(n, lamp), 0.0);
  float sheen = pow(max(dot(n, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0), 26.0);
  float cover = mix(0.70 * lit + 0.30 * sheen, 0.50 * lit * lit + 0.50 * sheen, u_dark);
  float flat_tone = mix(0.80, 0.22, u_dark);
  float tone = mix(u_tone.x, u_tone.y, mix(flat_tone, clamp(cover, 0.0, 1.0), u_depth));
  // The lamp's colour shows where the cloth turns away from it, never as a glow.
  vec3 col = vec3(tone) + u_tint * mix(1.0, 0.45, u_dark) * u_depth;
  // Eight bits are not enough for a gradient this quiet: grain hides the steps.
  col += (hash(floor(v_px * 2.0) + 0.5) - 0.5) * 0.009;
  gl_FragColor = vec4(col, 1.0);
}`

const COMMON = `
precision highp float;
varying vec2 v_px;
uniform sampler2D u_scene;
uniform sampler2D u_soft;
uniform vec2 u_size;
uniform vec2 u_origin;
uniform vec2 u_view;
uniform vec2 u_light;
uniform vec3 u_surface;
uniform float u_dark;
uniform sampler2D u_sky;
vec2 at(vec2 px) { return clamp((u_origin + px) / u_view, 0.001, 0.999); }
// The cloth with the weather in front of it, as the page shows them.
vec3 seen_at(sampler2D layer, vec2 uv) {
  vec4 sky = texture2D(u_sky, uv);
  return texture2D(layer, uv).rgb * (1.0 - sky.a) + sky.rgb;
}
`

export const PANE = `${COMMON}
uniform float u_radius;
uniform float u_bevel;
uniform float u_fill;

float sdf(vec2 p) {
  vec2 b = u_size * 0.5;
  vec2 q = abs(p - b) - b + u_radius;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - u_radius;
}

// The visible spectrum, red (0) to violet (1).
float peak(float x, float c, float w) { float d = (x - c) / w; return exp(-0.5 * d * d); }
vec3 spectrum(float x) {
  return vec3(peak(x, 0.34, 0.20) + 0.08 * peak(x, 0.93, 0.05), peak(x, 0.58, 0.10), peak(x, 0.80, 0.11));
}
float line(float x, float c, float w) { return peak(x, c, w); }

void main() {
  float d = -sdf(v_px);
  float mask = smoothstep(-0.5, 0.75, d);
  if (mask <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec2 e = vec2(0.75, 0.0);
  vec2 n = vec2(sdf(v_px + e.xy) - sdf(v_px - e.xy), sdf(v_px + e.yx) - sdf(v_px - e.yx));
  n /= max(length(n), 0.0001);

  // A slab standing over the cloth, its edge a quarter round. A sight line straight
  // down bends inwards by Snell's law: deepest at the rim, nothing on the face.
  float t = clamp(d / u_bevel, 0.0, 1.0);
  float rise = clamp(1.0 - t, 0.0, 0.995);
  float height = u_bevel * (1.1 + sqrt(1.0 - rise * rise));
  float into = asin(rise);
  // Corners curve both ways, so they draw in from deeper and spread colour wider.
  float corner = smoothstep(0.1, 0.9, 4.0 * n.x * n.x * n.y * n.y);
  float reach = height * (1.0 + 0.8 * corner);
  vec2 along = vec2(-n.y, n.x) * corner * u_bevel * 0.9 * rise * rise;
  vec3 seen = vec3(0.0), weight = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float hue = (float(i) + 0.5) / 12.0;
    float eta = 1.5 + 0.17 * (1.0 - 2.0 * hue);
    float off = reach * tan(into - asin(rise / eta));
    off /= 1.0 + off / (u_bevel * 7.0);
    vec2 smear = along * (fract(float(i) * 0.618034 + 0.31) - 0.5);
    vec3 w = spectrum(hue);
    seen += seen_at(u_scene, at(v_px - n * off + smear)).rgb * w;
    weight += w;
  }
  seen /= weight;
  float grey = dot(seen, vec3(0.2126, 0.7152, 0.0722));
  seen = clamp(grey + (seen - grey) * mix(1.5, 1.1, u_dark), 0.0, 1.0);
  vec3 soft = seen_at(u_soft, at(v_px)).rgb;
  float edge = 1.0 - t;
  vec3 behind = mix(soft, seen, 0.25 + 0.75 * smoothstep(0.0, 0.5, edge));
  vec3 col = mix(behind, u_surface, u_fill * (1.0 - 0.85 * pow(edge, 1.6)));

  vec2 lamp = normalize(u_light);
  float facing = dot(n, lamp);
  float lit = pow(max(facing, 0.0), 1.4) + 0.6 * pow(max(-facing, 0.0), 2.2);

  // The thick of the glass: a soft white band just inside the rim, by day.
  float thick = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.30, 0.62, t));
  col = mix(col, vec3(1.0), thick * mix(0.46, 0.0, u_dark));
  // A cool fresnel climb towards the steep edge, by night.
  col += u_dark * vec3(0.90, 0.92, 0.95) * pow(edge, 3.2) * (0.05 + 0.22 * lit);

  // The hairline: bright towards the lamp and across from it, shade elsewhere.
  float hair = line(d, 1.0, 0.62);
  col += hair * (0.06 + lit * mix(0.55, 0.62, u_dark));
  col -= (1.0 - u_dark) * line(d, 0.6, 0.75) * (1.0 - min(lit, 1.0)) * 0.17;
  // A second, fainter step where the round meets the face. Gone before the face itself:
  // there the nearest side changes along the diagonals, and any light left draws them.
  col += line(t, 0.86, 0.04) * (0.15 + lit) * mix(0.045, 0.04, u_dark);

  // The lamp itself, in the corner it comes through. White: the colour is for the marks.
  float glint = corner * pow(max(facing, 0.0), 3.0) + 0.6 * corner * pow(max(-facing, 0.0), 3.0);
  col += line(t, 0.29, 0.10) * glint * mix(-0.08, 0.14, u_dark);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * mask, mask);
}`

export const BALL = `${COMMON}
uniform vec3 u_liquid;
uniform float u_level;
uniform float u_time;
uniform float u_sway;

void main() {
  float radius = u_size.x * 0.5;
  vec2 p = (v_px - radius) / (radius - 1.0);
  float r = length(p);
  float mask = 1.0 - smoothstep(1.0 - 1.6 / radius, 1.0, r);
  if (mask <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 n = vec3(p, z);

  // A solid ball: magnifies in the middle, turns the world over near the rim.
  float k = mix(0.62, -1.15, pow(r, 3.2));
  vec2 centre = vec2(radius);
  vec3 col = vec3(
    seen_at(u_scene, at(centre + p * radius * (k - 0.05 * r))).r,
    seen_at(u_scene, at(centre + p * radius * k)).g,
    seen_at(u_scene, at(centre + p * radius * (k + 0.05 * r))).b);
  vec3 soft = seen_at(u_soft, at(centre + p * radius * k)).rgb;
  col = mix(soft, col, smoothstep(0.35, 0.95, r) * 0.85 + 0.1);
  col = mix(col, u_surface, 0.42 * (1.0 - pow(r, 4.0)));

  // The liquid: a front line and, behind it, the far side of the surface.
  float base = mix(1.12, -1.12, u_level);
  float wave = u_sway * (0.045 * sin(p.x * 3.1 + u_time * 1.3) + 0.022 * sin(p.x * 6.7 - u_time * 1.9));
  float back = u_sway * 0.04 * sin(p.x * 2.6 - u_time * 1.1 + 1.7);
  float px = 1.5 / radius;
  float front = smoothstep(-px, px, p.y - (base + wave + 0.05 * z));
  float far = smoothstep(-px, px, p.y - (base + back - 0.055 * z));
  vec3 deep = mix(u_surface, u_liquid, mix(0.50, 0.58, u_dark));
  vec3 pale = mix(u_surface, u_liquid, mix(0.26, 0.34, u_dark));
  float depth = clamp((p.y - base) * 0.55, 0.0, 1.0);
  col = mix(col, pale, far * 0.92);
  col = mix(col, mix(mix(pale, deep, 0.45), deep, depth), front * 0.94);
  col += front * smoothstep(0.045, 0.0, abs(p.y - (base + wave + 0.05 * z))) * 0.10;

  // Light gathers at the foot of the ball, opposite the lamp.
  vec2 lamp = normalize(u_light);
  float gather = smoothstep(0.75, 0.0, distance(p, -lamp * 0.78));
  col += mix(u_liquid, vec3(1.0), 0.45) * gather * mix(0.16, 0.15, u_dark);

  float fresnel = pow(1.0 - z, 3.0);
  col = mix(col, vec3(mix(0.80, 0.98, 1.0 - u_dark)), fresnel * mix(0.34, 0.24, u_dark));
  col -= (1.0 - u_dark) * smoothstep(0.90, 1.0, r) * (0.55 - 0.45 * dot(p, lamp)) * 0.20;

  // A window high on the glass, a pin of light, and the rim.
  vec2 q = p - lamp * 0.66;
  vec2 along = vec2(-lamp.y, lamp.x);
  float window = smoothstep(1.0, 0.0, length(vec2(dot(q, along) / 0.42, dot(q, lamp) / 0.13)));
  col += window * mix(0.75, 0.30, u_dark);
  col += pow(max(dot(n, normalize(vec3(lamp * 0.8, 0.9))), 0.0), 90.0) * 0.35;
  col += smoothstep(0.965, 0.992, r) * pow(abs(dot(p, lamp)), 1.5) * mix(0.5, 0.45, u_dark);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * mask, mask);
}`

/**
 * The weather, in front of the cloth and behind everything else: clouds that drift
 * with the wind, mist, and on Hoy the rain. Every tone it uses is one the cloth may
 * have, so whatever the sky does the text over it reads the same.
 */
export const SKY = `
precision highp float;
varying vec2 v_px;
uniform vec2 u_size;
uniform vec2 u_tone;
uniform vec3 u_lamp;
uniform vec3 u_tint;
uniform float u_dark;
uniform float u_cover;
uniform float u_rain;
uniform float u_fog;
uniform float u_storm;
uniform float u_blue;
uniform vec3 u_air;
uniform float u_strength;
uniform float u_time;
uniform vec2 u_drift;
uniform float u_slant;
${NOISE}
float billow(vec2 p) {
  float sum = 0.0, size = 0.5;
  // Turned from the start, or the grid of the noise shows as straight edges.
  p = mat2(0.80, 0.60, -0.60, 0.80) * p;
  for (int i = 0; i < 5; i++) {
    sum += size * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    size *= 0.5;
  }
  return sum;
}
float clouds(vec2 p) {
  // They change shape as they go, slowly.
  vec2 bend = vec2(noise(p * 0.9 + u_time * 0.008), noise(p * 0.9 + 17.0 - u_time * 0.006)) - 0.5;
  return billow(p + bend * 0.7);
}
float drops(vec2 px, float wide, float fall) {
  px.x += px.y * u_slant;
  float column = floor(px.x / wide);
  float own = hash(vec2(column, wide));
  float along = (px.y - u_time * fall * (0.8 + 0.4 * own)) / 210.0 + own * 9.0;
  float there = step(1.0 - 0.55 * u_rain, hash(vec2(column, floor(along))));
  float trail = smoothstep(0.62, 1.0, fract(along)) * step(fract(along), 0.995);
  return there * trail * smoothstep(0.75, 0.0, abs(fract(px.x / wide) - 0.5) * wide);
}

void main() {
  // Clear: the air has a colour high up, and loses it towards the ground.
  float high = 1.0 - smoothstep(0.1, 1.25, v_px.y / u_size.y);
  float a = u_blue * high * mix(0.95, 0.75, u_dark);
  vec3 col = u_air * a;

  vec2 p = (v_px - u_drift) / vec2(400.0, 235.0);
  float thick = clouds(p);
  float least = mix(0.74, 0.20, u_cover);
  float body = smoothstep(least, least + 0.17, thick);
  // Lit where it thins out towards the lamp.
  float lit = clamp(0.5 + (thick - clouds(p - normalize(u_lamp.xy) * vec2(0.16, 0.16))) * 3.4, 0.0, 1.0);
  float shade = mix(mix(mix(0.75, 0.0, u_cover), 1.0, lit), 0.10 + 0.90 * lit * lit, u_dark) * (1.0 - 0.55 * u_storm);
  vec3 cloud = vec3(mix(u_tone.x, u_tone.y, shade)) + u_tint * 0.6;
  float cloud_a = body * u_strength;
  col = col * (1.0 - cloud_a) + cloud * cloud_a;
  a = a * (1.0 - cloud_a) + cloud_a;

  float mist = u_fog * 0.62 * (0.7 + 0.6 * noise(p * vec2(0.5, 1.6)));
  vec3 grey = vec3(mix(u_tone.x, u_tone.y, mix(0.72, 0.42, u_dark)));
  col = col * (1.0 - mist) + grey * mist;
  a = a * (1.0 - mist) + mist;

  if (u_rain > 0.0) {
    float wet = (0.6 * drops(v_px, 17.0, 520.0) + 0.4 * drops(v_px + 90.0, 11.0, 380.0)) * mix(0.95, 0.80, u_dark);
    col = col * (1.0 - wet) + vec3(mix(u_tone.x, u_tone.y, u_dark)) * wet;
    a = a * (1.0 - wet) + wet;
  }
  col += (hash(floor(v_px) + 0.5) - 0.5) * 0.007 * a;
  gl_FragColor = vec4(clamp(col, 0.0, a), a);
}`
