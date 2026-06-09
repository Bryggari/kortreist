-- slett-seed.sql — Renslig opprydding av alle syntetiske seed-data (M3-T02).
-- IKKE rør ole@bonde.no eller kari@kunde.no.
-- Kjøres i Supabase Studio SQL Editor som postgres/service_role.

begin;

-- 1) Slett auth.users for syntetiske seed-konti.
--    Cascade fra public.bruker.auth_user_id rydder bruker-rader,
--    som igjen cascader til produsent/produkt/parti/sporingspost/haccp/salgsbilag.
delete from auth.users
  where email like '%@seed.kortreist.test';

-- 2) Best-effort: fang opp eventuelle gjenværende seed-rader hvis cascade
--    av en eller annen grunn ikke ryddet alt (f.eks. manuelle inserts).
delete from public.produsent
  where er_seed = true;

delete from public.bruker
  where er_seed = true;

commit;
