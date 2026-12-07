-- Keep precision for cutoffs and ordering. Display rounding belongs to the client.
create or replace function instalei_private.directory_scores()
returns table(subject uuid, stars numeric, reviews_count bigint)
language sql stable security definer set search_path='' as $$
  select r.subject,avg(r.score),count(*) from instalei_private.reviews r
  join public.tecnicos t on t.id=r.subject and t.ativo
  where r.role='tecnico' and not r.hidden and not r.sandbox group by r.subject
$$;

create index mensagens_os_periodo on public.mensagens_os(criada_em);
create index contratacoes_os_periodo on public.contratacoes_os(aprovada_em);

-- One observation per order and metric. Missing replies/starts count after the whole window elapses.
create function instalei_private.desempenho_diretorio()
returns table(tecnico uuid,resposta_1h_pct integer,resposta_amostra bigint,inicio_24h_pct integer,inicio_amostra bigint)
language sql stable security definer set search_path='' as $$
  with primeiras as (
    select m.ordem_id,m.tecnico_id,o.cliente_id,min(m.criada_em) as em
    from public.mensagens_os m
    join public.ordens_servico o on o.id=m.ordem_id and o.tecnico_id=m.tecnico_id and o.cliente_id=m.autor_id
    join public.tecnicos t on t.id=m.tecnico_id and t.ativo
    where m.autor_id<>m.tecnico_id and m.criada_em between now()-interval '90 days' and now()-interval '1 hour'
    group by m.ordem_id,m.tecnico_id,o.cliente_id
  ), respostas as (
    select p.tecnico_id, count(*) as n,
      floor(100.0 * count(*) filter(where exists(
        select 1 from public.mensagens_os r where r.ordem_id=p.ordem_id and r.tecnico_id=p.tecnico_id
        and r.autor_id=p.tecnico_id and r.criada_em between p.em and p.em + interval '1 hour'
      )) / count(*))::integer as pct
    from primeiras p where not exists (
      select 1 from public.mensagens_os antiga where antiga.ordem_id=p.ordem_id and antiga.tecnico_id=p.tecnico_id
      and antiga.autor_id=p.cliente_id and antiga.criada_em < now()-interval '90 days'
    )
    group by p.tecnico_id having count(distinct p.cliente_id)>=3
  ), inicios as (
    select c.tecnico_id,count(*) as n,
      floor(100.0 * count(*) filter(where exists(
        select 1 from public.etapas_ordem_servico e where e.ordem_id=c.ordem_id and e.autor_id=c.tecnico_id
        and e.autor_tipo='tecnico' and e.situacao='em_andamento'
        and e.registrado_em between c.aprovada_em and c.aprovada_em + interval '24 hours'
      )) / count(*))::integer as pct
    from public.contratacoes_os c join public.tecnicos t on t.id=c.tecnico_id and t.ativo
    where c.cliente_id<>c.tecnico_id and c.aprovada_em between now()-interval '90 days' and now()-interval '24 hours'
    group by c.tecnico_id having count(distinct c.cliente_id)>=3
  )
  select coalesce(r.tecnico_id,i.tecnico_id),r.pct,r.n,i.pct,i.n from respostas r full join inicios i using(tecnico_id)
$$;
revoke all on function instalei_private.desempenho_diretorio() from public,anon,authenticated;
grant execute on function instalei_private.desempenho_diretorio() to anon,authenticated;
create or replace view public.tecnicos_reputacao with(security_invoker=true) as
  select t.*,s.stars,coalesce(s.reviews_count,0) as reviews_count,
    c.cobertura_modo,c.cobertura_estados,c.cobertura_raio_km,
    null::text as deslocamento_modo,null::integer as deslocamento_gratis_km,
    d.resposta_1h_pct,d.resposta_amostra,d.inicio_24h_pct,d.inicio_amostra
  from public.tecnicos_public t
  left join instalei_private.directory_scores() s on s.subject=t.id
  left join public.cobertura_tecnicos c on c.tecnico_id=t.id
  left join instalei_private.desempenho_diretorio() d on d.tecnico=t.id;
