-- Reputation belongs to a role and a completed exchange. Financial and identity files are never projected.
create table instalei_private.social_cards(
 account_id uuid not null references auth.users on delete cascade, role text not null check(role in ('cliente','tecnico','loja')),
 bio text not null default '' check(length(bio)<=320), photo text, primary key(account_id,role)
);
create table instalei_private.reviews(
 id uuid primary key default gen_random_uuid(), context text not null check(context in ('servico','loja','marketplace')),
 transaction_id uuid not null, author uuid not null references auth.users on delete cascade,
 subject uuid not null references auth.users on delete cascade, role text not null check(role in ('cliente','tecnico','loja')),
 score smallint not null check(score between 1 and 5), body text not null check(length(body)<=1200),
 reply text check(length(reply)<=1200), created_at timestamptz not null default now(),
 sandbox boolean not null default false, hidden boolean not null default false,
 check(author<>subject), unique(context,transaction_id,author)
);
create index reviews_by_subject on instalei_private.reviews(subject,role,created_at desc,id) where not hidden and not sandbox;
create table instalei_private.review_flags(
 review_id uuid not null references instalei_private.reviews on delete cascade,
 reporter uuid not null references auth.users on delete cascade, reason text not null, filed_at timestamptz not null default now(),
 resolved_at timestamptz, resolved_by uuid, primary key(review_id,reporter)
);
alter table instalei_private.social_cards enable row level security;
alter table instalei_private.reviews enable row level security;
alter table instalei_private.review_flags enable row level security;
revoke all on instalei_private.social_cards,instalei_private.reviews,instalei_private.review_flags from public,anon,authenticated;
-- All existing Asaas checkout records and writes originate from the sandbox handler.
alter table public.market_checkout_details add column test_checkout boolean not null default true;
grant select(test_checkout) on public.market_checkout_details to authenticated;

create function instalei_private.can_read_reputation(p_role text,p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select case p_role
 when 'tecnico' then exists(select from public.tecnicos where id=p_id and ativo)
 when 'loja' then exists(select from public.lojas where id=p_id and ativo)
 when 'cliente' then auth.uid() is not null and (p_id=auth.uid()
   or exists(select from public.ordens_servico where cliente_id=p_id and tecnico_id=auth.uid())
   or exists(select from public.marketplace_requests where buyer_id=p_id and shop_id=auth.uid())
   or exists(select from instalei_commerce.orders where buyer=p_id and shop_id=auth.uid()))
 else false end
$$;
revoke all on function instalei_private.can_read_reputation(text,uuid) from public,anon,authenticated;

create function instalei_private.review_context(p_context text,p_id uuid)
returns table(buyer uuid, provider uuid, role text, finished boolean, sandbox boolean)
language sql stable security definer set search_path='' as $$
 select o.cliente_id,o.tecnico_id,'tecnico',(
   (o.status='concluida' and o.aceite_final_em is not null and exists(select from public.etapas_ordem_servico e
       where e.ordem_id=o.id and e.autor_id=o.cliente_id and e.situacao='concluida') and exists(select from public.etapas_ordem_servico e
       where e.ordem_id=o.id and e.autor_id=o.tecnico_id and e.situacao='aguardando_aceite'))
   or (o.status in ('cancelada','encerrada_sem_pecas') and exists(select from public.etapas_ordem_servico e
       where e.ordem_id=o.id and e.autor_id=o.tecnico_id and e.situacao in ('em_diagnostico','em_andamento','aguardando_aceite')))),false
 from public.ordens_servico o where p_context='servico' and o.id=p_id and auth.uid() in(o.cliente_id,o.tecnico_id)
 union all select o.buyer,o.shop_id,'loja',o.stage='completed' and o.payment_id is not null,false
 from instalei_commerce.orders o where p_context='loja' and o.id=p_id and auth.uid() in(o.buyer,o.shop_id)
 union all select d.buyer_id,d.shop_id,'loja',d.delivery_recorded_at is not null and d.delivery_state<>'awaiting' and d.method<>'NONE',d.test_checkout
 from public.market_checkout_details d where p_context='marketplace' and d.request_id=p_id and auth.uid() in(d.buyer_id,d.shop_id)
$$;
revoke all on function instalei_private.review_context(text,uuid) from public,anon,authenticated;

create function instalei_private.review_order(p_context text,p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('eligible',coalesce(c.finished,false),'sandbox',c.sandbox,
 'role',case when auth.uid()=c.buyer then c.role else 'cliente' end,
 'other',case when auth.uid()=c.buyer then c.provider else c.buyer end,
 'mine',(select jsonb_build_object('score',r.score,'body',r.body,'hidden',r.hidden) from instalei_private.reviews r
   where r.context=p_context and r.transaction_id=p_id and r.author=auth.uid()))
 from instalei_private.review_context(p_context,p_id) c where c.buyer<>c.provider
$$;

create function instalei_private.review_submit(p_context text,p_id uuid,p_score integer,p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare c record; me uuid:=auth.uid();
begin
 select * into c from instalei_private.review_context(p_context,p_id);
 if not found or c.finished is not true or c.buyer=c.provider or me is null then raise exception 'A avaliação exige uma transação encerrada entre as duas contas.'; end if;
 if p_score is null or p_score not between 1 and 5 or length(coalesce(p_body,''))>1200 then raise exception 'Escolha de uma a cinco estrelas e use até 1.200 caracteres.'; end if;
 insert into instalei_private.reviews(context,transaction_id,author,subject,role,score,body,sandbox)
 values(p_context,p_id,me,case when me=c.buyer then c.provider else c.buyer end,
 case when me=c.buyer then c.role else 'cliente' end,p_score,trim(coalesce(p_body,'')),c.sandbox);
exception when unique_violation then raise exception 'Você já avaliou esta experiência.';
end $$;

create function instalei_private.social_profile(p_role text,p_id uuid,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare card jsonb; result jsonb; personal instalei_private.social_cards;
begin
 if not instalei_private.can_read_reputation(p_role,p_id) then return null; end if;
 if p_role='loja' then
 select jsonb_build_object('name',nome_empresa,'city',cidade,'state',estado,'image',logo_url,'since',created_at,'about',descricao) into card from public.lojas where id=p_id;
 elsif p_role='tecnico' then
 select jsonb_build_object('name',nome,'city',cidade,'state',estado,'image',foto_perfil_url,'since',created_at,'skills',especialidades) into card from public.tecnicos where id=p_id;
 else
 select jsonb_build_object('name',coalesce(nullif(split_part(trim(c.nome),' ',1),''),nullif(l.nome_empresa,''),nullif(split_part(trim(t.nome),' ',1),''),'Cliente'),
 'since',u.created_at) into card from auth.users u left join public.clientes c on c.id=u.id left join public.lojas l on l.id=u.id left join public.tecnicos t on t.id=u.id where u.id=p_id;
 end if;
 if card is null then return null; end if;
 select * into personal from instalei_private.social_cards where account_id=p_id and role=p_role;
 select jsonb_build_object('count',count(*),'mean',round(avg(score),1)) into result
 from instalei_private.reviews where subject=p_id and role=p_role and not hidden and not sandbox;
 return card || result || jsonb_build_object('bio',personal.bio,'image',coalesce(personal.photo,card->>'image'),
 'rows',coalesce((select jsonb_agg(to_jsonb(feed) order by feed.created_at desc,feed.id) from (
 select id,score,body,reply,created_at,context,case when role<>'cliente' then 'Cliente' when context='servico' then 'Técnico' else 'Lojista' end as author_role,
 (auth.uid()=author) as mine from instalei_private.reviews where subject=p_id and role=p_role and not hidden and not sandbox
 order by created_at desc,id limit 15 offset greatest(coalesce(p_offset,0),0)) feed),'[]'::jsonb));
end $$;

create function instalei_private.social_save(p_role text,p_bio text,p_photo text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not instalei_private.can_read_reputation(p_role,auth.uid()) or p_bio is null or length(p_bio)>320
 or (p_photo is not null and p_photo<>'' and (length(p_photo)>140000 or p_photo !~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/]+={0,2}$')) then raise exception 'Confira a apresentação e a foto do perfil.'; end if;
 insert into instalei_private.social_cards as old(account_id,role,bio,photo) values(auth.uid(),p_role,trim(p_bio),nullif(p_photo,''))
 on conflict(account_id,role) do update set bio=excluded.bio,photo=case when p_photo is null then old.photo else excluded.photo end;
end $$;

create function instalei_private.review_response(p_review uuid,p_text text,p_report boolean) returns void
language plpgsql security definer set search_path='' as $$
declare r instalei_private.reviews;
begin
 select * into r from instalei_private.reviews where id=p_review and not hidden and not sandbox;
 if not found or auth.uid() is null or not instalei_private.can_read_reputation(r.role,r.subject)
 or coalesce(length(trim(p_text)),0) not between 1 and 1200 then raise exception 'Ação indisponível.'; end if;
 if p_report then
 insert into instalei_private.review_flags(review_id,reporter,reason) values(r.id,auth.uid(),trim(p_text)) on conflict do nothing;
 elsif auth.uid()=r.subject then update instalei_private.reviews set reply=trim(p_text) where id=r.id;
 else raise exception 'Apenas o titular pode responder.'; end if;
end $$;
create function instalei_private.review_moderation(p_review uuid,p_hide boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.has_role(auth.uid(),'admin'),false) then raise exception 'Acesso restrito.'; end if;
 if p_review is not null then
 if p_hide is null or not exists(select from instalei_private.reviews r join instalei_private.review_flags f on f.review_id=r.id
 where r.id=p_review and f.resolved_at is null and auth.uid() not in(r.author,r.subject)) then raise exception 'Essa denúncia exige outro administrador ou já foi revisada.'; end if;
 if p_hide then update instalei_private.reviews set hidden=true where id=p_review; end if;
 update instalei_private.review_flags set resolved_by=auth.uid(),resolved_at=now() where review_id=p_review and resolved_at is null;
 end if;
 return coalesce((select jsonb_agg(to_jsonb(items)) from (
 select r.id,r.score,r.body,r.reply,f.reason,f.filed_at from instalei_private.review_flags f join instalei_private.reviews r on r.id=f.review_id
 where f.resolved_at is null and auth.uid() not in(r.author,r.subject) order by f.filed_at limit 100) items),'[]'::jsonb);
end $$;

-- Directory summaries are delivered in the same paginated query as the technician pins.
create function instalei_private.directory_scores() returns table(subject uuid, stars numeric, reviews_count bigint)
language sql stable security definer set search_path='' as $$
 select r.subject,round(avg(r.score),1),count(*) from instalei_private.reviews r join public.tecnicos t on t.id=r.subject and t.ativo
 where r.role='tecnico' and not r.hidden and not r.sandbox group by r.subject
$$;
revoke all on function instalei_private.directory_scores() from public;
grant execute on function instalei_private.directory_scores() to anon,authenticated;
create view public.tecnicos_reputacao with(security_invoker=true) as
 select t.*,s.stars,coalesce(s.reviews_count,0) as reviews_count from public.tecnicos_public t left join instalei_private.directory_scores() s on s.subject=t.id;
revoke all on public.tecnicos_reputacao from public,anon,authenticated;
grant select on public.tecnicos_reputacao to anon,authenticated;

do $$
declare f record; roles text;
begin
 for f in select * from (values
 ('social_profile','p_role text,p_id uuid,p_offset integer','text,uuid,integer','p_role,p_id,p_offset','jsonb',true,true),
 ('social_save','p_role text,p_bio text,p_photo text','text,text,text','p_role,p_bio,p_photo','void',false,false),
 ('review_order','p_context text,p_id uuid','text,uuid','p_context,p_id','jsonb',false,true),
 ('review_submit','p_context text,p_id uuid,p_score integer,p_body text','text,uuid,integer,text','p_context,p_id,p_score,p_body','void',false,false),
 ('review_response','p_review uuid,p_text text,p_report boolean','uuid,text,boolean','p_review,p_text,p_report','void',false,false),
 ('review_moderation','p_review uuid,p_hide boolean','uuid,boolean','p_review,p_hide','jsonb',false,false)
 ) v(n,args,signature,params,result,is_public,is_stable)
 loop
 roles:=case when f.is_public then 'anon,authenticated' else 'authenticated' end;
 execute format('revoke all on function instalei_private.%I(%s) from public,anon,authenticated',f.n,f.signature);
 execute format('grant execute on function instalei_private.%I(%s) to %s',f.n,f.signature,roles);
 execute format('create function public.%I(%s) returns %s language sql %s security invoker set search_path='''' as %L',f.n,f.args,f.result,case when f.is_stable then 'stable' else 'volatile' end,format('select instalei_private.%I(%s)',f.n,f.params));
 execute format('revoke all on function public.%I(%s) from public,anon,authenticated',f.n,f.signature);
 execute format('grant execute on function public.%I(%s) to %s',f.n,f.signature,roles);
 end loop;
end $$;
