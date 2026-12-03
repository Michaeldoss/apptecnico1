insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('documentos-atendimento','documentos-atendimento',false,8388608,array['application/pdf']);

create policy "Participantes leem documentos da OS" on storage.objects for select to authenticated
using (bucket_id='documentos-atendimento' and exists (
  select from public.ordens_servico o where o.id::text=split_part(name,'/',1)
  and (select auth.uid()) in (o.tecnico_id,o.cliente_id)
));

create policy "Responsável anexa documentos da OS" on storage.objects for insert to authenticated
with check(bucket_id='documentos-atendimento' and
  name ~ '^[0-9a-f-]{36}/(os|relatorio|nf)-[0-9a-f-]{36}\.pdf$' and exists(
    select from public.ordens_servico o where o.id::text=split_part(name,'/',1)
      and o.tecnico_id=(select auth.uid()) and o.tecnico_id<>o.cliente_id
  ));
