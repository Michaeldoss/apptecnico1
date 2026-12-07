alter table instalei_private.verificacoes
 add column cpf_responsavel text not null default '', add column constituicao text not null default '',
 add column vinculo text not null default '', add column inscricao_estadual text not null default '',
 add column complementos_aprovados text[] not null default '{}',
 add column complemento_em_analise boolean not null default false,
 add column parecer_complemento text not null default '';
alter table instalei_private.provas_cadastro drop constraint provas_cadastro_categoria_check;
alter table instalei_private.provas_cadastro add check(categoria in ('identidade','endereco','empresa','constitutivo','representacao','qualificacao','registro','selfie'));
alter table instalei_private.verificacoes add column pontos int generated always as (
 case when estado='aprovado' then 70 + case when 'selfie'=any(complementos_aprovados) then 15 else 0 end
 + case when complementos_aprovados && array['qualificacao','registro'] then 15 else 0 end else 0 end
) stored;
create or replace function instalei_verificacao_api.salvar_identificacao(p_dados jsonb,p_versao int) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); perfil_atual text:=public.instalei_account_role(); v instalei_private.verificacoes;
  pessoa text:=p_dados->>'pessoa'; nome text:=trim(p_dados->>'nome');
  doc text:=upper(regexp_replace(p_dados->>'documento','[./[:space:]-]','','g'));
  responsavel text:=coalesce(trim(p_dados->>'responsavel'),''); atividade text:=coalesce(trim(p_dados->>'atividade'),'');
  registro text:=coalesce(trim(p_dados->>'registro'),''); emissor text:=coalesce(trim(p_dados->>'emissor'),'');
  cpf text:=coalesce(regexp_replace(p_dados->>'cpf_responsavel','[.[:space:]-]','','g'),'');
  natureza text:=coalesce(p_dados->>'constituicao',''); papel text:=coalesce(p_dados->>'vinculo','');
  ie text:=coalesce(trim(p_dados->>'inscricao_estadual'),'');
begin
 if perfil_atual='loja' and pessoa is distinct from 'PJ' then raise exception 'A loja precisa cadastrar a empresa com CNPJ.'; end if;
 if pessoa='PJ' then
   if not instalei_private.documento_valido('PF',cpf) or natureza not in ('sociedade','mei','individual','outra')
     or papel not in ('titular','procurador') or length(ie)>30 then raise exception 'Confira o CPF do representante, o vínculo e o tipo de empresa.'; end if;
 else cpf:=''; natureza:=''; papel:=''; ie:=''; responsavel:=''; end if;
 if uid is null or perfil_atual is null or perfil_atual not in ('cliente','tecnico','loja') then raise exception 'Entre no seu painel.'; end if;
 if instalei_private.documento_valido(pessoa,doc) is not true or coalesce(length(nome),0) not between 3 and 160
   or length(responsavel)>160 or (pessoa='PJ' and length(responsavel)<3) or length(atividade)>240
   or length(registro)>100 or length(emissor)>160 then raise exception 'Confira o nome, CPF ou CNPJ e o responsável pela empresa.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into v from instalei_private.verificacoes where conta=uid for update;
 if coalesce(v.versao,0) is distinct from p_versao then raise exception 'A ficha mudou. Atualize a página.'; end if;
 if v.estado in ('analise','aprovado') then raise exception 'Reabra a ficha antes de editar.'; end if;
 -- Evidence supplied for a previous legal identity cannot be reused for another.
 if (v.pessoa,v.documento,v.nome,v.responsavel,v.cpf_responsavel,v.constituicao,v.vinculo) is distinct from (pessoa,doc,nome,responsavel,cpf,natureza,papel) then
   delete from instalei_private.provas_cadastro where conta=uid;
 end if;
 insert into instalei_private.verificacoes(conta,perfil,pessoa,nome,documento,responsavel,atividade,registro,emissor,cpf_responsavel,constituicao,vinculo,inscricao_estadual)
 values(uid,perfil_atual,pessoa,nome,doc,responsavel,atividade,registro,emissor,cpf,natureza,papel,ie)
 on conflict(conta) do update set pessoa=excluded.pessoa,nome=excluded.nome,documento=excluded.documento,
 responsavel=excluded.responsavel,atividade=excluded.atividade,registro=excluded.registro,emissor=excluded.emissor,
 cpf_responsavel=excluded.cpf_responsavel,constituicao=excluded.constituicao,vinculo=excluded.vinculo,inscricao_estadual=excluded.inscricao_estadual,
 estado='rascunho',atualizado=now(),versao=verificacoes.versao+1;
end $$;
create or replace function instalei_verificacao_api.anexar_prova_cadastro(p_categoria text,p_arquivo text,p_versao int) returns void
language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; arquivo bytea; formato text;
begin
 select * into v from instalei_private.verificacoes where conta=auth.uid() for update;
 if not found or (v.estado not in ('rascunho','ajustes','aprovado') or v.complemento_em_analise or (v.estado='aprovado' and (p_categoria not in ('selfie','qualificacao','registro') or p_categoria=any(v.complementos_aprovados)))) or v.versao is distinct from p_versao then raise exception 'Atualize a ficha antes de anexar.'; end if;
 if p_categoria is null or p_categoria not in ('identidade','endereco','empresa','constitutivo','representacao','qualificacao','registro','selfie')
   or (p_categoria in ('empresa','representacao','constitutivo') and v.pessoa<>'PJ') then raise exception 'Categoria inválida.'; end if;
 if p_arquivo is null then
   delete from instalei_private.provas_cadastro where conta=v.conta and categoria=p_categoria;
 else
   if length(p_arquivo)>2796204 then raise exception 'Limite de 2 MB por arquivo.'; end if;
   arquivo:=decode(p_arquivo,'base64');
   formato:=case when substring(arquivo from 1 for 5)=decode('255044462d','hex') then 'pdf'
               when substring(arquivo from 1 for 8)=decode('89504e470d0a1a0a','hex') then 'png'
               when substring(arquivo from 1 for 3)=decode('ffd8ff','hex') then 'jpg' end;
   if p_categoria='selfie' and formato='pdf' then raise exception 'Envie a selfie em JPG ou PNG.'; end if;
   if formato is null or octet_length(arquivo) not between 8 and 2097152 then raise exception 'Envie PDF, JPG ou PNG de até 2 MB.'; end if;
   insert into instalei_private.provas_cadastro values(v.conta,p_categoria,formato,arquivo)
   on conflict(conta,categoria) do update set formato=excluded.formato,conteudo=excluded.conteudo;
 end if;
 update instalei_private.verificacoes set atualizado=now(),versao=versao+1 where conta=v.conta;
end $$;
create or replace function instalei_verificacao_api.encaminhar_cadastro(p_versao int,p_reabrir boolean default false) returns void
language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; anexos text[]; contato record;
begin
 select * into v from instalei_private.verificacoes where conta=auth.uid() for update;
 if not found or v.versao is distinct from p_versao then raise exception 'Atualize a página e tente novamente.'; end if;
 if v.estado='aprovado' and not p_reabrir then
   if v.complemento_em_analise or not exists(select from instalei_private.provas_cadastro where conta=v.conta and categoria in ('selfie','qualificacao','registro')) then raise exception 'Anexe um comprovante complementar antes de enviar.'; end if;
   update instalei_private.verificacoes set complemento_em_analise=true,parecer_complemento='',versao=versao+1,atualizado=now() where conta=v.conta;
   insert into instalei_private.historico_verificacao(conta,autor,evento) values(v.conta,auth.uid(),'envio_complementar');
   return;
 end if;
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
   if not (array['identidade','endereco'] <@ anexos) or (v.perfil='loja' and v.pessoa<>'PJ')
     or (v.pessoa='PJ' and (not (array['empresa','constitutivo'] <@ anexos) or not instalei_private.documento_valido('PF',v.cpf_responsavel)))
     or (v.vinculo='procurador' and not ('representacao'=any(anexos))) then
     raise exception 'Complete a identificação e anexe os comprovantes obrigatórios.'; end if;
 end if;
 update instalei_private.verificacoes set estado=case when p_reabrir then 'rascunho' else 'analise' end,
 versao=versao+1,atualizado=now(),motivo='' where conta=v.conta;
 insert into instalei_private.historico_verificacao(conta,evento,autor) values(v.conta,case when p_reabrir then 'reabertura' else 'envio' end,auth.uid());
end $$;
create or replace function instalei_verificacao_api.fila_verificacao() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from instalei_private.revisores_cadastro where conta=auth.uid()) then raise exception 'Acesso restrito à revisão cadastral.'; end if;
 return coalesce((select jsonb_agg(to_jsonb(f) order by f.atualizado) from (
   select v.*, case v.perfil
      when 'loja' then (select concat_ws(' · ',l.nome_empresa,l.nome_contato,l.cnpj,l.endereco,l.numero,l.cep,l.cidade,l.estado) from public.lojas l where l.id=v.conta)
      when 'tecnico' then (select concat_ws(' · ',t.nome,t.cpf_cnpj,t.endereco,t.numero,t.cep,t.cidade,t.estado) from public.tecnicos t where t.id=v.conta)
      else (select concat_ws(' · ',c.nome,c.empresa,c.cpf_cnpj,c.endereco,c.numero,c.cep,c.cidade,c.estado) from public.clientes c where c.id=v.conta) end as cadastro,
      array(select categoria from instalei_private.provas_cadastro d where d.conta=v.conta order by categoria) as arquivos
   from instalei_private.verificacoes v where (v.estado='analise' or (v.estado='aprovado' and v.complemento_em_analise)) and v.conta<>auth.uid() order by v.atualizado limit 50) f),'[]'::jsonb);
end $$;
create or replace function instalei_verificacao_api.ler_prova_cadastro(p_conta uuid,p_categoria text,p_versao int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; resposta jsonb;
begin
 if not exists(select from instalei_private.revisores_cadastro where conta=auth.uid()) or p_conta=auth.uid() then raise exception 'Acesso restrito.'; end if;
 select * into v from instalei_private.verificacoes where conta=p_conta and (estado='analise' or (estado='aprovado' and complemento_em_analise)) and versao=p_versao for share;
 if not found then raise exception 'Esta ficha saiu da fila.'; end if;
 select jsonb_build_object('formato',formato,'arquivo',encode(conteudo,'base64')) into strict resposta
 from instalei_private.provas_cadastro where conta=p_conta and categoria=p_categoria;
 insert into instalei_private.historico_verificacao(conta,evento,autor,versao) values(p_conta,'consulta_'||p_categoria,auth.uid(),v.versao);
 return resposta;
end $$;
create or replace function instalei_verificacao_api.decidir_documentos(p_conta uuid,p_versao int,p_aprovar boolean,p_motivo text,p_itens text[])
returns void language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; extras text[];
begin
 if not exists(select from instalei_private.revisores_cadastro where conta=auth.uid()) or p_conta=auth.uid() then raise exception 'É preciso um revisor independente.'; end if;
 select * into v from instalei_private.verificacoes where conta=p_conta for update;
 if not found or (v.estado<>'analise' and not (v.estado='aprovado' and v.complemento_em_analise)) or v.versao is distinct from p_versao then raise exception 'Esta ficha mudou. Atualize a fila.'; end if;
 if p_aprovar is null or coalesce(length(trim(p_motivo)),0) not between 5 and 500 then raise exception 'Registre o que foi conferido ou o que precisa ser corrigido.'; end if;
 if p_aprovar and v.estado='analise' and ((v.perfil='loja' and v.pessoa<>'PJ')
   or (v.pessoa='PJ' and (not instalei_private.documento_valido('PF',v.cpf_responsavel)
     or not exists(select from instalei_private.provas_cadastro where conta=v.conta and categoria='constitutivo')))) then
   raise exception 'Solicite correção para conferir o representante e o documento constitutivo.'; end if;
 if p_aprovar and exists(select from instalei_private.provas_cadastro d where d.conta=p_conta and not exists(
    select from instalei_private.historico_verificacao h where h.conta=p_conta and h.autor=auth.uid() and h.versao=v.versao and h.evento='consulta_'||d.categoria)) then
   raise exception 'Abra e confira todos os comprovantes desta versão antes de aprovar.'; end if;
 select coalesce(array_agg(distinct d.categoria),'{}') into extras from instalei_private.provas_cadastro d
 where d.conta=p_conta and d.categoria=any(p_itens) and d.categoria in ('selfie','qualificacao','registro');
 if not coalesce(p_itens,'{}') <@ extras then raise exception 'Os pontos exigem um comprovante desta ficha.'; end if;
 if v.complemento_em_analise then
   update instalei_private.verificacoes set complemento_em_analise=false,parecer_complemento=trim(p_motivo),versao=versao+1,atualizado=now(),
    complementos_aprovados=case when p_aprovar then array(select distinct unnest(v.complementos_aprovados||extras)) else v.complementos_aprovados end where conta=p_conta;
 else
   update instalei_private.verificacoes set complementos_aprovados=case when p_aprovar then extras else '{}' end,estado=case when p_aprovar then 'aprovado' else 'ajustes' end,
 motivo=trim(p_motivo),versao=versao+1,atualizado=now() where conta=p_conta;
 end if;
 insert into instalei_private.historico_verificacao(conta,evento,autor,versao,parecer) values(p_conta,case when v.complemento_em_analise then 'parecer_complementar' when p_aprovar then 'aprovacao' else 'ajustes' end,auth.uid(),v.versao,trim(p_motivo));
 if p_aprovar then delete from instalei_private.provas_cadastro where conta=p_conta; end if;
exception when unique_violation then raise exception 'Este documento já tem aprovação neste perfil. Confira a titularidade.';
end $$;

create or replace function instalei_verificacao_api.decidir_verificacao(p_conta uuid,p_versao int,p_aprovar boolean,p_motivo text)
returns void language sql security invoker set search_path='' as $$
 select instalei_verificacao_api.decidir_documentos(p_conta,p_versao,p_aprovar,p_motivo,'{}') $$;
create function public.decidir_documentos(p_conta uuid,p_versao int,p_aprovar boolean,p_motivo text,p_itens text[])
returns void language sql security invoker set search_path='' as $$
 select instalei_verificacao_api.decidir_documentos(p_conta,p_versao,p_aprovar,p_motivo,p_itens) $$;
revoke all on function public.decidir_documentos(uuid,int,boolean,text,text[]),instalei_verificacao_api.decidir_documentos(uuid,int,boolean,text,text[]) from public,anon;
grant execute on function public.decidir_documentos(uuid,int,boolean,text,text[]),instalei_verificacao_api.decidir_documentos(uuid,int,boolean,text,text[]) to authenticated;
create function instalei_private.invalidar_pontos() returns trigger language plpgsql set search_path='' as $$
begin
 new.complementos_aprovados:='{}'; new.complemento_em_analise:=false; new.parecer_complemento:='';
 return new;
end $$;
create trigger invalidar_pontos before update of estado on instalei_private.verificacoes for each row
 when (old.estado='aprovado' and new.estado<>'aprovado') execute function instalei_private.invalidar_pontos();
revoke all on function instalei_private.invalidar_pontos() from public,anon,authenticated;

-- The editable customer contact record accepts the same CNPJ formats as the private identity form.
alter table public.clientes drop constraint if exists valid_cpf_cnpj;
alter table public.clientes add constraint valid_cpf_cnpj check (cpf_cnpj is null
 or cpf_cnpj ~ '^[0-9]{3}\.?[0-9]{3}\.?[0-9]{3}-?[0-9]{2}$'
 or cpf_cnpj ~* '^[A-Z0-9]{2}\.?[A-Z0-9]{3}\.?[A-Z0-9]{3}/?[A-Z0-9]{4}-?[0-9]{2}$');

select cron.schedule('limpar-complementos-cadastrais','41 3 * * *',$job$
 with vencidos as (
   select v.conta from instalei_private.verificacoes v where v.estado='aprovado'
   and not v.complemento_em_analise and v.atualizado < now()-interval '30 days'
   and exists(select from instalei_private.provas_cadastro p where p.conta=v.conta) for update
 ), removidos as (
   delete from instalei_private.provas_cadastro p using vencidos v where p.conta=v.conta returning p.conta
 )
 update instalei_private.verificacoes set versao=versao+1 where conta in (select conta from removidos);
$job$);
