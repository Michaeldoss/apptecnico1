-- Supabase Auth owns login uniqueness. Contacts on historical business records can share an address.
create index usuarios_email_contato_idx on public.usuarios(email);
alter table public.usuarios drop constraint usuarios_email_key;
create index clientes_email_contato_idx on public.clientes(email);
alter table public.clientes drop constraint clientes_email_key;
create index tecnicos_email_contato_idx on public.tecnicos(email);
alter table public.tecnicos drop constraint tecnicos_email_key;
create index lojas_email_contato_idx on public.lojas(email);
alter table public.lojas drop constraint lojas_email_key;

create or replace function instalei_private.provision(account_id uuid, account_email text, requested text, details jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  kind text := case requested when 'customer' then 'cliente' when 'technician' then 'tecnico' when 'company' then 'company' end;
  account_name text := coalesce(nullif(trim(details->>'nome'),''), nullif(trim(details->>'full_name'),''), nullif(trim(details->>'name'),''), nullif(trim(details->>'nome_contato'),''), split_part(account_email,'@',1));
  registered text;
begin
  if kind is null or account_email is null or account_id is null then raise exception 'Perfil de cadastro inválido'; end if;
  if not exists (select from auth.users a where a.id=account_id and a.email=account_email and a.email_confirmed_at is not null) then
    raise exception 'Confirme o e-mail antes de criar o perfil.';
  end if;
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
