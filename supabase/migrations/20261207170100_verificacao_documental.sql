create schema instalei_verificacao_api;
revoke all on schema instalei_verificacao_api from public,anon,authenticated;
grant usage on schema instalei_verificacao_api to authenticated;
-- Identity evidence never enters a public profile, a public file URL or Auth metadata.
create table instalei_private.revisores_cadastro (
  conta uuid primary key references auth.users on delete cascade
);
create table instalei_private.ativacao_verificacao (
  unica boolean primary key check (unica), inicio timestamptz not null default now(), incluir_anteriores boolean not null default false
);
insert into instalei_private.ativacao_verificacao(unica) values(true);
alter table instalei_private.ativacao_verificacao enable row level security;
revoke all on instalei_private.ativacao_verificacao from public,anon,authenticated;
create table instalei_private.verificacoes (
  conta uuid primary key references auth.users on delete cascade,
  perfil text not null check (perfil in ('cliente','tecnico','loja')),
  pessoa text not null check (pessoa in ('PF','PJ')),
  nome text not null, documento text not null, responsavel text not null default '',
  atividade text not null default '', registro text not null default '', emissor text not null default '',
  estado text not null default 'rascunho' check (estado in ('rascunho','analise','ajustes','aprovado')),
  motivo text not null default '', versao integer not null default 1,
  atualizado timestamptz not null default now()
);
create unique index verificacao_titular_perfil on instalei_private.verificacoes(perfil,documento) where estado='aprovado';
create table instalei_private.provas_cadastro (
  conta uuid not null references instalei_private.verificacoes on delete cascade,
  categoria text not null check(categoria in ('identidade','endereco','empresa','representacao','qualificacao','registro')),
  formato text not null, conteudo bytea not null check(octet_length(conteudo) between 8 and 2097152),
  primary key (conta,categoria)
);
create table instalei_private.historico_verificacao (
  conta uuid not null references auth.users on delete cascade,
  instante timestamptz not null default clock_timestamp(), evento text not null, autor uuid, versao int, parecer text
);
create index historico_verificacao_conta on instalei_private.historico_verificacao(conta,instante);
alter table instalei_private.revisores_cadastro enable row level security;
alter table instalei_private.verificacoes enable row level security;
alter table instalei_private.provas_cadastro enable row level security;
alter table instalei_private.historico_verificacao enable row level security;
revoke all on instalei_private.revisores_cadastro,instalei_private.verificacoes,instalei_private.provas_cadastro,instalei_private.historico_verificacao from public,anon,authenticated;

create function instalei_private.documento_valido(p text, d text) returns boolean
language plpgsql immutable strict set search_path='' as $$
declare n int; soma int; peso int; dv int; i int;
begin
  if (p='PF' and d !~ '^[0-9]{11}$') or (p='PJ' and d !~ '^[A-Z0-9]{12}[0-9]{2}$')
     or p not in ('PF','PJ') or d=repeat(left(d,1),length(d)) then return false; end if;
  for n in length(d)-2..length(d)-1 loop
    soma:=0;
    for i in 1..n loop
      peso:=case when p='PF' then n-i+2 else ((n-i)%8)+2 end;
      soma:=soma+(ascii(substr(d,i,1))-48)*peso;
    end loop;
    dv:=11-(soma%11);
    if dv>=10 then dv:=0; end if;
    if dv<>substr(d,n+1,1)::int then return false; end if;
  end loop;
  return true;
end $$;

create function instalei_verificacao_api.cadastro_verificacao() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('exigida',exists(select from instalei_private.ativacao_verificacao a join auth.users u on u.id=auth.uid() where a.incluir_anteriores or u.created_at>=a.inicio or exists(select from instalei_private.historico_verificacao h where h.conta=u.id and h.evento='aprovacao')),'revisor',exists(select from instalei_private.revisores_cadastro where conta=auth.uid()),
 'ficha',(select to_jsonb(v)-'conta' from instalei_private.verificacoes v where conta=auth.uid()),
 'arquivos',coalesce((select jsonb_agg(categoria order by categoria) from instalei_private.provas_cadastro where conta=auth.uid()),'[]'::jsonb))
$$;
create function instalei_verificacao_api.salvar_identificacao(p_dados jsonb,p_versao int) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); perfil_atual text:=public.instalei_account_role(); v instalei_private.verificacoes;
  pessoa text:=p_dados->>'pessoa'; nome text:=trim(p_dados->>'nome');
  doc text:=upper(regexp_replace(p_dados->>'documento','[./[:space:]-]','','g'));
  responsavel text:=coalesce(trim(p_dados->>'responsavel'),''); atividade text:=coalesce(trim(p_dados->>'atividade'),'');
  registro text:=coalesce(trim(p_dados->>'registro'),''); emissor text:=coalesce(trim(p_dados->>'emissor'),'');
begin
 if uid is null or perfil_atual is null or perfil_atual not in ('cliente','tecnico','loja') then raise exception 'Entre no seu painel.'; end if;
 if instalei_private.documento_valido(pessoa,doc) is not true or coalesce(length(nome),0) not between 3 and 160
   or length(responsavel)>160 or (pessoa='PJ' and length(responsavel)<3) or length(atividade)>240
   or length(registro)>100 or length(emissor)>160 then raise exception 'Confira o nome, CPF ou CNPJ e o responsável pela empresa.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into v from instalei_private.verificacoes where conta=uid for update;
 if coalesce(v.versao,0) is distinct from p_versao then raise exception 'A ficha mudou. Atualize a página.'; end if;
 if v.estado in ('analise','aprovado') then raise exception 'Reabra a ficha antes de editar.'; end if;
 -- Evidence supplied for a previous legal identity cannot be reused for another.
 if (v.pessoa,v.documento,v.nome,v.responsavel) is distinct from (pessoa,doc,nome,responsavel) then
   delete from instalei_private.provas_cadastro where conta=uid;
 end if;
 insert into instalei_private.verificacoes(conta,perfil,pessoa,nome,documento,responsavel,atividade,registro,emissor)
 values(uid,perfil_atual,pessoa,nome,doc,responsavel,atividade,registro,emissor)
 on conflict(conta) do update set pessoa=excluded.pessoa,nome=excluded.nome,documento=excluded.documento,
 responsavel=excluded.responsavel,atividade=excluded.atividade,registro=excluded.registro,emissor=excluded.emissor,
 estado='rascunho',atualizado=now(),versao=verificacoes.versao+1;
end $$;

create function instalei_verificacao_api.anexar_prova_cadastro(p_categoria text,p_arquivo text,p_versao int) returns void
language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; arquivo bytea; formato text;
begin
 select * into v from instalei_private.verificacoes where conta=auth.uid() for update;
 if not found or v.estado not in ('rascunho','ajustes') or v.versao is distinct from p_versao then raise exception 'Atualize a ficha antes de anexar.'; end if;
 if p_categoria is null or p_categoria not in ('identidade','endereco','empresa','representacao','qualificacao','registro')
   or (p_categoria in ('empresa','representacao') and v.pessoa<>'PJ')
   or (p_categoria in ('qualificacao','registro') and v.perfil<>'tecnico') then raise exception 'Categoria inválida.'; end if;
 if p_arquivo is null then
   delete from instalei_private.provas_cadastro where conta=v.conta and categoria=p_categoria;
 else
   if length(p_arquivo)>2796204 then raise exception 'Limite de 2 MB por arquivo.'; end if;
   arquivo:=decode(p_arquivo,'base64');
   formato:=case when substring(arquivo from 1 for 5)=decode('255044462d','hex') then 'pdf'
               when substring(arquivo from 1 for 8)=decode('89504e470d0a1a0a','hex') then 'png'
               when substring(arquivo from 1 for 3)=decode('ffd8ff','hex') then 'jpg' end;
   if formato is null or octet_length(arquivo) not between 8 and 2097152 then raise exception 'Envie PDF, JPG ou PNG de até 2 MB.'; end if;
   insert into instalei_private.provas_cadastro values(v.conta,p_categoria,formato,arquivo)
   on conflict(conta,categoria) do update set formato=excluded.formato,conteudo=excluded.conteudo;
 end if;
 update instalei_private.verificacoes set atualizado=now(),versao=versao+1 where conta=v.conta;
end $$;

create function instalei_verificacao_api.encaminhar_cadastro(p_versao int,p_reabrir boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; anexos text[]; contato record;
begin
 select * into v from instalei_private.verificacoes where conta=auth.uid() for update;
 if not found or v.versao is distinct from p_versao then raise exception 'Atualize a página e tente novamente.'; end if;
 if p_reabrir then
   if v.estado not in ('analise','aprovado') then raise exception 'A ficha já está disponível para edição.'; end if;
 else
   if v.estado not in ('rascunho','ajustes') then raise exception 'A ficha já foi enviada.'; end if;
   select * into contato from (
     select telefone,cep,endereco,numero,cidade,estado from public.clientes where v.perfil='cliente' and id=v.conta
     union all select telefone,cep,endereco,numero,cidade,estado from public.tecnicos where v.perfil='tecnico' and id=v.conta
     union all select telefone,cep,endereco,numero,cidade,estado from public.lojas where v.perfil='loja' and id=v.conta
   ) c;
   if not found or coalesce(regexp_replace(contato.telefone,'[^0-9]','','g'),'') !~ '^[0-9]{10,15}$'
      or coalesce(contato.cep,'') !~ '^[0-9]{5}-?[0-9]{3}$' or coalesce(length(trim(contato.endereco)),0)<3
      or nullif(trim(contato.numero),'') is null or coalesce(length(trim(contato.cidade)),0)<2
      or coalesce(contato.estado,'') !~ '^[A-Z]{2}$' then
     raise exception 'Preencha e salve telefone, CEP, rua, número, cidade e UF nos dados de contato do perfil antes do envio.'; end if;
   select coalesce(array_agg(categoria),'{}') into anexos from instalei_private.provas_cadastro where conta=v.conta;
   if not (array['identidade','endereco'] <@ anexos) or (v.pessoa='PJ' and not (array['empresa','representacao'] <@ anexos))
     or (v.perfil='tecnico' and (not ('qualificacao'=any(anexos)) or length(v.atividade)<3))
     or (v.perfil='tecnico' and v.registro<>'' and not ('registro'=any(anexos))) then
     raise exception 'Complete a identificação e anexe os comprovantes obrigatórios.'; end if;
 end if;
 update instalei_private.verificacoes set estado=case when p_reabrir then 'rascunho' else 'analise' end,
 versao=versao+1,atualizado=now(),motivo='' where conta=v.conta;
 insert into instalei_private.historico_verificacao(conta,evento,autor) values(v.conta,case when p_reabrir then 'reabertura' else 'envio' end,auth.uid());
end $$;

create function instalei_verificacao_api.fila_verificacao() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from instalei_private.revisores_cadastro where conta=auth.uid()) then raise exception 'Acesso restrito à revisão cadastral.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(f) order by f.atualizado) from (
   select v.*, case v.perfil
      when 'loja' then (select concat_ws(' · ',l.nome_empresa,l.nome_contato,l.cnpj,l.endereco,l.numero,l.cep,l.cidade,l.estado) from public.lojas l where l.id=v.conta)
      when 'tecnico' then (select concat_ws(' · ',t.nome,t.cpf_cnpj,t.endereco,t.numero,t.cep,t.cidade,t.estado) from public.tecnicos t where t.id=v.conta)
      else (select concat_ws(' · ',c.nome,c.empresa,c.cpf_cnpj,c.endereco,c.numero,c.cep,c.cidade,c.estado) from public.clientes c where c.id=v.conta) end as cadastro,
      array(select categoria from instalei_private.provas_cadastro d where d.conta=v.conta order by categoria) as arquivos
   from instalei_private.verificacoes v where v.estado='analise' and v.conta<>auth.uid() order by v.atualizado limit 50) f),'[]'::jsonb);
end $$;

create function instalei_verificacao_api.ler_prova_cadastro(p_conta uuid,p_categoria text,p_versao int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; resposta jsonb;
begin
 if not exists(select from instalei_private.revisores_cadastro where conta=auth.uid()) or p_conta=auth.uid() then raise exception 'Acesso restrito.'; end if;
 select * into v from instalei_private.verificacoes where conta=p_conta and estado='analise' and versao=p_versao for share;
 if not found then raise exception 'Esta ficha saiu da fila.'; end if;
 select jsonb_build_object('formato',formato,'arquivo',encode(conteudo,'base64')) into strict resposta
 from instalei_private.provas_cadastro where conta=p_conta and categoria=p_categoria;
 insert into instalei_private.historico_verificacao(conta,evento,autor,versao) values(p_conta,'consulta_'||p_categoria,auth.uid(),v.versao);
 return resposta;
end $$;

create function instalei_verificacao_api.decidir_verificacao(p_conta uuid,p_versao int,p_aprovar boolean,p_motivo text)
returns void language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes;
begin
 if not exists(select from instalei_private.revisores_cadastro where conta=auth.uid()) or p_conta=auth.uid() then raise exception 'É preciso um revisor independente.'; end if;
 select * into v from instalei_private.verificacoes where conta=p_conta for update;
 if not found or v.estado<>'analise' or v.versao is distinct from p_versao then raise exception 'Esta ficha mudou. Atualize a fila.'; end if;
 if p_aprovar is null or coalesce(length(trim(p_motivo)),0) not between 5 and 500 then raise exception 'Registre o que foi conferido ou o que precisa ser corrigido.'; end if;
 if p_aprovar and exists(select from instalei_private.provas_cadastro d where d.conta=p_conta and not exists(
    select from instalei_private.historico_verificacao h where h.conta=p_conta and h.autor=auth.uid() and h.versao=v.versao and h.evento='consulta_'||d.categoria)) then
   raise exception 'Abra e confira todos os comprovantes desta versão antes de aprovar.'; end if;
 update instalei_private.verificacoes set estado=case when p_aprovar then 'aprovado' else 'ajustes' end,
 motivo=trim(p_motivo),versao=versao+1,atualizado=now() where conta=p_conta;
 insert into instalei_private.historico_verificacao(conta,evento,autor,versao,parecer) values(p_conta,case when p_aprovar then 'aprovacao' else 'ajustes' end,auth.uid(),v.versao,trim(p_motivo));
 if p_aprovar then delete from instalei_private.provas_cadastro where conta=p_conta; end if;
exception when unique_violation then raise exception 'Este documento já tem aprovação neste perfil. Confira a titularidade.';
end $$;
create function public.cadastro_verificacao() returns jsonb language sql stable security invoker set search_path='' as
 $$ select instalei_verificacao_api.cadastro_verificacao() $$;
create function public.salvar_identificacao(p_dados jsonb,p_versao int) returns void language sql security invoker set search_path='' as
 $$ select instalei_verificacao_api.salvar_identificacao(p_dados,p_versao) $$;
create function public.anexar_prova_cadastro(p_categoria text,p_arquivo text,p_versao int) returns void language sql security invoker set search_path='' as
 $$ select instalei_verificacao_api.anexar_prova_cadastro(p_categoria,p_arquivo,p_versao) $$;
create function public.encaminhar_cadastro(p_versao int,p_reabrir boolean default false) returns void language sql security invoker set search_path='' as
 $$ select instalei_verificacao_api.encaminhar_cadastro(p_versao,p_reabrir) $$;
create function public.fila_verificacao() returns jsonb language sql stable security invoker set search_path='' as
 $$ select instalei_verificacao_api.fila_verificacao() $$;
create function public.ler_prova_cadastro(p_conta uuid,p_categoria text,p_versao int) returns jsonb language sql security invoker set search_path='' as
 $$ select instalei_verificacao_api.ler_prova_cadastro(p_conta,p_categoria,p_versao) $$;
create function public.decidir_verificacao(p_conta uuid,p_versao int,p_aprovar boolean,p_motivo text) returns void language sql security invoker set search_path='' as
 $$ select instalei_verificacao_api.decidir_verificacao(p_conta,p_versao,p_aprovar,p_motivo) $$;
revoke all on all functions in schema instalei_verificacao_api from public,anon,authenticated;
grant execute on all functions in schema instalei_verificacao_api to authenticated;

-- Expose only invoker wrappers. Privileged implementations and evidence stay outside the API schema.
revoke all on function instalei_private.documento_valido(text,text) from public,anon,authenticated;
revoke all on function public.cadastro_verificacao(), public.salvar_identificacao(jsonb,int), public.anexar_prova_cadastro(text,text,int),
 public.encaminhar_cadastro(int,boolean), public.fila_verificacao(), public.ler_prova_cadastro(uuid,text,int), public.decidir_verificacao(uuid,int,boolean,text) from public,anon;
grant execute on function public.cadastro_verificacao(), public.salvar_identificacao(jsonb,int), public.anexar_prova_cadastro(text,text,int),
 public.encaminhar_cadastro(int,boolean), public.fila_verificacao(), public.ler_prova_cadastro(uuid,text,int), public.decidir_verificacao(uuid,int,boolean,text) to authenticated;

-- Periodically remove abandoned evidence. Decisions keep the identity record, not file contents.
select cron.schedule('limpar-rascunhos-verificacao','23 3 * * *',$job$
 delete from instalei_private.verificacoes where estado in ('rascunho','ajustes') and atualizado < now()-interval '30 days';
$job$);

-- Protect new commitments. Status updates, refunds, delivery and already signed contracts remain operable.
create function instalei_private.exigir_verificacao(titular uuid, participante text) returns void
language plpgsql set search_path='' as $$
begin
 if exists(select from instalei_private.ativacao_verificacao a join auth.users u on u.id=titular
   where not a.incluir_anteriores and u.created_at<a.inicio)
 and not exists(select from instalei_private.historico_verificacao h where h.conta=titular and h.evento='aprovacao') then return; end if;
 perform 1 from instalei_private.verificacoes where conta=titular and estado='aprovado' for share;
 if not found then raise exception 'Verificação cadastral pendente (%). Abra o perfil e consulte Identidade e documentos.',participante; end if;
end $$;
create function instalei_private.validar_nova_operacao() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 case tg_table_name
 when 'produtos' then perform instalei_private.exigir_verificacao(new.loja_id,'loja');
 when 'orcamentos' then perform instalei_private.exigir_verificacao(new.tecnico_id,'técnico');
 when 'contratacoes_os' then
   perform instalei_private.exigir_verificacao(new.cliente_id,'cliente');
   perform instalei_private.exigir_verificacao(new.tecnico_id,'técnico');
 when 'marketplace_requests' then
   perform instalei_private.exigir_verificacao(new.buyer_id,'comprador');
   perform instalei_private.exigir_verificacao(new.shop_id,'loja');
 when 'orders' then
   perform instalei_private.exigir_verificacao(new.buyer,'comprador');
   perform instalei_private.exigir_verificacao(new.shop_id,'loja');
 end case;
 return new;
end $$;
revoke all on function instalei_private.exigir_verificacao(uuid,text),instalei_private.validar_nova_operacao() from public,anon,authenticated;

create function instalei_private.atualizar_selo_documental() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.perfil='tecnico' then update public.tecnicos set verificado=(new.estado='aprovado') where id=new.conta;
 elsif new.perfil='loja' then update public.lojas set verificado=(new.estado='aprovado') where id=new.conta; end if;
 return new;
end $$;
revoke all on function instalei_private.atualizar_selo_documental() from public,anon,authenticated;
create trigger refletir_conferencia after update of estado on instalei_private.verificacoes for each row
 when ((old.estado='aprovado') is distinct from (new.estado='aprovado')) execute function instalei_private.atualizar_selo_documental();

-- A decision is tied to the business identity and address actually presented to the reviewer.
create function instalei_private.reexaminar_titular() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update instalei_private.verificacoes set estado='ajustes',versao=versao+1,atualizado=now(),
 motivo='Os dados de identificação ou endereço mudaram. Confira os documentos e envie novamente.'
 where conta=new.id and estado in ('analise','aprovado');
 if found then insert into instalei_private.historico_verificacao(conta,autor,evento)
   values(new.id,auth.uid(),'alteracao_cadastral'); end if;
 return new;
end $$;
revoke all on function instalei_private.reexaminar_titular() from public,anon,authenticated;
create trigger conferir_titular_loja after update on public.lojas for each row
 when ((old.nome_empresa,old.nome_contato,old.cnpj,old.cep,old.endereco,old.numero,old.cidade,old.estado)
 is distinct from (new.nome_empresa,new.nome_contato,new.cnpj,new.cep,new.endereco,new.numero,new.cidade,new.estado))
 execute function instalei_private.reexaminar_titular();
create trigger conferir_titular_tecnico after update on public.tecnicos for each row
 when ((old.nome,old.cpf_cnpj,old.cep,old.endereco,old.numero,old.cidade,old.estado)
 is distinct from (new.nome,new.cpf_cnpj,new.cep,new.endereco,new.numero,new.cidade,new.estado))
 execute function instalei_private.reexaminar_titular();
create trigger conferir_titular_cliente after update on public.clientes for each row
 when ((old.nome,old.empresa,old.cpf_cnpj,old.cep,old.endereco,old.numero,old.cidade,old.estado)
 is distinct from (new.nome,new.empresa,new.cpf_cnpj,new.cep,new.endereco,new.numero,new.cidade,new.estado))
 execute function instalei_private.reexaminar_titular();
