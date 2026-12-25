// The parts with no microphone, no recogniser and no Keychain: testable as is.
import Foundation

/// Every way dictation can fail. The raw value is the code the page translates.
enum Failure: String, Error {
  case usage
  case systemTooOld = "macos_too_old"
  case localeUnsupported = "locale_unsupported"
  case modelUnavailable = "model_unavailable"
  case recognitionFailed = "recognition_failed"
  case microphoneDenied = "microphone_denied"
  case noMicrophone = "no_microphone"
  case noKey = "no_key"
  case keychain = "keychain_failed"
  case groqUnauthorized = "groq_unauthorized"
  case groqRateLimited = "groq_rate_limited"
  case groqTooLarge = "groq_too_large"
  case groqOffline = "groq_offline"
  case groqFailed = "groq_failed"
}

enum Transcript {
  /// Segments arrive with or without their own spacing.
  static func join(_ left: String, _ right: String) -> String {
    guard let last = left.last, let first = right.first else { return left + right }
    return last.isWhitespace || first.isWhitespace || ".,;:!?…".contains(first)
      ? left + right : left + " " + right
  }
}

enum Audio {
  static let sampleRate = 16_000

  /// 0...1 from the loudness of a buffer, -50 dB being silence.
  static func level(_ samples: UnsafeBufferPointer<Float>) -> Double {
    guard !samples.isEmpty else { return 0 }
    let power = samples.reduce(0.0) { $0 + Double($1 * $1) } / Double(samples.count)
    return min(1, max(0, (10 * log10(max(power, 1e-12)) + 50) / 50))
  }

  /// 16 kHz mono 16-bit little-endian PCM with its WAV header.
  static func wav(_ pcm: Data) -> Data {
    var out = Data(capacity: 44 + pcm.count)
    func ascii(_ text: String) { out.append(contentsOf: text.utf8) }
    func number<T: FixedWidthInteger>(_ value: T) {
      withUnsafeBytes(of: value.littleEndian) { out.append(contentsOf: $0) }
    }
    ascii("RIFF")
    number(UInt32(36 + pcm.count))
    ascii("WAVEfmt ")
    number(UInt32(16))
    number(UInt16(1))
    number(UInt16(1))
    number(UInt32(sampleRate))
    number(UInt32(sampleRate * 2))
    number(UInt16(2))
    number(UInt16(16))
    ascii("data")
    number(UInt32(pcm.count))
    out.append(pcm)
    return out
  }
}

/// https://console.groq.com/docs/speech-to-text, read 2026-12-24.
enum Groq {
  static let endpoint = URL(string: "https://api.groq.com/openai/v1/audio/transcriptions")!
  static let model = "whisper-large-v3-turbo"

  static func body(wav: Data, language: String, boundary: String) -> Data {
    var out = Data()
    func add(_ text: String) { out.append(contentsOf: text.utf8) }
    for (name, value) in [
      ("model", model), ("language", language), ("response_format", "json"), ("temperature", "0"),
    ] {
      add("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n")
    }
    add("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"dictado.wav\"\r\n")
    add("Content-Type: audio/wav\r\n\r\n")
    out.append(wav)
    add("\r\n--\(boundary)--\r\n")
    return out
  }

  /// The key must not follow a redirect to another host.
  private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
      _ session: URLSession, task: URLSessionTask,
      willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
      completionHandler: @escaping (URLRequest?) -> Void
    ) { completionHandler(nil) }
  }

  static func transcribe(
    wav: Data, language: String, key: String, endpoint: URL = endpoint
  ) async throws -> String {
    let boundary = "campus-\(UUID().uuidString)"
    var request = URLRequest(url: endpoint, timeoutInterval: 60)
    request.httpMethod = "POST"
    request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
    request.setValue(
      "multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
    let session = URLSession(
      configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    let data: Data
    let response: URLResponse
    do {
      (data, response) = try await session.upload(
        for: request, from: body(wav: wav, language: language, boundary: boundary))
    } catch {
      throw Failure.groqOffline
    }
    // Groq's own error text is dropped: only the code reaches the page.
    switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
    case 200: break
    case 401, 403: throw Failure.groqUnauthorized
    case 413: throw Failure.groqTooLarge
    case 429: throw Failure.groqRateLimited
    default: throw Failure.groqFailed
    }
    struct Answer: Decodable { let text: String }
    guard let answer = try? JSONDecoder().decode(Answer.self, from: data) else {
      throw Failure.groqFailed
    }
    return answer.text.trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
