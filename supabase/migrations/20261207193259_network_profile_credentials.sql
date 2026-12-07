alter table instalei_private.social_cards add column training jsonb not null default '[]';

-- Only the owner can publish course descriptions. Existing evidence files remain private.
create function instalei_private.save_profile_training(p_items jsonb, p_previous jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); entry jsonb; cleaned jsonb:='[]'::jsonb;
begin
 if me is null or not exists(select from public.tecnicos where id=me and ativo) then raise exception 'Acesso restrito ao técnico.'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_typeof(p_previous) is distinct from 'array' then raise exception 'Confira a lista de formações.'; end if;
 if jsonb_array_length(p_items)>40 then raise exception 'Publique até 40 formações.'; end if;
 for entry in select value from jsonb_array_elements(p_items) loop
   if jsonb_typeof(entry) is distinct from 'object' or coalesce(entry->>'kind','') not in ('curso','certificado')
      or jsonb_typeof(entry->'title') is distinct from 'string' or jsonb_typeof(entry->'issuer') is distinct from 'string'
      or coalesce(length(btrim(entry->>'title')),0) not between 2 and 160
      or coalesce(length(btrim(entry->>'issuer')),0) not between 2 and 160
      or (coalesce(entry->>'year','')<>'' and (entry->>'year' !~ '^[0-9]{4}$' or entry->>'year' not between '1900' and to_char(current_date,'YYYY')))
   then raise exception 'Confira o título, a instituição e o ano de conclusão.'; end if;
   cleaned:=cleaned||jsonb_build_array(jsonb_build_object('kind',entry->>'kind','title',btrim(entry->>'title'),
     'issuer',btrim(entry->>'issuer'),'year',coalesce(entry->>'year','')));
 end loop;
 insert into instalei_private.social_cards(account_id,role) values(me,'tecnico') on conflict do nothing;
 update instalei_private.social_cards set training=cleaned where account_id=me and role='tecnico' and training=p_previous;
 if not found then raise exception 'A formação foi alterada em outra janela. Reabra a edição para usar a lista atualizada.'; end if;
end $$;
create function public.save_profile_training(p_items jsonb,p_previous jsonb) returns void
language sql security invoker set search_path='' as $$select instalei_private.save_profile_training(p_items,p_previous)$$;
revoke all on function instalei_private.save_profile_training(jsonb,jsonb), public.save_profile_training(jsonb,jsonb) from public,anon,authenticated;
grant execute on function instalei_private.save_profile_training(jsonb,jsonb), public.save_profile_training(jsonb,jsonb) to authenticated;

create function instalei_private.network_profile(p_role text,p_id uuid,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare base jsonb; badges jsonb; info jsonb; completed integer; stars integer[];
begin
 base:=instalei_private.social_profile(p_role,p_id,p_offset);
 if base is null or p_role not in ('cliente','tecnico') then return base; end if;
 -- social_profile validates the viewing account's relationship before any client data is read.
 select jsonb_build_object('identity',v.estado='aprovado','qualification',v.estado='aprovado' and 'qualificacao'=any(v.complementos_aprovados),
   'registration',v.estado='aprovado' and 'registro'=any(v.complementos_aprovados))
 into badges from instalei_private.verificacoes v where v.conta=p_id and v.perfil=p_role;
 if p_role='tecnico' then
   select jsonb_build_object('training',coalesce((select c.training from instalei_private.social_cards c where c.account_id=p_id and c.role='tecnico'),'[]'::jsonb)) into info;
   select count(*) into completed from public.ordens_servico where tecnico_id=p_id and status='concluida';
 else
   select jsonb_build_object(
     'city',case when nullif(btrim(c.cidade),'') is not null then c.cidade when nullif(btrim(l.cidade),'') is not null then l.cidade else t.cidade end,
     'state',case when nullif(btrim(c.cidade),'') is not null then c.estado when nullif(btrim(l.cidade),'') is not null then l.estado else t.estado end,
     'company',coalesce(nullif(btrim(c.empresa),''),nullif(btrim(l.nome_empresa),'')),
     'image',coalesce(base->>'image',c.foto_perfil_url)) into info
    from auth.users u left join public.clientes c on c.id=u.id left join public.lojas l on l.id=u.id
    left join public.tecnicos t on t.id=u.id where u.id=p_id;
   select count(*) into completed from public.ordens_servico where cliente_id=p_id and status='concluida';
   select array[count(*) filter(where score=1),count(*) filter(where score=2), count(*) filter(where score=3),
    count(*) filter(where score=4),count(*) filter(where score=5)] into stars from instalei_private.reviews
    where subject=p_id and role='cliente' and not hidden and not sandbox;
 end if;
 return base || coalesce(info,'{}'::jsonb) || jsonb_build_object('checks',coalesce(badges,'{}'::jsonb),'completed',completed,'distribution',stars);
end $$;
revoke all on function instalei_private.network_profile(text,uuid,integer) from public,anon,authenticated;
grant execute on function instalei_private.network_profile(text,uuid,integer) to anon,authenticated;
create or replace function public.social_profile(p_role text,p_id uuid,p_offset integer) returns jsonb
language sql stable security invoker set search_path='' as $$select instalei_private.network_profile(p_role,p_id,p_offset)$$;
