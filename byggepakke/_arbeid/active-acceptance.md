# Akseptkriterier (M0–M2)
- M0: Supabase-skjema migrert; RLS aktiv. Test: produsent A kan ikke lese produsent B's parti.
- M1: pakk→signer Hendelse A atomisk. Test: indusert feil i ett ledd → ingen artefakter persistert (rollback). QR rendres deterministisk fra sporings_id (ingen ekstern tjeneste i tx).
- M2: mikset kurv (2 produsenter) → reservasjon m/ TTL → Vipps (test) → endelig bilag per selger-av-rekord; sporingsside viser kjede. Test: 2 kjøpere på siste enhet → nøyaktig én vinner.
Evidensnivå: E2 default; E3 for betaling/MVA/sporing.
