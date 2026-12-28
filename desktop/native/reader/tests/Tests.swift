// No file and no model: how a page becomes text. Run by test.mjs.
import Foundation

private var failed = 0
private func check(_ name: String, _ ok: Bool) {
  print("  \(ok ? "PASS" : "FAIL") \(name)")
  if !ok { failed += 1 }
}

@main
struct Tests {
  static func main() {
    check("sin texto: es una fotocopia", Page.isScanned(" \n 12 . "))
    check("con texto: no lo es", !Page.isScanned("La derivada mide un cambio instantáneo"))

    check("une las líneas de un párrafo", Page.flow("la derivada\nmide  un") == "la derivada mide un")
    check("une una palabra cortada", Page.flow("conti-\nnuidad") == "continuidad")
    check("no une un guion que es menos", Page.flow("f(x) -\nG") == "f(x) - G")
    check("el punto termina el párrafo", Page.flow("Uno.\nDos") == "Uno.\nDos")
    check("la línea vacía también", Page.flow("Uno\n\nDos") == "Uno\nDos")

    let signed = { (v: [Double]) in Vector.pack(v).map { Int8(bitPattern: $0) } }
    check("vector: no depende del largo", signed([1, 1, 1, 1, 1, 1, 1, 1]) == signed([Double](repeating: 9, count: 8)))
    check("vector: conserva el signo", signed([-1, 1, 1, 1, 1, 1, 1, 1])[0] < 0)
    check("vector: nada es nada", Vector.pack([0, 0]).isEmpty)
    exit(failed == 0 ? 0 : 1)
  }
}
