-- A vacancy is public while open. Applications and their conversations belong to the two participants.
create table public.vagas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  empresa text not null,
  titulo text not null check (length(btrim(titulo)) between 3 and 120),
  vinculo text not null check (vinculo in ('clt','pj','terceirizado','temporario','freelance','estagio')),
  modalidade text not null check (modalidade in ('presencial','hibrido','remoto')),
  cidade text not null default '' check (length(cidade) <= 100),
  uf text not null default '' check (uf = '' or uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  descricao text not null check (length(btrim(descricao)) between 20 and 6000),
  remuneracao text not null default '' check (length(remuneracao) <= 100),
  aberta boolean not null default true,
  publicada_em timestamptz not null default now(),
  check (modalidade='remoto' or (length(btrim(cidade)) >= 2 and uf <> ''))
);
create index vagas_mural on public.vagas(publicada_em desc,id) where aberta;
create index vagas_empresa on public.vagas(empresa_id,publicada_em desc);

create table public.vaga_candidaturas (
  id uuid primary key default gen_random_uuid(),
  vaga_id uuid not null references public.vagas(id) on delete cascade,
  empresa_id uuid not null references auth.users(id) on delete cascade,
  candidato_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 2 and 120),
  apresentacao text not null check (length(btrim(apresentacao)) between 10 and 3000),
  situacao text not null default 'recebida' check (situacao in ('recebida','em_analise','entrevista','selecionada','nao_selecionada','retirada')),
  enviada_em timestamptz not null default now(),
  unique(vaga_id,candidato_id),
  check (candidato_id <> empresa_id)
);
create index vaga_candidaturas_empresa on public.vaga_candidaturas(empresa_id,vaga_id);
create index vaga_candidaturas_candidato on public.vaga_candidaturas(candidato_id,enviada_em desc);

create table public.vaga_mensagens (
  id uuid primary key default gen_random_uuid(),
  candidatura_id uuid not null references public.vaga_candidaturas(id) on delete cascade,
  autor_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  texto text not null check (length(btrim(texto)) between 1 and 2000),
  criada_em timestamptz not null default now()
);
create index vaga_mensagens_ordem on public.vaga_mensagens(candidatura_id,criada_em,id);

create function public.empresa_para_vaga() returns text
language sql stable security invoker set search_path = '' as $$
  select case public.instalei_account_role()
    when 'loja' then (select nullif(btrim(nome_empresa),'') from public.lojas where id=auth.uid())
    when 'cliente' then (select nullif(btrim(empresa),'') from public.clientes where id=auth.uid())
  end;
$$;
revoke all on function public.empresa_para_vaga() from public,anon;
grant execute on function public.empresa_para_vaga() to authenticated;

create function instalei_private.nome_na_vaga() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  new.empresa := public.empresa_para_vaga();
  if new.empresa is null then raise exception 'Preencha o nome da empresa no perfil para publicar.'; end if;
  return new;
end $$;
create trigger nome_na_vaga before insert on public.vagas for each row execute function instalei_private.nome_na_vaga();

-- Lock the job while accepting an application so closing and applying are serialized.
create function instalei_private.receber_candidatura() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or new.candidato_id <> auth.uid() then raise exception 'Entre para se candidatar.'; end if;
  select v.empresa_id into new.empresa_id from public.vagas v where v.id=new.vaga_id and v.aberta for share;
  if new.empresa_id is null then raise exception 'Esta vaga encerrou as candidaturas.'; end if;
  if new.empresa_id=auth.uid() then raise exception 'Esta vaga pertence à sua empresa.'; end if;
  return new;
end $$;
create trigger receber_candidatura before insert on public.vaga_candidaturas for each row execute function instalei_private.receber_candidatura();

create function instalei_private.etapa_candidatura() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.situacao='retirada' or not (
    (old.candidato_id=auth.uid() and new.situacao='retirada') or
    (old.empresa_id=auth.uid() and new.situacao in ('em_analise','entrevista','selecionada','nao_selecionada'))
  ) then raise exception 'Esta alteração não está disponível.'; end if;
  return new;
end $$;
create trigger etapa_candidatura before update on public.vaga_candidaturas for each row execute function instalei_private.etapa_candidatura();
revoke all on function instalei_private.nome_na_vaga(), instalei_private.receber_candidatura(), instalei_private.etapa_candidatura() from public,anon,authenticated;

alter table public.vagas enable row level security;
alter table public.vaga_candidaturas enable row level security;
alter table public.vaga_mensagens enable row level security;
revoke all on public.vagas, public.vaga_candidaturas, public.vaga_mensagens from public,anon,authenticated;
grant select(id,empresa,titulo,vinculo,modalidade,cidade,uf,descricao,remuneracao,aberta,publicada_em) on public.vagas to anon;
grant select on public.vagas,public.vaga_candidaturas,public.vaga_mensagens to authenticated;
grant insert(id,titulo,vinculo,modalidade,cidade,uf,descricao,remuneracao),
  update(titulo,vinculo,modalidade,cidade,uf,descricao,remuneracao,aberta) on public.vagas to authenticated;
grant insert(vaga_id,nome,apresentacao),update(situacao) on public.vaga_candidaturas to authenticated;
grant insert(id,candidatura_id,texto) on public.vaga_mensagens to authenticated;

create policy mural_aberto on public.vagas for select to anon,authenticated using(aberta);
create policy vagas_do_participante on public.vagas for select to authenticated using (
  empresa_id=(select auth.uid()) or exists(select 1 from public.vaga_candidaturas c where c.vaga_id=vagas.id and c.candidato_id=(select auth.uid()))
);
create policy empresa_publica on public.vagas for insert to authenticated with check(empresa_id=(select auth.uid()) and (select public.empresa_para_vaga()) is not null);
create policy empresa_edita on public.vagas for update to authenticated using(empresa_id=(select auth.uid())) with check(empresa_id=(select auth.uid()));
create policy candidatura_particular on public.vaga_candidaturas for select to authenticated using((select auth.uid()) in (empresa_id,candidato_id));
create policy profissional_se_candidata on public.vaga_candidaturas for insert to authenticated with check(candidato_id=(select auth.uid()) and (select public.instalei_account_role()) in ('cliente','tecnico','loja'));
create policy participantes_atualizam on public.vaga_candidaturas for update to authenticated using((select auth.uid()) in (candidato_id,empresa_id)) with check((select auth.uid()) in (candidato_id,empresa_id));
create policy mensagens_particulares on public.vaga_mensagens for select to authenticated using(exists(select 1 from public.vaga_candidaturas c where c.id=candidatura_id and (select auth.uid()) in (c.empresa_id,c.candidato_id)));
create policy participantes_conversam on public.vaga_mensagens for insert to authenticated with check (
  autor_id=(select auth.uid()) and exists(select 1 from public.vaga_candidaturas c where c.id=candidatura_id and c.situacao<>'retirada' and (select auth.uid()) in (c.empresa_id,c.candidato_id))
);
