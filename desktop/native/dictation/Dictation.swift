// campus-dictation: started by Campus, one JSON object per line on stdout.
//
//   probe <locale>            what this Mac can do; asks for no permission
//   record <local|groq> <locale>
//        → preparing | level | partial | final | error
//        ← "stop" on stdin ends the recording and transcribes it;
//          a closed stdin means Campus is gone: exit, microphone released
//   key-set                   the Groq key, on stdin
//   key-delete
import AVFoundation
import Foundation

private let longest: TimeInterval = 600

private let output = NSLock()
private func say(_ event: [String: Any]) {
  guard let line = try? JSONSerialization.data(withJSONObject: event) else { return }
  output.lock()
  defer { output.unlock() }
  FileHandle.standardOutput.write(line + Data("\n".utf8))
}

@main
struct Dictation {
  static func main() async {
    let arguments = Array(CommandLine.arguments.dropFirst())
    do {
      switch (arguments.first, arguments.count) {
      case ("probe", 2): await probe(arguments[1])
      case ("record", 3): try await record(arguments[1], arguments[2])
      case ("key-set", 1):
        let typed = String(data: FileHandle.standardInput.readDataToEndOfFile(), encoding: .utf8)
        guard let key = typed, !key.isEmpty else { throw Failure.usage }
        try Keychain().save(key)
      case ("key-delete", 1): try Keychain().delete()
      default: throw Failure.usage
      }
    } catch {
      say(["type": "error", "code": (error as? Failure ?? .recognitionFailed).rawValue])
      exit(1)
    }
  }

  private static func probe(_ locale: String) async {
    let status = AVCaptureDevice.authorizationStatus(for: .audio)
    let denied = status == .denied || status == .restricted ? Failure.microphoneDenied : nil
    var local = denied
    if local == nil {
      if #available(macOS 26, *) {
        if await SpeechEngine.resolve(locale) == nil { local = .localeUnsupported }
      } else {
        local = .systemTooOld
      }
    }
    func answer(_ reason: Failure?) -> [String: Any] {
      ["available": reason == nil, "reason": reason?.rawValue ?? NSNull()]
    }
    var groq = answer(denied)
    groq["hasKey"] = Keychain().hasKey
    say(["local": answer(local), "groq": groq])
  }

  private static func record(_ engine: String, _ locale: String) async throws {
    let stopped = stopOrder()
    switch engine {
    case "local":
      guard #available(macOS 26, *) else { throw Failure.systemTooOld }
      try await Recorder.authorize()
      let speech = try await SpeechEngine(
        locale: locale, onDownload: { say(["type": "preparing"]) },
        onPartial: { say(["type": "partial", "text": $0]) })
      try await listen(speech.format, until: stopped) { speech.feed($0) }
      let text = try await speech.finish()
      say(["type": "final", "text": text.trimmingCharacters(in: .whitespacesAndNewlines)])
    case "groq":
      // Before recording: nobody should talk for a minute to learn there is no key.
      guard let key = Keychain().read() else { throw Failure.noKey }
      try await Recorder.authorize()
      let format = AVAudioFormat(
        commonFormat: .pcmFormatInt16, sampleRate: Double(Audio.sampleRate), channels: 1,
        interleaved: true)!
      var pcm = Data()
      let lock = NSLock()
      let loudest = try await listen(format, until: stopped) { buffer in
        guard let samples = buffer.int16ChannelData?[0] else { return }
        lock.withLock { pcm.append(Data(bytes: samples, count: Int(buffer.frameLength) * 2)) }
      }
      let recorded = lock.withLock { pcm }
      // Whisper invents text for silence, and Groq bills ten seconds for it.
      guard loudest > 0.1, recorded.count > Audio.sampleRate / 2 else {
        return say(["type": "final", "text": ""])
      }
      let language = Locale(identifier: locale).language.languageCode?.identifier ?? "es"
      let text = try await Groq.transcribe(
        wav: Audio.wav(recorded), language: language, key: key)
      say(["type": "final", "text": text])
    default: throw Failure.usage
    }
  }

  /// Records until told to stop. Returns the loudest level heard.
  @discardableResult
  private static func listen(
    _ format: AVAudioFormat, until stopped: AsyncStream<Failure?>,
    _ onBuffer: @escaping (AVAudioPCMBuffer) -> Void
  ) async throws -> Double {
    var loudest = 0.0
    let lock = NSLock()
    let (lost, reportLost) = AsyncStream<Failure?>.makeStream()
    let recorder = Recorder(
      format: format, onBuffer: onBuffer,
      onLevel: { level in
        lock.withLock { loudest = max(loudest, level) }
        say(["type": "level", "level": (level * 100).rounded() / 100])
      },
      onLost: { reportLost.yield(.noMicrophone) })
    try recorder.start()
    let failure = await withTaskGroup(of: Failure?.self) { group in
      group.addTask { await stopped.first { _ in true } ?? nil }
      group.addTask { await lost.first { _ in true } ?? nil }
      group.addTask {
        try? await Task.sleep(nanoseconds: UInt64(longest * 1_000_000_000))
        return nil
      }
      let first = await group.next() ?? nil
      group.cancelAll()
      return first
    }
    recorder.stop()
    if let failure { throw failure }
    return lock.withLock { loudest }
  }

  private static func stopOrder() -> AsyncStream<Failure?> {
    let (stream, order) = AsyncStream<Failure?>.makeStream()
    Thread.detachNewThread {
      while let line = readLine() {
        if line == "stop" { order.yield(nil) }
      }
      exit(0)
    }
    return stream
  }
}
