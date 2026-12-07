-- Reuse the public directories and profile readers. Only thumbnail data reaches the homepage.
create function public.home_showcase_profiles()
returns table (role text, id uuid, name text, city text, state text, photo text, score numeric, reviews bigint)
language sql stable security invoker set search_path = '' as $$
  with tech as materialized (
    select t.id, t.nome, t.cidade, t.estado, t.stars, t.reviews_count
    from public.tecnicos_reputacao t
    order by t.stars desc nulls last, t.reviews_count desc, t.id
    limit 4
  ), shop as materialized (
    select l.id, l.nome_empresa, l.cidade, l.estado, l.created_at
    from public.lojas_public l
    order by l.created_at desc nulls last, l.id
    limit 4
  ), shop_profiles as materialized (
    select s.*, public.storefront_profile(s.id, 0) as profile from shop s
  ), cards as (
    select 'tecnico'::text as role, t.id, t.nome as name, t.cidade as city, t.estado as state,
      p.photo, t.stars as score, t.reviews_count::bigint as reviews,
      row_number() over (order by t.stars desc nulls last, t.reviews_count desc, t.id) as position
    from tech t
    left join public.technician_card_previews(array(select id from tech)) p on p.id=t.id
    union all
    select 'loja', s.id, coalesce(nullif(trim(s.profile #>> '{storefront,style,title}'), ''), s.nome_empresa),
      s.cidade, s.estado, s.profile->>'image', (s.profile->>'mean')::numeric, (s.profile->>'count')::bigint,
      row_number() over (order by s.created_at desc nulls last, s.id)
    from shop_profiles s where s.profile is not null
  )
  select role,id,name,city,state,photo,score,reviews from cards order by role,position
$$;
revoke all on function public.home_showcase_profiles() from public;
grant execute on function public.home_showcase_profiles() to anon, authenticated;
