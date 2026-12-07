-- Public presentation fields for the cards currently on screen.
create function instalei_private.technician_card_previews(p_ids uuid[])
returns table (id uuid, photo text, bio text, experience integer, verified boolean,
               excerpt text, excerpt_score smallint, ratings integer[])
language sql stable security definer set search_path='' as $$
  select t.id, coalesce(nullif(c.photo,''),t.foto_perfil_url), nullif(c.bio,''),
    t.experiencia_anos, t.verificado, left(comment.body,220), comment.score,
    array[
      count(*) filter(where r.score=1)::integer, count(*) filter(where r.score=2)::integer,
      count(*) filter(where r.score=3)::integer, count(*) filter(where r.score=4)::integer,
      count(*) filter(where r.score=5)::integer
    ]
  from public.tecnicos t
  left join instalei_private.social_cards c on c.account_id=t.id and c.role='tecnico'
  left join instalei_private.reviews r on r.subject=t.id and r.role='tecnico' and not r.hidden and not r.sandbox
  left join lateral (
    select v.body,v.score from instalei_private.reviews v
    where v.subject=t.id and v.role='tecnico' and not v.hidden and not v.sandbox and btrim(v.body)<>''
    order by v.created_at desc,v.id limit 1
  ) comment on true
  where t.ativo and t.id=any(p_ids[1:12])
  group by t.id,c.photo,c.bio,comment.body,comment.score
$$;

create function public.technician_card_previews(p_ids uuid[])
returns table (id uuid, photo text, bio text, experience integer, verified boolean,
               excerpt text, excerpt_score smallint, ratings integer[])
language sql stable security invoker set search_path='' as $$
  select * from instalei_private.technician_card_previews(p_ids)
$$;
revoke all on function instalei_private.technician_card_previews(uuid[]), public.technician_card_previews(uuid[]) from public, anon, authenticated;
grant execute on function instalei_private.technician_card_previews(uuid[]), public.technician_card_previews(uuid[]) to anon, authenticated;
