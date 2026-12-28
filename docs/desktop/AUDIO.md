# Audio: `/__campus/voice`

Aprender → Audio: dos personas (Ana explica, Leo estudia) conversan sobre un tema con lo que dice
la carpeta. Todo se graba en la Mac. Ningún texto sale para convertirse en voz.

## Quién habla

| Voz                                 | Cuándo                  | Qué hace falta                             |
| ----------------------------------- | ----------------------- | ------------------------------------------ |
| Las del Mac (`AVSpeechSynthesizer`) | Desde el primer minuto  | Nada. Se eligen las dos mejores en español |
| Ana y Leo, con tonada argentina     | Después de descargarlas | 1,2 GB una vez, Apple Silicon              |

- Motor: `llama-tts`, compilación oficial de llama.cpp (MIT). Modelo: Chatterbox Multilingual V3
  (Resemble AI, MIT). Los tres archivos están fijados por versión, tamaño y SHA-256 en
  `campus-server/src/voice.rs`. Uno que no coincide se borra y no se usa.
- El motor guarda al lado de qué archivo salió (`motor/campus-version`). Si Campus fija otro, el
  viejo cuenta como ausente: se descarga solo el motor y las voces quedan.
- Viven en `~/Library/Application Support/ar.campus.desktop/voces`. Se borran desde Ajustes.
- La tonada sale de dos grabaciones cortas (`desktop/native/voice/people`, CC BY-SA 4.0).
- El motor corre con `sandbox-exec` y sin red.
- Las voces neuronales de Siri **no** se pueden usar: macOS solo se las muestra a los programas de
  Apple. NeuTTS Mini 1 (Neuphonic) quedó afuera porque su descarga pide que cada cuenta acepte los
  términos.

## Contrato

Todo es `POST` con la capacidad de la página. Sin este módulo, el modo Audio no aparece.

| Ruta                          | Cuerpo                                     | Qué hace                                            |
| ----------------------------- | ------------------------------------------ | --------------------------------------------------- |
| `/status`                     | `{}`                                       | Voces, descarga y la última grabación               |
| `/bring`, `/pause`, `/forget` | `{}`                                       | Descargar (sigue desde donde quedó), pausar, borrar |
| `/make`                       | `{vault, title, lines:[{who:0\|1, text}]}` | Graba. `409 busy` si ya hay una                     |
| `/stop`                       | `{}`                                       | La frena, sin dejar nada en la carpeta              |
| `/read`                       | `{vault, path, from?}`                     | Un pedazo de un `.m4a` o `.mp4` de la carpeta       |

`/read` responde 206 con hasta 8 MB desde el byte `from` (0 si falta) y `Content-Range`, y 416
cuando ya no hay más: el servidor nunca tiene el archivo entero en memoria. `readRecording` junta los
pedazos, controla el total y deja de pedir si el estudiante se va.

Queda `Audios/<título>.m4a`, nunca sobre otro. Al lado, la página escribe `<título>.md` con quién
dice qué y cuándo (`src/domain/script.ts`): es una nota común, y también lo que Campus lee para
resaltar la línea que suena. Esa nota no es una fuente: la escribió un modelo, y arriba lo dice
(`autor: IA`, ver `FUENTES.md`).

## Cómo se hace el guion

`src/features/learn/{talk,scriptwriter}.ts`: plan, búsqueda en la carpeta, charla y grabación. Si
la voz falla, se reintenta sin volver a escribir. Antes de grabar, `spoken()` saca las citas y pasa
los signos a palabras.

Una línea que dura mucho más o mucho menos de lo que tarda una persona se graba de nuevo, hasta
tres veces: así se notan las palabras comidas o inventadas.

## Medido el 2026-12-27 (M5, 24 GB)

- 47 s de charla se graban en unos 58 s. Dos voces a la vez tardan más: compiten por la placa.
- Whisper large-v3-turbo transcribió la charla de prueba casi palabra por palabra.
- La "ll" y la "y" suenan "sh" en las dos voces (energía entre 2 y 8 kHz en "yo ya llegué").

**Sin probar:** un guion escrito por un Claude Code, Codex o modelo local de verdad; una Mac de
8 GB; la opinión de alguien que escuche.
