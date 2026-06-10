-- 0009_handleopplevelse.sql — M3 datamodell-utvidelse
-- Kategorier 13 kanoniske, næringsinnhold, klasser A/B/E, medlemskap, opprinnelse, kjøtt-felt.

-- ============================================================
-- Del A — produkt.kategori utvidelse + migrering
-- ============================================================
-- Drop gammel constraint, lag ny med 13 kanoniske + bakoverkompat for de gamle.
alter table public.produkt drop constraint if exists produkt_kategori_check;
alter table public.produkt add constraint produkt_kategori_check check (
  kategori in (
    'gronnsaker','frukt_baer','egg','honning','fisk_sjomat','kjott',
    'meieri_ost','bakst_korn','syltetoy_konserves','drikke',
    'palegg_spekevarer','urter_krydder','reddet_mat',
    -- bakoverkompat (eksisterende rader fra M0)
    'grønt','bær','fisk','meieri_foredlet','kjøtt'
  )
);

-- Migrer eksisterende rader til kanoniske.
update public.produkt set kategori = 'gronnsaker' where kategori = 'grønt';
update public.produkt set kategori = 'frukt_baer' where kategori = 'bær';
update public.produkt set kategori = 'fisk_sjomat' where kategori = 'fisk';
update public.produkt set kategori = 'meieri_ost' where kategori = 'meieri_foredlet';
update public.produkt set kategori = 'kjott' where kategori = 'kjøtt';

-- Stram constraint til kun kanoniske etter migrering.
alter table public.produkt drop constraint produkt_kategori_check;
alter table public.produkt add constraint produkt_kategori_check check (
  kategori in (
    'gronnsaker','frukt_baer','egg','honning','fisk_sjomat','kjott',
    'meieri_ost','bakst_korn','syltetoy_konserves','drikke',
    'palegg_spekevarer','urter_krydder','reddet_mat'
  )
);

-- ============================================================
-- Del B — produkt.enhet utvidelse
-- ============================================================
alter table public.produkt drop constraint if exists produkt_enhet_check;
alter table public.produkt add constraint produkt_enhet_check check (
  enhet in ('kg','stk','l','ml','g')
);

-- ============================================================
-- Del C — produkt nye felt
-- ============================================================
alter table public.produkt
  add column if not exists naering jsonb not null default '{}'::jsonb,
  add column if not exists allergener text[] not null default '{}',
  add column if not exists oppbevaring text,
  add column if not exists opprinnelse text,
  add column if not exists bilde_meta jsonb not null default '{}'::jsonb,
  add column if not exists modning text,
  add column if not exists rase text,
  add column if not exists dyrevelferd text;
comment on column public.produkt.naering is 'Næringsinnhold pr. 100 g: {energi_kj, energi_kcal, fett, mettet_fett, karbo, sukker, protein, salt}';

-- ============================================================
-- Del D — parti utvidelse: klasse A/B/E + rescue_story
-- ============================================================
alter table public.parti drop constraint if exists parti_kvalitetsklasse_check;
alter table public.parti add constraint parti_kvalitetsklasse_check check (
  kvalitetsklasse in ('1_kurant','2_ukurant','A','B','E')
);

alter table public.parti
  add column if not exists rescue_story text;
comment on column public.parti.rescue_story is 'Konkret grunn til at varen er reddet (kun klasse E / 2_ukurant). Eksempel: "for stor", "kort dato".';

-- ============================================================
-- Del E — produsent utvidelse: historie, bilde, tags, er_seed, medlem_siden
-- ============================================================
alter table public.produsent
  add column if not exists historie text,
  add column if not exists bilde_url text,
  add column if not exists tags text[] not null default '{}',
  add column if not exists er_seed boolean not null default false,
  add column if not exists medlem_siden date not null default current_date;
comment on column public.produsent.tags is 'Personlighet-/sertifiseringstags: Familiegård, Ung bonde, Økologisk, ...';
comment on column public.produsent.er_seed is 'Syntetisk seed-konto. Slettes samlet via scripts/slett-seed.sql.';

-- ============================================================
-- Del F — bruker utvidelse: er_seed, medlem_siden
-- ============================================================
alter table public.bruker
  add column if not exists er_seed boolean not null default false,
  add column if not exists medlem_siden date not null default current_date;

-- ============================================================
-- Del G — indekser for ny vareside-spørring
-- ============================================================
create index if not exists idx_produkt_kategori on public.produkt(kategori);
create index if not exists idx_produsent_er_seed on public.produsent(er_seed);
create index if not exists idx_bruker_er_seed on public.bruker(er_seed);
