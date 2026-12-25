-- Aplazos: finals failed since the cursada was approved.
--
-- UTN's Reglamento de Estudios (Ord. CSU 1549, 8.2.6) keeps the cursada valid
-- until the fourth failed final. Campus used to offer "Desaprobada" after one,
-- which told the student they had lost a cursada they still had.
--
-- Existing RLS policies on this table cover the new column.
-- Apply BEFORE deploying a client that selects it.
alter table public.user_subject_states
  add column failed_finals smallint not null default 0
    constraint user_subject_states_failed_finals_range check (failed_finals between 0 and 10);

comment on column public.user_subject_states.failed_finals is
  'Finals failed since the cursada was approved (aplazos).';
