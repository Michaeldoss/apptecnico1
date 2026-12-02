alter function public.debug_auth_state() set search_path=pg_catalog,public;
revoke execute on function public.debug_auth_state() from public,anon,authenticated;
alter table public.pecas add constraint pecas_estoque_nao_negativo check(estoque>=0) not valid;
drop policy if exists "Usuários podem atualizar seus planos" on public.planos_contratados;
drop policy if exists "Usuários podem contratar planos" on public.planos_contratados;
