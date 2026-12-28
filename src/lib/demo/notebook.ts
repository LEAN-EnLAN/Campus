import type { VaultAccess } from '@/lib/vault/vault-access'

/**
 * The notebook of the demo student: a few class notes on the subjects they are taking.
 * What they say is the subject itself (a Jacobian, a scheduler), never something about the
 * faculty: no professor, no room, no date that is not ours.
 */

const ANALISIS = 'Análisis Matemático II'
const SISTEMAS = 'Sistemas Operativos'
const PARADIGMAS = 'Paradigmas de Programación'

const polar = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="640" viewBox="40 -120 1000 640" font-family="-apple-system, Segoe UI, sans-serif" font-size="22">
<rect x="40" y="-120" width="1000" height="640" fill="#fbfaf7"/>
<g stroke="#1d1d1f" stroke-width="2.5" fill="none" stroke-linecap="round"><path d="M120 440h720M160 480V-90"/></g>
<path d="M160 440 616 212A510 510 0 0 0 521 79L160 440Z" fill="#ff5a1f" opacity=".12"/>
<path d="M428 306 616 212A510 510 0 0 0 521 79L372 228A300 300 0 0 1 428 306Z" fill="#ff5a1f" opacity=".82"/>
<g stroke="#1d1d1f" stroke-width="2" fill="none"><path d="M160 440 616 212M160 440 521 79" stroke-dasharray="7 7"/><path d="M670 440A510 510 0 0 0 160 0" opacity=".35"/><path d="M460 440A300 300 0 0 0 160 140" opacity=".35"/><path d="M250 440a90 90 0 0 0-9.500-40"/></g>
<g fill="#1d1d1f"><text x="262" y="424">θ</text><text x="636" y="206">r dθ</text><text x="432" y="126">dr</text><text x="720" y="400" fill="#b23608">dA = r dr dθ</text></g>
</svg>`

const notes: Record<string, string> = {
  [`${ANALISIS}/Integrales dobles.md`]: `---
tags: [parcial, integrales]
unidad: Unidad 3
---

La integral doble suma $f$ sobre una **región del plano**. Si la región es rectangular, el orden de integración no cambia el resultado.

$$
\\iint_R f(x,y)\\,dA = \\int_a^b \\int_c^d f(x,y)\\,dy\\,dx
$$

## Pasar a polares

Cuando aparece $x^2+y^2$, casi siempre conviene. El área deja de ser un cuadradito: es un ==pedazo de corona==.

![[Área en polares.svg|560]]

> [!importante] No olvidar el jacobiano
> En polares es $r$, y va siempre: $dA = r\\,dr\\,d\\theta$.

## Qué cambio usar

| Región | Cambio | Jacobiano |
| --- | --- | :---: |
| Círculo | Polares | $r$ |
| Elipse | Polares con semiejes | $abr$ |
| Paralelogramo | Lineal | $1/\\lvert\\det A\\rvert$ |

## Para el parcial

- [x] Fubini en rectángulos
- [x] Regiones tipo I y tipo II
- [ ] Guía de polares, hasta el 12
- [ ] Repasar [[Derivadas parciales]]
`,
  [`${ANALISIS}/Derivadas parciales.md`]: `---
tags: [parcial]
---

Se deriva respecto de una variable y las otras quedan quietas.

$$
\\frac{\\partial f}{\\partial x} = \\lim_{h \\to 0} \\frac{f(x+h, y) - f(x, y)}{h}
$$

> [!teorema] Schwarz
> Si las derivadas segundas cruzadas son continuas, son iguales: $f_{xy} = f_{yx}$.

## Gradiente

Apunta hacia donde la función más crece, y es perpendicular a las curvas de nivel.

Lo uso en [[Integrales dobles]].
`,
  [`${SISTEMAS}/Planificación de procesos.md`]: `---
tags: [parcial]
---

El planificador decide qué proceso usa la CPU y por cuánto tiempo.

## Algoritmos

1. **FCFS**: por orden de llegada. Un proceso largo frena a todos.
2. **SJF**: primero el más corto. Da la menor espera promedio, pero hay que conocer la duración.
3. **Round robin**: un *quantum* para cada uno.

> [!pregunta] ¿Y si el quantum es muy chico?
> Se va el tiempo en cambios de contexto.

Un proceso que nunca llega a ejecutarse sufre [[Inanición]].
`,
  [`${PARADIGMAS}/Orden superior en Haskell.md`]: `Una función que recibe o devuelve otra función.

\`\`\`haskell
aplicarDos :: (a -> a) -> a -> a
aplicarDos f x = f (f x)

sumaDeCuadrados = sum . map (^2) . filter even
\`\`\`

- \`map\` transforma cada elemento
- \`filter\` se queda con los que cumplen
- \`foldr\` junta todo en un solo valor
`,
}

export async function fillNotebook(access: VaultAccess): Promise<void> {
  await access.addFile(
    'Adjuntos/Área en polares.svg',
    new Blob([polar], { type: 'image/svg+xml' }),
  )
  // The last one written is the first one seen.
  for (const [path, contents] of Object.entries(notes).reverse())
    await access.writeNote(path, contents, null)
}
