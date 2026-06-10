# byggepakke/.env er flyttet (WEB-T01 sikkerhetsgate)

Hostede nøkler lå i denne mappen som untracked `.env`. Sikkerhetsgaten i WEB-T01 krevde
hemmeligheter UT av repo-treet. Filen ligger nå i: `~/.kortreist/byggepakke.env` (mode 600).

- Lokal bygg/verify bruker LOKAL Supabase: `kortreist.store/.env.local` + `kortreist.store/apps/mobil/.env`.
- Legacy-skript i `byggepakke/scripts/` som trenger hostede verdier: kjør med
  `node --env-file=$HOME/.kortreist/byggepakke.env <skript>` eller kopier filen midlertidig tilbake.
- ANBEFALT EIER-OPPGAVE: roter PEXELS_API_KEY og KORTREIST_TEST_PASSORD (har ligget i lokal fil
  og i agent-sesjonslogg). Supabase anon-nøkkelen er en publiserbar klientnøkkel (RLS beskytter data),
  men rotasjon skader ikke. Rotasjon er produksjonshandling — manuelt, utenfor /sjef-løpet.
