create view public.comunidade_videos with (security_invoker=true) as
select p.*,m.arquivo from public.comunidade_posts p
cross join lateral unnest(p.arquivos) m(arquivo)
where not p.story and m.arquivo ~* '\.(mp4|webm)$';
revoke all on public.comunidade_videos from public,anon,authenticated;
grant select on public.comunidade_videos to anon,authenticated;

create table public.comunidade_curtidas (
 post uuid not null references public.comunidade_posts on delete cascade,
 autor uuid not null default auth.uid() references auth.users on delete cascade,
 primary key(post,autor)
);
alter table public.comunidade_curtidas enable row level security;
revoke all on public.comunidade_curtidas from public,anon,authenticated;
grant select on public.comunidade_curtidas to anon,authenticated;
grant insert(post),delete on public.comunidade_curtidas to authenticated;
create policy curtidas_visiveis on public.comunidade_curtidas for select using
(exists(select from public.comunidade_posts p where p.id=post));
create policy curtir on public.comunidade_curtidas for insert to authenticated with check
(autor=auth.uid() and exists(select from public.comunidade_posts p where p.id=post));
create policy descurtir on public.comunidade_curtidas for delete to authenticated using(autor=auth.uid());
