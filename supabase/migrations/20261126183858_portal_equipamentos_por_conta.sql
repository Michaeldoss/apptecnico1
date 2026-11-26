create table public.portal_equipamentos (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  tipo text not null,
  marca text not null default '',
  modelo text not null default '',
  serie text not null default '',
  compra date,
  ultima_manutencao date,
  situacao text not null default 'operational' check (situacao in ('operational','maintenance','broken','inactive')),
  notas text not null default ''
);
create index portal_equipamentos_owner_idx on public.portal_equipamentos(owner_id);
alter table public.portal_equipamentos enable row level security;
revoke all on public.portal_equipamentos from public, anon, authenticated;
grant select, insert, update, delete on public.portal_equipamentos to authenticated;
create policy "Proprietario gerencia seus equipamentos" on public.portal_equipamentos for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
