create function instalei_commerce.valid_carton_models(models jsonb)
returns boolean language plpgsql immutable strict set search_path = '' as $$
declare
  model jsonb;
  k text;
  value numeric;
  identifiers text[] := '{}';
begin
  if jsonb_typeof(models) <> 'array' or jsonb_array_length(models) > 12 then return false; end if;
  for model in select jsonb_array_elements(models) loop
    if jsonb_typeof(model) <> 'object'
       or not (model ?& array['id','name','width','height','length'])
       or jsonb_typeof(model->'id') <> 'string' or jsonb_typeof(model->'name') <> 'string'
       or length(model->>'id') not between 1 and 80 or length(btrim(model->>'name')) not between 1 and 60
       or model->>'id' = any(identifiers) then return false; end if;
    identifiers := array_append(identifiers,model->>'id');
    foreach k in array array['width','height','length','innerWidth','innerHeight','innerLength','tare','maxWeight'] loop
      if not model ? k then continue; end if;
      if jsonb_typeof(model->k) <> 'number' then return false; end if;
      value := (model->>k)::numeric;
      if value not between (case when k in ('tare','maxWeight') then 0.001 else 0.01 end) and 10000 then return false; end if;
    end loop;
    if (model->>'innerWidth')::numeric > (model->>'width')::numeric
       or (model->>'innerHeight')::numeric > (model->>'height')::numeric
       or (model->>'innerLength')::numeric > (model->>'length')::numeric
       or (model->>'maxWeight')::numeric <= (model->>'tare')::numeric then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function instalei_commerce.valid_carton_models(jsonb) from public;
grant execute on function instalei_commerce.valid_carton_models(jsonb) to anon, authenticated, service_role;
alter table public.lojas add column caixas_frete jsonb
  check (instalei_commerce.valid_carton_models(caixas_frete));
