# WEB-T34 — RLS-justeringer: produsent-persondata, husholdning_ref, sletterett sporingspost (juridisk funn #20)
INPUT: kanon §2/§18 (RLS som primær autorisasjon, ingen kanal tilfører tilgang); DATAKART.md funn 1/3/4; arkitektur §14-R3/R8 (RLS, append-only); eksisterende RLS (0002_rls, 0005_fix_rls_rekursjon); skjema-baseline etter T31. Lovgrunnlag: GDPR art. 5(1)(f), 25, 17.
OUTPUT: idempotente migrasjoner i delt `supabase/migrations/` (0023+):
  - (a) **Produsent-persondata** (telefon, e-post, matrikkel, kontaktperson) er i dag lesbar for alle innloggede (persondata for ENK). Innfør **katalog-view**/avgrenset kolonnesett (navn, sted, region, historie, foto, geo) for offentlig/innlogget lesing; persondata kun for eier (`bruker_id`) + service/admin.
  - (b) **`husholdning_ref`** (voucher/ordre) lukkes med RLS så støttemottak ikke eksponeres: default deny, kun eier + autorisert rolle.
  - (c) **Sletterett (art. 17) på append-only sporingspost**: bevar kjede-integritet (rekkefølge/hash), men tilby **anonymisering/pseudonymisering av aktør-ID** uten å slette posten.
OPPRETT/ENDRE: supabase/migrations/0023_rls_produsent_katalogview.sql, 0024_rls_husholdning_ref.sql, 0025_sporingspost_aktor_anonymisering.sql, scripts/verify-WEB-T34.js.
SCOPE-LÅS: KUN RLS/views/anonymisering. IKKE UI, IKKE ny forretningslogikk, INGEN ny tilgang utover det som lukkes. Append-only-invariant (§14-R8) beholdes — anonymisering, ikke delete.
EVIDENSKRAV: E3 (RLS + persondata).
SELV-VERIFISERING: verify-WEB-T34.js: (a) innlogget bruker B leser IKKE produsent A's telefon/e-post/matrikkel; katalog-view gir kun ikke-personlige felt; eier ser egne; (b) bruker uten rolle får 0 rader på `husholdning_ref`; (c) anonymiseringskall fjerner aktør-persondata fra sporingspost mens kjeden (rekkefølge/hash) består; (d) idempotent `db reset`. Exit 0 kun hvis alle fire.
ARGUS-MÅL: "RLS lukker produsent-persondata (katalog-view) og husholdning_ref, og gir art.17-anonymisering på append-only sporingspost — bruker B ser ikke A's persondata, kjede-integritet bevart"
