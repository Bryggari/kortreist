# MOB-T07 — Vareside- + produsentside-paritet: proveny-historie, verifikasjonsmetadata, lovpålagt merking, allergener før kjøp
INPUT: spec/07 (§P3.1, §P4); design-kanon §5; web T06 (Product/Offer, juridisk_status jsonb + core-validering, merking §5), T07 (produsentside, progressiv proveny), T35 (angrerett-status), T40 (allergener synlige før kjøp).
OUTPUT:
  - Vareside (`/vare/[parti_id]`): stort produsentbilde → produsent + sted (fra T31/T25) → serif-tittel → klasse-merke → **ProvenyHistorie** → Vurdering (≥5, T08) → lovpålagt merking + **allergener synlige før kjøp** + per-vare **angrerett-status** → totalpris tidlig → primær «Legg i kurv».
  - Verifikasjonsmetadata `{ordning, ekstern_id, verifisert_dato}` vist per påstand (opphav/sertifisering); appen slår opp, dikter ikke.
  - Produsentside (ny, paritet `/produsent/[id]`): progressiv proveny, sted/region fra core.
  - Merking utledes av core-validering §5 (kategori-skjema), ikke app-lokalt.
OPPRETT/ENDRE: apps/mobil/app/vare/[parti_id].tsx, apps/mobil/app/produsent/[id].tsx (ny), apps/mobil/components/ui/** (ProvenyHistorie/Merking/Merkelapp native), scripts/verify-MOB-T07.js.
SCOPE-LÅS: KUN vare-/produsentvisning + merking. IKKE kurv-/checkout-gater (T09/T10), IKKE anmeldelse-skriving (T08).
EVIDENSKRAV: E3 (lovpålagt merking/angrerett påvirker juridisk korrekthet).
SELV-VERIFISERING: verify-MOB-T07.js: allergener + lovpålagt merking + angrerett-status vist før «Legg i kurv» for hver kategori i seed; merking matcher core-validering (samme som web); verifikasjonsmetadata gjengis fra DB, ikke hardkodet. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil vare-/produsentside viser core-utledet lovpålagt merking, allergener og angrerett-status før kjøp + verifikasjonsmetadata, i paritet med web"
