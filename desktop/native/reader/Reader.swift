// campus-reader: started by Campus, one JSON object per line on stdout.
//
//   read <file>   → {"page":1,"text":"…","scanned":false} per page of a PDF, a scan or an image
//   page <file> <n> <width> → {"pages":12,"jpeg":"<base64>"}: that page as a picture
//   embed         one JSON string per line on stdin → {"v":"<base64 of int8>"} per line
//   probe         {"meaning":true,"scans":true}
//
// Everything runs on this Mac: PDFKit, Vision and NaturalLanguage make no request.
import Foundation
import NaturalLanguage
import PDFKit
import Vision

private let mostPages = 1500
/// Recognising a page takes about a second: a whole scanned book is not worth a fan spinning.
private let mostScans = 200

private func say(_ value: [String: Any]) {
  guard let line = try? JSONSerialization.data(withJSONObject: value) else { return }
  FileHandle.standardOutput.write(line + Data("\n".utf8))
}

private func recognise(_ image: CGImage) -> String {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.recognitionLanguages = ["es-ES", "en-US"]
  request.usesLanguageCorrection = true
  try? VNImageRequestHandler(cgImage: image).perform([request])
  return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    .joined(separator: "\n")
}

/// A page to be looked at. One past the end is the last one.
private func show(_ url: URL, page number: Int, width: Double) -> Bool {
  guard let document = PDFDocument(url: url), !document.isLocked, document.pageCount > 0,
    let page = document.page(at: min(max(number, 1), document.pageCount) - 1),
    let image = draw(page, wide: width),
    let jpeg = NSBitmapImageRep(cgImage: image).representation(
      using: .jpeg, properties: [.compressionFactor: 0.86])
  else { return false }
  say(["pages": document.pageCount, "jpeg": jpeg.base64EncodedString()])
  return true
}

private func draw(_ page: PDFPage, wide: Double? = nil) -> CGImage? {
  var box = page.bounds(for: .cropBox)
  guard box.width > 1, box.height > 1 else { return nil }
  // One that was scanned lying down is seen standing up.
  if page.rotation % 180 != 0 { box.size = CGSize(width: box.height, height: box.width) }
  // About 200 dpi for a sheet, and a bound for a poster.
  let scale = min(wide.map { $0 / box.width } ?? 2.8, 3600 / max(box.width, box.height))
  let size = NSSize(width: box.width * scale, height: box.height * scale)
  var frame = NSRect(origin: .zero, size: size)
  return page.thumbnail(of: size, for: .cropBox).cgImage(
    forProposedRect: &frame, context: nil, hints: nil)
}

private func read(_ url: URL) -> Bool {
  if url.pathExtension.lowercased() != "pdf" {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return false }
    // A scanner puts many sheets in one TIFF; in any other image the rest are the same one again.
    let sheets = CGImageSourceGetType(source) as String? == "public.tiff" ? min(CGImageSourceGetCount(source), mostScans) : 1
    var seen = false
    for index in 0..<sheets {
      autoreleasepool {
        guard
          let image = CGImageSourceCreateThumbnailAtIndex(
            source, index,
            [
              kCGImageSourceCreateThumbnailFromImageAlways: true,
              kCGImageSourceCreateThumbnailWithTransform: true,
              kCGImageSourceThumbnailMaxPixelSize: 3600,
            ] as CFDictionary)
        else { return }
        seen = true
        say(["page": index + 1, "text": Page.flow(recognise(image)), "scanned": true])
      }
    }
    return seen
  }
  guard let document = PDFDocument(url: url), !document.isLocked else { return false }
  var scans = 0
  for index in 0..<min(document.pageCount, mostPages) {
    autoreleasepool {
      guard let page = document.page(at: index) else { return }
      var text = page.string ?? ""
      let scanned = Page.isScanned(text)
      if scanned, scans < mostScans, let image = draw(page) {
        scans += 1
        // The little it says by itself is better than nothing.
        let found = recognise(image)
        if !found.isEmpty { text = found }
      }
      say(["page": index + 1, "text": Page.flow(text), "scanned": scanned])
    }
  }
  return true
}

@main
struct Reader {
  static func main() {
    let arguments = Array(CommandLine.arguments.dropFirst())
    switch (arguments.first, arguments.count) {
    case ("probe", 1):
      say(["meaning": NLEmbedding.sentenceEmbedding(for: .spanish) != nil, "scans": true])
    case ("read", 2):
      if !read(URL(fileURLWithPath: arguments[1])) { exit(2) }
    case ("page", 4):
      guard let number = Int(arguments[2]), let width = Double(arguments[3]), width >= 1 else { exit(64) }
      if !show(URL(fileURLWithPath: arguments[1]), page: number, width: width) { exit(2) }
    case ("embed", 1):
      guard let model = NLEmbedding.sentenceEmbedding(for: .spanish) else { exit(3) }
      while let line = readLine() {
        autoreleasepool {
          let text =
            (try? JSONSerialization.jsonObject(
              with: Data(line.utf8), options: .fragmentsAllowed)) as? String
          let vector = text.flatMap { model.vector(for: $0) }.map(Vector.pack) ?? Data()
          say(["v": vector.base64EncodedString()])
        }
      }
    default: exit(64)
    }
  }
}
