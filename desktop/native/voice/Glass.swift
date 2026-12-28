// The liquid glass of Campus over a photograph, drawn by the graphics card: a drop with a round
// edge that bends what is behind it, a surface that never stops moving, and a lamp that goes by.
import CoreGraphics
import Metal

struct Glass {
  let rect: CGRect
  let radius: Double
  /// 0 to write on it in ink, 1 to write in white over a dark picture.
  var smoked = 0.0
  /// Everything in it moves with the clock of the film.
  var time = 0.0
  /// 1 when it has just arrived and still shakes, 0 when it is calm.
  var fresh = 0.0
  /// How loud the voice is: the drop feels it.
  var voice = 0.0

  /// As far as its shade and its light go.
  private var fall: Double { min(40, max(9, min(rect.width, rect.height) * 0.09)) }

  /// The part of the frame it changes, in whole pixels.
  func reach(_ width: Int, _ height: Int) -> MTLRegion? {
    guard rect.width > 2, rect.height > 2 else { return nil }
    let air = fall * 3.6 + 8
    let all = rect.insetBy(dx: -air, dy: -air).integral.intersection(CGRect(x: 0, y: 0, width: width, height: height))
    guard !all.isNull, all.width > 2, all.height > 2 else { return nil }
    return MTLRegionMake2D(Int(all.minX), Int(all.minY), Int(all.width), Int(all.height))
  }

  /// As the shader reads it.
  struct Pane {
    var origin, size, middle, half: SIMD2<Float>
    var round, time, alpha, fresh, voice, smoked, fall, spare: Float
  }
  func pane(_ region: MTLRegion, alpha: Double) -> Pane {
    Pane(
      origin: SIMD2(Float(region.origin.x), Float(region.origin.y)),
      size: SIMD2(Float(region.size.width), Float(region.size.height)),
      middle: SIMD2(Float(rect.midX), Float(rect.midY)), half: SIMD2(Float(rect.width / 2), Float(rect.height / 2)),
      round: Float(min(radius, min(rect.width, rect.height) / 2)), time: Float(time), alpha: Float(alpha),
      fresh: Float(fresh), voice: Float(voice), smoked: Float(smoked), fall: Float(fall), spare: 0)
  }

  static let source = """
    struct Pane {
      float2 origin, size, middle, extent;
      float round, time, alpha, fresh, voice, smoked, fall, spare;
    };

    // The surface: slow swells that push each other around.
    static float water(float2 p, float t) {
      p /= 300.0;
      p += 0.42 * float2(sin(p.y * 1.4 + t * 0.95), cos(p.x * 1.1 - t * 0.8));
      p += 0.16 * float2(cos(p.y * 2.3 - t * 1.25), sin(p.x * 1.9 + t * 1.1));
      return 0.6 * sin(p.x * 1.6 + t * 0.85) * cos(p.y * 1.8 - t * 0.7) + 0.4 * sin(p.x * 1.5 - p.y * 2.1 + t * 1.3);
    }

    static float box(float2 p, float2 extent, float round) {
      float2 q = abs(p) - extent + round;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round;
    }

    // How far out of the drop, with an edge that is never still.
    static float drop(float2 p, constant Pane &g) {
      float thin = min(g.extent.x, g.extent.y);
      // Firm when it is calm: it is the light that moves then.
      float sway = min(2.2, thin * 0.018) + g.fresh * min(11.0, thin * 0.08) + g.voice * min(5.0, thin * 0.075);
      float t = g.time;
      float wave = sin(p.x * 0.0085 + t * 1.25) + sin(p.y * 0.014 - t * 1.05) + sin((p.x - p.y) * 0.0062 + t * 0.8);
      return box(p, g.extent, g.round) + sway * wave / 3.0;
    }

    static float grain(float2 p) {
      p = fract(p * float2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    vertex float4 glassPlace(uint i [[vertex_id]], constant Pane &g [[buffer(0)]], constant float2 &screen [[buffer(1)]]) {
      float2 at = (g.origin + float2(i & 1, i >> 1) * g.size) / screen;
      return float4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
    }

    // Both textures are the whole screen, but only fresh under this pane.
    fragment float4 glass(float4 place [[position]], constant Pane &g [[buffer(0)]],
                          texture2d<float> sharp [[texture(0)]], texture2d<float> soft [[texture(1)]]) {
      constexpr sampler look(filter::linear, address::clamp_to_edge, coord::pixel);
      float2 here = place.xy;
      float2 p = here - g.middle;
      float3 was = sharp.sample(look, here).rgb;

      float d = drop(p, g);
      float2 e = float2(1.0, 0.0);
      float2 away = float2(drop(p + e.xy, g) - drop(p - e.xy, g), drop(p + e.yx, g) - drop(p - e.yx, g));
      away /= max(length(away), 0.0001);

      // The lamp is up on the left and swings slowly.
      float turn = -2.0 + 0.95 * sin(g.time * 0.8);
      float2 lamp = float2(cos(turn), sin(turn));
      float faces = dot(away, lamp);

      // One water for all the glass of a scene, not one for each pane.
      float2 q = here;
      float h = water(q, g.time);
      // A glint that goes all around the edge, and its answer on the other side.
      float2 way = float2(cos(g.time * 0.85 - 2.2), sin(g.time * 0.85 - 2.2)) * g.extent;
      float wide = 0.16 * max(g.extent.x, g.extent.y) + 70.0;
      float2 one = p - way, two = p + way;
      float glint = exp(-dot(one, one) / (2.0 * wide * wide)) + 0.45 * exp(-dot(two, two) / (2.0 * wide * wide));
      float s = 3.0;
      float right = water(q + float2(s, 0), g.time), left = water(q - float2(s, 0), g.time);
      float down = water(q + float2(0, s), g.time), up = water(q - float2(0, s), g.time);
      float2 slope = float2(right - left, down - up) / (2.0 * s) * 150.0;
      // Threads of light, as at the bottom of a pool: where two swells meet, and not everywhere.
      float other = water(q * 0.7 + float2(431.0, -217.0), g.time * 0.8 + 9.0);
      float vein = exp(-h * h * 15.0) * smoothstep(-0.25, 0.75, other) + 0.45 * exp(-pow(h - other, 2.0) * 15.0) * smoothstep(0.1, 0.8, -h);

      // What it does to the wall: a warm shade, and the light that got through it.
      float far = max(0.0, box(p - float2(0.0, g.fall * 0.7), g.extent, g.round));
      float shade = 0.42 * exp(-far * far / (2.0 * g.fall * g.fall));
      float3 wall = was * mix(float3(1.0), float3(0.52, 0.36, 0.30), shade);
      float through = exp(-max(d, 0.0) / (g.fall * 0.55)) * pow(max(-faces, 0.0), 1.5);
      wall += exp(-max(d, 0.0) / (g.fall * 0.4)) * glint * 0.16 * float3(1.0, 0.74, 0.5) + through * (0.12 + 0.20 * vein) * float3(1.0, 0.74, 0.5);

      // The glass: a quarter of a circle at the edge, and flat but alive inside.
      float inside = max(-d, 0.0);
      float bevel = min(74.0, min(g.extent.x, g.extent.y) * 0.78);
      float x = clamp(inside / bevel, 0.0, 1.0);
      float tall = sqrt(max(0.0, 1.0 - (1.0 - x) * (1.0 - x)));
      float3 n = normalize(float3(away * (1.0 - x), tall + 0.02));
      float3 ray = refract(float3(0.0, 0.0, -1.0), n, 1.0 / 1.5);
      float2 bent = ray.xy / max(-ray.z, 0.25) * bevel * (0.75 + 0.75 * tall);
      bent += slope * (24.0 + 26.0 * g.voice) * smoothstep(0.0, 0.6, x);
      float2 from = clamp(here + bent, g.origin + 1.0, g.origin + g.size - 1.0);
      // The edge is clear; to read over it, the middle is not.
      float frost = smoothstep(0.1, 1.0, inside / min(bevel * 1.7, min(g.extent.x, g.extent.y) * 0.9));
      float3 crisp = 0.25 * (sharp.sample(look, from + float2(0.6, 0.2)).rgb + sharp.sample(look, from + float2(-0.2, 0.6)).rgb
        + sharp.sample(look, from + float2(-0.6, -0.2)).rgb + sharp.sample(look, from + float2(0.2, -0.6)).rgb);
      float3 seen = mix(crisp, soft.sample(look, from).rgb, frost);
      float grey = dot(seen, float3(0.2126, 0.7152, 0.0722));
      seen = clamp(mix(float3(grey), seen, 1.22), 0.0, 1.0);

      // In a small one too the middle is all of it, and it covers more of what would hide its words.
      float deep = min(bevel * 2.2, min(g.extent.x, g.extent.y) * 0.9);
      float depth = mix(mix(0.24, 0.42, g.smoked), mix(0.40, 0.58, g.smoked), smoothstep(0.0, 1.0, inside / deep));
      depth += 0.24 * mix(1.0 - smoothstep(0.0, 0.42, grey), smoothstep(0.45, 1.0, grey), g.smoked) * frost;
      seen = mix(seen, mix(float3(1.0, 0.985, 0.97), float3(0.045, 0.045, 0.055), g.smoked), depth);

      // Light on it: a hair all around, bright where it faces the lamp and where it leaves.
      float hair = 1.0 - smoothstep(0.0, 1.7 + glint, abs(inside - 1.5));
      float shine = 0.9 * glint + 0.14 + 0.86 * pow(max(faces, 0.0), 2.5) + 0.5 * pow(max(-faces, 0.0), 4.0);
      float3 up3 = normalize(float3(lamp * 0.75, 0.8));
      float3 skin = normalize(float3(away * (1.0 - x) * 0.9 + slope * 0.42, tall + 0.12));
      float gloss = pow(max(dot(skin, normalize(up3 + float3(0.0, 0.0, 1.0))), 0.0), 46.0);
      float glow = pow(1.0 - x, 2.0) * (0.05 + 0.20 * max(faces, 0.0) + 0.10 * max(-faces, 0.0) + 0.42 * glint) + 0.10 * glint;
      float dim = mix(1.0, 0.45, g.smoked);
      float light = clamp(hair * shine + glow + (gloss * 0.16 + vein * (0.27 + 0.25 * g.voice) * smoothstep(0.0, 1.2, x)) * dim, 0.0, 1.0);
      seen += (1.0 - seen) * light;

      float3 all = mix(wall, seen, clamp(0.5 - d, 0.0, 1.0));
      all = mix(was, all, g.alpha) + (grain(here) - 0.5) / 255.0;
      return float4(all, 1.0);
    }
    """
}
