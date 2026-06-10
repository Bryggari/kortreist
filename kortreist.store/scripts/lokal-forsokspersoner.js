// lokal-forsokspersoner.js — WEB-T00: faste identiteter for LOKAL Supabase-seed.
//
// KUN LOKAL UTVIKLING (supabase start på 127.0.0.1). Dette passordet er et
// lokalt test-fixture for kontoer som gjenskapes fra bunnen av ved hver
// `supabase db reset` — det er IKKE en hemmelighet, og det er IKKE og skal
// ALDRI være passordet til de hostede kontoene (hosted-passordet bor i
// ~/.kortreist/byggepakke.env og skal ikke inn i repoet, jf. HVOR-ER-ENV.md).
//
// Brukes av:
//   - scripts/generer-seed-sql.js  (bcrypt-hashes passordet inn i supabase/seed.sql)
//   - scripts/verify-WEB-T00.js    (logger inn som kari@kunde.no mot lokal stack)
//
// E-poster og roller speiler appens forsøkspersoner (Kortreist_Seed_varer.md,
// byggepakke/scripts/seed-data.js): produsent Ole (Huseby Gård), kunde Kari,
// og 5 syntetiske *@seed.kortreist.test-produsenter.

const LOKAL_TEST_PASSORD = "kortreist-lokal-dev";

// Faste auth-UUID-er (deterministiske på tvers av reset, lesbare i Studio).
const AUTH_BRUKERE = [
	{
		nokkel: "ole",
		epost: "ole@bonde.no",
		auth_uuid: "5eed0001-0000-4000-8000-000000000001",
		roller: ["forbruker", "produsent"],
		er_seed: false,
	},
	{
		nokkel: "fisk",
		epost: "fisk@seed.kortreist.test",
		auth_uuid: "5eed0002-0000-4000-8000-000000000002",
		roller: ["forbruker", "produsent"],
		er_seed: true,
	},
	{
		nokkel: "kjott",
		epost: "kjott@seed.kortreist.test",
		auth_uuid: "5eed0003-0000-4000-8000-000000000003",
		roller: ["forbruker", "produsent"],
		er_seed: true,
	},
	{
		nokkel: "meieri",
		epost: "meieri@seed.kortreist.test",
		auth_uuid: "5eed0004-0000-4000-8000-000000000004",
		roller: ["forbruker", "produsent"],
		er_seed: true,
	},
	{
		nokkel: "bakeri",
		epost: "bakeri@seed.kortreist.test",
		auth_uuid: "5eed0005-0000-4000-8000-000000000005",
		roller: ["forbruker", "produsent"],
		er_seed: true,
	},
	{
		nokkel: "drikke",
		epost: "drikke@seed.kortreist.test",
		auth_uuid: "5eed0006-0000-4000-8000-000000000006",
		roller: ["forbruker", "produsent"],
		er_seed: true,
	},
	{
		nokkel: "kari",
		epost: "kari@kunde.no",
		auth_uuid: "5eed0007-0000-4000-8000-000000000007",
		roller: ["forbruker"],
		er_seed: false,
	},
];

// Delt storage-bucket for seed-/illustrasjonsbilder (config.toml
// [storage.buckets.seed] ← symlink supabase/seed-bilder → apps/mobil/assets/seed).
// Navnet «seed» gir URL-segmentet «/seed/» som begge kanaler bruker til å
// merke bildet som illustrasjonsfoto (KrBilde på web).
const STORAGE_BUCKET = "seed";

// Lokal API-URL (config.toml api.port = 54321). produkt.bilde_url i lokal seed
// peker hit; hosted instans får tilsvarende hosted-URL i eget, manuelt steg.
const LOKAL_API_URL = "http://127.0.0.1:54321";

module.exports = {
	LOKAL_TEST_PASSORD,
	AUTH_BRUKERE,
	STORAGE_BUCKET,
	LOKAL_API_URL,
};
