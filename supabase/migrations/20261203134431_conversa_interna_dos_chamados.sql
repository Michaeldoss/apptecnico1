-- The image belongs to the same transaction and row as its message. History queries omit foto.
create table public.mensagens_os (
  id uuid primary key,
  ordem_id uuid not null references public.ordens_servico(id),
  tecnico_id uuid not null,
  autor_id uuid not null default auth.uid(),
  criada_em timestamptz not null default clock_timestamp(),
  texto text not null default '',
  foto bytea,
  tem_foto boolean generated always as (foto is not null) stored,
  check (char_length(texto) <= 3000 and (texto ~ '[^[:space:]]' or foto is not null)),
  check (foto is null or (octet_length(foto) between 16 and 716800
    and substring(foto from 1 for 4) = decode('52494646','hex')
    and substring(foto from 9 for 4) = decode('57454250','hex')))
);
create index mensagens_os_historico on public.mensagens_os(ordem_id, tecnico_id, criada_em desc, id desc);
alter table public.mensagens_os enable row level security;
revoke all on public.mensagens_os from public, anon, authenticated;
grant select on public.mensagens_os to authenticated;
grant insert(id, ordem_id, tecnico_id, texto, foto) on public.mensagens_os to authenticated;

create policy "Participantes leem sua conversa" on public.mensagens_os
for select to authenticated using (exists (
  select 1 from public.ordens_servico o where o.id = mensagens_os.ordem_id
  and o.tecnico_id = mensagens_os.tecnico_id and o.cliente_id is not null
  and (select auth.uid()) in (o.cliente_id, o.tecnico_id)
));
create policy "Participantes escrevem em seu chamado" on public.mensagens_os
for insert to authenticated with check (autor_id = (select auth.uid()) and exists (
  select 1 from public.ordens_servico o where o.id = mensagens_os.ordem_id
  and o.tecnico_id = mensagens_os.tecnico_id and o.cliente_id is not null
  and (select auth.uid()) in (o.cliente_id, o.tecnico_id)
));

-- Preserve the existing directory contract for earlier app versions without distributing private numbers.
create or replace function instalei_private.assigned_contacts() returns table(cliente_id uuid,nome text,telefone text)
language sql stable security definer set search_path='' as $$
  select c.id,c.nome,null::text from public.clientes c where exists (
    select 1 from public.ordens_servico o where o.tecnico_id=(select auth.uid()) and o.cliente_id=c.id
    and o.status in ('aberta','agendada','em_deslocamento','em_diagnostico','em_andamento','aguardando_aceite','contestada','concluida'))
$$;

create view public.conversas_os with (security_invoker = true, security_barrier = true) as
select o.id, o.titulo, o.cliente_id, o.tecnico_id,
       coalesce(m.criada_em, o.created_at) as atividade_em,
       m.texto as ultima_mensagem, m.tem_foto as ultima_tem_foto
from public.ordens_servico o
left join lateral (
  select msg.criada_em, msg.texto, msg.tem_foto from public.mensagens_os msg
  where msg.ordem_id = o.id and msg.tecnico_id = o.tecnico_id
  order by msg.criada_em desc, msg.id desc limit 1
) m on true
where o.tecnico_id is not null and o.cliente_id is not null
  and (select auth.uid()) in (o.cliente_id, o.tecnico_id);
revoke all on public.conversas_os from public, anon, authenticated;
grant select on public.conversas_os to authenticated;

-- Order conversations use no external messaging provider. End users cannot activate the legacy channel.
revoke insert,update on public.whatsapp_config from public, anon, authenticated;
