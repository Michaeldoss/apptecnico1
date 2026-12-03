create table public.avisos_os (
  id uuid primary key default gen_random_uuid(),
  destinatario uuid not null,
  papel text not null check (papel in ('cliente','tecnico')),
  ordem_id uuid not null references public.ordens_servico on delete cascade,
  evento text not null,
  origem text not null,
  titulo text not null,
  mensagem_id uuid references public.mensagens_os on delete cascade,
  criado_em timestamptz not null default clock_timestamp(),
  lido_em timestamptz,
  constraint aviso_os_evento_unico unique(destinatario,ordem_id,origem)
);
create index avisos_da_conta on public.avisos_os(destinatario,papel,criado_em desc,id desc);
create index avisos_de_mensagem on public.avisos_os(mensagem_id) where mensagem_id is not null;
alter table public.avisos_os enable row level security;
revoke all on public.avisos_os from public,anon,authenticated;
grant select on public.avisos_os to authenticated;
create policy "Participante recebe seus avisos" on public.avisos_os for select to authenticated
using (destinatario=(select auth.uid()) and exists(select 1 from public.ordens_servico o
  where o.id=ordem_id and destinatario=case papel when 'cliente' then o.cliente_id else o.tecnico_id end));

create function instalei_private.ler_aviso_os(p_id uuid) returns void
language sql security definer set search_path='' as $$
  update public.avisos_os set lido_em=now() where id=p_id and destinatario=(select auth.uid()) and lido_em is null;
$$;
revoke all on function instalei_private.ler_aviso_os(uuid) from public,anon,authenticated;
grant execute on function instalei_private.ler_aviso_os(uuid) to authenticated;
create function public.ler_aviso_os(p_id uuid) returns void language sql security invoker set search_path=''
as $$ select instalei_private.ler_aviso_os(p_id) $$;
revoke all on function public.ler_aviso_os(uuid) from public,anon,authenticated;
grant execute on function public.ler_aviso_os(uuid) to authenticated;

create function instalei_private.gerar_aviso_os() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  os uuid; ator uuid; evento text; origem text; titulo text; msg uuid; cliente uuid; tecnico uuid;
begin
  if tg_table_name='orcamentos' then
    if new.ordem_servico_id is null or new.status is null or new.status not in ('enviado','aprovado','rejeitado') then return new; end if;
    if tg_op='UPDATE' and new.status is not distinct from old.status then return new; end if;
    os:=new.ordem_servico_id;
    ator:=case when new.status='enviado' then new.tecnico_id else new.cliente_id end;
    evento:='orcamento_'||new.status;
    origem:=evento||':'||new.id;
    titulo:=case new.status when 'enviado' then 'Orçamento disponível para aprovação'
      when 'aprovado' then 'O cliente aprovou o orçamento' else 'O cliente recusou o orçamento' end;
  elsif tg_table_name='mensagens_os' then
    os:=new.ordem_id; ator:=new.autor_id; msg:=new.id; evento:='mensagem';
    origem:='mensagem:'||msg; titulo:='Nova mensagem no atendimento';
  else
    os:=new.ordem_id; ator:=new.autor_id; evento:=new.situacao;
    origem:='etapa:'||new.versao;
    titulo:=case evento
      when 'tecnico_atribuido' then 'Novo chamado para você atender'
      when 'agendada' then 'O técnico atualizou o agendamento'
      when 'em_deslocamento' then 'O técnico está a caminho'
      when 'em_diagnostico' then 'O técnico iniciou o diagnóstico'
      when 'em_andamento' then 'A manutenção começou'
      when 'aguardando_aceite' then 'O técnico pediu sua confirmação de conclusão'
      when 'contestada' then 'O cliente solicitou uma revisão do serviço'
      when 'concluida' then 'O cliente confirmou a conclusão'
      when 'cancelada' then 'O chamado foi cancelado' end;
  end if;
  select o.cliente_id,o.tecnico_id into cliente,tecnico from public.ordens_servico o where o.id=os;
  if cliente is null or tecnico is null or ator is null or cliente=tecnico or ator not in (cliente,tecnico)
     or titulo is null then return new; end if;
  insert into public.avisos_os(destinatario,papel,ordem_id,evento,origem,titulo,mensagem_id)
  values(case when ator=cliente then tecnico else cliente end,case when ator=cliente then 'tecnico' else 'cliente' end,
    os,evento,origem,titulo,msg) on conflict on constraint aviso_os_evento_unico do nothing;
  return new;
end $$;
revoke all on function instalei_private.gerar_aviso_os() from public,anon,authenticated;
create trigger avisar_orcamento after insert or update of status on public.orcamentos
  for each row execute function instalei_private.gerar_aviso_os();
create trigger avisar_etapa after insert on public.etapas_ordem_servico for each row execute function instalei_private.gerar_aviso_os();
create trigger avisar_mensagem after insert on public.mensagens_os for each row execute function instalei_private.gerar_aviso_os();

create function instalei_private.baixar_aviso_mensagem() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.avisos_os set lido_em=new.lida_em where mensagem_id=new.mensagem_id and lido_em is null;
  return new;
end $$;
revoke all on function instalei_private.baixar_aviso_mensagem() from public,anon,authenticated;
create trigger baixar_aviso_mensagem after insert on public.leituras_mensagens_os
  for each row execute function instalei_private.baixar_aviso_mensagem();

do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.avisos_os;
  end if;
end $$;
