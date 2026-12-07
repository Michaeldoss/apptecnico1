-- Register a destination for future onboarding. Only a payment-provider integration can move funds.
create table instalei_private.contas_recebimento (
 dono uuid primary key references instalei_private.verificacoes(conta) on delete cascade,
 segredo uuid not null unique, banco text not null, tipo text not null, final_conta text not null,
 versao uuid not null default gen_random_uuid(), atualizado timestamptz not null default now()
);
alter table instalei_private.contas_recebimento enable row level security;
revoke all on instalei_private.contas_recebimento from public,anon,authenticated;
create function instalei_private.apagar_segredo_bancario() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from vault.secrets where id=old.segredo; return old; end $$;
create trigger remover_segredo_recebimento after delete on instalei_private.contas_recebimento
 for each row execute function instalei_private.apagar_segredo_bancario();
create function instalei_private.rever_conta_recebimento() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from instalei_private.contas_recebimento where dono=new.conta; return new; end $$;
create trigger remover_destino_de_outro_titular after update on instalei_private.verificacoes for each row
 when ((new.pessoa,new.documento,new.nome) is distinct from (old.pessoa,old.documento,old.nome))
 execute function instalei_private.rever_conta_recebimento();
revoke all on function instalei_private.apagar_segredo_bancario(),instalei_private.rever_conta_recebimento() from public,anon,authenticated;
create function instalei_verificacao_api.conta_recebimento() returns jsonb language sql stable security definer set search_path='' as $$
 select (select jsonb_build_object('titular',v.nome,'documento_final',right(v.documento,4),'identidade_aprovada',v.estado='aprovado',
   'conta',(select jsonb_build_object('banco',c.banco,'tipo',c.tipo,'final',c.final_conta,'versao',c.versao) from instalei_private.contas_recebimento c where dono=v.conta))
 from instalei_private.verificacoes v where v.conta=auth.uid())
$$;
create function instalei_verificacao_api.alterar_conta_recebimento(p_banco jsonb,p_versao uuid) returns void language plpgsql security definer set search_path='' as $$
declare v instalei_private.verificacoes; c instalei_private.contas_recebimento; dados jsonb; sid uuid;
 codigo text:=trim(p_banco->>'banco'); agencia text:=upper(trim(p_banco->>'agencia')); numero text:=upper(trim(p_banco->>'conta'));
 tipo text:=p_banco->>'tipo';
begin
 if coalesce(public.instalei_account_role(),'') not in ('cliente','loja','tecnico') then raise exception 'Entre no seu painel.'; end if;
 select * into v from instalei_private.verificacoes where conta=auth.uid() for update;
 if not found then raise exception 'Salve a identificação do titular no perfil antes de cadastrar a conta.'; end if;
 select * into c from instalei_private.contas_recebimento where dono=v.conta for update;
 if c.versao is distinct from p_versao then raise exception 'A conta mudou. Consulte os dados novamente.'; end if;
 if p_banco is null then
   delete from instalei_private.contas_recebimento where dono=v.conta;
 else
   if coalesce(codigo,'') !~ '^[0-9]{3}$' or coalesce(agencia,'') !~ '^[0-9]{1,6}(-[0-9A-Z])?$'
     or coalesce(numero,'') !~ '^[0-9]{1,18}(-[0-9A-Z])?$' or coalesce(tipo,'') not in ('corrente','poupanca','pagamento')
     or p_banco->>'titular_documento' is distinct from v.documento then raise exception 'Confira os dados bancários e a titularidade.'; end if;
   dados:=jsonb_build_object('banco',codigo,'agencia',agencia,'conta',numero,'tipo',tipo,'titular',v.nome,'documento',v.documento);
   if c.segredo is null then
     select vault.create_secret(dados::text) into sid;
   else
     sid:=c.segredo; perform vault.update_secret(sid,dados::text);
   end if;
   insert into instalei_private.contas_recebimento(dono,segredo,banco,tipo,final_conta)
    values(v.conta,sid,codigo,tipo,right(regexp_replace(numero,'-','','g'),4))
    on conflict(dono) do update set banco=excluded.banco,tipo=excluded.tipo,final_conta=excluded.final_conta,versao=gen_random_uuid(),atualizado=now();
 end if;
 insert into instalei_private.historico_verificacao(conta,autor,evento) values(v.conta,v.conta,case when p_banco is null then 'remocao_conta_bancaria' else 'cadastro_conta_bancaria' end);
end $$;
create function public.conta_recebimento() returns jsonb language sql stable security invoker set search_path='' as $$ select instalei_verificacao_api.conta_recebimento() $$;
create function public.alterar_conta_recebimento(p_banco jsonb,p_versao uuid) returns void language sql security invoker set search_path='' as $$ select instalei_verificacao_api.alterar_conta_recebimento(p_banco,p_versao) $$;
revoke all on function public.conta_recebimento(),instalei_verificacao_api.conta_recebimento(),public.alterar_conta_recebimento(jsonb,uuid),instalei_verificacao_api.alterar_conta_recebimento(jsonb,uuid) from public,anon;
grant execute on function public.conta_recebimento(),instalei_verificacao_api.conta_recebimento(),public.alterar_conta_recebimento(jsonb,uuid),instalei_verificacao_api.alterar_conta_recebimento(jsonb,uuid) to authenticated;
