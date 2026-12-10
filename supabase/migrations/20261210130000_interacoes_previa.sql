create table public.comunidade_previa_curtidas (
  post text not null check (post in ('demo-cliente','demo-loja','demo-tecnico')),
  autor uuid not null default auth.uid() references auth.users(id) on delete cascade,
  primary key(post,autor)
);
create table public.comunidade_previa_comentarios (
  id uuid primary key default gen_random_uuid(),
  post text not null check (post in ('demo-cliente','demo-loja','demo-tecnico')),
  autor uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null, papel text not null,
  texto text not null check (char_length(trim(texto))>0 and char_length(texto)<=1200),
  criado timestamptz not null default now()
);
create index previa_conversa on public.comunidade_previa_comentarios(post,criado desc);
create trigger autoria_previa before insert on public.comunidade_previa_comentarios
  for each row execute function instalei_private.autoria_comunidade();
alter table public.comunidade_previa_curtidas enable row level security;
alter table public.comunidade_previa_comentarios enable row level security;
revoke all on public.comunidade_previa_curtidas,public.comunidade_previa_comentarios from public,anon,authenticated;
grant select on public.comunidade_previa_curtidas,public.comunidade_previa_comentarios to anon,authenticated;
grant insert(post),delete on public.comunidade_previa_curtidas to authenticated;
grant insert(post,texto),delete on public.comunidade_previa_comentarios to authenticated;
create policy ler on public.comunidade_previa_curtidas for select using(true);
create policy curtir on public.comunidade_previa_curtidas for insert to authenticated with check (autor=auth.uid());
create policy descurtir on public.comunidade_previa_curtidas for delete to authenticated using(autor=auth.uid());
create policy ler on public.comunidade_previa_comentarios for select using(true);
create policy comentar on public.comunidade_previa_comentarios for insert to authenticated with check (autor=auth.uid());
create policy apagar on public.comunidade_previa_comentarios for delete to authenticated using(autor=auth.uid());
