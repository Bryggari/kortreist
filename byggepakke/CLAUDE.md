# CLAUDE.md — Kortreist-app

Sannhetskilde: `spec/00-kanonisk-arkitektur.md` (v2). Ved konflikt vinner speken.

## Stack
Expo / React Native (iOS+Android, én kodebase). Supabase (Postgres + Auth + Realtime + Storage), EU/EØS-region. Vipps (betaling), Expo Camera + QR.

## Ufravikelige konvensjoner
- **Norsk UI** gjennomgående.
- **Premium kommersiell UX** (`Kortreist_Design_kanon.md`, `spec/01-design-system.md`): glatt, bevegelsesrik, «simple is difficult». Deference (innhold/produsentbilde fyller), progressiv avsløring, opinionated defaults, optimistisk UI (<400ms). Bevegelse via `theme.motion` × reduced-motion-skalar. Tillit i kjøp: proveny-bilde + verifiserte anmeldelser. Lovgulv beholdes: WCAG 2.1 AA, ingen blink >3/sek (WCAG 2.3.1), `prefers-reduced-motion`, target ≥24px.
- **RLS:** tenant = produsent. Produsent ser kun egne produkter/partier/ordrelinjer. Forbruker ser hele sin ordre. Ingen flat tilgang.
- **selger_av_rekord per ordrelinje** (produsent=agent | kortreist=prinsipal) styrer MVA/bilag/EHF/refusjon. MVA: vare 15 %, tjeneste 25 %.
- **Sporingspost append-only** via RLS (ingen update/delete-policy). `tid_server` autoritativ.
- **Pakk→signer = to atomiske hendelser** (spec §4). Eksterne sideeffekter utenfor DB-transaksjon; QR deterministisk fra `sporings_id`.

## Evidens
E2 default (parsed datapoint + kilde). E3 (full respons/logg) for betaling, MVA, sporing.

## Scope
Kun MVP (🟢 i spec) før demo er klar. Ingen 🔵-funksjon før REKO-demo levert. Blokkere B1/B2 stopper M5/M4.

## Argus
Pre-flight (Regel 2) før Write/Edit som berører datamodell, auth, lagring, betaling, deploy. Ett rettelsesforsøk ved RØDT, ellers blokker og rapporter.
