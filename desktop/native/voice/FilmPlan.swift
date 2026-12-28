// What a film is before a pixel of it: when each thing comes in, and where its words break.
import Foundation

struct Scene: Decodable {
  enum Kind: String, Decodable { case title, idea, list, compare, steps, bars, time, image }
  let kind: Kind
  /// When it comes in, in seconds.
  var at: Double
  var title = ""
  var items: [String] = []
  /// The other side of a comparison.
  var otherTitle = ""
  var others: [String] = []
  var values: [Double] = []
  var image: String?
  /// It can fill the screen: a diagram would lose its edges.
  var photo = false
  var credit = ""

  enum Keys: String, CodingKey {
    case kind, at, title, items, otherTitle, others, values, image, photo, credit
  }
  init(kind: Kind, at: Double = 0, title: String = "", items: [String] = []) {
    (self.kind, self.at, self.title, self.items) = (kind, at, title, items)
  }
  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: Keys.self)
    kind = try c.decode(Kind.self, forKey: .kind)
    at = try c.decode(Double.self, forKey: .at)
    title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
    items = try c.decodeIfPresent([String].self, forKey: .items) ?? []
    otherTitle = try c.decodeIfPresent(String.self, forKey: .otherTitle) ?? ""
    others = try c.decodeIfPresent([String].self, forKey: .others) ?? []
    values = try c.decodeIfPresent([Double].self, forKey: .values) ?? []
    image = try c.decodeIfPresent(String.self, forKey: .image)
    photo = try c.decodeIfPresent(Bool.self, forKey: .photo) ?? false
    credit = try c.decodeIfPresent(String.self, forKey: .credit) ?? ""
  }
}

struct Said: Decodable {
  let who: Int
  let text: String
  let at: Double
}

struct FilmScript: Decodable {
  let audio: String
  let out: String
  /// The studio it all happens in, when no picture of its own has one.
  var studio: String?
  let lines: [Said]
  let scenes: [Scene]
}

struct Caption: Equatable {
  let who: Int
  let text: String
  let from: Double
  let to: Double
}

/// Words that lean on the one after them: nothing is cut there.
private let leaning = Set(
  """
  el la los las lo un una unos unas al del de a en con por para sin sobre entre desde hasta hacia según contra tras ante \
  y e o u ni que si como cuando donde porque pero sino mientras aunque cuya cuyo \
  mi tu su mis tus sus nuestro nuestra este esta estos estas ese esa esos esas aquel aquella cada todo toda todos todas otro otra \
  más menos muy tan tanto tanta mucho mucha poco poca casi no se me te le les nos es son era fue ser hay cuánto cuánta qué cuál \
  primer primera segundo segunda tercer tercera gran mismo misma
  """.split(separator: " ").map(String.init))
/// Where a sentence takes a breath by itself.
private let joining: [String: Double] = [
  "y": 6, "e": 6, "o": 6, "u": 6, "pero": 5, "porque": 5, "si": 6, "cuando": 6, "mientras": 5, "aunque": 5, "donde": 7,
  "como": 9, "ni": 7, "que": 10, "con": 12, "por": 12, "para": 11, "sin": 12, "en": 12, "a": 14, "desde": 12, "hasta": 12,
  "entre": 13, "sobre": 13, "al": 14, "de": 17, "del": 17, "se": 14, "es": 14, "son": 14,
]

private func bare(_ word: String) -> String {
  word.lowercased().trimmingCharacters(in: .punctuationCharacters)
}

/// Whether a line that ends in this word leaves the sense hanging: "la", "más", "=", or the 12 of "12 V".
func leans(_ word: String, on next: String) -> Bool {
  guard let last = word.last, !".,;:?!…)»\"”".contains(last) else { return false }
  if "=+−-·×÷/*<>≤≥≈≠→⇒⇌∝±".contains(last) { return true }
  let number = word.contains(where: \.isNumber) && !word.contains(where: \.isLetter)
  return leaning.contains(bare(word)) || number && next.count <= 4 && next.first?.isNumber == false
}

/// The fewest lines that hold these words, as even as they can be: no word left alone below,
/// and none that leans on the next one at the end if it can be helped.
func wrap(_ widths: [Double], space: Double, into room: Double, leaning: [Bool] = []) -> [Range<Int>] {
  guard !widths.isEmpty else { return [] }
  var fewest = 1
  var used = -space
  for (i, width) in widths.enumerated() {
    if i > 0, used + space + width > room { (fewest, used) = (fewest + 1, width) } else { used += space + width }
  }
  guard fewest > 1 else { return [0..<widths.count] }
  /// The best way to get to each word with so many lines, and where the last of them starts.
  var ways = [(cost: Double, from: Int)](repeating: (.infinity, 0), count: widths.count + 1)
  ways[0].cost = 0
  var steps: [[Int]] = []
  for _ in 0..<fewest {
    var next = [(cost: Double, from: Int)](repeating: (.infinity, 0), count: widths.count + 1)
    for end in 1...widths.count {
      var line = -space
      let hanging = end < widths.count && leaning.indices.contains(end - 1) && leaning[end - 1] ? room * room * 0.2 : 0
      for from in stride(from: end - 1, through: 0, by: -1) {
        line += space + widths[from]
        if line > room, from < end - 1 { break }
        let cost = ways[from].cost + line * line + hanging
        if cost < next[end].cost { next[end] = (cost, from) }
      }
    }
    ways = next
    steps.append(next.map(\.from))
  }
  var lines: [Range<Int>] = []
  var end = widths.count
  for step in steps.reversed() where end > 0 {
    lines.insert(step[end]..<end, at: 0)
    end = step[end]
  }
  return lines
}

/// What it costs to cut after a word: nothing after a full stop, little after a comma, less before
/// what starts something new than in the middle of it, and a lot after one that leans.
private func cut(after word: String, before next: String) -> Double {
  let end = word.trimmingCharacters(in: CharacterSet(charactersIn: "\"”»)'"))
  let short = ["dr.", "dra.", "sr.", "sra.", "ing.", "lic.", "prof.", "fig.", "p.", "pág.", "ej.", "vs.", "aprox."]
  if let last = end.last, !short.contains(end.lowercased()) {
    if ".?!…".contains(last) { return 0 }
    if ",;:".contains(last) { return 3 }
  }
  // Before the others: "y la resistencia", and not "y" at the end.
  return leans(word, on: next) ? 40 : joining[bare(next)] ?? 22
}

/// Where to cut what is said, so that each piece makes sense by itself and there is time to read it.
func phrases(_ words: [String], most: Int) -> [Range<Int>] {
  var best = [(cost: 0.0, from: 0)]
  for end in stride(from: 1, through: words.count, by: 1) {
    var here = (cost: Double.infinity, from: end - 1)
    let close = end == words.count ? 0 : cut(after: words[end - 1], before: words[end])
    var long = -1
    for from in stride(from: end - 1, through: 0, by: -1) {
      long += words[from].count + 1
      if long > most && from < end - 1 { break }
      // Too short to be read before it is gone.
      let cost = best[from].cost + 10 + close + Double(max(0, 22 - long))
      if cost < here.cost { here = (cost, from) }
    }
    best.append(here)
  }
  var cuts: [Range<Int>] = []
  var end = words.count
  while end > 0 {
    cuts.insert(best[end].from..<end, at: 0)
    end = best[end].from
  }
  return cuts
}

/// What is being said, in pieces that are read at a glance. `spoken` says when the voice really
/// stops between two moments: words do not wait through a silence.
func captions(
  _ lines: [Said], until end: Double, most: Int = 58, spoken: (Double, Double) -> Double = { $1 }
) -> [Caption] {
  var out: [Caption] = []
  for (i, line) in lines.enumerated() where line.at < end {
    let next = i + 1 < lines.count ? min(end, lines[i + 1].at) : end
    let stop = max(line.at + 0.1, min(next - 0.2, spoken(line.at, next)))
    // What nobody would write in one go is still shown whole.
    let words = line.text.split(whereSeparator: \.isWhitespace).map(String.init).flatMap { pieces($0, of: most) }
    let read = phrases(words, most: most).map { words[$0].joined(separator: " ") }
    let letters = Double(max(1, read.reduce(0) { $0 + $1.count }))
    var from = line.at
    for piece in read {
      let to = from + (stop - line.at) * Double(piece.count) / letters
      out.append(Caption(who: line.who, text: piece, from: from, to: to))
      from = to
    }
  }
  return out
}

/// A word of any length, in pieces of so many letters.
func pieces(_ word: String, of most: Int) -> [String] {
  guard word.count > most, most > 0 else { return [word] }
  let letters = Array(word)
  return stride(from: 0, to: letters.count, by: most).map { String(letters[$0..<min(letters.count, $0 + most)]) }
}

/// The scenes as they can be shown: in order, from the first moment, none after the end, and each
/// with something to show. What has nothing but its title is a title.
func staged(_ scenes: [Scene], seconds: Double) -> [Scene] {
  var inOrder = scenes.enumerated().sorted { ($0.element.at, $0.offset) < ($1.element.at, $1.offset) }.map(\.element)
  if !inOrder.isEmpty { inOrder[0].at = 0 }
  return inOrder.enumerated().filter { $0.offset == 0 || $0.element.at < seconds }.map { _, scene in
    var scene = scene
    // More than these do not fit in any way that is read.
    (scene.items, scene.others) = (Array(scene.items.prefix(8)), Array(scene.others.prefix(8)))
    let nothing: Bool
    switch scene.kind {
    case .title, .idea, .image: nothing = false
    case .list, .steps, .time: nothing = scene.items.isEmpty
    case .bars: nothing = scene.items.isEmpty || scene.values.isEmpty
    case .compare: nothing = scene.items.isEmpty && scene.others.isEmpty && scene.otherTitle.isEmpty
    }
    return nothing ? Scene(kind: .idea, at: scene.at, title: scene.title) : scene
  }
}

/// The last moment between two that something is heard, and a bit more for its echo.
func lastHeard(_ levels: [Double], from: Double, to: Double, rate: Double) -> Double {
  let (first, last) = (max(0, Int(from * rate)), min(levels.count, Int(to * rate)))
  guard first < last, let at = levels[first..<last].lastIndex(where: { $0 > 0.06 }) else { return to }
  return Double(at) / rate + 0.15
}

/// When each thing in a scene comes in: one after the other while it is being told, and
/// all of them there well before it ends.
func entrances(_ count: Int, from: Double, to end: Double) -> [Double] {
  let step = min(3.2, max(0.12, (end - from - 1.6) / Double(max(1, count))))
  return (0..<count).map { from + 0.4 + Double($0) * step }
}

/// 0 before, 1 after, and quick at first.
func eased(_ now: Double, from: Double, lasting: Double) -> Double {
  let x = min(1, max(0, (now - from) / lasting))
  return 1 - pow(1 - x, 4)
}

/// "1.250,5", as it is written here; what is tiny or enormous, "1,7 × 10⁻⁸".
func written(_ value: Double) -> String {
  let format = NumberFormatter()
  format.locale = Locale(identifier: "es_AR")
  format.numberStyle = .decimal
  let size = abs(value)
  if value != 0, size < 0.001 || size >= 1e12 {
    var power = floor(log10(size))
    if (size / pow(10, power) * 100).rounded() >= 1000 { power += 1 }
    format.maximumFractionDigits = 2
    let much = format.string(from: value / pow(10, power) as NSNumber) ?? ""
    let small = "\(Int(power))".map { $0 == "-" ? "⁻" : String(Array("⁰¹²³⁴⁵⁶⁷⁸⁹")[$0.wholeNumberValue ?? 0]) }.joined()
    return "\(much) × 10\(small)"
  }
  if size < 1 { format.maximumSignificantDigits = 3 } else { format.maximumFractionDigits = 2 }
  return format.string(from: value as NSNumber) ?? "\(value)"
}

/// On its way to `value`, with as many decimals as it will have.
func counting(_ value: Double, so share: Double) -> String {
  let whole = written(value)
  guard share < 1, !whole.contains("×") else { return whole }
  let format = NumberFormatter()
  format.locale = Locale(identifier: "es_AR")
  format.numberStyle = .decimal
  let decimals = whole.split(separator: ",").dropFirst().first?.count ?? 0
  (format.minimumFractionDigits, format.maximumFractionDigits) = (decimals, decimals)
  return format.string(from: value * share as NSNumber) ?? whole
}

/// Leaves slowly and arrives slowly: how a camera moves.
func turning(_ t: Double, from: Double, lasting: Double) -> Double {
  let x = min(1, max(0, (t - from) / lasting))
  return x < 0.5 ? 8 * x * x * x * x : 1 - pow(-2 * x + 2, 4) / 2
}
