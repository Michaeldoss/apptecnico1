create table public.preferencias_comunidade (
 usuario uuid primary key default auth.uid() references auth.users on delete cascade,
 exibir boolean not null default true
);
alter table public.preferencias_comunidade enable row level security;
revoke all on public.preferencias_comunidade from public,anon,authenticated;
grant select,insert(usuario,exibir),update(exibir,usuario) on public.preferencias_comunidade to authenticated;
create policy preferencia_do_titular on public.preferencias_comunidade for all to authenticated
 using(usuario=(select auth.uid())) with check(usuario=(select auth.uid()));

create function instalei_private.meus_numeros_comunidade() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('posts',(select count(*) from public.comunidade_posts where autor=auth.uid() and not story),
 'seguidores',(select count(*) from public.comunidade_seguidos where perfil=auth.uid()),
 'seguindo',(select count(*) from public.comunidade_seguidos where seguidor=auth.uid()))
$$;
revoke all on function instalei_private.meus_numeros_comunidade() from public,anon,authenticated;
grant execute on function instalei_private.meus_numeros_comunidade() to authenticated;
create function public.meus_numeros_comunidade() returns jsonb language sql stable security invoker set search_path='' as $$
 select instalei_private.meus_numeros_comunidade()
$$;
revoke all on function public.meus_numeros_comunidade() from public,anon,authenticated;
grant execute on function public.meus_numeros_comunidade() to authenticated;
