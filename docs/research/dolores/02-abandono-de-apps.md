# Por qué los estudiantes abandonan planners y apps de estudio

Fecha: 2026-12-24. Investigación de escritorio; no se entrevistó a nadie.

## Cómo leer la evidencia

**Reddit quedó afuera por completo.** No hay una sola cita de r/EngineeringStudents, r/college, r/csMajors, r/Notion, r/ObsidianMD, r/GetStudying ni r/ADHD (ver sección 5). El peso recae en reseñas de App Store, Hacker News (HN), tres estudios y UTNianos.

| Fuente               | Qué es                                                                                           | Sesgo principal                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Reseñas de App Store | 893 reseñas de 7 planners para estudiantes (EE. UU. y Reino Unido, 2009–2026); 281 de 3★ o menos | Sobrerrepresenta bugs, precios y enojo. **Quien deja de abrir la app en silencio no escribe reseña** |
| HN                   | Hilos y comentarios sueltos                                                                      | Programadores, mayoría ya egresados, que recuerdan la facultad                                       |
| Estudios             | Utah 2021 (n=19 posgrado), Uppsala 2024 (tesis, primer año), Structured 2026 (957 usuarios)      | Muestras chicas o autoseleccionadas; el tercero incluye autores de la propia app                     |
| UTNianos             | 3 hilos (2019, 2022, 2024)                                                                       | Pocas voces, solo UTN                                                                                |

- **[P]** = leí la página, el PDF o el registro de la API. **[S]** = solo extracto del buscador.
- Los conteos de reseñas parten de una búsqueda por palabras clave que después revisé a mano leyendo fragmentos. Los hizo una sola persona, son aproximados y una reseña puede contar en varias causas. Sirven para ordenar, **no son tasas de abandono**.
- Apps: My Study Life (MSL), Pocket Schedule, myHomework, iStudiez Pro, Power Planner, School Assistant y Shovel. Las reseñas se citan por app, fecha e id del feed público de Apple.

## 1. Causas de abandono, ordenadas por evidencia

| #   | Causa                                                                                     | Evidencia                                                                                         | Fuerza                                                    | Consecuencia de diseño para Campus                                                          |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | **La app se rompe o cambia bajo los pies** (rediseño, sync muerto, desarrollador ausente) | ~35 reseñas contra rediseños, casi todas de MSL; ≥14 de iStudiez por sync, login o soporte caídos | Fuerte, pero concentrada en dos apps                      | No rediseñar a mitad de cuatrimestre. Todo dato en archivos legibles sin Campus             |
| 2   | **Cobrar lo básico**, sobre todo lo que antes era gratis                                  | ~36 reseñas, 5 apps; 3 hilos de HN                                                                | Fuerte                                                    | Núcleo gratis sin tope de tareas. No planificar ingresos sobre el estudiante                |
| 3   | **Carga manual y configuración inicial**                                                  | ~18 reseñas, 4 apps; 3 hilos de HN; tesis de Uppsala                                              | Fuerte                                                    | Valor antes de cargar nada: plan precargado, pegar un cronograma y revisar, repetición real |
| 4   | **Pérdida de lo cargado**                                                                 | ~16 reseñas claras, 6 apps                                                                        | Fuerte                                                    | Backup automático, restauración probada, migraciones que nunca borran                       |
| 5   | **No supera a calendario + notas + papel**                                                | Utah; Uppsala; 1 reseña muy explícita; 3 hilos de HN                                              | Media-fuerte                                              | Convivir: exportar/suscribir ICS, texto libre. No exigir mudanza total                      |
| 6   | **El modelo no encaja con la cursada real**                                               | ~11 reseñas, 4 apps                                                                               | Media                                                     | Períodos, comisiones, rotaciones y materias editables; nunca listas cerradas                |
| 7   | **Abandono silencioso: planificar no era el problema**                                    | Structured; 1 experimento con 6–7 alumnos; HN                                                     | Media (directa sobre tareas, indirecta sobre estudiantes) | Hoy debe servir tras dos semanas de ausencia, sin castigo ni pila de vencidos               |
| 8   | **Avisos que fallan o no dicen nada útil**                                                | ~7 reseñas, 4 apps                                                                                | Media-débil                                               | Pocos avisos, sobre fechas reales. Nada motivacional                                        |
| 9   | **Estacionalidad y egreso**                                                               | 1 fundador y 1 comentario en HN; blogs de proveedores                                             | Débil                                                     | Tratar cada inicio de cuatrimestre como un alta nueva                                       |

### Citas por causa

**1. Rediseño o abandono del producto**

- "i used this app for 7 years through high school and college. the recent update has made it unusable." — MSL, 2026-02-11, id 13738295097 [P]
- "this last update made it so unusable that I switched to a different planner app" — MSL, tras una década de uso, 2024-08-20, id 11632525391 [P]
- "It worked because it was simple." — MSL, 2024-08-23, id 11645502881 [P]
- "The cloud syncing no longer works, rendering the lifetime subscription I bought useless." — iStudiez, casi 7 años de uso, 2025-01-07, id 12158314408 [P]

**2. Precio**

- "it starts telling me 5 free tasks remaining? It's a glorified calendar what could I possibly need to pay for." — MSL, 2026-06-02, id 14137924073 [P]
- "We are broke college kids. Why make us pay for one more thing?" — Pocket Schedule, 2020-01-22, id 5436359746 [P]
- "Turns out people don't want to pay for that, even at $2/mo." — creador de una app de tareas general, 2026-10-19, [HN](https://news.ycombinator.com/item?id=50158212) [P]

**3. Carga y configuración**

- "after waisting over 2 HOURS attempting to set up her class schedule, I finally bowed out!" — MSL, familiar de una alumna, 2026-08-17, id 14440146185 [P]
- "the amount of manual input necessary is too time consuming and not worth the poor quality of this app" — MSL, 2024-12-03, id 12020257484 [P]
- "Initial setup is way too complicated and takes too much time." — Shovel, 2019-11-26, id 5200562672 [P]
- "I would just end up putting due dates in a Notes file because I didn't want to bother with a form." — fundador del planner Tabule, 2013-01-20, [HN](https://news.ycombinator.com/item?id=5087491) [P]
- Matiz: varios de estos casos mezclan carga con bugs. La carga sola no siempre echa a la gente (ver sección 2).

**4. Pérdida de datos**

- "I spent 4 hours meticulously adding all of my assignments […] over 75% of all of that work was gone with no trace." — myHomework, 2023-09-15, id 10371816734 [P]
- "suddenly all my data is gone. All of the classes and assignments I've been loading in since August, gone." — MSL, 5 años de uso, 2025-11-07, id 13368467454 [P]
- "I went to get a new phone because my old one broke, and now all my assignments for the past year are gone." — Pocket Schedule, 2022-09-18, id 9098592680 [P]

**5. Lo genérico alcanza**

- "It forced me to keep two separate calendars […] I gave up, cancelled my reoccurring subscription and went to Google Calendar only." — Pocket Schedule, tras un año, 2023-09-03, id 10331484644 [P]
- "a primary reason people didn't use specialized tools was because there were too many features" — [Lund y Wiese, DIS 2021](https://doi.org/10.1145/3461778.3462133), 19 estudiantes de posgrado [P]
- "I much prefer writing plans down on paper, or just having a quick simple reminder in my phones calender." — recién egresado ante el planner Peers, 2013-06-28, [HN](https://news.ycombinator.com/item?id=5958694) [P]

**6. Modelo rígido**

- "My school runs on a 7-day rotational schedule, which the app no longer supports." — MSL, 2024-08-15, id 11615283696 [P]
- "the new system requires you to put in a subject—and none of my higher level college classes fit" — MSL, 2025-11-07, id 13368467454 [P]
- "you can't add classes past May. My school year lasts from August to July" — MSL, 2022-08-30, id 9033579572 [P]

**7. Abandono silencioso**

- De 24.265 tareas de 957 usuarios nuevos en seis semanas, 49,5 % se completó y **32,0 % quedó abandonada**. El perfil "pasivo" reunió al **69,2 %** de los 909 usuarios perfilados. Las tareas "de todo el día" se abandonaron el 61,8 % de las veces, contra 31,5 % de las que tenían hora. — [Structured, 2026](https://arxiv.org/abs/2609.15904) [P]. No es una muestra de estudiantes.
- Alumnos que "feel motivated for a day or two" y después "slowly stop following them". — [experimento casero, 2026-04-12](https://dev.to/cryptic_melancholy/why-most-study-planners-fail-a-student-led-experiment-on-real-behavior-3h7i), 6–7 alumnos de secundaria [P]. Evidencia débil.
- "I've tried countless todo apps […] I've stopped using them all." — 2015-07-27, [HN](https://news.ycombinator.com/item?id=9955944) [P]

**8. Avisos**

- "i appreciate the motivation but i would prefer whatever homework or class i have due tomorrow gets notified to me" — School Assistant, 2026-12-12, id 14903486896 [P]

**9. Estacionalidad**

- "Near the beginning of the semester, when the need for a new organizational tool is highest" — fundador de Tabule, 2013-03-13, [HN](https://news.ycombinator.com/item?id=5366925) [P]

## 2. Qué hacen los que se quedan

Base: leí unas 30 reseñas de personas con varios semestres de uso y 4 relatos de HN. Es una muestra de sobrevivientes: no prueba que imitarlos retenga a otros.

1. **Hacen una carga grande al empezar y después solo tachan.**
   - "I usually spend a few hours at the beginning of every semester putting in every single due date […] then its just basically checking things off" — myHomework, 5★, 2026-08-28, id 14484807306 [P]
   - "Each semester at the end of syllabus week, I would sit down for a few hours to fill out my calendar booklet and my google calendar." — 2020-08-14, [HN](https://news.ycombinator.com/item?id=24159472) [P]
   - Esto matiza la causa 3: la carga se tolera si ocurre una vez, sale bien y no se pierde.
2. **Usan algo simple y suelen combinar herramientas.** En Utah, 10 de 19 armaban una lista diaria, y el grupo prefirió claramente papel, notas o texto a una app especializada. En HN: "the exact tool used doesn't matter a lot, it just needs to be easy enough to work with and preferrably plain text" — 2022-07-24, [HN](https://news.ycombinator.com/item?id=32213867) [P]
3. **Miran las mismas fechas en teléfono y computadora.** Varios usuarios de años se fueron cuando se rompió justo eso (MSL, iStudiez).

**Qué los trae de vuelta cada día** (evidencia media-débil, son relatos):

| Disparador                                             | Evidencia                                                                                                                                                   |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Miedo a que se pase una fecha; confirmar que está todo | "never lets me miss a due date" — Pocket Schedule, 5 años, 2026-05-20, id 14088008241 [P]                                                                   |
| Rutina fija de mañana y noche                          | "having a dedicated time in the morning and evening to review everything" — estudiante, 2025-02-21, [HN](https://news.ycombinator.com/item?id=43130808) [P] |
| El gusto de tachar                                     | "I would get a dopamine rush from crossing an assignment off" — [HN](https://news.ycombinator.com/item?id=24159472) [P]                                     |
| Más carga de trabajo                                   | En Utah la planificación se vuelve más concreta cuando sube la carga y se afloja cuando baja [P]                                                            |

No encontré a nadie que dijera volver por rachas, gráficos de progreso o mapa de carrera. La ausencia no prueba nada, pero esas funciones no tienen respaldo acá.

## 3. Dolores propios de Sistemas / CS

| Dolor                                                                             | Evidencia                                 | Fuerza                                                   | Qué sugiere                                                                  |
| --------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Practicar con parciales viejos** y encontrarlos                                 | Los 3 hilos de UTNianos                   | Media; la más cercana al usuario real                    | Parciales por materia, con estado "resuelto / me trabé", es candidato fuerte |
| **Empezar tarde los TPs de código**                                               | 2 estudios                                | Media                                                    | Mostrar cuándo _empezar_, no solo cuándo vence                               |
| **Diagramas a velocidad de clase** (LaTeX llega con el texto, no con las figuras) | 2 hilos de HN, 4 o más voces              | Media                                                    | Foto o boceto rápido dentro de la nota; no competir con el papel             |
| **Git y herramientas que nadie enseña**                                           | 2 hilos grandes de HN; 1 pregunta docente | Media como dolor, **débil** como necesidad de un planner | Enlazar el repo del TP; no construir un cliente git                          |
| **Grupos de TP y comisiones distintas**                                           | 1 hilo de UTNianos                        | Débil                                                    | Registrar grupo y comisión como dato simple                                  |
| **Información repartida entre aula virtual, Drive y foro**                        | 2 hilos de UTNianos                       | Débil-media                                              | Guardar enlaces por materia                                                  |
| **Leer PDFs largos**                                                              | Ninguna queja directa de estudiantes      | **Sin evidencia**                                        | No priorizar por esta investigación                                          |
| **Laboratorios**                                                                  | Nada específico                           | **Sin evidencia**                                        | Preguntarlo en entrevistas                                                   |

Citas:

- "mi recomendacion es que por cada parcial te pongas 1 semana antes a resolver parciales hechos" — 2019-03-15, [UTNianos](https://www.utnianos.com.ar/foro/tema-mi-primer-a%C3%B1o-en-sistemas) [P]
- En contra, para Discreta: "Estudiar de finales anteriores no me sirvió" — 2022-10-19, [UTNianos](https://www.utnianos.com.ar/foro/tema-mi-experiencia-cursando-1%C2%B0-a%C3%B1o-sistemas) [P]
- "cursaba CADA MATERIA con un curso distinto" — 2019-03-15, mismo hilo de 2019 [P]
- Un aula virtual está "siempre vacía"; otra cátedra comparte una "carpeta de Drive con los últimos 7 parciales" — 2024-12-19, [UTNianos](https://www.utnianos.com.ar/foro/tema-cursada-1%C2%B0-a%C3%B1o-ingenieria-en-sistemas-de-informacion-frba) [P]
- "The only thing I could not do in real-time was figures" — [HN](https://news.ycombinator.com/item?id=19450370) [P]
- "I eventually gave up and moved to taking notes with an iPad" — [HN](https://news.ycombinator.com/item?id=19452629) [P]
- LaTeX en clase como "ultimately it was a dumb flex and I didn't retain the info any better" — [HN](https://news.ycombinator.com/item?id=39262071) [P]
- "My students struggle terribly with Eclipse, and with any form of version control." — docente, [CS Educators](https://cseducators.stackexchange.com/questions/590/how-can-i-set-up-eclipse-egit-github-in-a-way-that-is-easy-for-students) [P]

Sobre los avisos: en [Virginia Tech, 2015](https://vtechworks.lib.vt.edu/items/e56c2ec8-817d-4378-8c27-3f0327f2dbfe/full) (330 estudiantes), las alertas por correo redujeron las entregas tardías aunque "students responded negatively to the treatment". En [Gao y Sakhnini, 2025](https://arxiv.org/abs/2510.16052), dar feedback temprano hizo empezar antes, pero "starting early alone did not improve students' grades". Leí solo los resúmenes.

## 4. El caso más fuerte contra construir Campus

1. **Un estudio diseñó algo parecido y cambió de idea.** El equipo de Utah partió de la "ventanilla única" donde todo vive como dato estructurado. Concluyó que "does not seem to be aligned with user needs" y que sus participantes "would be more likely to abandon our tool than to change their behavior". Es la objeción más seria a la tesis de Campus.
2. **El competidor es gratis y ya está instalado.** Calendario, notas y papel resuelven "¿qué vence?". El plan y las correlativas ya aparecen en la autogestión de algunas facultades, según [documentación de UTN FRBA](https://docs.frba.utn.edu.ar/books/mu---guaran%C3%AD/page/reporte-de-plan-de-estudios---alumnos/export/pdf) [S].
3. **Es un cementerio conocido.** Un comentario de 2013 lo resume: "I don't remember planning activities being a significant problem", con "built-in 4-year churn and very few options to make money" ([HN](https://news.ycombinator.com/item?id=6454450)) [P]. En 2019 otro ya veía "a ton of student planners" ([HN](https://news.ycombinator.com/item?id=20561966)) [P]. También hay oferta local: TABE se promociona con plan de carrera, correlatividades, apuntes y calendario ([sitio](https://www.tabe.com.ar/)) [S].
4. **El uso diario es lo improbable.** Incluso entre quienes instalaron un planner y aceptaron participar de un estudio, el perfil mayoritario fue el pasivo. "Lugar que se consulta todos los días" es una apuesta, no un comportamiento observado.
5. **Escritorio y local-first pega donde más duele.** Los usuarios fieles valoran ver lo mismo en teléfono y computadora. Una app que vive en la notebook no está cuando avisan una fecha en el aula.
6. **Quizá el dolor no sea organizarse.** Los relatos de UTNianos hablan de dejarse estar, no entender, trabajar y no tener grupo. Un planner no arregla eso.

**Lo que juega a favor**

- Hay usuarios de 5 a 10 años muy apegados. Uno escribe que la app "is solely keeping my life together" (Power Planner, 5★, 2026-10-25, id 14712572386) [P].
- Un planner para universitarios "helped me pay for college", según su autor ([HN, 2019](https://news.ycombinator.com/item?id=21334210)) [P].
- Tres de las cuatro causas principales (cambios forzados, precio, pérdida de datos) son decisiones de producto que una app gratuita con archivos propios puede evitar. Eso retiene a quien ya la usa; **no demuestra que alguien vaya a empezar**.

**Conclusión.** La evidencia no respalda "un lugar para toda la vida académica". Sí es compatible con algo más chico: fechas confiables, casi sin carga, que conviva con el calendario y sume lo que este no hace (parciales viejos por materia, regularidad y correlativas). Que eso alcance para dejar lo gratuito es hipótesis.

**Prueba barata antes de sumar funciones:** 8–10 estudiantes usan Campus durante cuatro semanas de cursada, sin recordatorios del equipo. Contar cuántos lo abren en la semana 4 y dónde anotaron la última fecha que les dieron. Si la mayoría la puso en WhatsApp o en el calendario, el problema es la captura y no faltan funciones.

## 5. Lo que no pude ver

- **Reddit:** el buscador rechaza el dominio ("not accessible to our user agent") y no devolvió hilos en búsquedas abiertas. De los archivos públicos, PullPush no respondió en dos intentos y Arctic Shift redirige a sí mismo sin fin. No intenté esquivar el bloqueo.
- **Foro de Obsidian:** 403. No hay evidencia propia de abandono de Obsidian entre estudiantes.
- **Notion:** las búsquedas devolvieron vendedores de plantillas. La idea de "pasé más tiempo armando Notion que estudiando" es verosímil, pero **no la pude documentar**.
- **Post-mortem de Wander** (startup estudiantil fallida): Medium devolvió 403. No encontré otro post-mortem de un planner estudiantil escrito por sus fundadores.
- **TABE:** solo cargó el título. Sus funciones salen del extracto del buscador; precio, usuarios y vigencia, desconocidos.
- **TDAH:** apenas menciones sueltas en reseñas. No alcanza para concluir nada.
- **Google Play, Discord, WhatsApp y foros de la UNR:** no los consulté.
- Un segundo PDF académico (par.nsf.gov 10486355) no tenía texto extraíble y no lo usé.
- Un hilo de UTNianos (2022) se leyó solo en parte.
