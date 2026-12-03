-- A mailbox invitation grants only case review. Activation needs fresh authentication evidence.
create table instalei_private.revisores_mediacao_os (
  email text primary key check(email=lower(btrim(email))), conta_id uuid unique, ativo boolean not null default true,
  ativado_em timestamptz, criado_em timestamptz not null default now()
);
revoke all on instalei_private.revisores_mediacao_os from public,anon,authenticated;
create function public.pode_revisar_mediacao_os() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from instalei_private.revisores_mediacao_os r join auth.users u on u.id=r.conta_id
    where u.id=auth.uid() and r.ativo and r.email=lower(u.email) and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
$$;
create function public.estado_acesso_mediacao_os() returns text language plpgsql stable security definer set search_path='' as $$
declare u auth.users%rowtype; convite instalei_private.revisores_mediacao_os%rowtype;
begin
  if public.pode_revisar_mediacao_os() then return 'ativo'; end if;
  select * into u from auth.users where id=auth.uid() and deleted_at is null and (banned_until is null or banned_until<=now());
  select * into convite from instalei_private.revisores_mediacao_os where email=lower(u.email) and ativo and conta_id is null;
  if not found then return 'indisponivel'; end if;
  if u.email_confirmed_at is not null and exists(select from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) claim
    where to_timestamp((claim->>'timestamp')::double precision) between now()-interval '20 minutes' and now()+interval '1 minute'
    and ((claim->>'method') in ('magiclink','email/signup','email_change','invite')
      or (claim->>'method'='otp' and nullif(u.phone,'') is null)
      or (claim->>'method'='oauth' and exists(select from auth.identities i where i.user_id=u.id and i.provider='google'
        and lower(i.identity_data->>'email')=convite.email and i.identity_data->>'email_verified'='true'))))
    then return 'pronto'; end if;
  return 'verificar';
end $$;
create function public.ativar_revisao_os() returns void language plpgsql security definer set search_path='' as $$
begin
  if public.pode_revisar_mediacao_os() then return; end if;
  if public.estado_acesso_mediacao_os()<>'pronto' then raise exception 'Confirme o acesso à caixa de e-mail autorizada.'; end if;
  update instalei_private.revisores_mediacao_os r set conta_id=u.id,ativado_em=clock_timestamp() from auth.users u
    where u.id=auth.uid() and r.email=lower(u.email) and r.ativo and (r.conta_id is null or r.conta_id=u.id);
  if not found then raise exception 'Convite indisponível para esta conta.'; end if;
end $$;
revoke all on function public.pode_revisar_mediacao_os(), public.estado_acesso_mediacao_os(), public.ativar_revisao_os() from public,anon,authenticated;
grant execute on function public.pode_revisar_mediacao_os(), public.estado_acesso_mediacao_os(), public.ativar_revisao_os() to authenticated;

-- An allegation, a reply and a decision are separate records. Participants cannot edit the record.
create table public.mediacoes_os (
  id uuid primary key default gen_random_uuid(), ordem_id uuid not null references public.ordens_servico,
  cliente_id uuid not null, tecnico_id uuid not null, autor_id uuid not null,
  tipo text not null check(tipo in ('tecnico_ausente','cliente_ausente','entrega','cobranca','outro')),
  versao_ordem integer not null, aberta_em timestamptz not null default now(),
  prazo_resposta timestamptz not null default (now()+interval '48 hours'),
  pos_envio boolean not null, estado text not null default 'aberta' check(estado in ('aberta','segunda_revisao','retomada','devolucao')),
  versao integer not null default 1, acordo text check(acordo in ('retomada','devolucao')), proponente uuid, primeiro_revisor uuid, encerrada_em timestamptz,
  check(autor_id in(cliente_id,tecnico_id) and cliente_id<>tecnico_id),
  unique(ordem_id,versao_ordem,tipo)
);
create unique index mediacao_aberta_por_ordem on public.mediacoes_os(ordem_id) where estado in ('aberta','segunda_revisao');
create table public.manifestacoes_mediacao_os (
  id uuid primary key default gen_random_uuid(), mediacao_id uuid not null references public.mediacoes_os,
  autor_id uuid not null, papel text not null check(papel in ('cliente','tecnico','equipe')),
  evento text not null check(evento in ('abertura','resposta','proposta_devolucao','retomada','devolucao','acordo_retomada','acordo_devolucao')),
  descricao text not null check(length(btrim(descricao)) between 10 and 2000), mensagem_id uuid references public.mensagens_os,
  registrada_em timestamptz not null default clock_timestamp()
);
create unique index resposta_mediacao_por_parte on public.manifestacoes_mediacao_os(mediacao_id) where evento='resposta';
alter table public.mediacoes_os enable row level security;
alter table public.manifestacoes_mediacao_os enable row level security;
revoke all on public.mediacoes_os,public.manifestacoes_mediacao_os from public,anon,authenticated;
grant select on public.mediacoes_os,public.manifestacoes_mediacao_os to authenticated;
create policy ler_mediacao on public.mediacoes_os for select to authenticated using(
  (select auth.uid()) in (cliente_id,tecnico_id) or (select public.pode_revisar_mediacao_os()));
create policy ler_manifestacao on public.manifestacoes_mediacao_os for select to authenticated using(
  exists(select from public.mediacoes_os m where m.id=mediacao_id));

create table instalei_private.envios_liquidacao_os (
  chave uuid not null references instalei_private.cobrancas_protegidas_os(contrato_id), operacao text not null check(operacao in ('devolucao','repasse')),
  idempotencia uuid unique not null default gen_random_uuid(), valor numeric(10,2) not null, reservada_em timestamptz not null default clock_timestamp(), primary key(chave,operacao)
);
revoke all on instalei_private.envios_liquidacao_os from public,anon,authenticated;

create function instalei_private.registrar_manifestacao_os(m public.mediacoes_os,p_evento text,p_texto text,p_mensagem uuid)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); nome text; evento_id uuid; titulo text;
begin
  nome:=case u when m.cliente_id then 'cliente' when m.tecnico_id then 'tecnico' else 'equipe' end;
  if coalesce(length(btrim(p_texto)),0) not between 10 and 2000 then raise exception 'Descreva o ocorrido em 10 a 2.000 caracteres.'; end if;
  if p_mensagem is not null and not exists(select from public.mensagens_os msg where msg.id=p_mensagem
    and msg.ordem_id=m.ordem_id and msg.tecnico_id=m.tecnico_id and msg.autor_id in (m.cliente_id,m.tecnico_id))
    then raise exception 'Escolha uma mensagem da conversa deste atendimento.'; end if;
  insert into public.manifestacoes_mediacao_os(mediacao_id,autor_id,papel,evento,descricao,mensagem_id)
    values(m.id,u,nome,p_evento,btrim(p_texto),p_mensagem) returning id into evento_id;
  titulo:=case p_evento when 'abertura' then 'Uma ocorrência foi aberta. Você pode apresentar sua versão.'
    when 'resposta' then 'A outra parte respondeu à ocorrência.'
    when 'acordo_retomada' then 'A outra parte propôs retomar o atendimento.' when 'acordo_devolucao' then 'A outra parte propôs encerrar e devolver o valor retido.'
    when 'proposta_devolucao' then 'A devolução proposta aguarda uma segunda revisão.'
    else 'Confira a decisão e a justificativa da mediação.' end;
  insert into public.avisos_os(destinatario,papel,ordem_id,evento,origem,titulo)
    select pessoa,papel,m.ordem_id,'mediacao_'||p_evento,'mediacao:'||evento_id,titulo
    from (values(m.cliente_id,'cliente'),(m.tecnico_id,'tecnico')) partes(pessoa,papel) where pessoa<>u;
end $$;
revoke all on function instalei_private.registrar_manifestacao_os(public.mediacoes_os,text,text,uuid) from public,anon,authenticated;

create function public.abrir_mediacao_os(p_ordem uuid,p_tipo text,p_relato text,p_mensagem uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; m public.mediacoes_os%rowtype; u uuid:=auth.uid(); enviado boolean;
begin
  select * into strict o from public.ordens_servico where id=p_ordem and u in(cliente_id,tecnico_id) and tecnico_id<>cliente_id for update;
  select * into m from public.mediacoes_os where ordem_id=o.id and estado in ('aberta','segunda_revisao');
  if found then
    if m.autor_id=u and m.tipo=p_tipo and exists(select from public.manifestacoes_mediacao_os e where e.mediacao_id=m.id and e.evento='abertura'
      and e.descricao=btrim(p_relato) and e.mensagem_id is not distinct from p_mensagem) then return m.id; end if;
    raise exception 'Já existe uma ocorrência neste chamado. Consulte o protocolo aberto.'; end if;
  if p_tipo is null or p_tipo not in ('tecnico_ausente','cliente_ausente','entrega','cobranca','outro')
    or (p_tipo='cliente_ausente' and u<>o.tecnico_id) or (p_tipo='tecnico_ausente' and u<>o.cliente_id) then raise exception 'Motivo indisponível para esta conta.'; end if;
  if p_tipo<>'cobranca' and not exists(select from public.contratacoes_os where ordem_id=o.id) then raise exception 'Esta ocorrência exige orçamento aprovado.'; end if;
  if p_tipo in ('tecnico_ausente','cliente_ausente') and (o.data_agendada is null or o.data_agendada>now())
    and not exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao in ('em_diagnostico','em_andamento','aguardando_aceite'))
    then raise exception 'Aguarde o horário agendado para informar ausência.'; end if;
  if exists(select from public.mediacoes_os where ordem_id=o.id and ((versao_ordem=o.versao_etapa and (tipo=p_tipo or autor_id=u)) or estado='devolucao'))
    then raise exception 'Consulte o protocolo já analisado nesta etapa. Para complementar a decisão, contate o suporte com o protocolo.'; end if;
  select exists(select from public.transacoes where servico_id=o.id and status in ('estornado','liberado','liquidado_com_taxa')) or exists(
    select from instalei_private.cobrancas_protegidas_os b join public.contratacoes_os c on c.id=b.contrato_vinculado where c.ordem_id=o.id and
      (exists(select from instalei_private.envios_liquidacao_os e where e.chave=b.contrato_id) or
       exists(select from instalei_private.comprovantes_liquidacao_os r where r.contrato_id=b.contrato_id))) into enviado;
  insert into public.mediacoes_os(ordem_id,cliente_id,tecnico_id,autor_id,tipo,versao_ordem,pos_envio)
    values(o.id,o.cliente_id,o.tecnico_id,u,p_tipo,o.versao_etapa,enviado) returning * into m;
  perform instalei_private.registrar_manifestacao_os(m,'abertura',p_relato,p_mensagem);
  return m.id;
end $$;
create or replace function public.informar_ausencia_os(p_ordem uuid,p_relato text) returns void language plpgsql security invoker set search_path='' as $$
begin perform public.abrir_mediacao_os(p_ordem,'tecnico_ausente',p_relato); end $$;

create function public.responder_mediacao_os(p_mediacao uuid,p_relato text,p_mensagem uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare m public.mediacoes_os%rowtype; r public.manifestacoes_mediacao_os%rowtype;
begin
  select * into strict m from public.mediacoes_os where id=p_mediacao and auth.uid() in(cliente_id,tecnico_id) and autor_id<>auth.uid() for update;
  select * into r from public.manifestacoes_mediacao_os where mediacao_id=m.id and evento='resposta';
  if found then
    if r.descricao=btrim(p_relato) and r.mensagem_id is not distinct from p_mensagem then return; end if;
    raise exception 'A manifestação já foi registrada no protocolo.'; end if;
  if m.estado not in ('aberta','segunda_revisao') then raise exception 'A análise deste protocolo terminou.'; end if;
  perform instalei_private.registrar_manifestacao_os(m,'resposta',p_relato,p_mensagem);
  update public.mediacoes_os set versao=versao+1,estado='aberta',primeiro_revisor=null where id=m.id;
end $$;

create function instalei_private.aplicar_resultado_mediacao_os(m public.mediacoes_os,o public.ordens_servico,evento text,p_parecer text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if evento='devolucao' and o.status not in ('concluida','cancelada','encerrada_sem_pecas') then
    update public.ordens_servico set status='cancelada',versao_etapa=versao_etapa+1 where id=o.id;
    insert into public.etapas_ordem_servico(ordem_id,versao,situacao,autor_id,autor_tipo,relato)
      values(o.id,o.versao_etapa+1,'cancelada',auth.uid(),case auth.uid() when m.cliente_id then 'cliente' when m.tecnico_id then 'tecnico' else 'equipe' end,btrim(p_parecer));
  end if;
  if evento<>'proposta_devolucao' and not m.pos_envio then perform instalei_private.preparar_destino_os(o.id); end if;
end $$;
revoke all on function instalei_private.aplicar_resultado_mediacao_os(public.mediacoes_os,public.ordens_servico,text,text) from public,anon,authenticated;

create function public.acordar_mediacao_os(p_mediacao uuid,p_versao integer,p_acordo text) returns void language plpgsql security definer set search_path='' as $$
declare m public.mediacoes_os%rowtype; o public.ordens_servico%rowtype; nota text; u uuid:=auth.uid();
begin
  select os.* into strict o from public.ordens_servico os join public.mediacoes_os c on c.ordem_id=os.id
    where c.id=p_mediacao and u in(c.cliente_id,c.tecnico_id) for update of os;
  select * into strict m from public.mediacoes_os where id=p_mediacao for update;
  if m.versao is distinct from p_versao or m.estado not in ('aberta','segunda_revisao') then raise exception 'O protocolo mudou. Confira os registros.'; end if;
  if p_acordo is null or p_acordo not in ('retomada','devolucao') then raise exception 'Escolha uma condição de acordo.'; end if;
  if p_acordo='devolucao' and (m.pos_envio or not exists(select from public.contratacoes_os where ordem_id=o.id))
    then raise exception 'Não é possível devolver por este protocolo.'; end if;
  nota:=case when p_acordo='devolucao' then 'Encerrar o atendimento e devolver integralmente o valor efetivamente retido.' else 'Encerrar a mediação e seguir as condições da ordem de serviço.' end;
  if m.acordo=p_acordo and m.proponente=u then return; end if;
  if m.acordo=p_acordo and m.proponente<>u then
    perform instalei_private.registrar_manifestacao_os(m,p_acordo,'Aceitou o acordo: '||nota,null);
    update public.mediacoes_os set estado=p_acordo,versao=versao+1,encerrada_em=clock_timestamp() where id=m.id;
    perform instalei_private.aplicar_resultado_mediacao_os(m,o,p_acordo,nota);
  else
    if exists(select from public.manifestacoes_mediacao_os where mediacao_id=m.id and autor_id=u and evento='acordo_'||p_acordo) then raise exception 'Essa proposta já consta no protocolo.'; end if;
    perform instalei_private.registrar_manifestacao_os(m,'acordo_'||p_acordo,'Propôs acordo: '||nota,null);
    update public.mediacoes_os set acordo=p_acordo,proponente=u,versao=versao+1 where id=m.id;
  end if;
end $$;
revoke all on function public.acordar_mediacao_os(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.acordar_mediacao_os(uuid,integer,text) to authenticated;
create function public.decidir_mediacao_os(p_mediacao uuid,p_versao integer,p_decisao text,p_parecer text)
returns void language plpgsql security definer set search_path='' as $$
declare m public.mediacoes_os%rowtype; o public.ordens_servico%rowtype; evento text;
begin
  if auth.uid() is null or not public.pode_revisar_mediacao_os() then raise exception 'Acesso restrito à mediação.'; end if;
  select os.* into strict o from public.ordens_servico os join public.mediacoes_os c on c.ordem_id=os.id
    where c.id=p_mediacao and auth.uid() not in(c.cliente_id,c.tecnico_id) for update of os;
  select * into strict m from public.mediacoes_os where id=p_mediacao for update;
  if m.versao is distinct from p_versao or m.estado not in ('aberta','segunda_revisao') then raise exception 'O protocolo mudou. Confira as manifestações antes de decidir.'; end if;
  if not exists(select from public.manifestacoes_mediacao_os r where r.mediacao_id=m.id and r.evento='resposta') and now()<m.prazo_resposta
    then raise exception 'Aguarde a manifestação da outra parte ou o fim do prazo de resposta.'; end if;
  if p_decisao is null or p_decisao not in ('retomada','devolucao') then raise exception 'Decisão inválida.'; end if;
  if p_decisao='devolucao' and (m.pos_envio or not exists(select from public.contratacoes_os where ordem_id=o.id))
    then raise exception 'Esta ocorrência permite registrar a análise, sem autorizar devolução por este fluxo.'; end if;
  if m.estado='segunda_revisao' and m.primeiro_revisor=auth.uid() then raise exception 'A segunda revisão exige outro responsável.'; end if;
  if p_decisao='devolucao' and o.status='encerrada_sem_pecas' and m.tipo<>'tecnico_ausente' and exists(
    select from public.taxas_visita_os where ordem_id=o.id and decisao='aprovada' and confirmada_cliente_em is not null)
    then raise exception 'Preserve a taxa já aprovada e confirmada. Aplique a regra do chamado.'; end if;
  evento:=case when p_decisao='devolucao' and m.estado='aberta' and exists(
    select from instalei_private.revisores_mediacao_os r join auth.users u on u.id=r.conta_id and lower(u.email)=r.email
    where r.ativo and u.deleted_at is null and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
      and r.conta_id not in (auth.uid(),m.cliente_id,m.tecnico_id)) then 'proposta_devolucao' else p_decisao end;
  perform instalei_private.registrar_manifestacao_os(m,evento,p_parecer,null);
  update public.mediacoes_os set estado=case when evento='proposta_devolucao' then 'segunda_revisao' else evento end,
    primeiro_revisor=case when evento='proposta_devolucao' then auth.uid() else primeiro_revisor end,versao=versao+1,
    encerrada_em=case when evento<>'proposta_devolucao' then clock_timestamp() end where id=m.id;
  perform instalei_private.aplicar_resultado_mediacao_os(m,o,evento,p_parecer);
end $$;
revoke all on function public.abrir_mediacao_os(uuid,text,text,uuid), public.responder_mediacao_os(uuid,text,uuid),
  public.decidir_mediacao_os(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.abrir_mediacao_os(uuid,text,text,uuid), public.responder_mediacao_os(uuid,text,uuid),
  public.decidir_mediacao_os(uuid,integer,text,text) to authenticated;

alter table public.etapas_ordem_servico drop constraint etapas_ordem_servico_autor_tipo_check,
  add constraint etapas_ordem_servico_autor_tipo_check check(autor_tipo in ('cliente','tecnico','equipe'));

create function instalei_private.impedir_etapa_em_mediacao() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.mediacoes_os where ordem_id=old.id and estado in ('aberta','segunda_revisao'))
    then raise exception 'O chamado está em mediação. Consulte a ocorrência para apresentar sua versão.'; end if;
  if new.status='cancelada' and (old.data_agendada<=now() or exists(select from public.etapas_ordem_servico where ordem_id=old.id and situacao in ('em_diagnostico','em_andamento','aguardando_aceite')))
    and exists(select from public.contratacoes_os where ordem_id=old.id) and not exists(select from public.mediacoes_os
      where ordem_id=old.id and estado='devolucao') then raise exception 'Após o horário da visita ou início do serviço, use Informar um problema para analisar o cancelamento.'; end if;
  return new;
end $$;
revoke all on function instalei_private.impedir_etapa_em_mediacao() from public,anon,authenticated;
create trigger conferir_mediacao_antes_da_etapa before update of status,data_agendada on public.ordens_servico for each row
  when ((new.status,new.data_agendada) is distinct from (old.status,old.data_agendada))
  execute function instalei_private.impedir_etapa_em_mediacao();

create function instalei_private.impedir_cobranca_em_mediacao() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.mediacoes_os m join public.contratacoes_os c on c.ordem_id=m.ordem_id where c.id=coalesce(new.contratacao_id,new.contrato_id)
    and m.estado in ('aberta','segunda_revisao','devolucao')) then raise exception 'A cobrança do chamado está bloqueada pela mediação.'; end if;
  return new;
end $$;
revoke all on function instalei_private.impedir_cobranca_em_mediacao() from public,anon,authenticated;
create trigger bloquear_nova_cobranca_em_mediacao before insert on instalei_private.cobrancas_protegidas_os for each row execute function instalei_private.impedir_cobranca_em_mediacao();

-- Only the particular message cited in a case is shared with its reviewers.
create function public.prova_mediacao_os(p_manifestacao uuid) returns table(texto text,foto_base64 text,audio_base64 text,audio_tipo text,criada_em timestamptz)
language sql stable security definer set search_path='' as $$
  select msg.texto,encode(msg.foto,'base64'),encode(msg.audio,'base64'),msg.audio_tipo,msg.criada_em
  from public.manifestacoes_mediacao_os e join public.mediacoes_os m on m.id=e.mediacao_id
  join public.mensagens_os msg on msg.id=e.mensagem_id and msg.ordem_id=m.ordem_id and msg.tecnico_id=m.tecnico_id
  where e.id=p_manifestacao and (auth.uid() in(m.cliente_id,m.tecnico_id) or public.pode_revisar_mediacao_os())
$$;
revoke all on function public.prova_mediacao_os(uuid) from public,anon,authenticated;
grant execute on function public.prova_mediacao_os(uuid) to authenticated;
create or replace function public.validate_visit_change() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status is distinct from old.status then
    if not coalesce(case old.status
      when 'aberta' then new.status in ('agendada','em_espera','em_deslocamento','em_diagnostico','em_andamento','cancelada')
      when 'em_negociacao' then new.status in ('agendada','em_espera','em_diagnostico','cancelada')
      when 'agendada' then new.status in ('em_espera','em_deslocamento','em_diagnostico','em_andamento','cancelada')
      when 'em_deslocamento' then new.status in ('em_diagnostico','nao_concluido','em_espera','cancelada')
      when 'em_diagnostico' then new.status in ('em_andamento','aguardando_pecas','nao_concluido','em_espera','encerrada_sem_pecas','cancelada')
      when 'em_andamento' then new.status in ('aguardando_aceite','nao_concluido','aguardando_pecas','em_espera','encerrada_sem_pecas','cancelada')
      when 'em_espera' then new.status in ('agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_pecas','nao_concluido','cancelada')
      when 'aguardando_pecas' then new.status in ('retorno_agendado','em_andamento','encerrada_sem_pecas','cancelada')
      when 'nao_concluido' then new.status in ('retorno_agendado','em_andamento','aguardando_pecas','encerrada_sem_pecas','cancelada')
      when 'retorno_agendado' then new.status in ('em_deslocamento','em_diagnostico','em_espera','aguardando_pecas','nao_concluido','cancelada')
      when 'aguardando_aceite' then new.status in ('contestada','concluida') or (new.status='cancelada' and exists(
        select from public.mediacoes_os m where m.ordem_id=old.id and m.estado='devolucao'))
      when 'contestada' then new.status in ('retorno_agendado','em_andamento','aguardando_aceite','aguardando_pecas','nao_concluido','encerrada_sem_pecas','cancelada')
      else false end,false) then raise exception 'Esta etapa está indisponível para a situação atual.'; end if;
    if new.status in ('em_andamento','aguardando_aceite') and not exists(
      select 1 from public.orcamentos q where q.ordem_servico_id=old.id and q.tecnico_id=old.tecnico_id
        and q.cliente_id=old.cliente_id and q.status='aprovado' and q.data_aprovacao is not null
    ) then raise exception 'A manutenção exige um orçamento aprovado pelo cliente.'; end if;
    if new.status in ('concluida','contestada') and
      (auth.uid() is null or auth.uid() is distinct from old.cliente_id or old.tecnico_id=auth.uid()) then
      raise exception 'Somente o cliente pode decidir sobre a entrega.';
    end if;
    if new.status='concluida' then new.data_conclusao:=now(); new.aceite_final_em:=now(); end if;
  end if;
  if new.data_agendada is distinct from old.data_agendada and
     (new.status not in ('agendada','retorno_agendado') or new.data_agendada is null or not isfinite(new.data_agendada)
      or new.data_agendada<=now()) then raise exception 'Escolha uma data e hora futuras para a visita.'; end if;
  return new;
end $$;
create or replace function instalei_private.preparar_destino_os(p_ordem uuid) returns void
language plpgsql security definer set search_path='' as $$
declare o public.ordens_servico%rowtype; t public.transacoes%rowtype; taxa public.taxas_visita_os%rowtype;
  destino text; repasse numeric; disputado boolean; falta text; total_recebido numeric;
begin
  select * into o from public.ordens_servico where id=p_ordem for update;
  if not found or o.status not in ('concluida','cancelada','encerrada_sem_pecas') then return; end if;
  select * into taxa from public.taxas_visita_os f where f.ordem_id=o.id and f.cliente_id=o.cliente_id and f.tecnico_id=o.tecnico_id
    and f.decisao='aprovada' and f.decidida_em is not null and f.realizada_em is not null;
  select situacao into falta from public.faltas_tecnicas_os where ordem_id=o.id;
  if exists(select from public.mediacoes_os where ordem_id=o.id and estado='devolucao' and not pos_envio) then falta:='confirmada'; end if;
  select count(*)>1 and not bool_and(exists(select from instalei_private.cobrancas_protegidas_os b join public.contratacoes_os c
    on c.id=b.contratacao_id where c.ordem_id=o.id and b.contrato_id=tx.id and b.valor_etapa=tx.valor_total and b.pagamento is not null)),
    coalesce(sum(tx.valor_total),0) into disputado,total_recebido from public.transacoes tx
    where tx.servico_id=o.id and tx.status in ('retido','pago','liberado','estornado','liquidado_com_taxa');
  for t in select * from public.transacoes where servico_id=o.id and cliente_id=o.cliente_id and tecnico_id=o.tecnico_id
    and status='retido' and valor_total>0 and valor_total<'Infinity'::numeric loop
    if o.status='concluida' and t.etapa_contratada='entrada' and total_recebido<o.valor_total and falta is distinct from 'confirmada' and not disputado then
      continue;
    end if;
    destino:='revisao'; repasse:=null;
    if not disputado and t.data_pagamento is not null and instalei_private.custodia_identificada_os(t.id,t.mercadopago_payment_id) then
      if falta='em_analise' then
        destino:='revisao';
      elsif falta='confirmada' then
        destino:='devolucao';repasse:=0;
      elsif o.status='concluida' and o.aceite_final_em is not null and total_recebido=o.valor_total
        and exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao='aguardando_aceite' and autor_id=o.tecnico_id)
        and exists(select from public.etapas_ordem_servico where ordem_id=o.id and situacao='concluida' and autor_id=o.cliente_id)
      then destino:='repasse';repasse:=t.valor_total;
      elsif (o.status='encerrada_sem_pecas' or (o.status='cancelada' and falta='improcedente'))
        and (taxa.id is null or taxa.confirmada_cliente_em is not null) then
        repasse:=least(coalesce(taxa.valor,0),t.valor_total);destino:=case when repasse>0 then 'devolucao_com_taxa' else 'devolucao' end;
      elsif o.status='cancelada' and not exists(select from public.etapas_ordem_servico
        where ordem_id=o.id and situacao in ('em_diagnostico','em_andamento','aguardando_aceite')) then
        destino:='devolucao';repasse:=0;
      end if;
    end if;
    insert into public.instrucoes_liquidacao_os(transacao_id,ordem_id,versao,destino,total,valor_tecnico,valor_cliente,taxa_id)
      values(t.id,o.id,o.versao_etapa,destino,t.valor_total,repasse,t.valor_total-repasse,case when destino='devolucao_com_taxa' then taxa.id end)
      on conflict(transacao_id) do update set versao=excluded.versao,destino=excluded.destino,total=excluded.total,valor_tecnico=excluded.valor_tecnico,
        valor_cliente=excluded.valor_cliente,taxa_id=excluded.taxa_id;
  end loop;
end $$;



create view instalei_private.fila_liquidacoes_os as
 select b.contrato_id as chave,o.id as ordem_id,i.registrado_em,b.provedor,b.conta,b.pagamento,perna.operacao,perna.valor
 from instalei_private.cobrancas_protegidas_os b
 join public.transacoes t on t.id=b.contrato_id and t.status='retido'
 join public.instrucoes_liquidacao_os i on i.transacao_id=t.id and i.destino<>'revisao'
 join public.ordens_servico o on o.id=i.ordem_id and o.versao_etapa=i.versao
 cross join lateral (values('repasse',i.valor_tecnico),('devolucao',i.valor_cliente)) as perna(operacao,valor)
 where b.pagamento is not null and perna.valor>0 and not exists(select from instalei_private.comprovantes_liquidacao_os r
   where r.contrato_id=b.contrato_id and r.operacao=perna.operacao)
 and (not exists(select from public.mediacoes_os m where m.ordem_id=o.id and m.estado in ('aberta','segunda_revisao'))
   or exists(select from instalei_private.envios_liquidacao_os e where e.chave=b.contrato_id and e.operacao=perna.operacao));
revoke all on instalei_private.fila_liquidacoes_os from public,anon,authenticated;
create or replace function public.liquidacoes_pendentes_os(p_limite integer default 50)
returns table(chave uuid,provedor text,conta text,pagamento text,operacao text,valor numeric)
language sql stable security definer set search_path='' as $$
  select f.chave,f.provedor,f.conta,f.pagamento,f.operacao,f.valor from instalei_private.fila_liquidacoes_os f
  order by f.registrado_em,f.chave,f.operacao limit greatest(0,least(coalesce(p_limite,50),200))
$$;

-- A worker first reserves this specific instruction under the same order lock as opening a case.
create function public.reservar_liquidacao_os(p_chave uuid,p_operacao text,p_valor numeric) returns uuid
language plpgsql security definer set search_path='' as $$
declare token uuid;
begin
  perform 1 from public.ordens_servico o join public.transacoes t on t.servico_id=o.id where t.id=p_chave for update of o;
  if not exists(select from instalei_private.fila_liquidacoes_os where chave=p_chave and operacao=p_operacao and valor=p_valor) then
    raise exception 'A operação não está autorizada para envio.'; end if;
  insert into instalei_private.envios_liquidacao_os(chave,operacao,valor) values(p_chave,p_operacao,p_valor) on conflict(chave,operacao) do nothing;
  select idempotencia into strict token from instalei_private.envios_liquidacao_os where chave=p_chave and operacao=p_operacao and valor=p_valor;
  return token;
end $$;
revoke all on function public.reservar_liquidacao_os(uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.reservar_liquidacao_os(uuid,text,numeric) to service_role;
create function instalei_private.conferir_reserva_liquidacao_os() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from instalei_private.envios_liquidacao_os where chave=new.contrato_id and operacao=new.operacao and valor=new.valor)
    then raise exception 'O envio ao provedor exige reserva prévia da operação.'; end if;
  return new;
end $$;
revoke all on function instalei_private.conferir_reserva_liquidacao_os() from public,anon,authenticated;
create trigger exigir_reserva before insert on instalei_private.comprovantes_liquidacao_os for each row execute function instalei_private.conferir_reserva_liquidacao_os();
create or replace view public.rastreio_os with(security_invoker=true,security_barrier=true) as
select o.id,o.titulo,o.descricao,o.status,o.data_agendada,o.endereco_servico,o.valor_total,o.created_at,o.categoria,o.avaliacao,
       o.cliente_id,o.tecnico_id,o.versao_etapa,o.aceite_final_em,o.updated_at,o.data_conclusao,o.valor_servico,
       case when o.status='em_espera' then (select e.situacao from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao<>'em_espera' order by e.versao desc limit 1) end etapa_anterior,
       case when q.status='enviado' and q.data_validade<=now() then 'expirado' else q.status end cotacao,
       case when disputa.id is not null and not disputa.pos_envio then 'em_mediacao' else coalesce(f.situacao,case when c.protecao_solicitada_em is not null and o.status not in ('concluida','cancelada','encerrada_sem_pecas') then 'aguardando_custodia' else 'sem_pagamento' end) end financeiro, f.valor_retido,case when disputa.id is null or disputa.pos_envio then f.valor_tecnico end valor_tecnico,case when disputa.id is null or disputa.pos_envio then f.valor_cliente end valor_cliente,
       (select v.decisao from public.taxas_visita_os v where v.ordem_id=o.id and v.cliente_id=o.cliente_id and v.tecnico_id=o.tecnico_id order by v.proposta_em desc limit 1) taxa_decisao,
       exists(select from public.etapas_ordem_servico e where e.ordem_id=o.id and e.situacao='em_diagnostico' and e.autor_id=o.tecnico_id) houve_chegada, disputa.id as mediacao_ativa
from public.ordens_servico o
left join public.mediacoes_os disputa on disputa.ordem_id=o.id and disputa.estado in ('aberta','segunda_revisao')
left join public.contratacoes_os c on c.ordem_id=o.id
left join lateral(select q.status,q.data_validade from public.orcamentos q where q.ordem_servico_id=o.id
  and q.cliente_id=o.cliente_id and q.tecnico_id=o.tecnico_id and q.status in ('aprovado','enviado','rejeitado')
  order by (q.status='aprovado') desc,q.created_at desc,q.id desc limit 1) q on true
left join lateral(select case
    when count(*) filter(where t.status in ('retido','pago','liberado','estornado','liquidado_com_taxa'))>1 and
      not bool_and(t.etapa_contratada is not null) filter(where t.status in ('retido','pago','liberado','estornado','liquidado_com_taxa')) then 'revisao'
    when o.status='concluida' and bool_or(t.etapa_contratada='entrada') and sum(t.valor_total) filter(where t.status in ('retido','liberado'))<o.valor_total then 'aguardando_saldo'
    else (array_agg(case when t.status='retido' then coalesce(i.destino,'retido') else t.status end
      order by (t.status='retido') desc,(t.status in ('pago','liberado','estornado','liquidado_com_taxa')) desc,t.created_at desc,t.id))[1] end situacao,
    sum(t.valor_total) filter(where t.status='retido') valor_retido,
    case when count(i.transacao_id)>0 and bool_and(i.valor_tecnico is not null) then sum(i.valor_tecnico) end valor_tecnico,
    case when count(i.transacao_id)>0 and bool_and(i.valor_cliente is not null) then sum(i.valor_cliente) end valor_cliente
  from public.transacoes t left join public.instrucoes_liquidacao_os i on i.transacao_id=t.id
  where t.servico_id=o.id and t.cliente_id=o.cliente_id and t.tecnico_id=o.tecnico_id) f on true;



create function instalei_private.impedir_contratacao_em_mediacao() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.mediacoes_os where ordem_id=new.ordem_id and estado in ('aberta','segunda_revisao'))
    then raise exception 'Aguarde a análise da ocorrência antes de contratar.'; end if;
  return new;
end $$;
revoke all on function instalei_private.impedir_contratacao_em_mediacao() from public,anon,authenticated;
create trigger conferir_mediacao_no_contrato before insert on public.contratacoes_os for each row execute function instalei_private.impedir_contratacao_em_mediacao();

create function public.contexto_mediacao_os(p_mediacao uuid) returns table(agendada_em timestamptz,valor_aprovado numeric,etapa text,registro text,autor text,registrado_em timestamptz,relato text)
language sql stable security definer set search_path='' as $$
  select o.data_agendada,c.valor,o.status,e.situacao,e.autor_tipo,e.registrado_em,e.relato
  from public.mediacoes_os m join public.ordens_servico o on o.id=m.ordem_id
  left join public.contratacoes_os c on c.ordem_id=o.id left join public.etapas_ordem_servico e on e.ordem_id=o.id
  where m.id=p_mediacao and (auth.uid() in(m.cliente_id,m.tecnico_id) or public.pode_revisar_mediacao_os()) order by e.versao
$$;
revoke all on function public.contexto_mediacao_os(uuid) from public,anon,authenticated;
grant execute on function public.contexto_mediacao_os(uuid) to authenticated;
