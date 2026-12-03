alter table public.mensagens_os
  add column audio bytea,
  add column audio_tipo text,
  add column tem_audio boolean generated always as (audio is not null) stored,
  drop constraint mensagens_os_check,
  add constraint mensagens_os_conteudo check (
    char_length(texto) <= 3000 and (texto ~ '[^[:space:]]' or foto is not null or audio is not null)),
  add constraint mensagens_os_audio_valido check (
    (audio is null and audio_tipo is null) or
    (audio is not null and audio_tipo is not null and foto is null
     and octet_length(audio) between 12 and 1048576
     and ((audio_tipo='audio/webm' and substring(audio from 1 for 4)=decode('1a45dfa3','hex'))
       or (audio_tipo='audio/mp4' and substring(audio from 5 for 4)=decode('66747970','hex'))
       or (audio_tipo='audio/ogg' and substring(audio from 1 for 4)=decode('4f676753','hex')))));
grant insert(audio,audio_tipo) on public.mensagens_os to authenticated;

create table public.leituras_mensagens_os (
  mensagem_id uuid primary key references public.mensagens_os(id) on delete cascade,
  lida_em timestamptz not null default clock_timestamp()
);
alter table public.leituras_mensagens_os enable row level security;
revoke all on public.leituras_mensagens_os from public, anon, authenticated;
grant select, insert(mensagem_id) on public.leituras_mensagens_os to authenticated;
create policy "Participantes veem a leitura" on public.leituras_mensagens_os
for select to authenticated using (exists (
  select 1 from public.mensagens_os m where m.id=mensagem_id));
create policy "Destinatário confirma sua leitura" on public.leituras_mensagens_os
for insert to authenticated with check (exists (
  select 1 from public.mensagens_os m where m.id=mensagem_id and m.autor_id<>(select auth.uid())));

create view public.historico_chat_os with (security_invoker=true, security_barrier=true) as
select m.id,m.ordem_id,m.tecnico_id,m.autor_id,m.criada_em,m.texto,m.tem_foto,m.tem_audio,l.lida_em
from public.mensagens_os m left join public.leituras_mensagens_os l on l.mensagem_id=m.id;
revoke all on public.historico_chat_os from public, anon, authenticated;
grant select on public.historico_chat_os to authenticated;

create or replace view public.conversas_os with (security_invoker=true, security_barrier=true) as
select o.id,o.titulo,o.cliente_id,o.tecnico_id,coalesce(m.criada_em,o.created_at) as atividade_em,
       m.texto as ultima_mensagem,m.tem_foto as ultima_tem_foto,m.tem_audio as ultima_tem_audio,
       m.autor_id as ultimo_autor,n.contagem as nao_lidas,p.nome as participante,
       concat_ws(' ',p.nome,o.titulo,'OS-'||left(o.id::text,8),o.id::text) as busca
from public.ordens_servico o
left join lateral (
  select msg.criada_em,msg.texto,msg.tem_foto,msg.tem_audio,msg.autor_id from public.mensagens_os msg
  where msg.ordem_id=o.id and msg.tecnico_id=o.tecnico_id order by msg.criada_em desc,msg.id desc limit 1
) m on true
cross join lateral (
  select count(*)::integer as contagem from public.mensagens_os msg
  where msg.ordem_id=o.id and msg.tecnico_id=o.tecnico_id and msg.autor_id<>(select auth.uid())
  and not exists(select 1 from public.leituras_mensagens_os l where l.mensagem_id=msg.id)
) n
left join public.tecnicos_public t on o.cliente_id=(select auth.uid()) and t.id=o.tecnico_id
left join public.contatos_dos_atendimentos c on o.tecnico_id=(select auth.uid()) and c.cliente_id=o.cliente_id
cross join lateral (select case when o.cliente_id=(select auth.uid()) then coalesce(nullif(t.nome,''),'Técnico')
  else coalesce(nullif(c.nome,''),'Cliente') end as nome) p
where o.tecnico_id is not null and o.cliente_id is not null and (select auth.uid()) in (o.cliente_id,o.tecnico_id);
