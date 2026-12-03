// Only the pre-existing objects used by this migration. Each run owns an empty PostgreSQL database.
export const fixture = `
  create role anon; create role authenticated; create schema auth; create schema instalei_private;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema auth to authenticated;
  create table public.tecnicos (id uuid primary key,nome text,ativo boolean);
  create table public.clientes (id uuid primary key,nome text,telefone text);
  create table public.ordens_servico (
    id uuid primary key,cliente_id uuid,tecnico_id uuid,status text,data_agendada timestamptz,
    data_conclusao timestamptz,valor_total numeric
  );
  alter table public.ordens_servico enable row level security;
  create policy participants on public.ordens_servico for select to authenticated
    using(auth.uid() in (cliente_id,tecnico_id));
  create policy opens on public.ordens_servico for insert to authenticated with check (cliente_id=auth.uid() and status='aberta');
  grant insert(id,cliente_id,tecnico_id,status) on public.ordens_servico to authenticated;
  grant select,update(status,data_agendada) on public.ordens_servico to authenticated;
  create function public.validate_visit_change() returns trigger language plpgsql as $$begin return new;end$$;
  create trigger os_check_visit before update of status,data_agendada on public.ordens_servico
    for each row execute function public.validate_visit_change();
  create unique index os_one_active_visit_per_minute on public.ordens_servico
    (tecnico_id,data_agendada) where status in ('agendada','em_andamento');
  create table public.orcamentos (
    ordem_servico_id uuid,cliente_id uuid,tecnico_id uuid,status text,data_aprovacao timestamptz
  );
  create table public.transacoes (
    id uuid primary key,servico_id uuid,cliente_id uuid,tecnico_id uuid,valor_total numeric,
    status text,mercadopago_payment_id text,data_pagamento timestamptz
  );
`;
