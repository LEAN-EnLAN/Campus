// The parts with no file and no model: testable as is.
import Foundation

enum Page {
  /// Below this a page has no text of its own: it is a photocopy.
  static let scanned = 24

  static func isScanned(_ text: String) -> Bool {
    text.unicodeScalars.lazy.filter(CharacterSet.alphanumerics.contains).prefix(scanned).count
      < scanned
  }

  /// PDF lines are cut where the paper ended, and words with a hyphen. A line that ends a
  /// sentence, or a blank one, still ends a paragraph.
  static func flow(_ text: String) -> String {
    var paragraphs: [String] = []
    var current = ""
    func close() {
      if !current.isEmpty { paragraphs.append(current) }
      current = ""
    }
    for raw in text.components(separatedBy: .newlines) {
      let line = raw.split(whereSeparator: \.isWhitespace).joined(separator: " ")
      guard !line.isEmpty else {
        close()
        continue
      }
      if current.hasSuffix("-"), line.first?.isLowercase == true {
        current.removeLast()
        current += line
      } else {
        current += current.isEmpty ? line : " " + line
      }
      if let last = line.last, ".:?!".contains(last) { close() }
    }
    close()
    return paragraphs.joined(separator: "\n")
  }
}

enum Vector {
  /// Length one, in 8 bits: a book fits in memory and the order of results does not change.
  static func pack(_ values: [Double]) -> Data {
    let size = sqrt(values.reduce(0) { $0 + $1 * $1 })
    guard size > 0 else { return Data() }
    // The largest component of a unit vector of 512 is far below 1/2.
    return Data(
      values.map { UInt8(bitPattern: Int8(max(-127, min(127, ($0 / size * 254).rounded())))) })
  }
}
