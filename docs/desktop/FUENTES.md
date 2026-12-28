# Fuentes: lo que dice la carpeta del estudiante

`/__campus/sources` lee la carpeta abierta y encuentra los pasajes que hablan de una pregunta.
Vive en `campus-server` (`src/sources.rs`, `src/sources/text.rs`), así que lo tienen la app de
escritorio y `campus-serve`. En la web `src/lib/sources/client.ts` responde `null` y las notas se
buscan por palabras desde la página (`features/learn/find-notes.ts`).

Todo es derivado: los archivos son la verdad, y el índice se puede borrar. **Nada de esto sale de
la computadora.** Lo que sale es lo que el estudiante pregunta y los pasajes elegidos, hacia el
modelo que eligió; con un modelo de su compu, ni eso.

## Qué lee

| Archivo                     | Con qué                                                                 |
| --------------------------- | ----------------------------------------------------------------------- |
| `md`, `markdown`, `txt`     | Rust, hasta 4 MB                                                        |
| `pdf`                       | PDFKit, página por página; la que no tiene texto se reconoce con Vision |
| `png`, `jpg`, `heic`, `tif` | Vision (español e inglés)                                               |
| `docx`, `doc`, `rtf`, `odt` | `/usr/bin/textutil`, que viene con macOS                                |
| `pptx`                      | Rust: el texto de cada diapositiva                                      |

PDFKit, Vision y el sentido de las frases están en `campus-reader`
(`desktop/native/reader/`), un ayudante en Swift que compila `src-tauri/build.rs` y viaja en
`Campus.app/Contents/MacOS`. Los documentos se leen en otro proceso: uno roto no tira Campus.
La primera vez que Vision reconoce algo, macOS prepara su modelo y tarda unos dos minutos.

Límites: 4.000 archivos, 12 carpetas de profundidad, 300 MB por documento, 1.500 páginas por PDF
y 200 páginas fotocopiadas por documento.

## Lo que escribió un modelo no es una fuente

Una respuesta guardada que vuelve como pasaje hace que la siguiente se cite a sí misma. Por eso todo
lo que Campus guarda escrito por un modelo (una respuesta, una clase, una investigación, el guion de
un audio o un video) empieza con una propiedad:

```text
---
autor: IA

---
```

- El índice y la búsqueda por palabras saltean esas notas (`by_model` en `sources/text.rs`,
  `isByModel` en `src/domain/citations.ts`: leen lo mismo). Las que ya estaban en el índice salen.
- **Si la reescribiste y querés que cuente, borrá esa línea o agregá tu nombre** (`autor: IA, Ana`).
- También sirve al revés: ponésela a cualquier nota que no quieras como fuente.
- El renglón vacío evita que el editor muestre la propiedad como un título.
- El guion que está al lado de su grabación, en `Audios` o `Videos`, no cuenta nunca, tenga o no la
  propiedad.
- Las respuestas y clases guardadas antes del 2026-12-27 no la tienen y siguen contando: por su forma
  no se distinguen con certeza de una nota propia. Agregales la propiedad a mano.

## Cómo busca

Cada pasaje tiene su archivo, su página y su título. Una pregunta se compara por palabras (BM25)
y por sentido (vectores de `NLEmbedding` para español, de Apple), y los dos órdenes se mezclan.
El índice queda en la carpeta de cachés del sistema; un archivo se vuelve a leer solo si cambió.

## API

Todo es `POST` con la misma puerta que la carpeta (`api::admit`): origen, token, verbo y cuerpo.

| Pedido                                     | Respuesta                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `/sync { vault }`                          | empieza a leer lo que cambió, y responde el estado                                        |
| `/state { vault }`                         | `{ reading, done, total, current, files: [{ path, pages, scanned, passages, problem }] }` |
| `/search { vault, query, within?, most? }` | `{ passages: [{ path, page, heading, text }] }`, de 1 a 40. `within`: archivos o carpetas |
| `/open { vault, path }`                    | abre un documento de la carpeta con el programa del estudiante                            |
| `/page { vault, path, page, width }`       | una página de un PDF como imagen; `x-campus-pages` dice cuántas tiene                     |
| `/reveal { vault, path }`                  | muestra el archivo en su carpeta                                                          |

`/open` solo acepta los tipos de la tabla de arriba y adentro de la carpeta: nunca un programa.

## Respuestas con citas

`features/learn/answer.ts` lleva la conversación y `answerer.ts` dice cómo se responde. El método
(buscar, pedir más si no alcanza, responder con números) es el de Open Notebook; ver
`THIRD_PARTY_NOTICES.md`.

1. Campus busca los 8 mejores pasajes y los manda numerados.
2. Si no alcanzan, el modelo pide búsquedas en una línea (`BUSCAR: …`) una sola vez.
3. Cada afirmación lleva `[n]`. Un número que Campus no dio **no se muestra como fuente**.
4. Tocar un número abre las palabras exactas en las que se apoya.

## Investigar

`features/learn/research.ts` y `researcher.ts`. El método es el de Feynman (plan, evidencia,
informe, revisión de cada cita); el programa no se usa, porque pesa 336 MB, pide otra cuenta y
corre comandos sin aislar. Los cuatro pasos los marca Campus, un mensaje cada uno.

- **Índices abiertos, sin cuenta ni clave:** Crossref, Europe PMC y Wikipedia
  (`src/lib/papers/search.ts`). La página les pregunta directo, sin cookies, sin referente y sin
  ningún dato del estudiante: solo viajan las búsquedas. Crossref atiende de a una por vez.
- **La web**, si quien escribe es Claude Code o Codex: `POST /__campus/agent/run` con `web: true`
  (ver `AGENTES.md`). Una página cuenta como fuente solo si Campus vio que el programa la abrió.
- Un trabajo retractado se descarta. Uno que no habla de lo buscado, también (`isAbout`).
- La revisión reemplaza el informe solo si vuelve entero y con citas.
- Funciona con cualquier modelo, también uno de la compu del estudiante: menos fuentes y más
  cortas, porque tiene menos lugar.

Probado el 2026-12-27 contra los índices reales y con un Claude de mentira. **Sin probar:** una
investigación completa con un Claude Code o un Codex de verdad.
