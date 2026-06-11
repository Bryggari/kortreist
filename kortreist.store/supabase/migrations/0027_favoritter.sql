-- 0027_favoritter.sql — WEB-T22 (byggespec W5-T22, kanon §18.3)
-- Favoritter / handleliste: innlogget bruker lagrer favoritt-PRODUKT (handle-
-- listen) og favoritt-PRODUSENT (oppdagelse). Én rad = én favoritt:
--   * Nøyaktig ett av produkt_id/produsent_id er satt (num_nonnulls = 1).
--   * bruker_id default public.gjeldende_bruker_id() (0002): klienten sender
--     aldri egen id; with check-policyen avviser uansett spoofing, og
--     kolonne-granulær insert-grant (0024-mønster) gjør at authenticated
--     fysisk ikke KAN sette bruker_id.
--   * Unikhet per (bruker, mål) via partial unique indexes — dobbel insert
--     gir 23505, aldri duplikat (toggle-idempotens i klienten).
--   * RLS: SELECT/INSERT/DELETE kun egne rader (bruker_id =
--     gjeldende_bruker_id()). INGEN update-policy (toggle = insert/delete).
--     anon har ingen tilgang (favoritter er persondata — kjøpsinteresse).
-- Idempotent. Krever 0001..0026 appliert (gjeldende_bruker_id fra 0002).

-- ============================================================
-- Del A — tabell
-- ============================================================
create table if not exists public.favoritt (
  id uuid primary key default gen_random_uuid(),
  bruker_id uuid not null default public.gjeldende_bruker_id()
    references public.bruker(id) on delete cascade,
  produkt_id uuid references public.produkt(id) on delete cascade,
  produsent_id uuid references public.produsent(id) on delete cascade,
  opprettet timestamptz not null default now(),
  constraint favoritt_en_maaltype check (num_nonnulls(produkt_id, produsent_id) = 1)
);

comment on table public.favoritt is
  'WEB-T22: favoritt/handleliste. Én rad = ett favorittmål (produkt XOR produsent, num_nonnulls=1). bruker_id default gjeldende_bruker_id(); RLS: select/insert/delete kun egne rader; ingen update-policy; anon ingen tilgang.';
comment on column public.favoritt.bruker_id is
  'Eier. Default gjeldende_bruker_id() (0002) — klienten sender aldri id selv; insert-grant er kolonne-granulær uten bruker_id (0024-mønster).';

-- Toggle-unikhet per (bruker, mål) — partial fordi kolonnene er XOR-nullable.
create unique index if not exists idx_favoritt_bruker_produkt
  on public.favoritt (bruker_id, produkt_id) where produkt_id is not null;
create unique index if not exists idx_favoritt_bruker_produsent
  on public.favoritt (bruker_id, produsent_id) where produsent_id is not null;
-- Oppslagsindeks for «mine favoritter» (RLS-filteret).
create index if not exists idx_favoritt_bruker on public.favoritt (bruker_id);

-- ============================================================
-- Del B — RLS: kun egne rader, for alle tre operasjoner
-- ============================================================
alter table public.favoritt enable row level security;

drop policy if exists favoritt_select_egen on public.favoritt;
create policy favoritt_select_egen on public.favoritt
  for select to authenticated
  using (bruker_id = public.gjeldende_bruker_id());

drop policy if exists favoritt_insert_egen on public.favoritt;
create policy favoritt_insert_egen on public.favoritt
  for insert to authenticated
  with check (bruker_id = public.gjeldende_bruker_id());

drop policy if exists favoritt_delete_egen on public.favoritt;
create policy favoritt_delete_egen on public.favoritt
  for delete to authenticated
  using (bruker_id = public.gjeldende_bruker_id());

-- INGEN update-policy: toggle er insert/delete. INGEN anon-policy.

-- ============================================================
-- Del C — grants (forsvar i dybden, uavhengig av RLS; 0024-mønster)
-- ============================================================
revoke all on table public.favoritt from public;
revoke all on table public.favoritt from anon;
revoke all on table public.favoritt from authenticated;
grant select, delete on table public.favoritt to authenticated;
-- Kolonne-granulær insert: klienten kan KUN sette målkolonnene — id,
-- bruker_id og opprettet fylles alltid av defaults.
grant insert (produkt_id, produsent_id) on table public.favoritt to authenticated;
