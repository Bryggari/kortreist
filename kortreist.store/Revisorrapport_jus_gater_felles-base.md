# Revisorrapport — juridiske kjøpsgater (T35–T39) mot felles base

**Rolle:** revisor (Cowork) · **Dato:** 2026-06-11 · **Mandat:** «jus er ferdig — revider/godkjenn eller skriv patch.»
**Epistemikk:** [V] verifisert mot fil/kommando · [E] vurdering. Bevisnivå: F-funn er E2 (parsed fra fil).
**Metode:** lest mot faktiske filer i `apps/web/src/app/checkout/`, `apps/web/src/lib/ordre.ts`, `apps/web/src/app/api/ordre/`, `packages/core/ordre.ts`, `supabase/migrations/0033–0034`, og ordrene `ordrer/WEB-T35–T39.md`.

---

## 0. Verdikt (først)

**Web-jus GODKJENT strukturelt.** Alle fem gatene er bygget, server-håndhevet i web-kanalen, logget i DB, og forankret mot konkret lovtekst (lovdata-sha256 i migrasjonene). Ett bindende felles-base-funn (F1) — patch skrevet i ordrene, ikke blokkerende for web.

🚩 **Forbehold:** runtime-verifisering ikke kjørbar herfra (verifiserne krever lokal Supabase på port 54322, ikke oppe i sandkassen). Jeg bekrefter struktur + lovforankring, ikke grønt-mot-live. Siste bekreftelse kjøres der stacken står.

---

## 1. Gate-for-gate (bevis)

| Gate | Lov | Mekanisme verifisert | Kilde [V] |
|---|---|---|---|
| **T35 angrerett** | angrl. §8/§22 | per linje i kasse + produktside via core-etikett `ANGRERETT_ETIKETT`; status i ordreutkast; tjenestelinje merkes aldri | `CheckoutSkjema.tsx` (`AngrerettMerke`) |
| **T36 betalingsplikt** | angrl. §16 | knapp «Bestill med betalingsplikt»; nøkkelopplysninger (vare/total inkl. mva/levering + angrerett + avvik + selger-av-rekord) i fremhevet blokk umiddelbart før knapp | `CheckoutSkjema.tsx` (`BestillingsSeksjon`, `data-bestillingsknapp`) |
| **T37 terskel** | ehl. §11 | server avviser `terskel_ikke_bekreftet` (409) i `beginOrder`; bekreftelse (tid+mengde+enhet, server-avledet) logges på `ordre`+`ordrelinje` i betalingsøyeblikket; under terskel uendret flyt | `api/ordre/route.ts`, `lib/ordre.ts`, migrasjon `0033` |
| **T38 klasse-2** | fkjl. §15 | server avviser `avvik_ikke_akseptert`; aksept per `parti_id`, generelle vilkår ikke nok; klasse A passerer (avvik=null) | `lib/ordre.ts`, `CheckoutSkjema.tsx` (`data-avvik-aksept`) |
| **T39 avrunding** | mfl. §11 | `useState(false)`, aldri `defaultChecked`; egen kvitteringslinje; rutes til stiftelse-depot; default false i DB | `CheckoutSkjema.tsx` (`RundOppValg`), migrasjon `0034` |

Tilleggsstyrke: gate-predikatene (`terskelKravFor`, `UVANLIG_MENGDE_TERSKEL`, `UVANLIG_TOTAL_TERSKEL_INKL_MVA`) bor i **core-rot** (`packages/core/ordre.ts`) og deles alt med agent (`packages/core/agent/handel.ts`). [V]

---

## 2. Bindende funn F1 — håndheving er web-lokal, ikke felles

**Funn [V].** Gate-PREDIKATENE er i core-rot og delt. Men gate-HÅNDHEVINGEN — 409-avvisningen som faktisk *blokkerer* (`avvik_ikke_akseptert` / `terskel_ikke_bekreftet`) — bor web-lokalt i `apps/web/src/lib/ordre.ts` (`beginOrder`) + route-handlerne. Migrasjon 0033 sier det eksplisitt: «HÅNDHEVINGEN bor i web-kanalen … RPC-en håndhever IKKE (kun logger)».

**Hvorfor det er et felles-base-brudd [E].** Kanon §18.1.4 + spec/07 §P2/§P5.3 + spec/06 §M6 lover at gatene håndheves felles og «respekteres på tvers av kanaler». Slik det står nå arver verken mobil (MOB-T10) eller agent (WEB-T49) blokkeringen — de kan ende med å *logge uten å blokkere* (akkurat det RPC-en gjør). Det er F4-divergensen doktrinen forbyr, flyttet fra «atomisk RPC» til «juridisk gate».

**Risiko hvis ikke lukket:** en mobil- eller agent-kasse som logger terskel/avvik men slipper kjøpet gjennom uten faktisk blokkering → lovbrudd i nettopp de kanalene felles-basen skulle garantere likt.

---

## 3. Patch (skrevet — ordre-nivå, ikke kode)

1. **MOB-T01** utvidet: løft blokkeringsfunksjonen `validerKjøpsgater` (avvik/terskel-avvisningen fra `beginOrder`) fra `apps/web/src/lib/ordre.ts` til **core-rot** som del av kjerne-i-rot-konsolideringen. Web re-importerer (atferdsnøytralt).
2. **MOB-T10** utvidet: mobil-kassen KALLER `validerKjøpsgater` og BLOKKERER med samme utfall som web; avleder ingen terskel lokalt; verify sjekker dette statisk. «Logging ≠ håndheving».
3. **WEB-T49** utvidet: agent-handlingslaget kaller samme `validerKjøpsgater` og blokkerer uakseptert avvik / ubekreftet terskel; deler terskel-konstantene fra core.

Etter patch: predikat OG håndheving er felles core-rot; alle tre kanaler blokkerer identisk. Web er uendret (funksjonen flyttes, ikke endres).

---

## 4. Hva som gjenstår for grønt jus (ikke web-blokkerende)
- **Runtime-verify mot live stack** (port 54322) — kjøres der Supabase står; bekreft T35–T39 grønt mot DB.
- **T33 anmeldelser** er IKKE en del av jus-planen (`plan-web-jus.sjef.json`) og mangler verify-script — egen oppgave, ikke en jus-gate.
- **F1-patchen realiseres** når MOB-T01/T10 + WEB-T49 bygges under /sjef (verify fanger «kaller core-rot, blokkerer ikke bare logger»).

## 5. Kilder
- Lovforankring: migrasjonene `0033_terskel_bekreftelse.sql` (ehl. §11, lovdata-sha256), `0034_avrunding_optin_default.sql`.
- Implementasjon: `apps/web/src/app/checkout/CheckoutSkjema.tsx`, `apps/web/src/lib/ordre.ts`, `apps/web/src/app/api/ordre/route.ts`.
- Delt logikk: `packages/core/ordre.ts`, `packages/core/agent/handel.ts`.
- Ordrer: `ordrer/WEB-T35.md`–`WEB-T39.md`, patchet `ordrer/MOB-T01.md`, `ordrer/MOB-T10.md`, `ordrer/WEB-T49.md`.
