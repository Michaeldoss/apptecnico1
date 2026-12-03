-- Sandbox only. No foreign key, trigger or write to service payments or real orders.
create table public.pix_asaas_testes (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null,
  cenario text not null check (cenario in ('conclusao','cancelamento','diagnostico')),
  criado_em timestamptz not null default now(),
  unique(admin_id,cenario)
);
create table public.pix_asaas_operacoes (
  teste_id uuid not null references public.pix_asaas_testes,
  operacao text not null check (operacao in ('criar','pagar','estornar','confirmar_estorno','liberar')),
  solicitada_em timestamptz not null default now(),
  primary key (teste_id,operacao)
);
alter table public.pix_asaas_testes enable row level security;
alter table public.pix_asaas_operacoes enable row level security;
revoke all on public.pix_asaas_testes, public.pix_asaas_operacoes from public, anon, authenticated;
grant select,insert on public.pix_asaas_testes to service_role;
grant select,insert,delete on public.pix_asaas_operacoes to service_role;

-- A designated pilot operator can use the sandbox without acquiring any administration or production rights.
create table public.pix_asaas_operadores (
  usuario_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.pix_asaas_operadores enable row level security;
revoke all on public.pix_asaas_operadores from public,anon,authenticated;
grant select on public.pix_asaas_operadores to service_role;
