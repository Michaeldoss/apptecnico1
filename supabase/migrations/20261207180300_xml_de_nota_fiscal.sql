update storage.buckets set allowed_mime_types=array['application/pdf','application/xml','text/xml']
 where id in ('documentos-atendimento','documentos-pedido');
alter policy "Responsável anexa documentos da OS" on storage.objects with check (
 bucket_id='documentos-atendimento' and
 (name ~ '^[0-9a-f-]{36}/(os|relatorio|nf|orcamento)-[0-9a-f-]{36}\.pdf$' or name ~ '^[0-9a-f-]{36}/nf-[0-9a-f-]{36}\.xml$')
 and exists(select from public.ordens_servico o where o.id::text=split_part(name,'/',1)
 and o.tecnico_id=(select auth.uid()) and o.tecnico_id<>o.cliente_id));
create or replace function instalei_verificacao_api.acesso_documento_pedido(caminho text,envio boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); pedido uuid; loja uuid; comprador uuid;
begin
 if uid is null or caminho !~ '^(marketplace|loja)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/((nf|orcamento)-[0-9a-f-]{36}\.pdf|nf-[0-9a-f-]{36}\.xml)$' then return false; end if;
 pedido:=split_part(caminho,'/',2)::uuid;
 if split_part(caminho,'/',1)='marketplace' then
  select shop_id,buyer_id into loja,comprador from public.marketplace_requests where id=pedido;
 else select shop_id,buyer into loja,comprador from instalei_commerce.orders where id=pedido; end if;
 return coalesce(loja<>comprador and (uid=loja or (not envio and uid=comprador)),false);
end $$;
