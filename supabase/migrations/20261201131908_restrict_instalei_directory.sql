-- Expose only the directory fields even when the caller can edit their own full profile.
grant usage on schema instalei_private to anon,authenticated;

create or replace function instalei_private.tecnicos_directory()
returns table (id uuid, nome text, cidade text, estado text, especialidades text[], foto_perfil_url text, latitude numeric(10,8), longitude numeric(11,8), verificado boolean, ativo boolean, nota_perfil integer, experiencia_anos integer, created_at timestamp with time zone)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome, p.cidade, p.estado, p.especialidades, p.foto_perfil_url, p.latitude, p.longitude, p.verificado, p.ativo, p.nota_perfil, p.experiencia_anos, p.created_at
  from public.tecnicos as p where p.ativo;
$$;
revoke all on function instalei_private.tecnicos_directory() from public;
grant execute on function instalei_private.tecnicos_directory() to anon,authenticated;
create or replace view public.tecnicos_public with (security_invoker=true, security_barrier=true) as
select id, nome, cidade, estado, especialidades, foto_perfil_url, latitude::numeric(10,8) as latitude, longitude::numeric(11,8) as longitude, verificado, ativo, nota_perfil, experiencia_anos, created_at from instalei_private.tecnicos_directory();

create or replace function instalei_private.lojas_directory()
returns table (id uuid, nome_empresa text, cidade text, estado text, logo_url text, verificado boolean, ativo boolean, created_at timestamp with time zone)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome_empresa, p.cidade, p.estado, p.logo_url, p.verificado, p.ativo, p.created_at
  from public.lojas as p where p.ativo;
$$;
revoke all on function instalei_private.lojas_directory() from public;
grant execute on function instalei_private.lojas_directory() to anon,authenticated;
create or replace view public.lojas_public with (security_invoker=true, security_barrier=true) as
select id, nome_empresa, cidade, estado, logo_url, verificado, ativo, created_at from instalei_private.lojas_directory();
