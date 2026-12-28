// campus-voice: started by Campus, one JSON object per line on stdout.
//
//   voices   {"voices":[{"name":"Luisa","language":"es-ES","natural":true}, …]} (0, 1 or 2)
//   speak    {"out":"/x.m4a","lines":[{"who":0,"text":"…"}]} on stdin →
//            {"line":1} per line said, then {"seconds":12.3,"marks":[0,2.1,…]}
//            A line with "clip":"/x.wav" was said already: it only joins them.
//   film     {"audio":"/x.m4a","out":"/x.mp4","lines":[…],"scenes":[…]} on stdin →
//            {"drawn":0.42} as it goes. See FilmPlan.swift. Never over a file that is there.
//
// Apple's own voices, on this Mac: AVSpeechSynthesizer makes no request.
// What goes wrong is {"error":"…"} and a 1: bad_request, no_voice, voice_failed, cannot_draw
// or cannot_write, which is that there is no room for it.
import AVFoundation
import Foundation

private func say(_ value: [String: Any]) {
  guard let line = try? JSONSerialization.data(withJSONObject: value) else { return }
  FileHandle.standardOutput.write(line + Data("\n".utf8))
}

private func fail(_ code: String) -> Never {
  say(["error": code])
  exit(1)
}

private func installed() -> [VoiceInfo] {
  AVSpeechSynthesisVoice.speechVoices().compactMap { voice in
    // The eight robots of accessibility, which every language shares.
    if voice.identifier.contains("eloquence") { return nil }
    return VoiceInfo(
      id: voice.identifier, name: voice.name, language: voice.language,
      quality: voice.quality.rawValue, female: voice.gender == .female)
  }
}

private func convert(_ pcm: AVAudioPCMBuffer, _ converter: AVAudioConverter) -> [Float] {
  let format = converter.outputFormat
  let room = Double(pcm.frameLength) * format.sampleRate / pcm.format.sampleRate + 64
  guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(room))
  else { return [] }
  var given = false
  converter.convert(to: out, error: nil) { _, status in
    status.pointee = given ? .noDataNow : .haveData
    defer { given = true }
    return given ? nil : pcm
  }
  guard let data = out.floatChannelData else { return [] }
  return Array(UnsafeBufferPointer(start: data[0], count: Int(out.frameLength)))
}

private func read(_ path: String, format: AVAudioFormat) -> [Float]? {
  guard let file = try? AVAudioFile(forReading: URL(fileURLWithPath: path)), file.length > 0,
    let pcm = AVAudioPCMBuffer(
      pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)),
    (try? file.read(into: pcm)) != nil,
    let converter = AVAudioConverter(from: file.processingFormat, to: format)
  else { return nil }
  return convert(pcm, converter)
}

/// One sentence at a time, as samples at the rate of the recording.
private final class Speaker: NSObject, AVSpeechSynthesizerDelegate, @unchecked Sendable {
  private let synth = AVSpeechSynthesizer()
  private var ended = false

  override init() {
    super.init()
    synth.delegate = self
  }
  func speechSynthesizer(_: AVSpeechSynthesizer, didFinish _: AVSpeechUtterance) { ended = true }
  func speechSynthesizer(_: AVSpeechSynthesizer, didCancel _: AVSpeechUtterance) { ended = true }

  func speak(_ text: String, voice: String, format: AVAudioFormat) -> [Float]? {
    let utterance = AVSpeechUtterance(string: text)
    utterance.voice = AVSpeechSynthesisVoice(identifier: voice)
    var samples: [Float] = []
    var converter: AVAudioConverter?
    ended = false
    synth.write(utterance) { buffer in
      guard let pcm = buffer as? AVAudioPCMBuffer, pcm.frameLength > 0 else { return }
      if converter == nil { converter = AVAudioConverter(from: pcm.format, to: format) }
      if let converter { samples += convert(pcm, converter) }
    }
    let limit = Date().addingTimeInterval(90)
    while !ended && Date() < limit {
      RunLoop.current.run(until: Date().addingTimeInterval(0.01))
    }
    return ended ? samples : nil
  }
}

private func record(_ script: Script) {
  let voices = pair(installed())
  if voices.isEmpty && script.lines.contains(where: { $0.clip == nil }) { fail("no_voice") }
  let rate = 48000.0
  let url = URL(fileURLWithPath: script.out)
  let settings: [String: Any] = [
    AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: rate, AVNumberOfChannelsKey: 1,
    AVEncoderBitRateKey: 64000,
  ]
  var file = try? AVAudioFile(forWriting: url, settings: settings)
  guard file != nil, let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)
  else { fail("cannot_write") }

  let speaker = Speaker()
  var marks: [Double] = []
  var written = 0
  for (i, line) in script.lines.enumerated() {
    let voice = line.who == 0 ? voices.first : voices.last
    let said =
      line.clip.map { read($0, format: format) }
      ?? speaker.speak(line.text, voice: voice?.id ?? "", format: format)
    guard let raw = said else { fail("voice_failed") }
    let next = i + 1 < script.lines.count ? script.lines[i + 1] : nil
    let silence = [Float](repeating: 0, count: Int(rate * pause(after: line, before: next)))
    let samples = tidy(raw, rate: rate) + silence
    guard
      let buffer = AVAudioPCMBuffer(
        pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count))
    else { fail("voice_failed") }
    buffer.frameLength = AVAudioFrameCount(samples.count)
    samples.withUnsafeBufferPointer {
      buffer.floatChannelData![0].update(from: $0.baseAddress!, count: samples.count)
    }
    marks.append((Double(written) / rate * 100).rounded() / 100)
    do { try file?.write(from: buffer) } catch { fail("cannot_write") }
    written += samples.count
    say(["line": i + 1])
  }
  // Letting go of it is what finishes the file.
  file = nil
  // A disk that fills up at the very end says nothing about it.
  guard let kept = try? AVAudioFile(forReading: url), kept.length > 0 else { fail("cannot_write") }
  say(["seconds": (Double(written) / rate * 100).rounded() / 100, "marks": marks])
}

@main
enum Main {
  static func main() {
    switch CommandLine.arguments.dropFirst().first {
    case "voices":
      let voices = pair(installed()).map {
        ["name": $0.name, "language": $0.language, "natural": $0.quality > 1] as [String: Any]
      }
      say(["voices": voices])
    case "speak":
      let input = FileHandle.standardInput.readDataToEndOfFile()
      guard let script = try? JSONDecoder().decode(Script.self, from: input),
        !script.lines.isEmpty
      else { fail("bad_request") }
      // Campus closing takes this with it: nobody is waiting for the file any more.
      record(script)
    case "film":
      let input = FileHandle.standardInput.readDataToEndOfFile()
      guard let script = try? JSONDecoder().decode(FilmScript.self, from: input) else {
        fail("bad_request")
      }
      var told = 0.0
      let problem = film(script) { drawn in
        guard drawn >= told + 0.02 || drawn == 1 else { return }
        told = drawn
        say(["drawn": (drawn * 100).rounded() / 100])
      }
      if let problem { fail(problem) }
    default:
      fail("bad_request")
    }
  }
}
