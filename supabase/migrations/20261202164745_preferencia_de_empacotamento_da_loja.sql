-- Preserve measured packaging for stores already using it. New stores without boxes can quote by item.
alter table public.lojas add column usar_caixas_frete boolean not null default true;
