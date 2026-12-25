// Derived from native/apple-speech/AppleSpeechEngine.swift in T3 Code
// (https://github.com/pingdotgg/t3code, commit 6994b01, MIT, Copyright (c) 2026
// T3 Tools Inc.), itself adapted from AppleTranscriptionImpl.swift in
// @react-native-ai/apple (MIT, Copyright (c) 2024-2025 Szymon Rybczak,
// 2025-present Callstack). Full notices: THIRD_PARTY_NOTICES.md. Changed for Campus: live microphone
// buffers instead of a file, partial results, no transcription alternatives.
import AVFoundation
import Foundation
import Speech

/// On-device transcription. `SpeechTranscriber` has no network mode: the model
/// runs on this Mac or there is no transcription. `SFSpeechRecognizer`, which
/// can send audio to Apple, is not used anywhere in Campus.
@available(macOS 26, *)
final class SpeechEngine {
  /// What Campus will hear `identifier` as: `es-AR` is served by `es-MX`.
  /// Never another language.
  static func resolve(_ identifier: String) async -> Locale? {
    guard SpeechTranscriber.isAvailable else { return nil }
    let wanted = Locale(identifier: identifier)
    let language = wanted.language.languageCode
    if let match = await SpeechTranscriber.supportedLocale(equivalentTo: wanted),
      match.language.languageCode == language
    {
      return match
    }
    return await SpeechTranscriber.supportedLocales.first { $0.language.languageCode == language }
  }

  let format: AVAudioFormat
  private let analyzer: SpeechAnalyzer
  private let input: AsyncStream<AnalyzerInput>.Continuation
  private let results: Task<String, Error>

  /// `onDownload` fires when Apple's model for the language has to be fetched
  /// first. That download is the only network use, and it carries no audio.
  init(
    locale identifier: String, onDownload: () -> Void, onPartial: @escaping (String) -> Void
  ) async throws {
    guard let locale = await Self.resolve(identifier) else { throw Failure.localeUnsupported }
    let transcriber = SpeechTranscriber(
      locale: locale, transcriptionOptions: [],
      reportingOptions: [.volatileResults, .fastResults], attributeOptions: [])
    let modules: [any SpeechModule] = [transcriber]
    do {
      switch await AssetInventory.status(forModules: modules) {
      case .installed: break
      case .unsupported: throw Failure.localeUnsupported
      default:
        if let request = try await AssetInventory.assetInstallationRequest(supporting: modules) {
          onDownload()
          try await request.downloadAndInstall()
        }
      }
    } catch let failure as Failure {
      throw failure
    } catch {
      throw Failure.modelUnavailable
    }
    guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: modules)
    else { throw Failure.recognitionFailed }
    self.format = format

    analyzer = SpeechAnalyzer(modules: modules)
    results = Task {
      var settled = ""
      for try await result in transcriber.results {
        let text = String(result.text.characters)
        if result.isFinal { settled = Transcript.join(settled, text) }
        onPartial(result.isFinal ? settled : Transcript.join(settled, text))
      }
      return settled
    }
    let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream()
    input = continuation
    try await analyzer.start(inputSequence: stream)
  }

  func feed(_ buffer: AVAudioPCMBuffer) {
    input.yield(AnalyzerInput(buffer: buffer))
  }

  func finish() async throws -> String {
    input.finish()
    try await analyzer.finalizeAndFinishThroughEndOfInput()
    return try await results.value
  }
}
