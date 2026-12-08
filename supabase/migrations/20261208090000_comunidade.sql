create table public.comunidade_posts (
 id uuid primary key, autor uuid not null default auth.uid() references auth.users on delete cascade,
 nome text not null, papel text not null, legenda text not null check(length(legenda)<=2000),
 produto uuid references public.produtos(id) on delete set null,
 story boolean not null default false, arquivos text[] not null check(cardinality(arquivos) between 1 and 10),
 criado timestamptz not null default now()
);
create index comunidade_feed on public.comunidade_posts(story,criado desc,id);
create table public.comunidade_comentarios (
 id uuid primary key default gen_random_uuid(), post uuid not null references public.comunidade_posts on delete cascade,
 autor uuid not null default auth.uid() references auth.users on delete cascade, nome text not null,papel text not null,
 texto text not null check(length(trim(texto)) between 1 and 1200),criado timestamptz not null default now()
);
create index comunidade_conversa on public.comunidade_comentarios(post,criado);
create function instalei_private.autoria_comunidade() returns trigger language plpgsql security definer set search_path='' as $$
begin
 new.autor:=auth.uid(); new.papel:=public.instalei_account_role();
 if new.papel is null or new.papel not in ('cliente','loja','tecnico') then raise exception 'Perfil indisponível'; end if;
 new.nome:=case new.papel when 'loja' then (select nome_empresa from public.lojas where id=new.autor and ativo)
 when 'tecnico' then (select nome from public.tecnicos where id=new.autor and ativo)
 else (select split_part(trim(nome),' ',1) from public.clientes where id=new.autor) end;
 if nullif(trim(new.nome),'') is null then raise exception 'Complete seu perfil para publicar'; end if;
 return new;
end $$;
revoke all on function instalei_private.autoria_comunidade() from public,anon,authenticated;
create trigger autor_post before insert on public.comunidade_posts for each row execute function instalei_private.autoria_comunidade();
create trigger autor_comentario before insert on public.comunidade_comentarios for each row execute function instalei_private.autoria_comunidade();
alter table public.comunidade_posts enable row level security;
alter table public.comunidade_comentarios enable row level security;
revoke all on public.comunidade_posts,public.comunidade_comentarios from anon,authenticated,public;
grant select on public.comunidade_posts,public.comunidade_comentarios to anon,authenticated;
grant insert(id,legenda,story,arquivos,produto),delete on public.comunidade_posts to authenticated;
grant insert(post,texto),delete on public.comunidade_comentarios to authenticated;
create policy feed on public.comunidade_posts for select using(not story or criado>now()-interval '24 hours');
create policy publicar on public.comunidade_posts for insert to authenticated with check(autor=auth.uid());
create policy apagar on public.comunidade_posts for delete to authenticated using(autor=auth.uid());
create policy ler_comentarios on public.comunidade_comentarios for select using(exists(select from public.comunidade_posts p where p.id=post));
create policy comentar on public.comunidade_comentarios for insert to authenticated with check(autor=auth.uid() and exists(select from public.comunidade_posts p where p.id=post));
create policy apagar_comentario on public.comunidade_comentarios for delete to authenticated using(autor=auth.uid() or exists(select from public.comunidade_posts p where p.id=post and p.autor=auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('comunidade','comunidade',false,31457280,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']);
create policy carregar_midia_comunidade on storage.objects for insert to authenticated with check(bucket_id='comunidade' and split_part(name,'/',1)=auth.uid()::text and public.instalei_account_role() in ('loja','cliente','tecnico'));
create policy ler_midia_comunidade on storage.objects for select using(bucket_id='comunidade' and (split_part(name,'/',1)=auth.uid()::text or exists(select from public.comunidade_posts p where p.id::text=split_part(name,'/',2) and p.autor::text=split_part(name,'/',1) and split_part(name,'/',3)=any(p.arquivos))));
create policy apagar_midia_comunidade on storage.objects for delete to authenticated using(bucket_id='comunidade' and split_part(name,'/',1)=auth.uid()::text);
create function instalei_private.validar_midia_comunidade() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.produto is not null and not exists(select from public.produtos where id=new.produto and loja_id=auth.uid() and ativo) then raise exception 'Selecione um produto ativo da sua loja'; end if;
 if (new.story and cardinality(new.arquivos)<>1) or exists(select from unnest(new.arquivos) f where f is null or f !~ '^[0-9]+\.(jpg|png|webp|mp4|webm)$' or not exists(select from storage.objects s where s.bucket_id='comunidade' and s.name=auth.uid()::text||'/'||new.id::text||'/'||f)) then raise exception 'Confira os arquivos da publicação'; end if;
 return new;
end $$;
revoke all on function instalei_private.validar_midia_comunidade() from public,anon,authenticated;
create trigger conferir_midia before insert on public.comunidade_posts for each row execute function instalei_private.validar_midia_comunidade();

create table public.comunidade_seguidos (
 seguidor uuid not null default auth.uid() references auth.users on delete cascade,
 perfil uuid not null references auth.users on delete cascade, primary key(seguidor,perfil),check(seguidor<>perfil)
);
alter table public.comunidade_seguidos enable row level security;
revoke all on public.comunidade_seguidos from public,anon,authenticated;
grant select,delete on public.comunidade_seguidos to authenticated;
grant insert(perfil) on public.comunidade_seguidos to authenticated;
create policy meus_seguidos on public.comunidade_seguidos for all to authenticated using(seguidor=auth.uid()) with check(seguidor=auth.uid());
create view public.comunidade_seguindo with(security_invoker=true) as
select p.* from public.comunidade_posts p join public.comunidade_seguidos s on s.perfil=p.autor where s.seguidor=auth.uid();
revoke all on public.comunidade_seguindo from public,anon,authenticated;
grant select on public.comunidade_seguindo to authenticated;
