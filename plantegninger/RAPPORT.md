# Plantegnings-dataset — sluttrapport

**Total: 102 unike plantegninger** (sha256-deduplisert, min 400 px bredde).

## Fordeling per kilde

- systemhus: 59
- nordbohus: 20
- mesterhus: 13
- blinkhus: 7
- norskehus: 3

## Fordeling antall_rom (estimat fra soverom+1)

- `~4`: 41
- `3`: 24
- `~5`: 21
- `~6`: 15
- `~8`: 1

## Hoppet over (oppsummert)

- filter: 139
- no-plan-img: 24
- img-invalid: 5

## Kilder som ikke ga noe

- **norgeshus.no** — Next.js-SPA, modell-katalog rendres klient-side. Hoppet over.
- **boligpartner.no** — `/husmodeller` returnerer 404. Trolig flyttet bak innlogging eller fjernet. Hoppet over.
- **hellandhus.no, fjogstadhus.no, hetlandhus.no** — DNS/TLS-feil (HTTP 000). Hoppet over.
- **jadarhus.no** — root-side har ingen modell-katalog-lenker statisk. Hoppet over.
- **finn.no/realestate** — bildegalleri rendres JS-side; statisk HTML eksponerer ikke plantegnings-URL-er. Hoppet over.

## Filterlogikk

En modell ble inkludert hvis _én_ av disse var oppfylt:

- Antall soverom = 2 (= 3-roms etter norsk konvensjon)
- 1 soverom og BRA 40–90 m² (mini-leilighet)
- BRA 50–110 m² (sokkel-/utleieleilighetsstørrelse)
- Alt-tekst inneholder "sokkel", "kjeller" eller "underetasje"

`antall_rom`-kolonnen i manifestet markerer modeller utenfor strikt 3-roms med `~N`.
