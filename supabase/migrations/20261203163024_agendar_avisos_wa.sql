create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create table instalei_private.despertador_wa (id boolean primary key check(id), chave uuid not null, expira_em timestamptz not null);
revoke all on instalei_private.despertador_wa from public,anon,authenticated;
create function instalei_private.despachar_avisos_wa() returns void language plpgsql security definer set search_path='' as $$
declare chave uuid;
begin
  if not exists(select from instalei_private.envios_wa where (estado='pendente' and disponivel_em<=now())
    or (estado='enviando' and tentativa_em<now()-interval '5 minutes')) then return; end if;
  insert into instalei_private.despertador_wa values(true,gen_random_uuid(),now()+interval '55 seconds')
    on conflict(id) do update set chave=excluded.chave,expira_em=excluded.expira_em
    returning despertador_wa.chave into chave;
  -- The single-use ticket can only wake this worker. It grants no access to accounts, tokens or data.
  perform net.http_post(url:='https://zvokljetwvykcpolyqgp.supabase.co/functions/v1/avisos-whatsapp/despachar',
    body:=jsonb_build_object('chave',chave),timeout_milliseconds:=35000);
end $$;
revoke all on function instalei_private.despachar_avisos_wa() from public,anon,authenticated;
create function public.consumir_despertador_wa(p_chave uuid) returns boolean language sql security definer set search_path='' as $$
  with consumido as (delete from instalei_private.despertador_wa where chave=p_chave and expira_em>now() returning id)
  select exists(select from consumido);
$$;
revoke all on function public.consumir_despertador_wa(uuid) from public,anon,authenticated;
grant execute on function public.consumir_despertador_wa(uuid) to service_role;
select cron.schedule('instalei-avisos-whatsapp','* * * * *','select instalei_private.despachar_avisos_wa()');
