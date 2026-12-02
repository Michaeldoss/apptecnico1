-- Optional, measured shipping carton shared by products dispatched from this store.
alter table public.lojas add column caixa_padrao_frete jsonb,
  add constraint medidas_caixa_padrao_frete check (
    caixa_padrao_frete is null or (
      jsonb_typeof(caixa_padrao_frete) = 'object'
      and caixa_padrao_frete ?& array['width','height','length','innerWidth','innerHeight','innerLength','tare','maxWeight']
      and jsonb_typeof(caixa_padrao_frete->'width') = 'number'
      and jsonb_typeof(caixa_padrao_frete->'height') = 'number'
      and jsonb_typeof(caixa_padrao_frete->'length') = 'number'
      and jsonb_typeof(caixa_padrao_frete->'innerWidth') = 'number'
      and jsonb_typeof(caixa_padrao_frete->'innerHeight') = 'number'
      and jsonb_typeof(caixa_padrao_frete->'innerLength') = 'number'
      and jsonb_typeof(caixa_padrao_frete->'tare') = 'number'
      and jsonb_typeof(caixa_padrao_frete->'maxWeight') = 'number'
      and (caixa_padrao_frete->>'innerWidth')::numeric between 0.01 and (caixa_padrao_frete->>'width')::numeric
      and (caixa_padrao_frete->>'innerLength')::numeric between 0.01 and (caixa_padrao_frete->>'length')::numeric
      and (caixa_padrao_frete->>'innerHeight')::numeric between 0.01 and (caixa_padrao_frete->>'height')::numeric
      and greatest((caixa_padrao_frete->>'width')::numeric,(caixa_padrao_frete->>'length')::numeric,(caixa_padrao_frete->>'height')::numeric) <= 10000
      and (caixa_padrao_frete->>'tare')::numeric between 0.001 and 9999
      and (caixa_padrao_frete->>'maxWeight')::numeric > (caixa_padrao_frete->>'tare')::numeric
      and (caixa_padrao_frete->>'maxWeight')::numeric <= 10000
    )
  );
