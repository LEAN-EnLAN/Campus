// A film out of a recording: every scene drawn while it is being told, on this Mac.
import AVFoundation
import AppKit
import CoreImage.CIFilterBuiltins
import Vision

private let W = 1920.0
private let H = 1080.0
/// Everything starts here: the big words, the glass, what is being said.
private let LEFT = 96.0
private let WIDE = W - LEFT * 2
/// What is being said goes below this, and what is shown above.
private let FLOOR = 900.0
private let TOP = 84.0
private let FPS = 60
private let INK = 0x0E0F12
/// Smaller than this nobody reads it on a phone.
private let SMALLEST = 24.0

// --- Words -------------------------------------------------------------------------------

private struct Type {
  var size: Double
  /// Size and air say what matters; weight does not.
  var weight: NSFont.Weight = .regular
  var color: CGColor
  var digits = false

  func words(_ text: String) -> NSAttributedString {
    let font =
      digits
      ? NSFont.monospacedDigitSystemFont(ofSize: size, weight: weight)
      : NSFont.systemFont(ofSize: size, weight: weight)
    let color = NSColor(cgColor: color) ?? .black
    // The bigger, the tighter, and with no jump on the way: letters breathe, and never touch.
    let tight = min(0.036, max(0.006, 0.006 + (size - 40) / 160 * 0.03))
    return NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: color, .kern: -size * tight])
  }
  func width(_ text: String) -> Double {
    CTLineGetTypographicBounds(CTLineCreateWithAttributedString(words(text)), nil, nil, nil)
  }
  /// From one line to the next: giant type goes tight, but a "p" never touches the "l" below it.
  func leading(_ lines: [String]) -> Double {
    guard size > 150, lines.count > 1 else { return size * (size > 90 ? 1.06 : 1.2) }
    /// Where every letter of a line is, and how far it goes up and down.
    let letters = lines.map { line in
      line.indices.filter { line[$0] != " " }.map { i in
        let letter = line[i]
        let plain = String(letter).folding(options: .diacriticInsensitive, locale: nil)
        let up = letter.isUppercase && plain != String(letter) ? 0.95 : letter.isUppercase || letter.isNumber || "bdfhijkltáéíóúñü¿?¡!".contains(letter) ? 0.75 : 0.54
        return (from: width(String(line[..<i])), to: width(String(line[...i])), up: up, down: "gjpqy,;Q¿¡".contains(letter) ? 0.21 : 0.0)
      }
    }
    var most = 0.96
    for (above, below) in zip(letters, letters.dropFirst()) {
      for a in above { for b in below where a.from < b.to && b.from < a.to { most = max(most, a.down + b.up + 0.07) } }
    }
    return size * most
  }

  /// The air around a line of it, so nothing is cut.
  var air: Double { (size * 0.3).rounded(.up) }
  /// One line of it, as a picture, drawn when it is first needed.
  func picture(_ text: String) -> Picture {
    let (type, air) = (self, air)
    let area = CGSize(width: (width(text) + air * 2).rounded(.up), height: (size * 1.3 + air * 2).rounded(.up))
    return Picture(area) {
      canvas(area.width, area.height) { ctx in
        ctx.translateBy(x: air, y: air + type.size.rounded(.up))
        ctx.scaleBy(x: 1, y: -1)
        ctx.textPosition = .zero
        CTLineDraw(CTLineCreateWithAttributedString(type.words(text)), ctx)
      }
    }
  }
}

/// Something in a scene: how it looks, where it rests, and when it gets there.
private struct Piece {
  enum Move { case rise, grow, plain }
  enum Look {
    case picture(Picture)
    /// A line, or a point.
    case shape(round: Double, Int, Double)
  }
  let look: Look
  var rect: CGRect
  var at: Double
  var move = Move.rise
  /// Steps that were done already step back.
  var dims: Double?
  /// On the wall of the studio: the thing in front of it covers it.
  var behind = false
}

private struct Block {
  var pieces: [Piece] = []
  var height = 0.0
  var width = 0.0

  func moved(_ y: Double) -> [Piece] {
    pieces.map {
      var piece = $0
      piece.rect = piece.rect.offsetBy(dx: 0, dy: y)
      return piece
    }
  }
}

/// A text in its lines, at a size.
private struct Setting {
  let type: Type
  var lines: [String]
  let leading: Double
  var height: Double { Double(lines.count) * leading }
  let fits: Bool
  /// A line ends in a word that leans on the next one.
  let hangs: Bool

  init(_ text: String, _ type: Type, width: Double) {
    self.type = type
    // A word that is wider than everything has to be cut somewhere.
    let words = text.split(whereSeparator: \.isWhitespace).map(String.init).flatMap { pieces($0, of: 40) }.flatMap { word in
      type.size > SMALLEST || type.width(word) <= width
        ? [word] : pieces(word, of: max(1, Int(Double(word.count) * width / type.width(word) * 0.9)))
    }
    let widths = words.map(type.width)
    let hang = zip(words, words.dropFirst()).map(leans)
    let rows = wrap(widths, space: type.width(" "), into: width, leaning: hang)
    lines = rows.map { words[$0].joined(separator: " ") }
    hangs = rows.dropLast().contains { hang[$0.upperBound - 1] }
    leading = type.leading(lines)
    fits = (widths.max() ?? 0) <= width
  }
}

/// The biggest size at which all of these fit, the same for all: what goes together is as big.
/// With `whole`, down to that size before breaking any into two lines.
private func setting(
  _ texts: [String], _ type: Type, width: Double, whole: Double? = nil, _ fits: ([Setting]) -> Bool
) -> [Setting] {
  var type = type
  let biggest = type.size
  if let whole {
    while type.size >= whole {
      let all = texts.map { Setting($0, type, width: width) }
      if all.allSatisfy({ $0.lines.count <= 1 && $0.fits }), fits(all) { return all }
      type.size *= 0.96
    }
    type.size = biggest
  }
  var first: [Setting]?
  while true {
    let all = texts.map { Setting($0, type, width: width) }
    if type.size <= SMALLEST || all.allSatisfy(\.fits) && fits(all) {
      // A bit smaller is better than "menos" by itself, away from what there is less of.
      if !all.contains(where: \.hangs) { return all }
      if first == nil { first = all }
    }
    if let first, type.size <= max(SMALLEST, first[0].type.size * 0.76) { return first }
    type.size = max(SMALLEST, type.size * 0.96)
  }
}

/// It on its place, a piece per word or per line of it. What does not fit even so ends in "…".
private func set(
  _ setting: Setting, x: Double, y: Double, width: Double, height: Double = .infinity, at: Double,
  wordByWord: Bool = false, dims: Double? = nil
) -> Block {
  let type = setting.type
  var lines = setting.lines
  let room = max(1, height.isFinite ? Int(height / setting.leading + 0.05) : lines.count)
  if lines.count > room {
    lines = Array(lines[..<room])
    var last = lines[room - 1]
    while type.width(last + "…") > width, !last.isEmpty { last.removeLast() }
    lines[room - 1] = last.trimmingCharacters(in: .whitespaces.union(.punctuationCharacters)) + "…"
  }
  let (space, air) = (type.width(" "), type.air)
  var block = Block()
  var count = 0
  for (row, line) in lines.enumerated() {
    var from = x
    let top = y + Double(row) * setting.leading
    for part in wordByWord ? line.split(separator: " ").map(String.init) : [line] {
      let picture = type.picture(part)
      block.pieces.append(
        Piece(
          look: .picture(picture), rect: CGRect(origin: CGPoint(x: from - air, y: top - air), size: picture.size),
          at: at + Double(count) * 0.045, dims: dims))
      from += type.width(part) + space
      block.width = max(block.width, from - space - x)
      count += 1
    }
  }
  block.height = Double(lines.count) * setting.leading
  return block
}

/// One text by itself, as big as it can be.
private func set(
  _ text: String, _ type: Type, x: Double, y: Double, width: Double, height: Double = .infinity,
  at: Double, wordByWord: Bool = false
) -> Block {
  let one = setting([text], type, width: width) { $0[0].height <= height }[0]
  return set(one, x: x, y: y, width: width, height: height, at: at, wordByWord: wordByWord)
}

private func gradient(_ ctx: CGContext, _ colors: [CGColor], _ stops: [CGFloat], to end: CGPoint) {
  guard let g = CGGradient(colorsSpace: SRGB, colors: colors as CFArray, locations: stops) else { return }
  ctx.drawLinearGradient(
    g, start: .zero, end: end, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
}

// --- The studio --------------------------------------------------------------------------

/// Where the camera looks from: how close, and how far to a side.
private struct Camera {
  var zoom = 1.0
  var x = 0.0
  var y = 0.0
  /// Out of focus, for when there is something to read in front.
  var soft = 0.0

  static func between(_ a: Camera, _ b: Camera, _ k: Double) -> Camera {
    let mix = { (p: Double, q: Double) in p + (q - p) * k }
    return Camera(zoom: mix(a.zoom, b.zoom), x: mix(a.x, b.x), y: mix(a.y, b.y), soft: mix(a.soft, b.soft))
  }
}

/// A photograph the film happens in: the thing in front apart from what is behind it.
private final class Studio {
  let photo: Picture
  let blurred: Picture
  /// Only the thing, with nothing around it, and where it is.
  let front: (sharp: Picture, blurred: Picture)?
  let box: CGRect
  /// How much of every bit of the photograph it takes, small.
  private let taken: (w: Int, h: Int, part: [Double])
  /// It fills the screen as it is.
  private let fill: CGRect
  /// Bright where the words go: they are written in ink.
  let bright: Bool
  /// On the orange of Campus, so that a scene can happen in front of it.
  let own: Bool

  init(_ photo: CGImage) {
    self.photo = Picture(photo)
    let (w, h) = (Double(photo.width), Double(photo.height))
    let scale = max(W / w, H / h)
    fill = CGRect(x: (W - w * scale) / 2, y: (H - h * scale) / 2, width: w * scale, height: h * scale)
    let color = around(photo)
    bright = 0.0722 * color.b + 0.7152 * color.g + 0.2126 * color.r > 0.16
    own = color.r > 0.6 && color.g < 0.3 && color.b < 0.12

    // As a lens leaves what is a bit behind: a hair of blur, and no glow around it.
    let context = CIContext()
    let blur = { (image: CGImage) -> Picture? in
      let (whole, soft) = (CIImage(cgImage: image), CIFilter.gaussianBlur())
      soft.inputImage = whole.clampedToExtent()
      soft.radius = Float(w / 1200)
      return soft.outputImage.flatMap { context.createCGImage($0, from: whole.extent) }.map(Picture.init)
    }
    blurred = blur(photo) ?? self.photo

    let cut = own ? cutout(photo, context) : nil
    front = cut.map { ($0.image, blur($0.image)) }.map { (Picture($0), $1 ?? Picture($0)) }
    let (tw, th) = (192, max(1, Int(192 * h / w)))
    var part = [Double](repeating: 0, count: tw * th)
    let small = cut.flatMap { cut in canvas(Double(tw), Double(th)) { $0.put(cut.image, in: CGRect(x: 0, y: 0, width: tw, height: th)) } }
    if let small, let data = small.dataProvider?.data as Data? {
      for y in 0..<th { for x in 0..<tw { part[y * tw + x] = Double(data[y * small.bytesPerRow + x * 4 + 3]) / 255 } }
    }
    taken = (tw, th, part)
    // Without knowing where it is, half of the wall is for sure empty.
    box = (cut?.box ?? CGRect(x: w * 0.54, y: 0, width: w * 0.46, height: h))
      .applying(CGAffineTransform(a: scale, b: 0, c: 0, d: scale, tx: fill.minX, ty: fill.minY))
  }

  func rect(_ camera: Camera) -> CGRect {
    let (w, h) = (fill.width * camera.zoom, fill.height * camera.zoom)
    // Never past its edge.
    let (sideX, sideY) = ((w - W) / 2, (h - H) / 2)
    return CGRect(
      x: W / 2 - w / 2 + min(sideX, max(-sideX, camera.x)), y: H / 2 - h / 2 + min(sideY, max(-sideY, camera.y)),
      width: w, height: h)
  }
  /// Where the thing is, seen from there.
  func seen(_ camera: Camera) -> CGRect {
    let r = rect(camera)
    let k = r.width / fill.width
    return CGRect(
      x: r.minX + (box.minX - fill.minX) * k, y: r.minY + (box.minY - fill.minY) * k, width: box.width * k,
      height: box.height * k)
  }
  /// How much of a place on the screen the thing hides, from 0 to 1.
  func hides(_ place: CGRect, _ camera: Camera) -> Double {
    let r = rect(camera)
    let at = { (v: Double, from: Double, size: Double, n: Int) in min(n - 1, max(0, Int((v - from) / size * Double(n)))) }
    let (left, right) = (at(place.minX, r.minX, r.width, taken.w), at(place.maxX, r.minX, r.width, taken.w))
    let (top, bottom) = (at(place.minY, r.minY, r.height, taken.h), at(place.maxY, r.minY, r.height, taken.h))
    var sum = 0.0
    for y in top...max(top, bottom) { for x in left...max(left, right) { sum += taken.part[y * taken.w + x] } }
    return sum / Double((max(top, bottom) - top + 1) * (max(left, right) - left + 1))
  }
  /// The camera that leaves the thing around a point of the screen.
  func aim(_ zoom: Double, x: Double, y: Double, soft: Double = 0) -> Camera {
    let still = seen(Camera(zoom: zoom))
    return Camera(zoom: zoom, x: x * W - still.midX, y: y * H - still.midY, soft: soft)
  }
}

/// The colour of a picture down on the left, as light: from 0 to 1.
private func around(_ image: CGImage) -> (r: Double, g: Double, b: Double) {
  let small = canvas(32, 18) { $0.put(image, in: CGRect(x: 0, y: 0, width: 32, height: 18)) }
  guard let small, let data = small.dataProvider?.data as Data? else { return (0, 0, 0) }
  var sum = [0.0, 0.0, 0.0]
  for y in 6..<18 {
    for x in 0..<13 {
      for c in 0..<3 { sum[c] += pow(Double(data[y * small.bytesPerRow + x * 4 + c]) / 255, 2.2) / (12 * 13) }
    }
  }
  return (sum[2], sum[1], sum[0])
}

/// The thing without its background, worked out on this Mac. Before macOS 14 there is no telling.
private func cutout(_ photo: CGImage, _ context: CIContext) -> (image: CGImage, box: CGRect)? {
  guard #available(macOS 14.0, *) else { return nil }
  let handler = VNImageRequestHandler(cgImage: photo)
  let request = VNGenerateForegroundInstanceMaskRequest()
  guard (try? handler.perform([request])) != nil, let found = request.results?.first,
    let mask = try? found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler)
  else { return nil }
  let image = CIImage(cgImage: photo)
  let blend = CIFilter.blendWithMask()
  blend.inputImage = image
  blend.maskImage = CIImage(cvPixelBuffer: mask)
  blend.backgroundImage = CIImage.empty()
  guard let cut = blend.outputImage.flatMap({ context.createCGImage($0, from: image.extent) }) else { return nil }

  CVPixelBufferLockBaseAddress(mask, .readOnly)
  defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
  guard let base = CVPixelBufferGetBaseAddress(mask) else { return nil }
  let (w, h, row) = (CVPixelBufferGetWidth(mask), CVPixelBufferGetHeight(mask), CVPixelBufferGetBytesPerRow(mask))
  var (left, top, right, bottom) = (w, h, 0, 0)
  for y in stride(from: 0, to: h, by: 2) {
    let line = (base + y * row).assumingMemoryBound(to: Float32.self)
    for x in stride(from: 0, to: w, by: 2) where line[x] > 0.5 {
      (left, right, top, bottom) = (min(left, x), max(right, x), min(top, y), max(bottom, y))
    }
  }
  guard right > left, bottom > top else { return nil }
  let k = Double(photo.width) / Double(w)
  return (cut, CGRect(x: Double(left) * k, y: Double(top) * k, width: Double(right - left) * k, height: Double(bottom - top) * k))
}

/// The wall alone, for when there is no photograph at all.
private func wall() -> CGImage {
  canvas(W, H) { gradient($0, [rgb(0xFF6A2B), rgb(0xF9490F)], [0, 1], to: CGPoint(x: W * 0.6, y: H)) }!
}

// --- Scenes ------------------------------------------------------------------------------

private struct Pane {
  let rect: CGRect
  let radius: Double
  let at: Double
  let smoked: Double
}

private struct Bar {
  let rect: CGRect
  /// Of the longest one.
  let share: Double
  let value: Double
  let at: Double
  let most: Bool
  let number: Type
}

private struct Shot {
  let from: Double
  let to: Double
  let studio: Studio
  var camera = Camera()
  var panes: [Pane] = []
  var pieces: [Piece] = []
  var bars: [Bar] = []
  var rail: (from: CGPoint, to: CGPoint, stops: [(Double, Double)])?

  /// What stands still does it on whole pixels: letters between two of them are a blur.
  /// `late` when the set changes: nothing is written over a wall that is going by.
  func settled(late: Double) -> Shot {
    var shot = self
    shot.panes = panes.map { Pane(rect: $0.rect, radius: $0.radius, at: $0.at + late, smoked: $0.smoked) }
    shot.bars = bars.map {
      Bar(rect: $0.rect, share: $0.share, value: $0.value, at: $0.at + late, most: $0.most, number: $0.number)
    }
    shot.rail?.stops = rail?.stops.map { ($0.0 + late, $0.1) } ?? []
    for i in pieces.indices {
      let rect = pieces[i].rect
      shot.pieces[i].rect.origin = CGPoint(x: rect.minX.rounded(), y: rect.minY.rounded())
      shot.pieces[i].at += late
      shot.pieces[i].dims = pieces[i].dims.map { $0 + late }
    }
    return shot
  }
}

private func open(_ path: String) -> CGImage? {
  guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil) else { return nil }
  let image = CGImageSourceCreateThumbnailAtIndex(
    source, 0,
    [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2304,
    ] as CFDictionary)
  // An icon, or a line: there is nothing to see in it.
  return image.flatMap { min($0.width, $0.height) < 64 ? nil : $0 }
}

/// Paper, and its shade on the wall.
private func card(_ rect: CGRect, at: Double) -> Piece {
  let air = 90.0
  let all = rect.insetBy(dx: -air, dy: -air)
  let picture = Picture(CGSize(width: all.width.rounded(.up), height: all.height.rounded(.up))) {
    canvas(all.width, all.height) { ctx in
      ctx.setShadow(offset: CGSize(width: 0, height: -22), blur: 60, color: rgb(0x2A0A00, 0.34))
      ctx.setFillColor(rgb(0xFFFFFF))
      let inside = CGRect(x: air, y: air, width: rect.width, height: rect.height)
      ctx.addPath(CGPath(roundedRect: inside, cornerWidth: 44, cornerHeight: 44, transform: nil))
      ctx.fillPath()
    }
  }
  return Piece(look: .picture(picture), rect: CGRect(origin: all.origin, size: picture.size), at: at)
}

private func logo(at: Double) -> Piece {
  let mark = Picture(CGSize(width: 72, height: 72)) {
    canvas(72, 72) { ctx in
      ctx.scaleBy(x: 1.125, y: 1.125)
      ctx.translateBy(x: 0.4, y: -2)
      ctx.setStrokeColor(rgb(INK))
      ctx.setLineWidth(9)
      let (cx, cy) = (30.0, 34.0)
      let angle = { (x: Double, y: Double) in atan2(y - cy, x - cx) }
      ctx.addArc(
        center: CGPoint(x: cx, y: cy), radius: 20, startAngle: angle(39.39, 16.34),
        endAngle: angle(48.54, 41.49), clockwise: true)
      ctx.strokePath()
      ctx.setFillColor(rgb(0xFFFFFF))
      ctx.fillEllipse(in: CGRect(x: 43.67, y: 19.48, width: 14, height: 14))
    }
  }
  return Piece(look: .picture(mark), rect: CGRect(x: LEFT - 6, y: 72, width: 72, height: 72), at: at, move: .plain)
}

/// Words as big as the wall, that go in behind the thing. The answer is where they end.
private func poster(_ text: String, _ shot: inout Shot, from top: Double, to bottom: Double, at: Double) -> Double {
  let (studio, camera) = (shot.studio, shot.camera)
  let thing = studio.seen(camera)
  let color = rgb(studio.bright ? INK : 0xFFFFFF)
  var pieces: [Piece] = []
  var low = bottom
  // It may cover a bit of the last letter of a line, and no more: the furthest in that still reads.
  for under in studio.front == nil ? [-40.0] : [420, 340, 270, 210, 150, 100, 50, 0, -60] {
    let width = min(WIDE, max(under < 0 ? 720 : 0, thing.minX + under - LEFT))
    guard width >= 480 else { continue }
    // What hangs from a "p" needs its room too.
    let words = set(
      text, Type(size: 300, color: color), x: LEFT - 8, y: 0, width: width, height: bottom - top - 60, at: at,
      wordByWord: true)
    let y = top + (bottom - top - 40 - words.height) / 2
    (pieces, low) = (words.moved(y), y + words.height)
    let covered = pieces.map { piece in
      // Without the air around it: from its small letters to its last one.
      let air = piece.rect.height * 0.3 / 1.9
      let word = piece.rect.insetBy(dx: air, dy: air * 1.5)
      let last = min(word.width, word.height * 0.62)
      return studio.hides(CGRect(x: word.maxX - last, y: word.minY, width: last, height: word.height), camera)
    }
    if (covered.max() ?? 0) <= 0.3 { break }
  }
  shot.pieces += pieces.map {
    var piece = $0
    piece.behind = true
    return piece
  }
  return low
}

extension Shot {
  /// The glass goes in first, and what it says a moment later.
  fileprivate mutating func pane(_ rect: CGRect, smoked: Bool = false, at: Double, radius: Double = 60) {
    panes.append(Pane(rect: rect, radius: radius, at: at, smoked: smoked ? 1 : 0))
  }
  fileprivate mutating func chip(_ text: String, x: Double, middle: Double, size: Double, right: Bool = false, at: Double) {
    guard !text.isEmpty else { return }
    let one = Setting(text, Type(size: size, weight: .medium, color: rgb(studio.bright ? INK : 0xFFFFFF)), width: 900)
    let words = set(one, x: 0, y: middle - size * 0.6, width: 900, height: one.leading, at: at + 0.05)
    let (tall, width) = (size * 2.3, words.width + size * 2)
    let rect = CGRect(x: right ? x - width : x, y: middle - tall / 2, width: width, height: tall)
    pane(rect, smoked: !studio.bright, at: at, radius: tall / 2)
    pieces += words.pieces.map {
      var piece = $0
      piece.rect.origin.x += rect.minX + size
      return piece
    }
  }
}

private let PAD = 64.0
/// The glass that leaves the thing in sight on the right.
private let ASIDE = 1210.0

private func arranged(_ scene: Scene, in studio: Studio, until end: Double) -> Shot {
  let t = scene.at
  var shot = Shot(from: t, to: end, studio: studio)
  let turns = entrances(scene.items.count, from: t + 0.3, to: end)
  /// The thing a bit further to the right, and partly behind the glass, which bends it.
  let beside = studio.aim(1.3, x: 0.8, y: 0.52, soft: 1)
  let inside = ASIDE - PAD * 2
  let ink = { (size: Double, alpha: Double) in Type(size: size, color: rgb(INK, alpha)) }
  let tallest = FLOOR - TOP
  let place = { (tall: Double) in (TOP + FLOOR - tall) / 2 }

  switch scene.kind {
  case .title:
    shot.camera = studio.aim(1.04, x: 0.76, y: 0.5)
    let under = scene.items.first ?? ""
    let low = poster(scene.title, &shot, from: 170, to: under.isEmpty ? FLOOR : FLOOR - 90, at: t + 0.15)
    shot.pieces.append(logo(at: t))
    shot.chip(under, x: LEFT, middle: low + 96, size: 38, at: t + 0.8)

  case .idea:
    shot.camera = studio.aim(1.42, x: 0.9, y: 0.56)
    _ = poster(scene.title, &shot, from: TOP, to: FLOOR, at: t + 0.15)

  case .list:
    shot.camera = beside
    let head = set(scene.title, ink(84, 1), x: LEFT + PAD, y: 0, width: inside, height: 190, at: t + 0.25)
    let above = PAD - 10 + head.height + (head.height > 0 ? 20 : 0)
    // Each one with as much air as its letters ask for, and less when there are many.
    let air = { (one: Setting) in one.type.size * (scene.items.count > 4 ? 0.9 : 1.3) }
    let items = setting(scene.items, ink(54, 1), width: inside) { all in
      all.reduce(0) { $0 + $1.height + air($1) } <= tallest - above - PAD + 30
    }
    let tall = above + items.reduce(0) { $0 + $1.height + air($1) } + PAD - 30
    let top = place(tall)
    shot.pane(CGRect(x: LEFT, y: top, width: ASIDE, height: tall), at: t + 0.1)
    shot.pieces = head.moved(top + PAD - 10)
    var y = top + above
    for (i, item) in items.enumerated() {
      if i > 0 || head.height > 0 {
        shot.pieces.append(
          Piece(
            look: .shape(round: 0, INK, 0.13), rect: CGRect(x: LEFT + PAD, y: y, width: inside, height: 2), at: turns[i],
            move: .plain))
      }
      shot.pieces += set(item, x: LEFT + PAD, y: y + air(item) / 2, width: inside, at: turns[i]).pieces
      y += item.height + air(item)
    }

  case .compare:
    shot.camera = studio.aim(1.2, x: 0.72, y: 0.5, soft: 1)
    let gap = 28.0
    let half = (WIDE - gap) / 2
    let wide = half - PAD * 2
    let sides = [scene.items, scene.others]
    let most = max(sides[0].count, sides[1].count)
    let heads = setting([scene.title, scene.otherTitle], ink(92, 1), width: wide) { $0.allSatisfy { $0.height <= (most > 4 ? 130 : 200) } }
    let head = heads.map(\.height).max() ?? 0
    let above = PAD - 10 + head + (head > 0 ? 40 : 0)
    let air = { (one: Setting) in one.type.size * 0.55 }
    let column = { (all: ArraySlice<Setting>) in all.reduce(0) { $0 + $1.height + air($1) } - (all.first.map(air) ?? 0) }
    // Both sides as big, whatever each one has to say.
    let all = setting(sides[0] + sides[1], ink(most <= 2 ? 62 : most == 3 ? 54 : 46, 1), width: wide) { all in
      max(column(all.prefix(sides[0].count)), column(all.dropFirst(sides[0].count))) <= tallest - above - PAD
    }
    let columns = [all.prefix(sides[0].count), all.dropFirst(sides[0].count)]
    let tall = min(tallest, max(420, above + max(column(columns[0]), column(columns[1])) + PAD))
    let top = place(tall)
    // One side is told, and then the other.
    let starts = [t, t + min(3, (end - t) * 0.3)]
    for side in 0...1 {
      let x = LEFT + Double(side) * (half + gap)
      shot.pane(CGRect(x: x, y: top, width: half, height: tall), at: starts[side] + 0.1)
      shot.pieces += set(heads[side], x: x + PAD, y: top + PAD - 10, width: wide, height: 200, at: starts[side] + 0.25).pieces
      var y = top + above
      let turns = entrances(columns[side].count, from: starts[side] + 0.3, to: (starts[side] + end) / 2)
      // Too much for the smallest letters: each one says how it starts.
      let most = column(columns[side]) > tallest - above - PAD + 1 ? all[0].leading * 2 : .infinity
      for (item, at) in zip(columns[side], turns) {
        let words = set(item, x: x + PAD, y: y, width: wide, height: most, at: at)
        shot.pieces += words.pieces
        y += words.height + air(item)
      }
    }

  case .steps:
    shot.camera = beside
    let head = set(scene.title, ink(46, 0.7), x: LEFT + PAD, y: 0, width: inside, height: 120, at: t + 0.25)
    let above = PAD + head.height + (head.height > 0 ? 24 : 0)
    let air = { (one: Setting) in one.type.size * 0.45 }
    // A formula is read in one go: it gets smaller before it breaks.
    let items = setting(scene.items, ink(118, 1), width: inside, whole: 54) { all in
      all.reduce(0) { $0 + $1.height + air($1) } <= tallest - above - PAD
    }
    let tall = above + items.reduce(0) { $0 + $1.height + air($1) } + PAD
    let top = place(tall)
    shot.pane(CGRect(x: LEFT, y: top, width: ASIDE, height: tall), at: t + 0.1)
    shot.pieces = head.moved(top + PAD)
    var y = top + above
    for (i, item) in items.enumerated() {
      let next = i + 1 < items.count ? turns[i + 1] : nil
      shot.pieces += set(item, x: LEFT + PAD, y: y + air(item) / 2, width: inside, at: turns[i], dims: next).pieces
      y += item.height + air(item)
    }

  case .bars:
    shot.camera = beside
    let bars = Array(zip(scene.items, scene.values))
    let head = set(scene.title, ink(76, 1), x: LEFT + PAD, y: 0, width: inside, height: 180, at: t + 0.25)
    let above = PAD - 10 + head.height + (head.height > 0 ? 34 : 0)
    let each = min(150, (tallest - above - PAD + 16) / Double(max(1, bars.count)))
    let tall = above + each * Double(bars.count) - 16 + PAD
    let top = place(tall)
    shot.pane(CGRect(x: LEFT, y: top, width: ASIDE, height: tall), at: t + 0.1)
    shot.pieces = head.moved(top + PAD - 10)
    let most = max(bars.map(\.1).max() ?? 1, .leastNormalMagnitude)
    // The longest bar leaves room for the longest number.
    var number = Type(size: min(52, each * 0.42), color: rgb(INK), digits: true)
    let long = { bars.map { number.width(written($0.1)) }.max() ?? 0 }
    while long() > inside * 0.45, number.size > SMALLEST { number.size *= 0.94 }
    let room = inside - max(206, long()) - 24
    let names = setting(scene.items, ink(38, 0.75), width: inside) { $0.allSatisfy { $0.lines.count <= 1 } }
    for (i, bar) in bars.enumerated() {
      let y = top + above + Double(i) * each
      let name = set(names[i], x: LEFT + PAD, y: y, width: inside, height: names[i].leading, at: turns[i])
      shot.pieces += name.pieces
      shot.bars.append(
        Bar(
          rect: CGRect(x: LEFT + PAD, y: y + name.height + 8, width: room, height: max(18, each - name.height - 40)),
          share: max(0, bar.1) / most, value: bar.1, at: turns[i] + 0.1, most: bar.1 == most, number: number))
    }

  case .time:
    shot.camera = studio.aim(1.2, x: 0.72, y: 0.5, soft: 1)
    let room = WIDE - PAD * 2
    let head = set(scene.title, ink(84, 1), x: LEFT + PAD, y: 0, width: room, height: 190, at: t + 0.25)
    let each = room / Double(max(1, scene.items.count))
    let parts = scene.items.map { item in
      let two = item.split(separator: ":", maxSplits: 1).map { $0.trimmingCharacters(in: .whitespaces) }
      return (when: two.first ?? "", what: two.count > 1 ? two[1] : "")
    }
    let dates = setting(parts.map(\.when), ink(88, 1), width: each - 40, whole: 40) { $0.allSatisfy { $0.height <= 150 } }
    let date = dates.map(\.height).max() ?? 0
    let y = PAD - 10 + head.height + (head.height > 0 ? 46 : 0) + date + 44
    let below = tallest - PAD - y - 46
    let facts = setting(parts.map(\.what), ink(42, 0.85), width: each - 44) { $0.allSatisfy { $0.height <= below } }
    let low = min(below, facts.map(\.height).max() ?? 0)
    let tall = y + 46 + low + PAD
    let top = place(tall)
    shot.pane(CGRect(x: LEFT, y: top, width: WIDE, height: tall), at: t + 0.1)
    shot.pieces = head.moved(top + PAD - 10)
    var stops: [(Double, Double)] = []
    for i in parts.indices {
      let x = LEFT + PAD + Double(i) * each
      shot.pieces += set(dates[i], x: x, y: top + y - 44 - dates[i].height, width: each - 40, height: 150, at: turns[i]).pieces
      shot.pieces += set(facts[i], x: x, y: top + y + 46, width: each - 44, height: below, at: turns[i] + 0.12).pieces
      shot.pieces.append(
        Piece(
          look: .shape(round: 15, i == parts.count - 1 ? 0xFFFFFF : INK, 1),
          rect: CGRect(x: x, y: top + y - 15, width: 30, height: 30), at: turns[i], move: .grow))
      stops.append((turns[i], x + 15))
    }
    shot.rail = (CGPoint(x: LEFT + PAD + 15, y: top + y), CGPoint(x: LEFT + WIDE - PAD, y: top + y), stops)

  case .image:
    if studio.own {
      shot.camera = studio.aim(1.0, x: 0.75, y: 0.5)
      // After the thing before has gone by.
      _ = poster(scene.title, &shot, from: TOP, to: FLOOR, at: t + 0.42)
      shot.chip(scene.credit, x: W - LEFT, middle: 984, size: 22, right: true, at: t + 0.6)
    } else {
      // Somebody else's photograph: it is not known what it has where.
      shot.camera = Camera(zoom: 1.03)
      let color = rgb(studio.bright ? INK : 0xFFFFFF)
      let words = set(scene.title, Type(size: 104, color: color), x: LEFT + 56, y: 0, width: 1000, height: 330, at: t + 0.35)
      if words.height > 0 {
        let rect = CGRect(x: LEFT, y: FLOOR - 88 - words.height, width: words.width + 112, height: words.height + 88)
        shot.pane(rect, smoked: !studio.bright, at: t + 0.25)
        shot.pieces = words.moved(rect.minY + 40)
      }
      shot.chip(scene.credit, x: LEFT, middle: 84, size: 22, at: t + 0.6)
    }
  }
  return shot
}

/// A diagram, or a photograph that is not as wide as the screen: whole, on a card.
private func arranged(_ scene: Scene, showing photo: CGImage, in studio: Studio, until end: Double) -> Shot {
  let t = scene.at
  var shot = Shot(from: t, to: end, studio: studio)
  shot.camera = studio.aim(1.3, x: 0.87, y: 0.5, soft: 1)
  let (w, h) = (Double(photo.width), Double(photo.height))
  // Only a diagram needs paper around it.
  let edge = scene.photo ? 0.0 : 32.0
  let room = CGRect(x: 860, y: TOP, width: W - 860 - LEFT, height: FLOOR - TOP - 30)
  // Twice as big as it is, and no more: a small one is a small one.
  let scale = min((room.width - edge * 2) / w, (room.height - edge * 2) / h, 2)
  let size = CGSize(width: (w * scale).rounded(), height: (h * scale).rounded())
  let rect = CGRect(
    x: room.maxX - edge - size.width, y: (room.midY - size.height / 2).rounded(), width: size.width, height: size.height)
  shot.pieces.append(card(rect.insetBy(dx: 1 - edge, dy: 1 - edge), at: t))
  let round = min(44, size.width / 2, size.height / 2) - min(edge, 32)
  let print = Picture(size) {
    canvas(size.width, size.height) { ctx in
      let all = CGRect(origin: .zero, size: size)
      ctx.addPath(CGPath(roundedRect: all, cornerWidth: max(0, round), cornerHeight: max(0, round), transform: nil))
      ctx.clip()
      ctx.put(photo, in: all)
    }
  }
  shot.pieces.append(Piece(look: .picture(print), rect: rect, at: t))
  let free = rect.minX - edge - LEFT - 70
  let words = set(
    scene.title, Type(size: 220, color: rgb(INK)), x: LEFT - 6, y: 0, width: min(free, 1100), height: 700,
    at: t + 0.2, wordByWord: true)
  shot.pieces += words.moved((TOP + FLOOR - words.height) / 2)
  if !scene.credit.isEmpty {
    let one = Setting(scene.credit, Type(size: 22, weight: .medium, color: rgb(INK)), width: 900)
    var words = set(one, x: 0, y: rect.maxY + edge + 14, width: 900, height: one.leading, at: t + 0.5)
    // Under the picture, and ending where it ends.
    for i in words.pieces.indices { words.pieces[i].rect.origin.x += rect.maxX + edge - words.width }
    shot.pieces += words.pieces
  }
  return shot
}

/// Something that is being made, for whoever comes to get it.
private final class Later<Value>: @unchecked Sendable {
  private var value: Value?
  private let work = DispatchGroup()

  init(on queue: DispatchQueue, _ make: @escaping () -> Value) {
    queue.async(group: work) { autoreleasepool { self.value = make() } }
  }
  func get() -> Value {
    work.wait()
    return value!
  }
}

/// Every scene in its studio: its own picture, or the last one that was on Campus's orange. Each is
/// made while the one before is on the screen, and let go of after it: a long film takes no more
/// memory than a short one.
private final class Stage {
  let scenes: [Scene]
  private let ends: [Double]
  private let queue = DispatchQueue(label: "stage", qos: .userInitiated)
  private var ready: [Int: Later<Shot>] = [:]
  private var asked = 0
  // Only from the queue.
  private let path: String?
  private lazy var home = Studio(path.flatMap(open) ?? wall())
  // What is on a card is the thing to look at: nothing else is behind it.
  private lazy var empty = Studio(wall())
  private lazy var here = home
  private var before: Studio?

  init(_ script: FilmScript, seconds: Double) {
    scenes = staged(script.scenes, seconds: seconds)
    (ends, path) = (scenes.dropFirst().map(\.at) + [seconds], script.studio)
  }

  func shot(_ i: Int) -> Shot {
    while asked < min(scenes.count, i + 2) {
      let (scene, end) = (scenes[asked], ends[asked])
      ready[asked] = Later(on: queue) { self.made(scene, until: end) }
      asked += 1
    }
    return ready[i]!.get()
  }
  /// What was on before a scene is not asked for again.
  func forget(before i: Int) {
    if ready.contains(where: { $0.key < i }) { ready = ready.filter { $0.key >= i } }
  }

  private func made(_ scene: Scene, until end: Double) -> Shot {
    let shot = make(scene, until: end)
    let moves = before.map { $0 !== shot.studio } ?? false
    before = shot.studio
    // A title that goes behind its own thing already waits for it.
    let waits = scene.kind == .image && shot.studio.own && shot.studio !== empty
    return shot.settled(late: moves && !waits && end - scene.at > 2.5 ? 0.3 : 0)
  }

  private func make(_ scene: Scene, until end: Double) -> Shot {
    guard scene.kind == .image else {
      return arranged(scene, in: scene.kind == .title ? home : here, until: end)
    }
    guard let photo = scene.image.flatMap(open) else {
      // Nothing to show is not a black hole in the middle of it.
      return arranged(Scene(kind: .idea, at: scene.at, title: scene.title), in: here, until: end)
    }
    let (w, h) = (Double(photo.width), Double(photo.height))
    // A diagram loses its edges if it fills the screen, and a small photo its shape.
    guard scene.photo, w / h > 1.25, max(W / w, H / h) <= 1.65 else {
      return arranged(scene, showing: photo, in: empty, until: end)
    }
    let studio = Studio(photo)
    if studio.own { here = studio }
    return arranged(scene, in: studio, until: end)
  }
}

// --- The film ----------------------------------------------------------------------------

private final class Film {
  let seconds: Double
  private let stage: Stage
  private let words: [Caption]
  private let levels: [Double]
  /// What is being said and what was said before it, in ink and in white.
  private var said: [Int: (type: Type, width: Double, ink: Picture, white: Picture)] = [:]
  private var numbers: [String: Picture] = [:]
  private var layers: [Layer] = []

  init(_ script: FilmScript, seconds: Double, levels: [Double]) {
    (self.seconds, self.levels) = (seconds, levels)
    stage = Stage(script, seconds: seconds)
    words = captions(script.lines, until: seconds) { from, to in lastHeard(levels, from: from, to: to, rate: Double(FPS)) }
  }

  private func add(_ picture: Picture, _ rect: CGRect, alpha: Double = 1, fade: Fade? = nil) {
    if alpha > 0.002 { layers.append(.picture(picture, rect, alpha: alpha, fade: fade)) }
  }
  private func add(_ color: Int, _ alpha: Double, _ rect: CGRect, round: Double) {
    if alpha > 0.002 { layers.append(.shape(rect, round: min(round, rect.width / 2, rect.height / 2), rgb(color, alpha))) }
  }

  /// Where the camera of a scene is by now: always getting a little closer.
  private func camera(_ shot: Shot, _ t: Double) -> Camera {
    var now = shot.camera
    now.zoom *= 1 + 0.05 * max(0, t - shot.from) / max(6, shot.to - shot.from)
    return now
  }
  /// How far the camera is on its way to a scene. In a short one it hurries: it has to be there
  /// before leaving for the next.
  private func arriving(_ i: Int, _ t: Double, lasting: Double) -> Double {
    let shot = stage.shot(i)
    return i == 0 ? 1 : turning(t, from: shot.from - 0.24, lasting: min(lasting, max(0.1, shot.to - shot.from)))
  }

  private func studio(_ studio: Studio, _ camera: Camera, x: Double = 0, fade: Fade? = nil) {
    let rect = studio.rect(camera).offsetBy(dx: x, dy: 0)
    if camera.soft < 1 { add(studio.photo, rect, fade: fade) }
    add(studio.blurred, rect, alpha: camera.soft, fade: fade)
  }
  private func front(_ studio: Studio, _ camera: Camera, x: Double = 0) {
    guard let front = studio.front else { return }
    // While it goes out of focus it still covers what is on the wall.
    let (rect, there) = (studio.rect(camera).offsetBy(dx: x, dy: 0), min(1, (1 - camera.soft) * 4))
    add(front.sharp, rect, alpha: there)
    add(front.blurred, rect, alpha: camera.soft * there)
  }

  /// The place, with the camera on its way from the last scene; `wall` goes on it, behind the thing.
  private func ground(_ i: Int, _ t: Double, wall: () -> Void) {
    let shot = stage.shot(i)
    let here = camera(shot, t)
    let before = i > 0 && t < shot.from + 0.9 ? stage.shot(i - 1) : nil
    guard let before, before.studio !== shot.studio else {
      let now = before.map { Camera.between(camera($0, t), here, arriving(i, t, lasting: 1.1)) } ?? here
      studio(shot.studio, now)
      wall()
      return front(shot.studio, now)
    }
    // Another set, next to this one: the camera goes along the wall.
    let share = arriving(i, t, lasting: 0.95)
    let way = share * W
    // One wall becomes the other little by little: no edge goes by.
    let both = 640 * 4 * share * (1 - share)
    // The one that leaves never goes to the right: there is nothing at its left.
    let off = min(0, both - way)
    studio(before.studio, camera(before, t), x: off)
    studio(shot.studio, here, x: W - way, fade: Fade(from: W - way, to: W - way + max(1, both)))
    // What was in front leaves whole.
    front(before.studio, camera(before, t), x: off)
    wall()
    front(shot.studio, here, x: W - way)
  }

  /// It leaves a moment before the next one comes in.
  private func leaving(_ shot: Shot, _ t: Double) -> Double {
    shot.to >= seconds ? 0 : min(1, max(0, (t - shot.to + 0.3) / 0.28))
  }

  private func put(_ piece: Piece, _ t: Double, _ gone: Double) {
    let come = eased(t, from: piece.at, lasting: piece.behind ? 0.9 : 0.7)
    let back = piece.dims.map { 1 - 0.42 * eased(t, from: $0, lasting: 0.5) } ?? 1
    var rect = piece.rect.offsetBy(dx: 0, dy: -26 * gone * gone)
    switch piece.move {
    case .rise: rect = rect.offsetBy(dx: 0, dy: (piece.behind ? 130 : 44) * (1 - come))
    case .grow: rect = rect.insetBy(dx: rect.width * (1 - come) / 2, dy: rect.height * (1 - come) / 2)
    case .plain: break
    }
    let alpha = min(1, come * 1.3) * back * (1 - gone)
    switch piece.look {
    case .picture(let picture): add(picture, rect, alpha: alpha)
    case .shape(let round, let color, let part): add(color, part * alpha, rect, round: round)
    }
  }

  private func scene(_ shot: Shot, _ t: Double) {
    let gone = leaving(shot, t)
    for pane in shot.panes {
      // With its words: it rises and leaves as they do.
      let come = eased(t, from: pane.at, lasting: 0.8)
      let (down, seen) = (90 * (1 - come) - 26 * gone * gone, min(1, come * 1.3) * (1 - gone))
      guard seen > 0.002 else { continue }
      // A drop that opens up, goes a bit too far and comes back.
      let since = max(0, t - pane.at)
      let open = 1 - 0.16 * exp(-5 * since) * cos(8 * since)
      let rect = pane.rect.offsetBy(dx: 0, dy: down)
        .insetBy(dx: min(150, pane.rect.width / 2) * (1 - open), dy: pane.rect.height / 2 * (1 - open))
      let glass = Glass(rect: rect, radius: pane.radius, smoked: pane.smoked, time: t, fresh: exp(-2.6 * since))
      layers.append(.glass(glass, alpha: seen))
    }

    let (there, up) = (1 - gone, -26 * gone * gone)
    if let rail = shot.rail {
      // The line gets to each date when its turn comes.
      var x = rail.from.x
      for (i, stop) in rail.stops.enumerated() where t >= stop.0 {
        let next = i + 1 < rail.stops.count ? rail.stops[i + 1].1 : rail.to.x
        x = max(x, stop.1 + (next - stop.1) * eased(t, from: stop.0 + 0.1, lasting: 1.1))
      }
      if x > rail.from.x {
        add(INK, 0.16 * there, CGRect(x: rail.from.x - 3, y: rail.from.y - 3 + up, width: x - rail.from.x + 6, height: 6), round: 3)
      }
    }
    for piece in shot.pieces where !piece.behind { put(piece, t, gone) }
    for bar in shot.bars {
      let come = eased(t, from: bar.at, lasting: 1.2)
      guard come > 0 else { continue }
      let width = max(6, bar.rect.width * bar.share * come)
      let rect = CGRect(x: bar.rect.minX, y: bar.rect.minY + up, width: width, height: bar.rect.height)
      add(INK, (bar.most ? 1 : 0.42) * there * min(1, come * 3), rect, round: 18)
      let number = number(counting(bar.value, so: come > 0.995 ? 1 : come), bar.number)
      let (size, air) = (bar.number.size, bar.number.air)
      let y = (rect.midY - up - size * 0.65 - air).rounded() + up
      add(number, CGRect(origin: CGPoint(x: (rect.maxX + 24 - air), y: y), size: number.size), alpha: there * come)
    }
  }

  private func number(_ text: String, _ type: Type) -> Picture {
    let name = "\(type.size) \(text)"
    if let made = numbers[name] { return made }
    // Counting up leaves many behind.
    if numbers.count > 40 { numbers = [:] }
    let made = type.picture(text)
    numbers[name] = made
    return made
  }

  private func written(_ i: Int) -> (type: Type, width: Double, ink: Picture, white: Picture) {
    if let made = said[i] { return made }
    let text = words[i].text
    var type = Type(size: 37, weight: .medium, color: rgb(INK))
    // All in capitals it could be wider than the screen.
    type.size *= min(1, (WIDE - 160) / type.width(text))
    var white = type
    white.color = rgb(0xFFFFFF)
    let made = (type, type.width(text), type.picture(text), white.picture(text))
    said = said.filter { $0.key >= i - 1 }
    said[i] = made
    return made
  }

  /// How dark the glass of what is being said is: it changes with the place, not of a sudden.
  private func tone(_ i: Int, _ t: Double) -> Double {
    let dark = { (i: Int) in self.stage.shot(i).studio.bright ? 0.0 : 1.0 }
    guard i > 0, t < stage.shot(i).from + 0.9 else { return dark(i) }
    return dark(i - 1) + (dark(i) - dark(i - 1)) * arriving(i, t, lasting: 0.95)
  }

  private func voice(_ t: Double, tone: Double) {
    guard let place = words.lastIndex(where: { $0.from <= t }) else { return }
    let now = words[place]
    // In a long silence the last thing that was said does not stay hanging.
    let hush = { (i: Int) in i + 1 < self.words.count && self.words[i + 1].from - self.words[i].to > 2.4 }
    let alone = place == 0 || hush(place - 1)
    let alpha = eased(t, from: alone ? max(0.2, now.from) : 0, lasting: 0.5) * (hush(place) ? 1 - eased(t, from: now.to + 1.2, lasting: 0.5) : 1)
    guard alpha > 0.002 else { return }

    let middle = 984.0
    // The pane grows or shrinks to the next words instead of jumping.
    let wide = { (i: Int) in self.written(i).width + 44 + 66 + 44 }
    let step = eased(t, from: now.from, lasting: 0.35)
    let width = alone ? wide(place) : wide(place - 1) + (wide(place) - wide(place - 1)) * step
    let level = { (at: Double) in self.levels.indices.contains(Int(at * Double(FPS))) ? self.levels[Int(at * Double(FPS))] : 0 }
    let pane = CGRect(x: LEFT, y: middle - 42, width: width, height: 84)
    let glass = Glass(
      rect: pane, radius: 42, smoked: tone, time: t, fresh: exp(-2.6 * max(0, t - now.from)),
      voice: (0..<6).reduce(0) { $0 + level(t - Double($1) * 0.04) } / 6)
    layers.append(.glass(glass, alpha: alpha))
    for i in 0..<4 {
      // Each one hears it a moment later than the one before.
      let height = 10 + 36 * level(t - Double(i) * 0.05) * [0.75, 1, 0.85, 0.6][i]
      let bar = CGRect(x: LEFT + 44 + Double(i) * 12, y: middle - height / 2, width: 7, height: height)
      add(INK, alpha * (1 - tone), bar, round: 3.5)
      add(0xFFFFFF, alpha * tone, bar, round: 3.5)
    }
    // The new words push the old ones up. The glass uncovers them as it grows: none is ever outside.
    let turn = alone ? 1 : eased(t, from: now.from, lasting: 0.32)
    let write = { (i: Int, share: Double, down: Double) in
      let text = self.written(i)
      let area = CGRect(
        origin: CGPoint(x: LEFT + 44 + 66 - text.type.air, y: (middle - text.type.size * 0.65 - text.type.air).rounded() + down),
        size: text.ink.size)
      let fade = step < 1 ? Fade(from: pane.maxX - 26, to: pane.maxX - 80) : nil
      self.add(text.ink, area, alpha: alpha * share * (1 - tone), fade: fade)
      self.add(text.white, area, alpha: alpha * share * tone, fade: fade)
    }
    if turn < 1 { write(place - 1, pow(1 - turn, 3), -34 * turn) }
    write(place, turn * turn, 34 * (1 - turn))
  }

  /// What there is to see at a moment. They are asked for in order.
  func frame(_ t: Double) -> [Layer] {
    layers.removeAll(keepingCapacity: true)
    let last = { (t: Double) in max(0, self.stage.scenes.lastIndex { $0.at <= t } ?? 0) }
    // In very short scenes the camera may be on its way to one that is not the next.
    let (now, place) = (last(t), last(t + 0.24))
    stage.forget(before: now - 1)
    let shot = stage.shot(now)
    ground(place, t) {
      let gone = leaving(shot, t)
      for piece in shot.pieces where piece.behind { put(piece, t, gone) }
    }
    scene(shot, t)
    voice(t, tone: tone(place, t))
    return layers
  }
}

/// How loud it is at each frame, from 0 to 1.
private func loudness(_ url: URL) -> (seconds: Double, levels: [Double])? {
  guard let file = try? AVAudioFile(forReading: url), file.length > 0 else { return nil }
  let rate = file.processingFormat.sampleRate
  let each = AVAudioFrameCount(rate / Double(FPS))
  guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: each) else { return nil }
  var levels: [Double] = []
  var before = 0.0
  while file.framePosition < file.length, (try? file.read(into: buffer, frameCount: each)) != nil,
    buffer.frameLength > 0, let samples = buffer.floatChannelData?[0]
  {
    let power = (0..<Int(buffer.frameLength)).reduce(0.0) { $0 + Double(samples[$1] * samples[$1]) }
    let now = min(1, (power / Double(buffer.frameLength)).squareRoot() / 0.16)
    before = max(now, before * pow(0.78, 30 / Double(FPS)))
    levels.append(before)
  }
  return (Double(file.length) / rate, levels)
}

/// How the picture is kept. Not in HEVC: it has to open wherever it is sent, a browser on Windows
/// included.
private func packing(for writer: AVAssetWriter) -> [String: Any] {
  let kept = { (much: [String: Any]) -> [String: Any] in
    let how: [String: Any] = [
      AVVideoMaxKeyFrameIntervalKey: FPS * 4, AVVideoExpectedSourceFrameRateKey: FPS,
      AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCABAC, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    ]
    return [
      AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: Int(W), AVVideoHeightKey: Int(H),
      AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
      ],
      AVVideoCompressionPropertiesKey: how.merging(much) { $1 },
    ]
  }
  #if arch(arm64)
    // As good in every frame: a camera that goes by gets what it needs, and what stands still
    // saves it. A third smaller, and the worst frame is better.
    if #available(macOS 26, *) {
      let even = kept([AVVideoQualityKey: 0.66])
      if writer.canApply(outputSettings: even, forMediaType: .video) { return even }
    }
  #endif
  return kept([AVVideoAverageBitRateKey: 5_500_000])
}

/// Draw it all and join it with its recording. The answer is why not, if not.
func film(_ script: FilmScript, onProgress: (Double) -> Void) -> String? {
  let audio = URL(fileURLWithPath: script.audio)
  let out = URL(fileURLWithPath: script.out)
  guard !script.scenes.isEmpty, let heard = loudness(audio) else { return "bad_request" }
  // It is never written over another one, and that is better known before drawing it.
  let sound = AVURLAsset(url: audio)
  guard !FileManager.default.fileExists(atPath: out.path), let track = sound.tracks(withMediaType: .audio).first,
    let reader = try? AVAssetReader(asset: sound), let writer = try? AVAssetWriter(outputURL: out, fileType: .mp4)
  else { return "cannot_write" }
  let film = Film(script, seconds: heard.seconds, levels: heard.levels)

  let picture = AVAssetWriterInput(mediaType: .video, outputSettings: packing(for: writer))
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(
    assetWriterInput: picture,
    sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
      kCVPixelBufferWidthKey as String: Int(W), kCVPixelBufferHeightKey as String: Int(H),
      kCVPixelBufferMetalCompatibilityKey as String: true,
    ])
  let formats = track.formatDescriptions as? [CMFormatDescription]
  let voice = AVAssetWriterInput(mediaType: .audio, outputSettings: nil, sourceFormatHint: formats?.first)
  let samples = AVAssetReaderTrackOutput(track: track, outputSettings: nil)
  guard reader.canAdd(samples), writer.canAdd(picture), writer.canAdd(voice) else { return "bad_request" }
  reader.add(samples)
  writer.add(picture)
  writer.add(voice)
  guard reader.startReading(), writer.startWriting() else { return "cannot_write" }
  writer.startSession(atSourceTime: .zero)

  let heardAll = DispatchSemaphore(value: 0)
  voice.requestMediaDataWhenReady(on: DispatchQueue(label: "voice")) {
    while voice.isReadyForMoreMediaData {
      guard let sample = samples.copyNextSampleBuffer(), voice.append(sample) else {
        voice.markAsFinished()
        heardAll.signal()
        return
      }
    }
  }
  /// Half a film is no film: nothing is left of it.
  let failed = { () -> String in
    let full = (writer.error as? AVError)?.code == .diskFull
    reader.cancelReading()
    writer.cancelWriting()
    // With a full disk it leaves behind what it had; there was no file there before this one.
    try? FileManager.default.removeItem(at: out)
    return full ? "cannot_write" : "cannot_draw"
  }

  let easel = easel()
  let frames = Int((film.seconds * Double(FPS)).rounded(.up))
  /// While the card finishes one, the next is on its way.
  var coming: [(buffer: CVPixelBuffer, done: () -> Bool)] = []
  var kept = 0
  for at in 0..<frames + 3 {
    let ok = autoreleasepool { () -> Bool in
      if at < frames {
        guard let pool = adaptor.pixelBufferPool else { return false }
        var made: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made)
        guard let made else { return false }
        coming.append((made, easel.paint(film.frame(Double(at) / Double(FPS)), on: made)))
      }
      guard at >= 3 || at >= frames, !coming.isEmpty else { return true }
      let (buffer, done) = coming.removeFirst()
      guard done() else { return false }
      while !picture.isReadyForMoreMediaData {
        if writer.status != .writing { return false }
        usleep(500)
      }
      let time = CMTime(value: CMTimeValue(kept), timescale: CMTimeScale(FPS))
      kept += 1
      return adaptor.append(buffer, withPresentationTime: time)
    }
    guard ok else { return failed() }
    onProgress(Double(kept) / Double(frames))
  }
  picture.markAsFinished()
  heardAll.wait()
  let closed = DispatchSemaphore(value: 0)
  writer.finishWriting { closed.signal() }
  closed.wait()
  return writer.status == .completed ? nil : failed()
}
