-- The legal service provider uses the store's account id. Team members are personnel records.
create table instalei_private.assistencias (
 loja_id uuid primary key references public.lojas(id) on delete cascade,
 publicada boolean not null default false
);
create table instalei_private.equipe_assistencia (
 id uuid primary key, loja_id uuid not null references instalei_private.assistencias on delete cascade,
 nome text not null check(length(btrim(nome)) between 2 and 100),
 especialidade text not null default '' check(length(especialidade)<=180),
 apresentacao text not null default '' check(length(apresentacao)<=500),
 formacao text not null default '' check(length(formacao)<=300),
 experiencia integer check(experiencia between 0 and 80),
 foto text check(foto is null or (length(foto)<=140000 and foto ~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$')),
 visivel boolean not null default false, ativo boolean not null default true, versao integer not null default 1,
 unique(loja_id,id)
);
alter table instalei_private.assistencias enable row level security;
alter table instalei_private.equipe_assistencia enable row level security;
revoke all on instalei_private.assistencias,instalei_private.equipe_assistencia from public,anon,authenticated;

alter table public.ordens_servico add column integrante_id uuid,
 add constraint ordem_integrante_da_assistencia foreign key (tecnico_id,integrante_id)
 references instalei_private.equipe_assistencia(loja_id,id);
-- Two different employees can have simultaneous visits. An independent technician, an unassigned
-- team slot, and each individual employee still reserve only one visit per minute.
create unique index os_reserva_visita_por_integrante on public.ordens_servico
 (tecnico_id,coalesce(integrante_id::text,''),date_trunc('minute',data_agendada at time zone 'UTC'))
 where data_agendada is not null and status in ('agendada','retorno_agendado','em_deslocamento','em_diagnostico','em_andamento');
drop index public.os_reserva_visita_e_retorno;

create function instalei_private.publicar_assistencia(p_ativa boolean) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); loja public.lojas; primeira boolean;
begin
 if p_ativa is null or public.instalei_account_role() is distinct from 'loja' then raise exception 'Entre com a conta da loja.'; end if;
 select * into strict loja from public.lojas where id=me and ativo for update;
 select not exists(select from instalei_private.assistencias where loja_id=me) into primeira;
 if primeira and not p_ativa then return; end if;
 if primeira and exists(select from public.tecnicos where id=me) then raise exception 'Este cadastro já tem um perfil técnico vinculado. Consulte o suporte para preservar o histórico.'; end if;
 insert into instalei_private.assistencias values(me,p_ativa)
 on conflict(loja_id) do update set publicada=excluded.publicada;
 if primeira then
   insert into public.tecnicos(id,nome,email,telefone,cidade,estado,foto_perfil_url,ativo,verificado)
    values(me,loja.nome_empresa,loja.email,loja.telefone,loja.cidade,loja.estado,loja.logo_url,true,exists(select from instalei_private.verificacoes where conta=me and perfil='loja' and estado='aprovado'));
 else
   update public.tecnicos set ativo=p_ativa where id=me;
 end if;
end $$;

create function instalei_private.sincronizar_assistencia() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.tecnicos t set nome=new.nome_empresa,email=new.email,telefone=new.telefone,cidade=new.cidade,
  estado=new.estado,foto_perfil_url=new.logo_url,verificado=exists(select from instalei_private.verificacoes where conta=new.id and perfil='loja' and estado='aprovado'),ativo=coalesce(new.ativo,false) and a.publicada
 from instalei_private.assistencias a where a.loja_id=new.id and t.id=a.loja_id;
 return new;
end $$;
create trigger loja_atualiza_assistencia after update of nome_empresa,email,telefone,cidade,estado,logo_url,ativo,verificado on public.lojas
 for each row execute function instalei_private.sincronizar_assistencia();

create function instalei_private.equipe_da_loja(p_loja uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare gestora boolean:=coalesce(auth.uid()=p_loja and public.instalei_account_role()='loja',false); ativa boolean;
begin
 select a.publicada and l.ativo into ativa from instalei_private.assistencias a join public.lojas l on l.id=a.loja_id where l.id=p_loja;
 if not found or (ativa is not true and not gestora) then return null; end if;
 return jsonb_build_object('publicada',ativa,'membros',coalesce((select jsonb_agg(
   jsonb_build_object('id',m.id,'nome',m.nome,'especialidade',m.especialidade,'formacao',m.formacao,'experiencia',m.experiencia,
   'apresentacao',m.apresentacao,'foto',m.foto) ||
   case when gestora then jsonb_build_object('ativo',m.ativo,'visivel',m.visivel,'versao',m.versao) else '{}'::jsonb end order by m.ativo desc,m.nome,m.id)
   from instalei_private.equipe_assistencia m where m.loja_id=p_loja and (gestora or (m.ativo and m.visivel))),'[]'::jsonb));
end $$;

create function instalei_private.salvar_integrante(p_id uuid,p_versao integer,p_dados jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); nome text:=btrim(p_dados->>'nome'); anos integer:=nullif(p_dados->>'experiencia','')::integer;
begin
 if me is null or public.instalei_account_role() is distinct from 'loja' or not exists(select from instalei_private.assistencias where loja_id=me)
 then raise exception 'Ative a assistência da sua loja.'; end if;
 if p_id is null or p_versao is null or p_versao<0 or nome is null or length(nome) not between 2 and 100 then raise exception 'Informe o nome do integrante.'; end if;
 if p_versao=0 then
   insert into instalei_private.equipe_assistencia(id,loja_id,nome,versao) values(p_id,me,nome,0) on conflict do nothing;
 end if;
 update instalei_private.equipe_assistencia m set nome=btrim(p_dados->>'nome'),especialidade=btrim(coalesce(p_dados->>'especialidade','')),
   formacao=btrim(coalesce(p_dados->>'formacao','')),apresentacao=btrim(coalesce(p_dados->>'apresentacao','')),experiencia=anos,
   foto=case when p_dados ? 'foto' then nullif(p_dados->>'foto','') else m.foto end,
   visivel=coalesce((p_dados->>'visivel')::boolean,false),ativo=coalesce((p_dados->>'ativo')::boolean,true),versao=m.versao+1
 where m.loja_id=me and m.id=p_id and m.versao=p_versao;
 if not found then raise exception 'O cadastro mudou. Reabra a ficha atualizada.'; end if;
end $$;

create function instalei_private.responsavel_da_visita(p_ordem uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',m.id,'nome',m.nome,'especialidade',m.especialidade)
 from public.ordens_servico o join instalei_private.assistencias a on a.loja_id=o.tecnico_id
 left join instalei_private.equipe_assistencia m on m.loja_id=o.tecnico_id and m.id=o.integrante_id
 where o.id=p_ordem and auth.uid() in(o.tecnico_id,o.cliente_id)
$$;
create function instalei_private.escalar_integrante(p_ordem uuid,p_integrante uuid,p_anterior uuid) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); os public.ordens_servico;
begin
 if public.instalei_account_role() is distinct from 'loja' or not exists(select from instalei_private.assistencias where loja_id=me)
 then raise exception 'Apenas a assistência responsável pode escalar sua equipe.'; end if;
 select * into os from public.ordens_servico where id=p_ordem and tecnico_id=me for update;
 if not found or os.status in ('cancelada','concluida','encerrada_sem_pecas') then raise exception 'Atendimento indisponível para alteração.'; end if;
 if os.integrante_id is not distinct from p_integrante then return; end if;
 if os.integrante_id is distinct from p_anterior then raise exception 'A escala mudou. Confira a escolha atual.'; end if;
 if p_integrante is not null then
  perform 1 from instalei_private.equipe_assistencia where id=p_integrante and loja_id=me and ativo for share;
  if not found then raise exception 'Escolha um integrante ativo da sua equipe.'; end if;
 end if;
 update public.ordens_servico set integrante_id=p_integrante where id=p_ordem;
exception when unique_violation then raise exception 'O horário já está reservado para esse integrante ou para a equipe sem escala.';
end $$;
revoke all on function instalei_private.sincronizar_assistencia() from public,anon,authenticated;

create function public.publicar_assistencia(p_ativa boolean) returns void
language sql security invoker set search_path='' as $$select instalei_private.publicar_assistencia(p_ativa)$$;
revoke all on function public.publicar_assistencia(boolean), instalei_private.publicar_assistencia(boolean) from public,anon,authenticated;
grant execute on function public.publicar_assistencia(boolean), instalei_private.publicar_assistencia(boolean) to authenticated;

create function public.equipe_da_loja(p_loja uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select instalei_private.equipe_da_loja(p_loja)$$;
revoke all on function public.equipe_da_loja(uuid), instalei_private.equipe_da_loja(uuid) from public,anon,authenticated;
grant execute on function public.equipe_da_loja(uuid), instalei_private.equipe_da_loja(uuid) to anon,authenticated;

create function public.salvar_integrante(p_id uuid,p_versao integer,p_dados jsonb) returns void
language sql security invoker set search_path='' as $$select instalei_private.salvar_integrante(p_id,p_versao,p_dados)$$;
revoke all on function public.salvar_integrante(uuid,integer,jsonb), instalei_private.salvar_integrante(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.salvar_integrante(uuid,integer,jsonb), instalei_private.salvar_integrante(uuid,integer,jsonb) to authenticated;

create function public.responsavel_da_visita(p_ordem uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select instalei_private.responsavel_da_visita(p_ordem)$$;
revoke all on function public.responsavel_da_visita(uuid), instalei_private.responsavel_da_visita(uuid) from public,anon,authenticated;
grant execute on function public.responsavel_da_visita(uuid), instalei_private.responsavel_da_visita(uuid) to authenticated;

create function public.escalar_integrante(p_ordem uuid,p_integrante uuid,p_anterior uuid) returns void
language sql security invoker set search_path='' as $$select instalei_private.escalar_integrante(p_ordem,p_integrante,p_anterior)$$;
revoke all on function public.escalar_integrante(uuid,uuid,uuid), instalei_private.escalar_integrante(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.escalar_integrante(uuid,uuid,uuid), instalei_private.escalar_integrante(uuid,uuid,uuid) to authenticated;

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
     (kind <> 'tecnico' and exists(select 1 from public.tecnicos where id=account_id)
      and not (kind='company' and exists(select from instalei_private.assistencias where loja_id=account_id))) or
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

create function instalei_private.retirar_assistencia() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.tecnicos set ativo=false where id=old.loja_id;
 return old;
end $$;
revoke all on function instalei_private.retirar_assistencia() from public,anon,authenticated;
create trigger retirar_assistencia after delete on instalei_private.assistencias for each row execute function instalei_private.retirar_assistencia();

-- Only project published employee cards and the verified identity of the contracting company.
create function instalei_private.perfil_prestador(p_role text,p_id uuid,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare dados_perfil jsonb:=instalei_private.network_profile(p_role,p_id,p_offset); funcionarios jsonb;
begin
 if dados_perfil is null or p_role<>'tecnico' or not exists(select from instalei_private.assistencias where loja_id=p_id and publicada) then return dados_perfil; end if;
 select coalesce(jsonb_agg(jsonb_build_object('nome',m.nome,'especialidade',m.especialidade,'formacao',m.formacao,'experiencia',m.experiencia,
  'apresentacao',m.apresentacao,'foto',m.foto) order by m.nome,m.id),'[]'::jsonb) into funcionarios
 from instalei_private.equipe_assistencia m where m.loja_id=p_id and m.ativo and m.visivel;
 return dados_perfil || jsonb_build_object('equipe',funcionarios,'checks',jsonb_build_object('identity',
   exists(select from instalei_private.verificacoes where conta=p_id and perfil='loja' and estado='aprovado')));
end $$;
revoke all on function instalei_private.perfil_prestador(text,uuid,integer) from public,anon,authenticated;
grant execute on function instalei_private.perfil_prestador(text,uuid,integer) to anon,authenticated;
create or replace function public.social_profile(p_role text,p_id uuid,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$select instalei_private.perfil_prestador(p_role,p_id,p_offset)$$;

create function instalei_private.loja_atende(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from instalei_private.assistencias a join public.lojas l on l.id=a.loja_id where a.loja_id=p_id and a.publicada and l.ativo)
$$;
revoke all on function instalei_private.loja_atende(uuid) from public,anon,authenticated;
grant execute on function instalei_private.loja_atende(uuid) to anon,authenticated;
create or replace function public.storefront_profile(p_id uuid,p_offset integer) returns jsonb language sql stable security invoker set search_path='' as $$
 select instalei_private.storefront_profile(p_id,p_offset) || jsonb_build_object('oferece_assistencia',instalei_private.loja_atende(p_id))
$$;
create function instalei_private.minha_assistencia() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from instalei_private.assistencias where loja_id=auth.uid()) and public.instalei_account_role()='loja'
$$;
create function public.minha_assistencia() returns boolean language sql stable security invoker set search_path='' as $$select instalei_private.minha_assistencia()$$;
revoke all on function instalei_private.minha_assistencia(),public.minha_assistencia() from public,anon,authenticated;
grant execute on function instalei_private.minha_assistencia(),public.minha_assistencia() to authenticated;

create or replace view public.tecnicos_reputacao with(security_invoker=true) as
  select t.*,s.stars,coalesce(s.reviews_count,0) as reviews_count,
    c.cobertura_modo,c.cobertura_estados,c.cobertura_raio_km,
    null::text as deslocamento_modo,null::integer as deslocamento_gratis_km,
    d.resposta_1h_pct,d.resposta_amostra,d.inicio_24h_pct,d.inicio_amostra,instalei_private.loja_atende(t.id) as empresarial
  from public.tecnicos_public t
  left join instalei_private.directory_scores() s on s.subject=t.id
  left join public.cobertura_tecnicos c on c.tecnico_id=t.id
  left join instalei_private.desempenho_diretorio() d on d.tecnico=t.id;
