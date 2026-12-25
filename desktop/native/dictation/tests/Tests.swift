// No microphone, no recogniser, no Groq. The Keychain item is a made-up value
// under its own service name, removed at the end. Run by test.mjs.
import Foundation

private var failed = 0
private func check(_ name: String, _ ok: Bool) {
  print("  \(ok ? "PASS" : "FAIL") \(name)")
  if !ok { failed += 1 }
}

@main
struct Tests {
  static func main() async {
    check("une segmentos sin espacio", Transcript.join("hola", "mundo") == "hola mundo")
    check("respeta el espacio propio", Transcript.join("hola", " mundo") == "hola mundo")
    check("no separa la puntuación", Transcript.join("hola", ", che") == "hola, che")
    check("primer segmento", Transcript.join("", "hola") == "hola")

    let wav = Audio.wav(Data([1, 2, 3, 4]))
    check("WAV: 44 bytes y los datos", wav.count == 48 && wav.suffix(4) == Data([1, 2, 3, 4]))
    check("WAV: 16 kHz", wav[24..<28] == Data([0x80, 0x3e, 0, 0]))
    let quiet = [Float](repeating: 0, count: 100)
    let loud = [Float](repeating: 1, count: 100)
    check("silencio es 0", quiet.withUnsafeBufferPointer(Audio.level) == 0)
    check("máximo es 1", loud.withUnsafeBufferPointer(Audio.level) == 1)

    let base = CommandLine.arguments[1]
    func ask(_ path: String) async -> Result<String, Failure> {
      do {
        return .success(
          try await Groq.transcribe(
            wav: wav, language: "es", key: "gsk_prueba", endpoint: URL(string: base + path)!))
      } catch { return .failure(error as? Failure ?? .usage) }
    }
    check("Groq: respuesta", await ask("/ok") == .success("hola ñandú"))
    check("Groq: 401", await ask("/401") == .failure(.groqUnauthorized))
    check("Groq: 429", await ask("/429") == .failure(.groqRateLimited))
    check("Groq: 500", await ask("/500") == .failure(.groqFailed))
    check("Groq: no sigue redirecciones", await ask("/redirect") == .failure(.groqFailed))
    check("Groq: respuesta rota", await ask("/broken") == .failure(.groqFailed))
    let nowhere = URL(string: "http://127.0.0.1:1/")!
    do {
      _ = try await Groq.transcribe(wav: wav, language: "es", key: "k", endpoint: nowhere)
      check("Groq: sin red", false)
    } catch { check("Groq: sin red", error as? Failure == .groqOffline) }

    let keychain = Keychain(service: "ar.campus.desktop.test.\(getpid())")
    defer { try? keychain.delete() }
    do {
      check("Llavero: vacío", !keychain.hasKey && keychain.read() == nil)
      try keychain.save("uno")
      try keychain.save("dos")
      check("Llavero: guarda y reemplaza", keychain.hasKey && keychain.read() == "dos")
      try keychain.delete()
      try keychain.delete()
      check("Llavero: borra", !keychain.hasKey)
    } catch { check("Llavero: \(error)", false) }

    try? keychain.delete()
    exit(failed == 0 ? 0 : 1)
  }
}
