alter table instalei_private.social_cards
  add column storefront_style jsonb not null default '{}',
  add column storefront_cover text,
  add column storefront_revision integer not null default 0;

create function instalei_private.storefront_profile(p_id uuid, p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare profile jsonb; appearance jsonb;
begin
  profile := instalei_private.social_profile('loja',p_id,p_offset);
  if profile is null then return null; end if;
  select jsonb_build_object('style',coalesce(c.storefront_style,'{}'), 'cover',c.storefront_cover,
    'revision',coalesce(c.storefront_revision,0), 'baseLogo',case when auth.uid()=l.id then l.logo_url end)
    into appearance from public.lojas l left join instalei_private.social_cards c on c.account_id=l.id and c.role='loja'
    where l.id=p_id;
  return profile || jsonb_build_object('storefront',appearance);
end $$;

create function instalei_private.storefront_save(p_revision integer,p_style jsonb,p_bio text,p_logo text,p_cover text)
returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); version integer; field record;
begin
  if owner_id is null or not instalei_private.can_read_reputation('loja',owner_id) then
    raise exception 'Entre na conta da sua loja para publicar.'; end if;
  if p_style is null or jsonb_typeof(p_style)<>'object' or octet_length(p_style::text)>2400
    or (p_style-array['title','tagline','color','align','shape','height','size','zoom','x','y','coverZoom','coverX','coverY'])<>'{}'::jsonb
    or not (p_style ?& array['title','tagline','color','align','shape','height','size','zoom','x','y','coverZoom','coverX','coverY'])
    or jsonb_typeof(p_style->'title')<>'string' or length(p_style->>'title')>90
    or jsonb_typeof(p_style->'tagline')<>'string' or length(p_style->>'tagline')>140
    or jsonb_typeof(p_style->'color')<>'string' or p_style->>'color' !~ '^#[0-9a-fA-F]{6}$'
    or coalesce(p_style->>'align','') not in ('left','center','right')
    or coalesce(p_style->>'shape','') not in ('round','soft','wide') then
    raise exception 'Confira os textos e o formato do cabeçalho.'; end if;
  for field in select * from (values ('height',160,360),('size',56,144),('zoom',40,240),
    ('x',-60,60),('y',-60,60),('coverZoom',100,200),('coverX',0,100),('coverY',0,100)) f(key,low,high) loop
    if jsonb_typeof(p_style->field.key)<>'number' or (p_style->>field.key) !~ '^-?[0-9]{1,3}$'
      or (p_style->>field.key)::numeric not between field.low and field.high then
      raise exception 'Confira o tamanho e o enquadramento das imagens.'; end if;
  end loop;
  if p_cover is not null and p_cover<>'' and (length(p_cover)>420000 or p_cover !~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$') then
    raise exception 'Escolha uma capa válida e tente novamente.'; end if;
  insert into instalei_private.social_cards(account_id,role) values(owner_id,'loja') on conflict do nothing;
  select storefront_revision into version from instalei_private.social_cards where account_id=owner_id and role='loja' for update;
  if p_revision is distinct from version then raise exception 'A vitrine mudou em outra aba. Recarregue a versão publicada antes de continuar.'; end if;
  perform instalei_private.social_save('loja',p_bio,p_logo);
  update instalei_private.social_cards set storefront_style=p_style, storefront_revision=version+1,
    storefront_cover=case when p_cover is null then storefront_cover else nullif(p_cover,'') end
    where account_id=owner_id and role='loja';
end $$;

create function public.storefront_profile(p_id uuid,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$
  select instalei_private.storefront_profile(p_id,p_offset)
$$;
create function public.storefront_save(p_revision integer,p_style jsonb,p_bio text,p_logo text,p_cover text) returns void
language sql security invoker set search_path='' as $$
  select instalei_private.storefront_save(p_revision,p_style,p_bio,p_logo,p_cover)
$$;
revoke all on function instalei_private.storefront_profile(uuid,integer), public.storefront_profile(uuid,integer),
  instalei_private.storefront_save(integer,jsonb,text,text,text), public.storefront_save(integer,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function instalei_private.storefront_profile(uuid,integer),public.storefront_profile(uuid,integer) to anon,authenticated;
grant execute on function instalei_private.storefront_save(integer,jsonb,text,text,text),public.storefront_save(integer,jsonb,text,text,text) to authenticated;
notify pgrst,'reload schema';
