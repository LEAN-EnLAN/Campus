import AVFoundation
import Foundation

/// The microphone, converted to the format its listener wants. Nothing is
/// written to disk.
final class Recorder {
  private let engine = AVAudioEngine()
  private let target: AVAudioFormat
  private let onBuffer: (AVAudioPCMBuffer) -> Void
  private let onLevel: (Double) -> Void
  private let onLost: () -> Void
  private let queue = DispatchQueue(label: "campus.recorder")
  private var observer: NSObjectProtocol?
  private var recording = false
  private var lastLevel = Date.distantPast

  init(
    format: AVAudioFormat, onBuffer: @escaping (AVAudioPCMBuffer) -> Void,
    onLevel: @escaping (Double) -> Void, onLost: @escaping () -> Void
  ) {
    target = format
    self.onBuffer = onBuffer
    self.onLevel = onLevel
    self.onLost = onLost
  }

  /// May show the system's microphone prompt, the first time only.
  static func authorize() async throws {
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized: return
    case .notDetermined:
      guard await AVCaptureDevice.requestAccess(for: .audio) else { throw Failure.microphoneDenied }
    default: throw Failure.microphoneDenied
    }
  }

  func start() throws {
    try queue.sync {
      recording = true
      try listen()
    }
    // Headphones plugged in or out stop the engine: listen again on the new input.
    observer = NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
    ) { [weak self] _ in
      guard let self else { return }
      self.queue.async {
        guard self.recording else { return }
        self.engine.inputNode.removeTap(onBus: 0)
        do { try self.listen() } catch { self.onLost() }
      }
    }
  }

  func stop() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    queue.sync {
      recording = false
      engine.inputNode.removeTap(onBus: 0)
      engine.stop()
    }
  }

  private func listen() throws {
    let input = engine.inputNode
    let source = input.outputFormat(forBus: 0)
    guard source.sampleRate > 0, source.channelCount > 0,
      let converter = AVAudioConverter(from: source, to: target)
    else { throw Failure.noMicrophone }
    converter.primeMethod = .none
    input.installTap(onBus: 0, bufferSize: 4096, format: source) { [weak self] buffer, _ in
      self?.hear(buffer, converter)
    }
    engine.prepare()
    do { try engine.start() } catch { throw Failure.noMicrophone }
  }

  private func hear(_ buffer: AVAudioPCMBuffer, _ converter: AVAudioConverter) {
    let now = Date()
    if let channel = buffer.floatChannelData?[0], now.timeIntervalSince(lastLevel) >= 0.1 {
      lastLevel = now
      onLevel(Audio.level(UnsafeBufferPointer(start: channel, count: Int(buffer.frameLength))))
    }
    let ratio = target.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64
    guard let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: capacity) else { return }
    var given = false
    let status = converter.convert(to: out, error: nil) { _, state in
      state.pointee = given ? .noDataNow : .haveData
      defer { given = true }
      return given ? nil : buffer
    }
    if status != .error, out.frameLength > 0 { onBuffer(out) }
  }
}
