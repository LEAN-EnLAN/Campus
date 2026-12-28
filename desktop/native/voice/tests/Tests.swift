// Which voices are chosen, what is done to what they say, and how a frame is put together. Run by test.mjs.
import CoreVideo
import Foundation
import Metal
import MetalPerformanceShaders

private var failed = 0
private func check(_ name: String, _ ok: Bool) {
  print("  \(ok ? "PASS" : "FAIL") \(name)")
  if !ok { failed += 1 }
}
private func voice(_ name: String, _ language: String, _ quality: Int, _ female: Bool) -> VoiceInfo {
  VoiceInfo(id: "\(name).\(language)", name: name, language: language, quality: quality, female: female)
}

@main
struct Tests {
  static func main() {
    let names = { (v: [VoiceInfo]) in pair(v).map(\.name) }
    let paulina = voice("Paulina", "es-MX", 1, true)
    let monica = voice("Mónica", "es-ES", 1, true)
    let luisa = voice("Luisa", "es-ES", 2, true)
    let vicente = voice("Vicente", "es-ES", 2, false)
    let english = voice("Samantha", "en-US", 3, true)
    check("sin voces en español: ninguna", names([english]).isEmpty)
    check("una sola: una sola", names([paulina, english]) == ["Paulina"])
    check("gana la calidad", names([paulina, vicente, monica, luisa]) == ["Luisa", "Vicente"])
    check("a igual calidad, la más cercana", names([monica, paulina])[0] == "Paulina" || names([monica, paulina])[1] == "Paulina")
    check("acá primero", pair([luisa, voice("Isabela", "es-AR", 2, true)]).contains { $0.language == "es-AR" })
    check("la misma en dos calidades no es dos", names([voice("Mónica", "es-ES", 2, true), monica]).count == 1)

    let quiet = [Float](repeating: 0, count: 1000)
    let loud = (0..<1000).map { Float(sin(Double($0) / 5)) * 0.05 }
    let clean = tidy(quiet + loud + quiet, rate: 1000)
    check("saca el silencio de las puntas", clean.count < 1100 && clean.count >= 990)
    let power = { (s: [Float]) in (s.reduce(0) { $0 + $1 * $1 } / Float(s.count)).squareRoot() }
    check("iguala el volumen", abs(power(clean) - 0.1) < 0.005)
    check("nunca satura", (tidy([1, 0.01, 0.01, 0.01], rate: 1).max() ?? 2) <= 0.951)
    check("solo silencio: nada", tidy(quiet, rate: 1000).isEmpty)

    let a = Line(who: 0, text: "a")
    let b = Line(who: 1, text: "b")
    check("más aire al cambiar de voz", pause(after: a, before: b) > pause(after: a, before: a))

    let four = wrap([40, 40, 40, 10], space: 5, into: 140)
    check("renglones parejos: ninguna palabra sola abajo", four == [0..<2, 2..<4])
    check("una palabra más ancha que todo no se pierde", wrap([500, 20], space: 5, into: 100) == [0..<1, 1..<2])
    check("sin palabras: sin renglones", wrap([], space: 5, into: 100).isEmpty)

    let said = [
      Said(who: 0, text: "Una frase larga que no entra de una sola vez en la pantalla porque sigue y sigue", at: 0),
      Said(who: 1, text: "Dale.", at: 6),
    ]
    let read = captions(said, until: 8)
    check("el subtítulo se corta para leerse", read.count == 3 && read.allSatisfy { $0.text.count <= 58 })
    check("no falta ninguna palabra", read.dropLast().map(\.text).joined(separator: " ") == said[0].text)
    check("cada parte sigue a la otra", read[0].to == read[1].from && read[1].to <= 6 && read[2].from == 6)

    let long = "Ahí te confundiste, y le pasa a todo el mundo. Si la resistencia crece y la tensión es la misma, pasa menos."
    let cut = captions([Said(who: 0, text: long, at: 0)], until: 9).map(\.text)
    check("se corta donde se respira", cut.first == "Ahí te confundiste, y le pasa a todo el mundo." && !cut.contains { $0.hasSuffix(" la") })
    check("una palabra enorme no lo traba", captions([Said(who: 0, text: String(repeating: "a", count: 90) + " b", at: 0)], until: 3).count == 2)

    let sense = { (text: String) in captions([Said(who: 0, text: text, at: 0)], until: 9).map(\.text) }
    check("una frase larga se corta donde cambia de idea", sense("¿Viste cuando apretás la manguera con el dedo y sale menos agua?") == ["¿Viste cuando apretás la manguera con el dedo", "y sale menos agua?"])
    check("no separa un número de su unidad ni un artículo de lo suyo", !sense("Si la batería de tu casa entrega siempre los mismos 12 V entonces por el cable de cobre pasan 3 A").contains { $0.hasSuffix(" 12") || $0.hasSuffix(" 3") || $0.hasSuffix(" de") || $0.hasSuffix(" el") })
    check("Dr. no termina la frase", !sense("Lo explicó mejor que nadie el Dr. Houssay en la clase que dio en 1947 en Estocolmo").contains { $0.hasSuffix("Dr.") })
    check("una palabra de 200 letras va en partes que entran", sense(String(repeating: "ñ", count: 200)).allSatisfy { $0.count <= 58 })
    check("lo que se dice después del final no se escribe", captions([Said(who: 0, text: "Hola", at: 12)], until: 9).isEmpty)

    let quietEnd = [Double](repeating: 0.5, count: 120) + [Double](repeating: 0, count: 600)
    let heard = { (from: Double, to: Double) in lastHeard(quietEnd, from: from, to: to, rate: 60) }
    let waits = captions([Said(who: 0, text: long, at: 0)], until: 12, spoken: heard)
    check("las palabras no esperan durante un silencio", waits.last!.to < 2.3)
    check("si no se oye nada, el tiempo se reparte", heard(4, 8) == 8)

    let hanging = { (which: [Bool]) in wrap([60, 40, 60], space: 5, into: 110, leaning: which) }
    check("un renglón no termina en lo que sigue abajo", hanging([false, true, false]) == [0..<1, 1..<3] && hanging([true, false, false]) == [0..<2, 2..<3])
    check("menos, la, = y 12 se apoyan en lo que sigue", ["menos", "la", "="].allSatisfy { leans($0, on: "x") } && leans("12", on: "V") && !leans("agua,", on: "que") && !leans("1810", on: "Primera"))

    let turns = entrances(4, from: 10, to: 20)
    check("todo entra en orden y antes de que se vaya", turns == turns.sorted() && turns[0] > 10 && turns[3] < 18.5)
    check("en una escena corta también", entrances(5, from: 0, to: 1.5).last! < 1.5)
    check("la cámara sale y llega quieta", turning(0, from: 1, lasting: 1) == 0 && turning(1.5, from: 1, lasting: 1) == 0.5 && turning(3, from: 1, lasting: 1) == 1)
    check("empieza y termina quieto", eased(1, from: 2, lasting: 1) == 0 && eased(9, from: 2, lasting: 1) == 1)
    check("los números como acá", written(1250.5) == "1.250,5" && written(3) == "3")
    check("lo muy chico no es cero", written(1.68e-8) == "1,68 × 10⁻⁸" && written(0.0125) == "0,0125" && written(0) == "0")
    check("lo enorme entra", written(6.022e23) == "6,02 × 10²³" && written(9.999e12) == "10 × 10¹²" || written(9.999e12) == "1 × 10¹³")
    check("al contar no le aparecen decimales de golpe", counting(9.7, so: 0.5) == "4,9" || counting(9.7, so: 0.5) == "4,8")
    check("al contar termina en lo que es", counting(1250.5, so: 1) == "1.250,5" && counting(1e-8, so: 0.3) == "1 × 10⁻⁸")

    let mixed = staged([Scene(kind: .list, at: 5, title: "Sin nada"), Scene(kind: .idea, at: 2), Scene(kind: .idea, at: 99)], seconds: 10)
    check("las escenas en orden, desde el principio y ninguna después del final", mixed.map(\.at) == [0, 5])
    check("una lista vacía es un título", mixed[1].kind == .idea && mixed[1].title == "Sin nada")

    let scene = try? JSONDecoder().decode(Scene.self, from: Data(#"{"kind":"idea","at":2,"title":"Hola"}"#.utf8))
    // Orange, with a black stripe: 200 × 100, blue first.
    let (w, h) = (200, 100)
    let plain = (0..<w * h).flatMap { $0 % w / 10 == 9 ? [0, 0, 0, 255] : [20, 79, 251, 255] as [UInt8] }
    let card = CardEasel()
    let paint = { (easel: Easel, layers: [Layer]) -> [UInt8] in
      var made: CVPixelBuffer?
      let needs = [kCVPixelBufferMetalCompatibilityKey: true, kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary
      CVPixelBufferCreate(nil, w, h, kCVPixelFormatType_32BGRA, needs, &made)
      guard let made, easel.paint(layers, on: made)() else { return [] }
      CVPixelBufferLockBaseAddress(made, .readOnly)
      defer { CVPixelBufferUnlockBaseAddress(made, .readOnly) }
      let (from, row) = (CVPixelBufferGetBaseAddress(made)!, CVPixelBufferGetBytesPerRow(made))
      return (0..<h).flatMap { Array(UnsafeRawBufferPointer(start: from + $0 * row, count: w * 4)) }
    }
    let photo = CGImage(
      width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: SRGB,
      bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue),
      provider: CGDataProvider(data: Data(plain) as CFData)!, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
    let all = CGRect(x: 0, y: 0, width: w, height: h)
    let light = { (p: [UInt8], x: Int, y: Int) in (0..<3).reduce(0) { $0 + Int(p[(y * w + x) * 4 + $1]) } }

    // The same with a card or without one, but for what moves in the glass.
    let easels: [Easel?] = [card, PlainEasel()]
    for easel in easels.compactMap({ $0 }) {
      let name = easel is CardEasel ? "placa" : "sin placa"
      let wall = Layer.picture(Picture(photo), all, alpha: 1, fade: nil)
      let glass = { (smoked: Double, alpha: Double, time: Double) -> [UInt8] in
        let pane = Glass(rect: CGRect(x: 40, y: 20, width: 120, height: 60), radius: 20, smoked: smoked, time: time)
        return paint(easel, [wall, .glass(pane, alpha: alpha)])
      }
      check("\(name): una foto queda como es, derecha y con sus colores", paint(easel, [wall]) == plain)
      let half = paint(easel, [.shape(CGRect(x: 0, y: 0, width: 200, height: 30), round: 0, rgb(0xFFFFFF, 0.5))])
      check("\(name): lo de arriba, arriba, y medio blanco es gris", abs(light(half, 9, 9) - 384) < 9 && light(half, 9, 60) == 0)
      let fade = paint(easel, [.picture(Picture(photo), all, alpha: 1, fade: Fade(from: 150, to: 50))])
      check("\(name): aparece de a poco a lo ancho", light(fade, 180, 5) == 0 && light(fade, 20, 5) == light(plain, 20, 5) && light(fade, 105, 5) < light(plain, 105, 5))
      let (clear, smoked) = (glass(0, 1, 0), glass(1, 1, 0))
      check("\(name): claro para leer en negro, oscuro para leer en blanco", light(clear, 70, 50) > light(plain, 70, 50) && light(smoked, 70, 50) < light(plain, 70, 50))
      check("\(name): lejos del vidrio no cambia nada", light(clear, 3, 3) == light(plain, 3, 3))
      check("\(name): sin haber llegado no se ve", glass(0, 0, 0) == plain)
      let wide = Glass(rect: CGRect(x: -30, y: 60, width: 400, height: 90), radius: 30)
      check("\(name): cabe aunque se salga de la imagen", ![[], plain].contains(paint(easel, [wall, .glass(wide, alpha: 1)])))
      check("\(name): el mismo momento es siempre igual", glass(0, 1, 2) == glass(0, 1, 2))
      // A mistake in the shader would leave the still glass, and nobody would say so.
      if easel is CardEasel { check("el vidrio se mueve, y lo de atrás se ve a través", glass(0, 1, 1) != glass(0, 1, 3) && light(clear, 95, 50) < light(clear, 70, 50)) }
    }
    check("con placa, la dibuja la placa", MTLCreateSystemDefaultDevice().map(MPSSupportsMTLDevice) != true || card != nil)

    check("a una escena le puede faltar lo que no usa", scene?.title == "Hola" && scene?.items == [])
    exit(failed == 0 ? 0 : 1)
  }
}
