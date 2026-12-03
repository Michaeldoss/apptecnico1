-- A phone is linked only after its owner sends the single-use code from WhatsApp.
create table instalei_private.vinculos_wa (
  conta uuid primary key references auth.users on delete cascade,
  telefone text unique,
  inscricao uuid not null default gen_random_uuid(),
  codigo uuid unique,
  expira_em timestamptz,
  confirmado_em timestamptz
);
create table instalei_private.envios_wa (
  aviso uuid primary key references public.avisos_os on delete cascade,
  inscricao uuid not null,
  estado text not null default 'pendente' check (estado in
    ('pendente','enviando','aceito','entregue','lido','falha','incerto','ignorado')),
  disponivel_em timestamptz not null default now(),
  tentativas integer not null default 0,
  tentativa_em timestamptz,
  provedor_id text,
  erro text
);
create index envios_wa_pendentes on instalei_private.envios_wa(disponivel_em) where estado='pendente';
create index envios_wa_tentativa on instalei_private.envios_wa(inscricao,tentativa_em desc) where tentativa_em is not null;
revoke all on instalei_private.vinculos_wa,instalei_private.envios_wa from public,anon,authenticated;

create function instalei_private.preferencia_avisos_wa(p_acao text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); vinculo instalei_private.vinculos_wa%rowtype;
begin
  if u is null then raise exception 'Entre na sua conta.'; end if;
  if p_acao='iniciar' then
    insert into instalei_private.vinculos_wa(conta,codigo,expira_em)
      values(u,gen_random_uuid(),now()+interval '10 minutes')
      on conflict(conta) do update set codigo=excluded.codigo,expira_em=excluded.expira_em;
  elsif p_acao='desativar' then
    delete from instalei_private.vinculos_wa where conta=u;
  elsif p_acao is distinct from 'consultar' then raise exception 'Opção inválida.'; end if;
  select * into vinculo from instalei_private.vinculos_wa where conta=u;
  return jsonb_build_object('final',right(vinculo.telefone,4),'codigo',
    case when vinculo.expira_em>now() then vinculo.codigo end);
end $$;
revoke all on function instalei_private.preferencia_avisos_wa(text) from public,anon,authenticated;
grant execute on function instalei_private.preferencia_avisos_wa(text) to authenticated;
create function public.preferencia_avisos_wa(p_acao text) returns jsonb
language sql security invoker set search_path='' as $$ select instalei_private.preferencia_avisos_wa(p_acao) $$;
revoke all on function public.preferencia_avisos_wa(text) from public,anon,authenticated;
grant execute on function public.preferencia_avisos_wa(text) to authenticated;

create function public.confirmar_fone_avisos_wa(p_fone text,p_codigo uuid) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
  if p_fone is null or p_fone !~ '^[1-9][0-9]{7,14}$' then return; end if;
  if p_codigo is null then
    delete from instalei_private.vinculos_wa where telefone=p_fone;
    return;
  end if;
  select conta into u from instalei_private.vinculos_wa where codigo=p_codigo and expira_em>now() for update;
  if not found then return; end if;
  delete from instalei_private.vinculos_wa where telefone=p_fone and conta<>u;
  update instalei_private.vinculos_wa set telefone=p_fone,inscricao=gen_random_uuid(),
    codigo=null,expira_em=null,confirmado_em=now() where conta=u;
end $$;
revoke all on function public.confirmar_fone_avisos_wa(text,uuid) from public,anon,authenticated;
grant execute on function public.confirmar_fone_avisos_wa(text,uuid) to service_role;

create function instalei_private.enfileirar_aviso_wa() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into instalei_private.envios_wa(aviso,inscricao,disponivel_em)
  select new.id,v.inscricao,now()+case when new.evento='mensagem' then interval '45 seconds' else interval '0' end
  from instalei_private.vinculos_wa v where v.conta=new.destinatario and v.telefone is not null;
  return new;
end $$;
revoke all on function instalei_private.enfileirar_aviso_wa() from public,anon,authenticated;
create trigger enfileirar_aviso_wa after insert on public.avisos_os for each row execute function instalei_private.enfileirar_aviso_wa();

create function public.reservar_avisos_wa() returns table(aviso uuid,fone text,titulo text,caminho text)
language plpgsql security definer set search_path='' as $$
begin
  -- If a worker was stopped after contacting the provider, wait for its receipt; never resend blindly.
  update instalei_private.envios_wa set estado='incerto' where estado='enviando' and tentativa_em<now()-interval '5 minutes';
  update instalei_private.envios_wa e set estado='ignorado' from public.avisos_os a
    join public.ordens_servico o on o.id=a.ordem_id
    where a.id=e.aviso and e.estado='pendente' and (a.lido_em is not null or a.criado_em<now()-interval '2 hours'
      or a.destinatario is distinct from case when a.papel='cliente' then o.cliente_id else o.tecnico_id end
      or not exists(select from instalei_private.vinculos_wa v where v.conta=a.destinatario and v.inscricao=e.inscricao));
  -- Only the most recent unread chat alert in each burst needs an external message.
  update instalei_private.envios_wa e set estado='ignorado' from public.avisos_os a
    where a.id=e.aviso and a.evento='mensagem' and e.estado='pendente' and exists(
      select from public.avisos_os b join instalei_private.envios_wa n on n.aviso=b.id
      where b.ordem_id=a.ordem_id and b.evento='mensagem' and n.inscricao=e.inscricao
        and b.lido_em is null and (b.criado_em,b.id)>(a.criado_em,a.id) and n.estado='pendente');
  return query
    with lote as (
      select e.aviso from instalei_private.envios_wa e join public.avisos_os a on a.id=e.aviso
      where e.estado='pendente' and e.disponivel_em<=now() and
      (a.evento<>'mensagem' or not exists(select from instalei_private.envios_wa anterior
        join public.avisos_os b on b.id=anterior.aviso where anterior.inscricao=e.inscricao
          and anterior.aviso<>e.aviso and b.ordem_id=a.ordem_id and b.evento='mensagem'
          and anterior.tentativa_em>now()-interval '3 minutes'))
      order by e.disponivel_em,e.aviso limit 10 for update of e skip locked
    ), reservados as (
      update instalei_private.envios_wa e set estado='enviando',tentativa_em=now(),tentativas=tentativas+1
      from lote where e.aviso=lote.aviso returning e.aviso,e.inscricao
    )
    select a.id,v.telefone,a.titulo,
      a.papel||'/avisos?abrir='||a.id
    from reservados r join public.avisos_os a on a.id=r.aviso
      join instalei_private.vinculos_wa v on v.conta=a.destinatario and v.inscricao=r.inscricao;
end $$;
revoke all on function public.reservar_avisos_wa() from public,anon,authenticated;
grant execute on function public.reservar_avisos_wa() to service_role;

create function public.resultado_aviso_wa(p_aviso uuid,p_estado text,p_provedor text,p_erro text) returns void
language plpgsql security definer set search_path='' as $$
begin
  update instalei_private.envios_wa e set
    estado=case when p_estado='limite' and e.tentativas<3 then 'pendente'
      when p_estado='limite' then 'falha' else p_estado end,
    disponivel_em=case when p_estado='limite' then now()+e.tentativas*interval '2 minutes' else e.disponivel_em end,
    provedor_id=coalesce(left(p_provedor,200),e.provedor_id),erro=left(p_erro,80)
  where e.aviso=p_aviso and (e.provedor_id is null or p_provedor is null or e.provedor_id=p_provedor) and (
    (e.estado in ('enviando','incerto') and p_estado in ('aceito','entregue','lido','incerto','falha','limite'))
    or (e.estado='aceito' and p_estado in ('entregue','lido','falha'))
    or (e.estado='entregue' and p_estado='lido'));
end $$;
revoke all on function public.resultado_aviso_wa(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.resultado_aviso_wa(uuid,text,text,text) to service_role;
