create table public.comunidade_salvos (
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  chave text not null,
  post uuid references public.comunidade_posts(id) on delete cascade,
  criado timestamptz not null default now(),
  primary key (usuario, chave),
  check ((post is not null and chave = post::text) or
         (post is null and chave in ('demo-cliente','demo-loja','demo-tecnico')))
);
alter table public.comunidade_salvos enable row level security;
revoke all on public.comunidade_salvos from anon, authenticated;
grant select, delete, insert(chave,post) on public.comunidade_salvos to authenticated;
create policy ler on public.comunidade_salvos for select to authenticated using (usuario = auth.uid());
create policy adicionar on public.comunidade_salvos for insert to authenticated with check
  (usuario = auth.uid() and (post is null or exists
   (select 1 from public.comunidade_posts p where p.id = comunidade_salvos.post and not p.story)));
create policy remover on public.comunidade_salvos for delete to authenticated using (usuario = auth.uid());
