# Agentes y dictado — el puente nativo

Campus puede preguntarle al **Claude Code** y al **Codex** que el estudiante ya tiene
instalados, con su propia sesión, sobre la carpeta abierta; a un **modelo que corra en la
compu** (Ollama, LM Studio o MLX); y puede dictar con el micrófono de
la Mac. Todo vive en `campus-server`, así que lo tienen la app de escritorio y `campus-serve`.
La web y `pnpm dev` no lo tienen: el cliente responde `null`.

| Parte                                       | Qué hace                                                    |
| ------------------------------------------- | ----------------------------------------------------------- |
| `desktop/crates/campus-server/src/agent.rs` | rutas, un trabajo por carpeta, cierre                       |
| `…/agent/cli.rs`                            | dónde están los CLI, sus argumentos, su salida → eventos    |
| `…/agent/local.rs`                          | modelos de la compu: quién escucha y cómo se le habla       |
| `…/agent/paint.rs`                          | una imagen por vez con Codex, para los videos               |
| `…/agent/process.rs`                        | procesos sin shell, con límites, y muerte del árbol entero  |
| `…/agent/events.rs`                         | registro de eventos y espera larga                          |
| `…/agent/dictation.rs`                      | protocolo con el ayudante                                   |
| `desktop/native/dictation/`                 | ayudante en Swift: micrófono, reconocimiento, Groq, Llavero |
| `src/lib/agent/client.ts`                   | cliente tipado, sin React, con las frases en español        |

## API: `/__campus/agent`

Pasa por la misma puerta que la API de la carpeta (`api::admit`), en el mismo orden: origen
(403), token `x-campus-capability` (401), verbo (405), cuerpo (400). Un rechazo es
`{ ok: false, code, error }`.

| Pedido                                                      | Respuesta                                                                                                                                                                                          |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /status`                                               | `{ agents: { claude: { available, version }, codex: …, local: { available, models: [{ id, name, server }] } }, dictation: { local: { available, reason }, groq: { available, hasKey, reason } } }` |
| `POST /run { agent, vault, prompt, model?, resume?, web? }` | `{ runId }`. `vault` es el id de sesión de la carpeta, nunca una ruta. `model` es un id de hasta 80 letras, números y `._-/:`; sin él decide el CLI. 409 `run_in_progress` si ya hay uno           |
| `GET /run/<id>?after=<n>`                                   | espera hasta 20 s: `{ events, done }`                                                                                                                                                              |
| `POST /run/<id>/cancel`                                     | responde cuando el proceso ya no existe                                                                                                                                                            |
| `POST /dictation/start { engine, locale }`                  | `{ id }`                                                                                                                                                                                           |
| `GET /dictation/<id>?after=<n>`                             | igual que un run                                                                                                                                                                                   |
| `POST /dictation/<id>/stop` · `/cancel`                     | terminar y transcribir · descartar                                                                                                                                                                 |
| `PUT /groq-key { key }` · `DELETE /groq-key`                | `{ ok: true }`. No hay forma de leerla                                                                                                                                                             |

Eventos de un run: `session { sessionId }`, `text { text }` (se agrega), `tool { name, detail }`
(qué miró, nunca lo que encontró), `error { code, message }`, `done { ok, reason }`.
De un dictado: `preparing` (Apple está bajando el modelo), `level { level }` de 0 a 1,
`partial { text }` y `final { text }` (texto completo: reemplaza), `error { code }`, `done`.
`done` es siempre el último. `reason`: `completed`, `failed`, `cancelled`, `timeout`,
`output_limit`, `abandoned`, `shutdown`.

## Argumentos exactos

Comprobados con `claude --help` (2.1.357) y `codex exec --help` (0.179.0). El pedido va por
stdin. El directorio de trabajo es la carpeta abierta.

```text
claude --print --input-format text --output-format stream-json --verbose
       --include-partial-messages --restricted --safe-mode --strict-mcp-config
       --disable-slash-commands --no-chrome --tools Read,Grep,Glob
       --permission-mode dontAsk --permission-prompts none [--model <id>] [--resume <uuid>]

codex exec --json --color never --sandbox read-only --skip-git-repo-check
      --ignore-user-config --ignore-rules --strict-config
      -c sandbox_mode="read-only" -c approval_policy="never" -c web_search="disabled"
      -c project_doc_max_bytes=0 -c allow_login_shell=false
      -c shell_environment_policy.inherit="core"
      --disable <apps, plugins, hooks, browser_use, computer_use, multi_agent, …>
      --cd <carpeta> [--model <id>] [resume <uuid>] -
```

- `--restricted` limita Claude a la carpeta e ignora la configuración del usuario y del
  proyecto; `--safe-mode` y `--strict-mcp-config` dejan afuera CLAUDE.md, hooks, plugins,
  skills y servidores MCP. No se pasa `--allowedTools`: da permisos, y leer la carpeta no pide.
- De `--disable` solo se pasan las funciones que esa versión de Codex lista, porque un nombre
  desconocido es un error. Si no se puede obtener la lista, Codex figura como no disponible.
- El entorno se arma de cero: HOME, PATH conocido, idioma, proxy y las carpetas de
  configuración de cada CLI. No pasan claves de API, así se usa la sesión del estudiante.
  `GIT_DIR=/var/empty` evita que git ejecute lo que diga un repositorio ajeno.
- Los CLI se buscan en `~/.local/bin`, `~/.claude/local`, `~/.npm-global/bin`, `~/.bun/bin`,
  `~/.volta/bin`, `/opt/homebrew/bin` y `/usr/local/bin`. Uno instalado con nvm o fnm no aparece.

### Con `web: true`

Para investigar. Un programa que sale a la web no ve la carpeta, ni al revés: lo que diga una
página no puede llegar a los apuntes.

- Corre en una carpeta vacía de Campus (`~/Library/Caches/ar.campus.desktop/investigar`). Si no
  está vacía, no arranca: 409 `web_unavailable`.
- Claude recibe `--tools WebSearch,WebFetch` y el permiso para esas dos, sin `Read`.
- Codex recibe `web_search="live"` y se le apagan `shell_tool`, `unified_exec` y `view_image`: sin
  comandos no puede abrir archivos. Si esa versión no lista `shell_tool`, no sale.
- Los eventos `tool` dicen qué buscó o qué dirección abrió.
- Una conversación no cambia de lado: `resume` con otro `web` que el que la empezó responde 409
  `session_lost`. Codex encuentra una sesión desde cualquier carpeta, con los apuntes que ya leyó.

Comprobado el 2026-12-27 con los dos programas reales contra un servidor de mentira: a Claude le
quedan `WebFetch` y `WebSearch`; a Codex, `web__run` y ningún comando.

## Un modelo en la compu

`local.rs` le pregunta a Ollama (11434), LM Studio (1234) y MLX (8080), siempre en `127.0.0.1`.
Es gratis y nada sale. Los modelos en la nube de Ollama (`-cloud`) y los de vectores no se listan.

- No puede abrir la carpeta: los pasajes van con la pregunta.
- Campus guarda la conversación en memoria (12 como mucho, 40.000 letras cada una). Al cerrarse se
  pierde: `session_lost`.
- Lo que piensa en `<think>` no se muestra.

Límites: 10 minutos, 2 MB de texto, 64 MB de salida, pedido de 200 kB, y 2 minutos sin que
nadie lea (15 s en el dictado). Al cancelar, vencer o cerrar Campus se termina el grupo de
procesos y también los descendientes con grupo propio: Codex le da uno a cada comando. Primero
`SIGTERM`; si a los 2 segundos siguen, `SIGKILL`. Campus retiene `SIGTERM` para poder limpiar al
cerrarse, así que cada hijo la libera antes de arrancar (`signals::release`).

Preguntar de nuevo mientras la anterior se está frenando espera a que termine (`runAgent`). Una
recarga no deja una consulta colgada: la página nueva frena la que dejó la anterior.

## Lo que hay que saber

- **Codex puede leer todo el disco.** Su sandbox de solo lectura impide escribir y usar la red
  desde los comandos, pero no limita qué archivos lee: un apunte malicioso podría pedirle que
  abra algo de afuera de la carpeta, y lo que lee viaja a OpenAI como parte de la conversación.
  Claude, con `--restricted`, no puede salir de la carpeta.
- **Lo que el agente lee sale de la máquina**, hacia Anthropic u OpenAI, con la cuenta y la
  cuota del estudiante. La interfaz tiene que decirlo antes de la primera consulta.
- Cada CLI guarda la conversación en su propio historial (`~/.claude`, `~/.codex`); por eso
  existe `resume`. Las instrucciones globales y las skills de `~/.codex` siguen siendo texto
  que Codex puede leer.
- Si Campus muere sin poder limpiar (`kill -9`), el ayudante de dictado se cierra solo porque se
  le cierra stdin; un CLI puede seguir hasta que intente escribir.
- En Windows los agentes figuran como no disponibles (falta el equivalente del grupo de
  procesos). El dictado es solo para Mac.

## Dictado

- **`local`** usa `SpeechTranscriber` de Apple, que no tiene modo de red. Necesita macOS 26. Para
  `es-AR` Apple ofrece `es-MX`. La primera vez puede bajar el modelo; esa descarga no lleva
  audio. No se usa `SFSpeechRecognizer`, así que no hay a qué caer.
- **`groq`** graba en memoria (WAV de 16 kHz, hasta 10 minutos) y manda el audio a
  `https://api.groq.com/openai/v1/audio/transcriptions` con `whisper-large-v3-turbo`
  ([documentación](https://console.groq.com/docs/speech-to-text), leída el 2026-12-24). No sigue
  redirecciones y no manda silencio. Groq cobra un mínimo de 10 segundos por pedido.
- La clave la guarda y la lee el ayudante, en el Llavero de inicio de sesión
  (`ar.campus.desktop.groq`). Llega por stdin. No pasa por argumentos, entorno ni registros.
- **Permisos y firma.** La app se firma ad hoc: macOS ata el permiso del micrófono y el acceso al
  Llavero a esa compilación exacta. Después de recompilar puede volver a preguntar. Con
  `campus-serve`, el permiso lo pide la Terminal.
- El entorno de ejecución reforzado exige `com.apple.security.device.audio-input`
  (`Entitlements.plist`).

El ayudante lo compila `src-tauri/build.rs` (hace falta Xcode 26) y Tauri lo copia a
`Campus.app/Contents/MacOS/campus-dictation`. `node desktop/scripts/desktop.mjs check` corre
también sus pruebas, sin micrófono ni Groq.

## Clases: "Aprender"

`src/features/learn` usa el mismo puente: no hay rutas nuevas en Rust.

- Quien enseña es el agente elegido en Ajustes → Agentes: Claude Code, Codex o un proveedor con
  clave. Sin ninguno hay una clase de muestra, escrita a mano, que no se guarda.
- `teacher.ts` tiene las instrucciones y el formato de cada paso; `lesson.ts` lleva la clase. Si
  un paso falla o llega vacío, la pantalla ofrece "Probar de nuevo".
- Un agente lee la carpeta por su cuenta. A un proveedor con clave, `find-notes.ts` le manda hasta
  tres notas que hablan del tema, de 6.000 caracteres cada una como mucho. Antes de la primera
  clase se dice qué se envía, igual que en las consultas.
- La clase terminada queda en los datos de estudio (`lessons`) con el día en que vuelve.
- La clase en curso queda en este dispositivo (`kept-lesson.ts`, `localStorage`): tras una recarga,
  Aprender ofrece "Seguir la clase". Una por carpeta o cuenta, las tres últimas, 120.000 letras cada
  una y una semana como mucho. Se borra al terminar, al salir o al descartarla. No guarda claves.
  Al seguir empieza una conversación nueva con lo que se dijo hasta ahí, así que puede seguirla otro.
- El método es medir, armar el plan, enseñar solo lo que falta y practicar. Está inspirado en
  LearnHarness, que es AGPL-3.0: se tomó la idea, no el código.
- Quien enseña dice las ideas del tema con `PLAN:` y de cuál pregunta con `IDEA:`. `pathOf`
  arma con eso el camino de la clase; sin plan quedan los puntos de siempre.
- Cada idea se guarda con cómo salió (`LessonRecord.ideas`) y se ve en Aprender, por materia.
  Tocar una empieza una clase sobre esa idea.
- Probado el 2026-12-26 con Claude Code: cuatro pasos sobre un apunte de prueba, unos 6 s cada
  uno. **Sin probar:** Codex y los proveedores con clave.
