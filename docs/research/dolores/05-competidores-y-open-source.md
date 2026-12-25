# Competidores nuevos, código abierto y gastos de cursar

Fecha: 2026-12-24. Continúa [03-alternativas-y-demanda.md](03-alternativas-y-demanda.md) y
[04-productos.md](04-productos.md); lo que ya está ahí no se repite, salvo para corregirlo.

**Límite principal: no instalé ni ejecuté nada.** De los productos leí sus páginas; de los repos, el README,
la licencia y, donde lo digo, el código. "Hace X" significa "dice que hace X", salvo que cite el código.

Marcas: **[P]** leí la página o el README. **[C]** leí código. **[B]** solo resumen del buscador, sin confirmar.
**[03]** / **[04]** viene de esos informes. **[inferencia]** es lectura mía. Estrellas y fechas: GitHub, 24 dic 2026.

## 1. Quién ya hace cada pieza de Campus

| Pieza de Campus                                                 | Quién se acerca más                                                                                                                                                                                                                                                                  | En qué se diferencia                                                                                                                                                                                                    | ¿Libre?              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **Cuota constante con colchón** (500 en 15 de 20 noches = 33,3) | [Beeminder](https://help.beeminder.com/article/55-what-is-safety-buffer) [P]: ritmo fijo y días de margen. [Poro](https://poroapp.com/revision-planner/) [P]: muestra los días que sobran. [ReadSprint](https://readsprint.app/tools/daily-reading-planner) [P]: reserva días libres | Beeminder cobra si fallás. Poro cuenta días, no cantidad por día. ReadSprint es una calculadora suelta. **No encontré ninguno que junte las tres cosas: cantidad por noche, número que no sube y colchón que se gasta** | Sí, como combinación |
| Cantidad + fecha = porción diaria                               | [Todait](https://todait.com/) [P], PagePace [P]                                                                                                                                                                                                                                      | **Cuando fallás, el número sube**: reparten lo pendiente en los días que quedan                                                                                                                                         | No                   |
| Elegir qué cede cuando no entra                                 | [ClassTrack](https://classtracks.app/blog/behind-on-study-plan/) [P]: más por día, menos temas o más plazo                                                                                                                                                                           | Son las mismas tres salidas que ya tiene Campus                                                                                                                                                                         | No                   |
| Bloques que aprenden cuánto aguantás                            | Focus Trainer (App Store) [P]: "auto-adjusting focus intervals"                                                                                                                                                                                                                      | Alarga las sesiones de a poco. Campus sube o baja según cómo te fue                                                                                                                                                     | A medias             |
| Mensaje de cuándo podés aflojar                                 | Nadie nuevo. Siguen Shovel, Maxi y miFACU [04]                                                                                                                                                                                                                                       | Ninguna ficha de las que leí ofrece decir "hoy descansá"                                                                                                                                                                | **Sí**               |
| Finales ordenados                                               | [Regu](https://github.com/Facundo-Gauna/Regu) [C]: dice qué podés rendir, con el artículo                                                                                                                                                                                            | No ordena cuál conviene primero                                                                                                                                                                                         | A medias             |
| Notas Markdown en carpeta propia                                | Obsidian [04] y sus complementos (sección 4)                                                                                                                                                                                                                                         | Hay que armarlo                                                                                                                                                                                                         | No                   |
| Agentes locales (Claude/Codex)                                  | [PAIDEIA](https://github.com/TaewoooPark/PAIDEIA) [P]: complemento de Claude Code, con edición para Codex, sobre la carpeta de la materia                                                                                                                                            | No sabe tu plan, tus finales ni tu horario                                                                                                                                                                              | No                   |

### La cuota constante, en detalle

- **Todait es el rival más parecido y hace lo contrario.** Su ficha: "It says 16 pages: yesterday spread across
  the days left, not dumped onto tomorrow." Su web lo llama "a slightly larger but still-finishable plan for
  today". Solo iPhone y iPad, salió en junio de 2026 y no tenía calificaciones en Argentina.
- **Beeminder es el antecedente más viejo.** Define el margen como "the time left before you derail on your goal,
  assuming no extra data is added". La idea es la misma; el tono es de castigo, con plata en juego.
- **Poro es el que mejor muestra el colchón**: "exactly how much wiggle room they have", más un estado a
  tiempo o atrasado. Dice tener 100.000 descargas (dato propio).
- **ReadSprint lo muestra con un ejemplo**: si te atrasás, usar el día libre mantiene la meta en 21 páginas;
  conservarlo la sube a 25. Es la decisión que Campus toma por vos.

**El costo de la regla de Campus [cálculo propio].** Repartir 500 en las 20 noches arranca en 25 por noche. Campus
pide 33,3 desde la primera. Si faltás 5 noches, los dos métodos terminan en 33,3; si no faltás, Campus termina 5
noches antes. Conviene decirlo así al crear el plan, porque de entrada se ve más pesado que la competencia.

## 2. El repo que pasaste: student-life-dashboard ("Desklight")

[py-amine/student-life-dashboard](https://github.com/py-amine/student-life-dashboard) [C]. 8 estrellas.
Primer y último movimiento: 24 y 28 de abril de 2026. **Sin licencia**, así que no se puede copiar código.

- **Qué es:** HTML, CSS y JavaScript sueltos (unas 5.600 líneas), datos en el navegador, sin servidor.
- **Qué hace:** ocho pantallas: tablero, agenda, estudio, tareas, presupuesto, ánimo, diario y ajustes.
- **Qué no tiene:** cuota de estudio, correlativas, ni horario que se repita cada semana.
- **Gastos:** presupuesto mensual, categorías (comida, transporte, facultad, salud…) y cuánto podés gastar por
  día. Es una app de plata personal metida en el tablero: un gasto no se puede atar a una materia.

**Tu lectura se sostiene, con un matiz.** Es ambicioso en cantidad de temas, no en profundidad: ningún módulo sabe
del otro. Tener ánimo, diario y plata al lado del estudio no ayuda a decidir qué hacer esta noche.

**Qué sirve como idea:** ocultar tarjetas del tablero, y exportar e importar todo en un archivo.

## 3. Código abierto: qué se puede reutilizar

Regla de Campus ([open-source-reuse.md](../open-source-reuse.md)): MIT, ISC, BSD y Apache se pueden copiar con aviso;
GPL y AGPL son solo referencia; sin licencia, nada.

### Conviene mirar primero

| Proyecto                                                                                      | Licencia | Último cambio | Stack                          | Para qué serviría                                                                                                                      |
| --------------------------------------------------------------------------------------------- | -------- | ------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) (927★)                           | **MIT**  | 2026-12-23    | TypeScript                     | Repaso espaciado. Se instala como dependencia, no hay que copiarlo                                                                     |
| [Regu](https://github.com/Facundo-Gauna/Regu) (1★)                                            | **MIT**  | 2026-12-22    | TypeScript, Preact             | Formato de reglas de cátedra con archivo, sección, cita textual y dudas. Motor de la Ordenanza 1549 para contrastar con el nuestro [C] |
| [StudyDesk](https://github.com/Limecore-Studio/StudyDesk) (38★)                               | **MIT**  | 2026-12-24    | React 19, JavaScript, Supabase | Compromisos fijos cada 1 a 4 semanas: sirve para **turnos de trabajo rotativos** (`src/lib/commitments.js`) [C]                        |
| [obsidian-spaced-repetition](https://github.com/st3v3nmw/obsidian-spaced-repetition) (2.644★) | **MIT**  | 2026-12-23    | TypeScript                     | Escribir tarjetas dentro de una nota Markdown, en un formato que ya se usa                                                             |
| [pomotroid](https://github.com/Splode/pomotroid) (5.675★)                                     | **MIT**  | 2026-10-09    | Rust, Tauri                    | Referencia de temporizador de escritorio                                                                                               |
| [UniMCP](https://github.com/HyNuwa/UniMCP) (1★)                                               | **MIT**  | 2026-11-09    | TypeScript                     | Conecta Claude o ChatGPT con el aula virtual; lista la de UTN Rosario                                                                  |
| [utn-mcp](https://github.com/nialvape/utn-mcp) (14★)                                          | **ISC**  | 2026-11-25    | TypeScript                     | Lo mismo, solo UTN. Ya estaba en 03; sumo la licencia                                                                                  |
| [PAIDEIA](https://github.com/TaewoooPark/PAIDEIA) (96★)                                       | **MIT**  | 2026-07-11    | Instrucciones Markdown, Python | Simulacros, errores repetidos y hoja resumen desde tus apuntes                                                                         |

**Cuidado con UniMCP y utn-mcp:** piden usuario y contraseña de la facultad y pueden entregar trabajos. Guardar esas
credenciales está fuera del alcance de Campus. Que cada estudiante los conecte a su agente, si quiere.

### Correlativas y plan de carrera

La oferta está saturada: buscar "correlativas" en GitHub devuelve 326 repos.

| Proyecto                                                                            | Universidad                 | Licencia | Último cambio | ¿Reutilizable?                    |
| ----------------------------------------------------------------------------------- | --------------------------- | -------- | ------------- | --------------------------------- |
| [sysacad-lindo-codigo](https://github.com/IgnacioLurati1/sysacad-lindo-codigo) (2★) | **UTN Rosario**             | AGPL-3.0 | 2026-11-21    | No, solo referencia               |
| [tracker-ing-sist](https://github.com/martin-ratti/tracker-ing-sist) (0★), en 03    | **UTN Rosario**             | Ninguna  | 2026-12-16    | No                                |
| [FIUBA-Map](https://github.com/FdelMazo/FIUBA-Map) (170★), en 03                    | UBA Ingeniería              | MIT      | 2026-12-11    | Sí: grafo en React y TypeScript   |
| [modern-sysacad](https://github.com/inakigarcia1/modern-sysacad) (16★)              | UTN                         | MIT      | 2026-06-11    | Sí, es una extensión de navegador |
| [correlativas-itba](https://github.com/Secreto31126/correlativas-itba) (2★)         | ITBA                        | MIT      | 2026-12-23    | Sí, pero en Svelte                |
| [Plan-de-Estudios](https://github.com/Petercantropvs/Plan-de-Estudios) (0★)         | UNLP Astronomía y Geofísica | GPL-3.0  | 2026-11-27    | No                                |
| [FCEFyN_Planner](https://github.com/xrickbrizz/FCEFyN_Planner) (0★)                 | UNC Ingeniería              | Ninguna  | 2026-07-26    | No                                |
| [correlativas_lsi](https://github.com/1Hagi/correlativas_lsi) (12★)                 | UNNE                        | Ninguna  | 2026-06-19    | No                                |
| [organizador-fiuba](https://github.com/lugfi/organizador-fiuba) (15★)               | UBA Ingeniería              | GPL-3.0  | 2019          | No                                |

**sysacad-lindo-codigo es competencia directa en Rosario.** Es una extensión que rediseña el Sysacad de esa
facultad. Trae "¿Y si la saco?" (suponer que aprobás una materia y ver qué se abre), "Lo que más te frena" y el
cursado por etapas [P]. Tiene la ventaja de leer los datos en la propia página, sin que cargues nada.

### Tableros, planificadores y foco

| Proyecto                                                            | Licencia                       | Último cambio | Qué resuelve                                                                        | ¿Reutilizable?            |
| ------------------------------------------------------------------- | ------------------------------ | ------------- | ----------------------------------------------------------------------------------- | ------------------------- |
| [StudyNexus](https://github.com/jubayerprantor/StudyNexus) (14★)    | GPL-3.0                        | 2026-12-23    | **El stack más parecido** (Tauri, Rust, SQLite, React): hoy, foco, temario, horario | No, solo referencia       |
| [Synapse](https://github.com/vincenzo-afk/Synapse) (39★)            | MIT                            | 2026-10-18    | Hábitos, tareas, ejercicio y finanzas. El mismo exceso que Desklight                | Sí, pero no lo haría      |
| [studyatrium](https://github.com/lukislp/studyatrium) (12★)         | AGPL-3.0                       | 2026-12-23    | Planificador que busca huecos libres (C#)                                           | No                        |
| [orbit](https://github.com/amirr-kdm/orbit) (11★)                   | MIT                            | 2026-12-18    | Foco con niveles y planetas (Swift). Gamificación: fuera de alcance                 | No aplica                 |
| [notcooked](https://github.com/juliangonzalez-tech/notcooked) (43★) | Ninguna                        | 2026-10-29    | Tablero de estudio                                                                  | No                        |
| [StudyPlanner](https://github.com/vitchyr/StudyPlanner) (62★)       | Ninguna                        | 2021          | Repasar al día, a la semana y al mes                                                | No                        |
| [circles](https://github.com/devsoc-unsw/circles) (72★)             | AGPL con cláusula no comercial | 2026-11-02    | Plan de carrera, Sídney                                                             | No                        |
| [Focuser](https://github.com/aadeshrao123/Focuser) (101★)           | MIT                            | 2026-11-04    | Bloquear sitios que distraen (Rust)                                                 | Sí, si alguna vez se pide |

**No encontré código abierto con cuota constante y colchón.** Lo más cercano es el contador diario de StudyDesk, que
no sabe de fechas ni de días de margen [C]. La búsqueda no fue exhaustiva. Lo propio de Campus
(`study-plan.ts`) no tiene de dónde copiarse, y tampoco lo necesita.

**A descartar:** [engram](https://github.com/nagisanzenin/engram) (1.507★) parece MIT, pero su licencia excluye a
Claude de forma expresa ("MIT + NO CLAUDE"). No conviene usarlo ni copiarlo.

**Falta en casa:** Campus es público y no tiene archivo de licencia. Hoy, legalmente, nadie puede reutilizarlo.

## 4. Competidores que no estaban en 03 ni 04

### Argentina

| Producto                                                                                                                                         | Qué hace                                                                                           | Alcance                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [Mi Carrera](https://play.google.com/store/apps/details?id=com.sangenelo.miCarreraApp&hl=es&gl=AR) [P]                                           | Plan cargado a mano, promedio, cuánto falta para recibirte, horarios, parciales, opiniones, logros | **El de más uso visible: 10 mil+ descargas, 4,4 con 194 reseñas.** |
| [Cursando](https://play.google.com/store/apps/details?id=com.cursandoapp&hl=es) [P]                                                              | Correlativas, notas, promedio, asistencias, horario y aula                                         | UNSa y UCASal. 100+ descargas                                      |
| [Autorregular](https://eleconomista.com.ar/actualidad/investigadores-conicet-uba-crearon-una-app-evitar-abandono-universitario-n98474) [P, nota] | Test de CONICET y UBA: perfil de cómo estudiás y recomendaciones                                   | Play Store. No planifica                                           |
| [UniMCP](https://github.com/HyNuwa/UniMCP) [P]                                                                                                   | Le preguntás a tu agente qué hay que entregar o qué nota te pusieron                               | Decenas de campus argentinos; Guaraní solo en algunos              |

EDUROAD y Plania aparecen en buscadores con hojas de ruta de correlativas [B], pero no pude leer sus sitios.

### Latinoamérica

| Producto                                                                                 | País                          | Qué suma                                                                                                            |
| ---------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [Gradiag](https://play.google.com/store/apps/details?id=gradiag.com&hl=es) [P]           | Colombia                      | Historial pegando texto, armador de horarios, simulador de promedio, reseñas de docentes verificadas. 50+ descargas |
| [Pensual](https://play.google.com/store/apps/details?id=com.vainacode.pensual&hl=es) [P] | Rep. Dominicana               | Plan y horarios sin choques. 3,8 con 768 reseñas: el de más reseñas de la región que vi                             |
| [UniversidApp](https://apps.apple.com/cl/app/universidapp/id6824690238) [P]              | Chile                         | **Subís el programa y lee evaluaciones, fechas y ponderaciones; vos revisás antes de guardar.** 10 calificaciones   |
| [Unimalla](https://play.google.com/store/apps/details?id=com.unimalla.app&hl=es_CL) [P]  | Chile, sin confirmar          | Malla y entregas, sin conexión. 1 K+ descargas                                                                      |
| [Mi Malla](https://play.google.com/store/apps/details?id=com.mimalla.mi_malla&hl=es) [P] | Perú (país del desarrollador) | Horario, notas y predicción. 50+ descargas                                                                          |

En México y Uruguay no encontré ninguno comparable. En las fichas de estas dos tablas no vi cuota diaria de estudio,
gastos ni descanso.

### Agentes sobre tu carpeta de apuntes

Acá hay más competencia de la que registraban 03 y 04.

- **[PAIDEIA](https://dev.to/taewooopark/i-built-paideia-a-local-first-claude-code-plugin-for-studying-from-your-own-course-materials-5c5k)** [P]:
  guarda todo "as plain Markdown files inside your course folder". Detecta patrones de examen y errores que repetís.
- **[Exam Companion](https://community.obsidian.md/plugins/exam-companion)** [P]: complemento de Obsidian, MIT, 64
  descargas. Carpeta, fecha y minutos por día; escribe el plan y toma un cuestionario con un modelo local.
- **[Chronote](https://community.obsidian.md/plugins/chronote)** [P]: 531 descargas. Repaso espaciado sobre notas y un
  chat que sabe qué te toca repasar y qué exámenes vienen.
- **[learn-faster-kit](https://github.com/hluaguo/learn-faster-kit)** [P]: 418★, MIT. Tutor para Claude Code y Codex.

Ninguno dice conocer correlativas, regularidad, trabajo ni finales. **Lo que Campus tiene para darle a un agente es
ese contexto** [inferencia].

## 5. Gastos de cursar

**La evidencia es débil. Cursar cuesta; que alguien quiera anotarlo, casi no aparece.**

### Lo que sí está documentado

- **Tu ejemplo de las fotocopias es realista.** La Defensoría del Pueblo de Córdoba, octubre de 2026: "Un apunte de 200
  páginas cuesta unos $ 12.667, como único gasto en educación de los perfiles que cursan en universidades públicas."
  ([Sur Santiago](https://sursantiago.com.ar/noticias/2026/10/29/un-estudiante-universitario-necesita-1-321-000-promedio-por-mes-para-vivir-en-cordoba)) [P]
- **Pero pesa poco en el total:** cerca del 1,6 % de los $ 780.864 mensuales del perfil bajo [cálculo propio].
- **El transporte pesa más y varía mucho:** de $ 17.200 a $ 243.635 por mes, misma fuente. En Santa Fe el
  [boleto educativo](https://www.santafe.gob.ar/boletoeducativo/preguntas) cubre dos viajes diarios [P].
- **En las privadas manda el arancel:** unos $ 945.129 por mes en promedio, misma fuente.

### Lo que no aparece

- En UTNianos preguntan **dónde sale más barato**: ["Donde hacer Impresiones/fotocopias economicas?"](https://www.utnianos.com.ar/foro/tema-donde-hacer-impresiones-fotocopias-economicas)
  (2013) y [el precio en el CEIT](https://www.utnianos.com.ar/foro/tema-precio-impresiones-ceit-fotocopiadora) (2010) [P].
  Son hilos viejos. **En lo que leí, nadie pide llevar la cuenta.**
- De las 4.266 reseñas de apps juntadas para 04, encontré solo dos que mezclan estudio y finanzas, las dos de Notion.
- Tampoco encontré una app argentina para estudiantes con gastos de cursada. Puede ser un hueco o falta de demanda; con
  esto no se puede saber.

### Quién lo resuelve hoy

Apps generales de gastos y Splitwise para dividir [B]. Maxi junta horas trabajadas y sueldo [04]. Desklight y Synapse
traen un módulo genérico. En GitHub hay alguno para estudiantes, como [payback](https://github.com/jxxe/payback)
(142★, sin licencia, parado desde enero de 2024).

### La versión mínima que tendría sentido

Tu instinto es bueno: sección aparte, solo gastos de cursar.

- **Se carga en una línea:** monto, concepto (apuntes, transporte, trámite o arancel) y materia, si corresponde.
- **Muestra dos números:** total del cuatrimestre y total por materia.
- **No lleva** presupuesto, comida, salidas, bancos, gráficos ni lugar en Hoy.

**Antes de construirla, probala sin código:** anotá tus gastos en una nota durante un mes y pedile lo mismo a cinco
personas. Si a la tercera semana la mayoría sigue, vale la pena. Los números de la prueba son criterio mío.

**Hay algo cercano con más valor [inferencia]:** el boleto educativo tiene requisitos (haber aprobado al menos una
materia el año anterior, salvo ingresantes) y período de inscripción. Avisar esa fecha
puede ahorrar plata; anotar un gasto ya hecho, no.

## 6. Qué cambiaría en el producto

1. **Vender que el número no sube**, no que calcula una cuota. La cuota ya la hacen otros. Mostrar el colchón en
   días, como Poro, y avisar de entrada que se pide un poco más para poder faltar.
2. **No construir otro tutor.** PAIDEIA y los complementos de Obsidian ya trabajan sobre Markdown. Campus debería
   dejar en la carpeta un contexto claro (plan, finales, horario, colchón) para que lo lea cualquier agente.
3. **No competir por el simulador de correlativas.** Es necesario, pero ya hay dos proyectos activos solo en UTN
   Rosario. Lo que nadie tiene es el Hoy que cruza trabajo, cursada y descanso.
4. **Sumar turnos rotativos** a la semana típica, si todavía no están. La lógica de StudyDesk es MIT.
5. **Leer el programa de la materia y pedir confirmación**, como UniversidApp. Reduce la carga manual, que es la
   ventaja de la extensión de Rosario.
6. **Gastos: esperar.** No entra en la próxima versión sin la prueba de arriba.

## 7. Límites

- No probé ninguna app ni repo: las funciones son las que declaran. Pocas estrellas no prueban poco uso.
- Reddit bloquea la lectura automática y no lo rodeé. Es probable que falten quejas sobre gastos.
- Las licencias las leí en el archivo de cada repo clonado (modern-sysacad, FIUBA-Map, ts-fsrs y demás de la
  sección 3). Para pomotroid, Focuser, FCEFyN_Planner, Plan-de-Estudios, correlativas_lsi, organizador-fiuba y
  payback uso lo que informa GitHub. Antes de copiar algo, hay que volver a mirarlas.
- Los precios argentinos son de octubre de 2026 y envejecen rápido.
