/**
 * The cloth behind everything, and the two materials in front of it: a pane and a
 * ball with liquid in it.
 *
 * The model (rounded-rect distance field, a bevel that bends what is behind it,
 * a different bend per colour channel, light on the rim) is adapted from
 * LiquidGlass by ybouane, MIT. The pane's bend (Snell's law over a quarter-round rim)
 * is adapted from Glass Icon Reveal by zanwei, MIT. See THIRD_PARTY_NOTICES.md. LiquidGlass
 * photographs the page to know what is behind the glass; here it is always our own
 * scene, so there is nothing to capture and nothing runs while nothing moves.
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

void main() {
  float d = -sdf(v_px);
  float mask = smoothstep(-0.35, 0.45, d);
  if (mask <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec2 e = vec2(0.75, 0.0);
  vec2 n = vec2(sdf(v_px + e.xy) - sdf(v_px - e.xy), sdf(v_px + e.yx) - sdf(v_px - e.yx));
  n /= max(length(n), 0.0001);

  // A slab standing over the cloth, its edge a quarter round. A sight line straight
  // down bends inwards by Snell's law: deepest at the rim, nothing on the face.
  float rise = clamp(1.0 - d / u_bevel, 0.0, 0.995);
  float height = u_bevel * (1.1 + sqrt(1.0 - rise * rise));
  float into = asin(rise);
  float off = height * tan(into - asin(rise / 1.5));
  off /= 1.0 + off / (u_bevel * 7.0);
  vec3 seen = seen_at(u_scene, at(v_px - n * off));
  vec3 soft = seen_at(u_soft, at(v_px));
  // One face from rim to rim: the bend fades into it and nothing marks where.
  vec3 col = mix(mix(soft, seen, 0.25 + 0.6 * rise * rise), u_surface, u_fill);

  // One edge, and it is the light on it: brightest towards the lamp and, fainter,
  // across from it. By day the line around it is the stylesheet's (--glass-edge).
  float facing = dot(n, normalize(u_light));
  float lit = pow(max(facing, 0.0), 1.4) + 0.5 * pow(max(-facing, 0.0), 2.0);
  float hair = exp(-0.5 * pow((d - 0.4) / 0.4, 2.0));
  col = mix(col, vec3(1.0), hair * mix(0.35 + 0.65 * min(lit, 1.0), 0.10 + 0.20 * lit, u_dark));

  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * mask, mask);
}`

export const BALL = `${COMMON}
uniform vec3 u_liquid;
uniform float u_level;
uniform float u_time;
uniform float u_sway;

void main() {
  float radius = u_size.x * 0.5;
  // To the very edge of its box: short of it, the box's shadow leaves a pale ring.
  vec2 p = (v_px - radius) / (radius + 0.1);
  float r = length(p);
  float mask = 1.0 - smoothstep(1.0 - 0.7 / radius, 1.0, r);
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

  // A window high on the glass, a pin of light, and its one edge: light by night, and
  // by day the shade of the far side, like the line around a pane.
  vec2 q = p - lamp * 0.66;
  vec2 along = vec2(-lamp.y, lamp.x);
  float window = smoothstep(1.0, 0.0, length(vec2(dot(q, along) / 0.42, dot(q, lamp) / 0.13)));
  col += window * mix(0.75, 0.30, u_dark);
  col += pow(max(dot(n, normalize(vec3(lamp * 0.8, 0.9))), 0.0), 90.0) * 0.35;
  float hair = smoothstep(1.0 - 1.5 / radius, 1.0 - 0.7 / radius, r);
  col += hair * mix(-0.10 - 0.10 * max(-dot(p, lamp), 0.0), 0.10 + 0.34 * pow(abs(dot(p, lamp)), 1.5), u_dark);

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

/**
 * The sky of the study hours: one sky, in the light of the hour that was picked. The sun
 * and the moon are both in it, where the page has their buttons; the pane over the hours
 * bends what is behind it, like every other. It thins out to nothing at its foot.
 */
export const DAYLIGHT = `
precision highp float;
varying vec2 v_px;
uniform vec2 u_size;
uniform vec3 u_part;
uniform vec2 u_sun;
uniform vec2 u_moon;
uniform vec2 u_disc;
uniform vec2 u_words;
uniform vec2 u_words_half;
uniform vec2 u_lens;
uniform vec2 u_lens_half;
uniform float u_radius;
uniform float u_phase;
uniform float u_time;
uniform vec2 u_fade;
uniform float u_dark;
${NOISE}
float billow(vec2 p) {
  float sum = 0.0, size = 0.5;
  p = mat2(0.80, 0.60, -0.60, 0.80) * p;
  for (int i = 0; i < 5; i++) {
    sum += size * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    size *= 0.5;
  }
  return sum;
}
float clouds(vec2 p) {
  vec2 bend = vec2(noise(p * 0.9 + 4.0), noise(p * 0.9 + 17.0)) - 0.5;
  return billow(p + bend * 0.8);
}
vec3 air(float h) {
  vec3 day = mix(vec3(0.07, 0.29, 0.70), vec3(0.20, 0.49, 0.88), smoothstep(0.05, 0.70, h));
  // Over a dark page a pale foot would thin out into grey.
  day = mix(day, mix(vec3(0.70, 0.86, 0.98), vec3(0.34, 0.60, 0.93), u_dark), smoothstep(0.52, 1.0, h));
  vec3 dusk = mix(vec3(0.13, 0.17, 0.44), vec3(0.52, 0.30, 0.54), smoothstep(0.0, 0.58, h));
  dusk = mix(dusk, vec3(0.96, 0.50, 0.38), smoothstep(0.38, 0.80, h));
  dusk = mix(dusk, vec3(1.0, 0.74, 0.46), smoothstep(0.74, 1.0, h));
  vec3 night = mix(vec3(0.020, 0.030, 0.095), vec3(0.065, 0.095, 0.250), smoothstep(0.0, 0.7, h));
  night = mix(night, vec3(0.190, 0.235, 0.470), smoothstep(0.55, 1.0, h));
  return day * u_part.x + dusk * u_part.y + night * u_part.z;
}
float stars(vec2 px) {
  // The whole vault turns with the hour.
  px += vec2(-u_time * 0.10, u_time * 0.02);
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float cell = i == 0 ? 17.0 : 41.0;
    vec2 id = floor(px / cell);
    vec2 at = (vec2(hash(id + 1.7), hash(id + 9.2)) * 0.8 + 0.1) * cell;
    float own = hash(id + 4.4);
    float size = (i == 0 ? 0.55 : 0.95) * (0.7 + 0.6 * own);
    float d = length(px - id * cell - at);
    sum += exp(-d * d / (size * size)) * pow(own, i == 0 ? 3.0 : 1.6);
  }
  return sum;
}

vec3 sky(vec2 px) {
  float h = clamp(px.y / u_fade.y, 0.0, 1.0);
  vec3 col = air(h);
  // Behind the words: no stars, no clouds, and the glow of the sun held back.
  vec2 off = max(abs(px - u_words) - u_words_half, 0.0);
  float words = exp(-dot(off, off) / 420.0);
  // The light has to give way slowly, or it looks cut.
  float hush = exp(-dot(off, off) / 3600.0);

  vec2 to_sun = px - u_sun;
  float far = length(to_sun);
  vec3 warm = vec3(1.0, 0.93, 0.76) * u_part.x + vec3(1.0, 0.58, 0.30) * u_part.y + vec3(0.62, 0.26, 0.34) * u_part.z;
  // Light in the air: round high up, spread along the ground when it is low.
  float round_glow = exp(-far / (u_disc.x * 2.1));
  float corona = exp(-max(0.0, far - u_disc.x * 0.8) / (u_disc.x * 0.42)) * u_part.x;
  float low_glow = exp(-length(to_sun * vec2(0.42, 1.25)) / (u_disc.x * 1.9));
  float glow = round_glow * (0.62 * u_part.x + 0.45 * u_part.y) + low_glow * (0.18 * u_part.x + 0.75 * u_part.y + 0.72 * u_part.z);
  col = mix(col, warm, clamp(glow * (1.0 - 0.72 * hush), 0.0, 0.9));
  col = mix(col, vec3(1.0, 0.97, 0.88), corona * 0.7);

  float moon_far = length(px - u_moon);
  col += vec3(0.42, 0.50, 0.78) * (exp(-moon_far / (u_disc.y * 1.7)) * 0.46 + exp(-moon_far / (u_disc.y * 5.0)) * 0.20) * u_part.z;

  float behind = smoothstep(u_disc.y - 0.6, u_disc.y + 3.0, moon_far);
  col += vec3(0.92, 0.95, 1.0) * stars(px) * behind * (u_part.z + 0.22 * u_part.y) * (1.0 - smoothstep(0.55, 1.0, h)) * (1.0 - words);

  // The sun: a white core by day, a red coal at the end of it.
  // Too bright by day to have an edge.
  float soft = 0.8 + 7.0 * u_part.x;
  float disc = 1.0 - smoothstep(u_disc.x - soft, u_disc.x + 0.5 + 1.5 * u_part.x, far);
  float down = clamp(to_sun.y / u_disc.x * 0.5 + 0.5, 0.0, 1.0);
  vec3 face = vec3(1.0, 0.985, 0.93) * u_part.x
    + mix(vec3(1.0, 0.90, 0.62), vec3(1.0, 0.54, 0.36), down) * u_part.y
    + mix(vec3(0.96, 0.54, 0.40), vec3(0.66, 0.26, 0.38), down) * u_part.z;
  // Setting, its lower half is already lost in the haze.
  disc *= 1.0 - (0.35 * u_part.y + 0.95 * u_part.z) * smoothstep(0.30, 0.95, down);
  col = mix(col, face, disc);

  // The moon, lit from where the sun really is tonight. By day it is paper on the blue.
  vec2 q = (px - u_moon) / u_disc.y;
  float r = length(q);
  if (r < 1.1) {
    float z = sqrt(max(0.0, 1.0 - r * r));
    vec3 n = vec3(q, z);
    float turn = 6.28318 * u_phase;
    float light = smoothstep(-0.06, 0.34, dot(n, vec3(-sin(turn), 0.0, -cos(turn))));
    float seas = smoothstep(0.42, 0.68, noise(q * 1.9 + 3.3) * 0.72 + noise(q * 4.6 + 8.0) * 0.28);
    float dust = noise(q * 9.0 + 2.0);
    vec3 ground = vec3(0.985, 0.975, 0.94) * (1.0 - 0.20 * seas - 0.07 * dust) * (0.80 + 0.20 * z);
    vec3 dim = col * 0.82 + vec3(0.045, 0.055, 0.10);
    vec3 by_night = mix(dim, ground, light);
    vec3 by_day = mix(col, vec3(1.0), light * (0.68 - 0.22 * seas));
    float edge = 1.0 - smoothstep(1.0 - 1.0 / u_disc.y, 1.0 + 0.4 / u_disc.y, r);
    col = mix(col, mix(by_day, by_night, clamp(u_part.z + 0.6 * u_part.y, 0.0, 1.0)), edge);
  }

  // Clouds run past as the hours do.
  vec2 p = (px - vec2(u_time * 0.55, 0.0)) / vec2(250.0, 92.0) + vec2(3.7, 1.4);
  float thick = clouds(p);
  float least = mix(0.57, 0.43, smoothstep(0.25, 1.0, h));
  float body = smoothstep(least, least + 0.26, thick);
  vec2 aim = u_part.z > 0.5 ? u_moon - px : u_sun - px;
  float lit = clamp(0.5 + (thick - clouds(p + normalize(aim + 0.01) * vec2(0.10, 0.16))) * 3.2, 0.0, 1.0);
  vec3 shade = vec3(0.68, 0.79, 0.93) * u_part.x + vec3(0.42, 0.25, 0.46) * u_part.y + vec3(0.075, 0.095, 0.21) * u_part.z;
  vec3 crest = vec3(1.0) * u_part.x + vec3(1.0, 0.70, 0.52) * u_part.y + vec3(0.30, 0.36, 0.60) * u_part.z;
  float veil = body * (0.80 * u_part.x + 0.72 * u_part.y + 0.62 * u_part.z);
  // They thin out in front of the two of them: neither is ever lost.
  veil *= 1.0 - 0.95 * words;
  veil *= 1.0 - 0.7 * u_dark * smoothstep(u_fade.x, u_fade.y, px.y);
  veil *= 1.0 - 0.75 * exp(-far * far / (u_disc.x * u_disc.x * 2.2));
  veil *= 1.0 - 0.80 * exp(-moon_far * moon_far / (u_disc.y * u_disc.y * 2.2));
  return mix(col, mix(shade, crest, lit), veil);
}

float sdf(vec2 p) {
  vec2 q = abs(p - u_lens) - u_lens_half + u_radius;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - u_radius;
}

void main() {
  float d = -sdf(v_px);
  float inside = smoothstep(-0.35, 0.45, d);
  float there = 1.0 - smoothstep(u_fade.x, u_fade.y, v_px.y);
  vec3 col = sky(v_px);
  float a = there;

  // What the pane leaves under it.
  float shadow = exp(-max(0.0, sdf(v_px - vec2(0.0, 7.0))) / 8.0) * mix(0.20, 0.42, u_dark) * (1.0 - inside);
  col *= a * (1.0 - shadow);
  a = a + shadow * (1.0 - a);

  if (inside > 0.0) {
    vec2 e = vec2(0.75, 0.0);
    vec2 n = vec2(sdf(v_px + e.xy) - sdf(v_px - e.xy), sdf(v_px + e.yx) - sdf(v_px - e.yx));
    n /= max(length(n), 0.0001);
    float bevel = 13.0;
    float rise = clamp(1.0 - d / bevel, 0.0, 0.995);
    float off = bevel * (1.1 + sqrt(1.0 - rise * rise)) * tan(asin(rise) - asin(rise / 1.5));
    off /= 1.0 + off / (bevel * 7.0);
    // A lens: the sky over it comes down into it, a little larger.
    vec3 seen = sky(v_px + n * off * 1.6 - vec2(0.0, 26.0));
    vec3 pane = mix(seen, vec3(1.0), 0.17);
    float facing = dot(n, normalize(vec2(-0.55, -0.83)));
    float light = pow(max(facing, 0.0), 1.4) + 0.5 * pow(max(-facing, 0.0), 2.0);
    float hair = exp(-0.5 * pow((d - 0.5) / 0.45, 2.0));
    pane = mix(pane, vec3(1.0), hair * (0.34 + 0.60 * min(light, 1.0)));
    col = mix(col, pane, inside);
    a = mix(a, 1.0, inside);
  }
  col += (hash(floor(v_px * 2.0) + 0.5) - 0.5) * 0.010 * a;
  gl_FragColor = vec4(clamp(col, 0.0, a), a);
}`
