-- What a correlativa asks for: having the subject regularizada, or aprobada.
--
-- `kind` says what the correlativa is FOR (cursar / rendir). Plans such as UTN's
-- Ordenanza CSU 1878/2022 also say, per subject, at which LEVEL it must be held:
-- its Anexo I is headed "PARA CURSAR Y RENDIR" with two columns, "Cursadas" and
-- "Aprobadas". Without the level, Campus offered Economía to a student who had
-- Análisis I regularizada, when the ordenanza asks for it aprobada.
--
-- Apply BEFORE deploying a client that selects this column.
alter table public.prerequisites
  add column requires text;

-- What each kind meant until now, so rows not re-seeded keep their old reading.
update public.prerequisites
   set requires = case when kind = 'to_pass' then 'passed' else 'regularized' end;

alter table public.prerequisites
  alter column requires set not null,
  add constraint prerequisites_requires_level check (requires in ('regularized', 'passed'));

comment on column public.prerequisites.requires is
  'Level the required subject must be held at: regularized (cursada) or passed (aprobada).';
