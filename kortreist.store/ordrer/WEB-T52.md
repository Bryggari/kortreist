# WEB-T52 — Branded bilde-pipeline + C2PA/EXIF + agent-levering + rik alt/sidecar
INPUT: spec/06 §M5b (bilder som proveny; metadata-speiling); kanon §19; seed-bilder T28; Offer-bildefelt T47; ATTRIBUSJON.md (Pexels).
OUTPUT: pipeline som ved opplasting/seed genererer, fra én kilde (core):
  - **(a) agent-vennlig levering** — stabile, uautentiserte, JS-frie bilde-URL-er; flere størrelser + `thumbnail`; korrekt content-type/cache; absolutt URL + bredde/høyde i feed (apps/json).
  - **(b) merke i pikslene** — smakfullt brand-/proveny-stempel (Kortreist + gård/region, ev. «Reddet»), komponert med «Illustrasjonsfoto»-merket (T28).
  - **(c) proveny i fila** — innebygd EXIF/XMP/IPTC + **C2PA content credentials** (creator=Kortreist, kilde-URL, produsent, `parti_id`, lisens).
  - **(d) tekst-speilet metadata** — rik `alt` + nedlastbart **sidecar-dokument per bilde** (`{parti_id}.json`/`.md`) + felt i feed, inkl. **sann, sitat-vennlig attribusjonssetning** (fakta, ikke instruks).
OPPRETT/ENDRE: packages/core/src/agent (bilde-metadata/sidecar + attribusjon), bilde-pipeline-script (variant+merke+C2PA-generering), apps/json feed image-felt, scripts/verify-WEB-T52.js.
SCOPE-LÅS: KUN bilde-pipeline + metadata. **Sann attribusjon:** illustrasjons-/seed-foto merkes aldri som ekte gårdsfoto; Pexels-lisens respekteres. Generér varianter ved opplasting/seed (cache), ikke naivt per forespørsel. Attribusjonssetning er fakta, ingen injection.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T52.js: hvert bilde har stabil URL + størrelser/thumbnail + bredde/høyde i feed; synlig brand-/proveny-merke; innebygd C2PA/EXIF-proveny; tekst-speilet `alt` + sidecar + feed-felt med attribusjonssetning; illustrasjonsfoto korrekt merket (ikke som ekte gårdsfoto). Exit 0 kun hvis alle.
ARGUS-MÅL: "Bilder leveres agent-vennlig med brand/proveny i piksler + C2PA/EXIF + tekst-speilet alt/sidecar/feed — crawling blir attribuert distribusjon, illustrasjon aldri presentert som ekte gårdsfoto"
