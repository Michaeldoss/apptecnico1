alter table public.produtos
 add column peso_kg numeric(9,3),
 add column largura_cm numeric(9,2),
 add column altura_cm numeric(9,2),
 add column comprimento_cm numeric(9,2),
 add constraint embalagem_para_frete check (
   num_nonnulls(peso_kg,largura_cm,altura_cm,comprimento_cm)=0 or
   (num_nonnulls(peso_kg,largura_cm,altura_cm,comprimento_cm)=4 and
    least(peso_kg,largura_cm,altura_cm,comprimento_cm)>0)
 );
