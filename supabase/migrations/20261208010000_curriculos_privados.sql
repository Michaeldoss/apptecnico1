insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('curriculos-vagas','curriculos-vagas',false,5242880,array['application/pdf']);

create policy curriculo_participante_le on storage.objects for select to authenticated using (
 bucket_id='curriculos-vagas' and exists(select 1 from public.vaga_candidaturas c
 where name=c.id::text||'/curriculo.pdf' and (c.candidato_id=(select auth.uid())
 or (c.empresa_id=(select auth.uid()) and c.situacao<>'retirada')))
);
create policy candidato_envia_curriculo on storage.objects for insert to authenticated with check (
 bucket_id='curriculos-vagas' and exists(select 1 from public.vaga_candidaturas c
 where name=c.id::text||'/curriculo.pdf' and c.candidato_id=(select auth.uid()) and c.situacao<>'retirada')
);
