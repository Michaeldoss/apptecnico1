-- An account chooses one public portal. Only the identity provider supplies the id and email.
create schema if not exists instalei_private;
revoke all on schema instalei_private from public, anon, authenticated;

create or replace function instalei_private.provision(account_id uuid, account_email text, requested text, details jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  kind text := case requested when 'customer' then 'cliente' when 'technician' then 'tecnico' when 'company' then 'company' end;
  account_name text := coalesce(nullif(trim(details->>'nome'),''), nullif(trim(details->>'full_name'),''), nullif(trim(details->>'name'),''), nullif(trim(details->>'nome_contato'),''), split_part(account_email,'@',1));
  registered text;
begin
  if kind is null or account_email is null or account_id is null then raise exception 'Perfil de cadastro inválido'; end if;
  insert into public.usuarios(id,email,nome,tipo_usuario)
  values (account_id,account_email,account_name,kind) on conflict (id) do nothing;
  select tipo_usuario into strict registered from public.usuarios where id=account_id for update;
  if registered <> kind or
     (kind <> 'cliente' and exists(select 1 from public.clientes where id=account_id)) or
     (kind <> 'tecnico' and exists(select 1 from public.tecnicos where id=account_id)) or
     (kind <> 'company' and exists(select 1 from public.lojas where id=account_id)) then
    raise exception 'Esta conta já possui outro perfil';
  end if;
  if kind='cliente' then
    insert into public.clientes(id,email,nome,telefone,cpf_cnpj,cep,endereco,numero,complemento,bairro,cidade,estado)
    values(account_id,account_email,account_name,details->>'telefone',nullif(details->>'cpf_cnpj',''),nullif(details->>'cep',''),details->>'endereco',details->>'numero',details->>'complemento',details->>'bairro',details->>'cidade',details->>'estado')
    on conflict (id) do nothing;
  elsif kind='tecnico' then
    insert into public.tecnicos(id,email,nome,telefone,cpf_cnpj,cep,endereco,numero,complemento,bairro,cidade,estado,especialidades,experiencia_anos)
    values(account_id,account_email,account_name,details->>'telefone',details->>'cpf_cnpj',details->>'cep',details->>'endereco',details->>'numero',details->>'complemento',details->>'bairro',details->>'cidade',details->>'estado',
      case when jsonb_typeof(details->'especialidades')='array' then array(select jsonb_array_elements_text(details->'especialidades')) end,
      case when details->>'experiencia_anos' ~ '^[0-9]{1,2}$' then (details->>'experiencia_anos')::int end)
    on conflict (id) do nothing;
  else
    insert into public.lojas(id,email,nome_empresa,nome_contato,telefone,cnpj,cep,endereco,numero,complemento,bairro,cidade,estado,descricao)
    values(account_id,account_email,coalesce(nullif(trim(details->>'nome_empresa'),''),account_name),coalesce(nullif(trim(details->>'nome_contato'),''),account_name),
      details->>'telefone',details->>'cnpj',details->>'cep',details->>'endereco',details->>'numero',details->>'complemento',details->>'bairro',details->>'cidade',details->>'estado',details->>'descricao')
    on conflict (id) do nothing;
  end if;
end;
$$;
revoke all on function instalei_private.provision(uuid,text,text,jsonb) from public,anon,authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and new.raw_user_meta_data->>'user_type' in ('customer','technician','company') then
    perform instalei_private.provision(new.id,new.email,new.raw_user_meta_data->>'user_type',new.raw_user_meta_data);
  end if;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public,anon,authenticated;
create trigger instalei_confirmed_profile after update of email_confirmed_at on auth.users
for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
execute function public.handle_new_user();

-- OAuth may not supply a role. Use the authenticated identity, ignoring client-supplied IDs and emails.
create or replace function public.create_user_profile(p_user_type text,p_user_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare account auth.users%rowtype;
begin
  select * into strict account from auth.users where id=(select auth.uid()) and email_confirmed_at is not null;
  perform instalei_private.provision(account.id,account.email,p_user_type,coalesce(account.raw_user_meta_data,'{}'::jsonb)||coalesce(p_user_data,'{}'::jsonb));
  return jsonb_build_object('success',true,'user_type',p_user_type);
end;
$$;
revoke all on function public.create_user_profile(text,jsonb) from public,anon;
grant execute on function public.create_user_profile(text,jsonb) to authenticated;

-- Repair only confirmed identities with a known public role and a missing profile.
do $$
declare account record;
begin
  for account in
    select a.id,a.email,a.raw_user_meta_data,
      case u.tipo_usuario when 'cliente' then 'customer' when 'tecnico' then 'technician' when 'company' then 'company' else a.raw_user_meta_data->>'user_type' end as kind
    from auth.users a left join public.usuarios u on u.id=a.id
    where a.email_confirmed_at is not null and (u.id is null or u.tipo_usuario in ('cliente','tecnico','company'))
      and (u.id is null or (u.tipo_usuario='cliente' and not exists(select 1 from public.clientes c where c.id=a.id))
      or (u.tipo_usuario='tecnico' and not exists(select 1 from public.tecnicos t where t.id=a.id))
      or (u.tipo_usuario='company' and not exists(select 1 from public.lojas l where l.id=a.id)))
  loop
    -- A case-variant legacy identity may share an address with a different profile.
    -- Never reassign these records through an email-only match.
    if account.kind in ('customer','technician','company')
      and not exists(select 1 from public.usuarios where lower(email)=lower(account.email) and id<>account.id)
      and not exists(select 1 from public.clientes where lower(email)=lower(account.email) and id<>account.id)
      and not exists(select 1 from public.tecnicos where lower(email)=lower(account.email) and id<>account.id)
      and not exists(select 1 from public.lojas where lower(email)=lower(account.email) and id<>account.id) then
      perform instalei_private.provision(account.id,account.email,account.kind,account.raw_user_meta_data);
    end if;
  end loop;
end;
$$;

-- Public directory is an explicit read-only projection; private profile rows are owner-only.
create view public.tecnicos_public with (security_barrier=true) as
select id,nome,cidade,estado,especialidades,foto_perfil_url,latitude,longitude,verificado,ativo,nota_perfil,experiencia_anos,created_at
from public.tecnicos where ativo;
revoke all on table public.tecnicos_public,public.lojas_public from public,anon,authenticated;
grant select on table public.tecnicos_public,public.lojas_public to anon,authenticated;
drop policy if exists "Public can view active technicians" on public.tecnicos;
drop policy if exists "Public can view basic store info" on public.lojas;
revoke all on table public.usuarios,public.clientes,public.tecnicos,public.lojas,public.admins,public.user_roles from anon;
revoke insert,truncate,references,trigger on table public.usuarios,public.clientes,public.tecnicos,public.lojas from authenticated;
revoke truncate,references,trigger on table public.admins,public.user_roles from authenticated;
drop policy if exists "Permitir inserção de novos usuários" on public.usuarios;
drop policy if exists "Users can update their own record" on public.usuarios;
drop policy if exists "Usuários podem atualizar próprios dados" on public.usuarios;
drop policy if exists "Admins podem ver e editar próprios dados" on public.admins;
create policy "Admin profile owner can read" on public.admins for select to authenticated using (id=(select auth.uid()));
create policy "Admin profile owner can update" on public.admins for update to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));
revoke update on public.tecnicos,public.lojas from authenticated;
grant update(nome,cidade,estado,telefone,especialidades,cpf_cnpj,cep,endereco,numero,complemento,bairro,experiencia_anos,documentos_url,foto_perfil_url,dados_bancarios,latitude,longitude,perfil_completo) on public.tecnicos to authenticated;
grant update(nome_empresa,nome_contato,cidade,estado,telefone,cnpj,cep,endereco,numero,complemento,bairro,descricao,documentos_url,logo_url,dados_bancarios,perfil_completo) on public.lojas to authenticated;

create or replace function public.instalei_account_role() returns text
language sql stable security invoker set search_path = '' as $$
  select case
    when exists(select 1 from public.user_roles where user_id=auth.uid() and role='admin')
      or exists(select 1 from public.admins where id=auth.uid() and ativo) then 'admin'
    else (select case
      when u.tipo_usuario='tecnico' and exists(select 1 from public.tecnicos where id=u.id and ativo) then 'tecnico'
      when u.tipo_usuario='company' and exists(select 1 from public.lojas where id=u.id and ativo) then 'loja'
      when u.tipo_usuario='cliente' and exists(select 1 from public.clientes where id=u.id and ativo) then 'cliente'
    end from public.usuarios u where u.id=auth.uid() and u.ativo)
  end
$$;
revoke all on function public.instalei_account_role() from public,anon;
grant execute on function public.instalei_account_role() to authenticated;
alter policy "Lojas podem gerenciar próprios produtos" on public.produtos to authenticated;
