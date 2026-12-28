// What does not need a voice: which ones to use, and what is done to what they say.
import Foundation

struct VoiceInfo: Equatable {
  let id: String
  let name: String
  let language: String
  let quality: Int
  let female: Bool
}

struct Line: Decodable {
  /// 0 or 1: which of the two is talking.
  let who: Int
  let text: String
  /// Already said, by a better voice: this file is used instead of a voice of the Mac.
  var clip: String?
}

struct Script: Decodable {
  let out: String
  let lines: [Line]
}

/// How close it is to how people talk here.
private func near(_ language: String) -> Int {
  switch language {
  case "es-AR", "es-UY": return 3
  case "es-ES": return 1
  default: return 2
  }
}

/// Two that sound different and as good as this Mac has: a woman and a man if it can be.
func pair(_ voices: [VoiceInfo]) -> [VoiceInfo] {
  let sorted = voices.filter { $0.language.hasPrefix("es") }.sorted {
    ($0.quality, near($0.language), $1.id) > ($1.quality, near($1.language), $0.id)
  }
  guard let first = sorted.first else { return [] }
  let others = sorted.filter { $0.name != first.name }
  let second =
    others.first { $0.female != first.female && $0.quality == first.quality }
    ?? others.first { $0.quality == first.quality } ?? others.first
  let both = [first] + (second.map { [$0] } ?? [])
  return both.sorted { $0.female && !$1.female }
}

/// Without the silence at both ends, and as loud as the other voice.
func tidy(_ samples: [Float], rate: Double) -> [Float] {
  let quiet: Float = 0.008
  guard let from = samples.firstIndex(where: { abs($0) > quiet }),
    let to = samples.lastIndex(where: { abs($0) > quiet })
  else { return [] }
  let air = Int(rate * 0.04)
  let part = samples[max(0, from - air)...min(samples.count - 1, to + air)]
  // Loudness, not peaks: a click would leave a whole sentence in a whisper.
  let power = part.reduce(Float(0)) { $0 + $1 * $1 } / Float(part.count)
  let peak = part.reduce(Float(0)) { max($0, abs($1)) }
  let gain = min(0.1 / max(power.squareRoot(), 0.001), 0.95 / max(peak, 0.001))
  return part.map { $0 * gain }
}

/// Between one and the other; a little less when the same one goes on.
func pause(after line: Line, before next: Line?) -> Double {
  guard let next else { return 0.6 }
  return line.who == next.who ? 0.22 : 0.38
}
