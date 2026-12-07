create trigger verificar_publicacao before insert on public.produtos for each row when (new.ativo) execute function instalei_private.validar_nova_operacao();
create trigger verificar_republicacao before update of ativo on public.produtos for each row when (new.ativo and old.ativo is distinct from true) execute function instalei_private.validar_nova_operacao();
create trigger verificar_orcamento before insert on public.orcamentos for each row execute function instalei_private.validar_nova_operacao();
create trigger verificar_contrato before insert on public.contratacoes_os for each row execute function instalei_private.validar_nova_operacao();
create trigger verificar_pedido_market before insert on public.marketplace_requests for each row execute function instalei_private.validar_nova_operacao();
create trigger verificar_pedido_loja before insert on instalei_commerce.orders for each row execute function instalei_private.validar_nova_operacao();
