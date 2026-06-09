# Risiko og mottiltak
- R1 pakk→signer-atomisitet: to atomiske hendelser; eksterne sideeffekter utenfor DB-tx (spec §4).
- R2 lager-samtidighet: reservasjon m/ TTL + rad-lås; ingen backorder.
- R3 multi-tenant: RLS produsent-tenant; ordrelinje-isolasjon.
- R4 selger-av-rekord: per linje; MVA-matrise 15/25 %.
- R5 offline-konflikt: server-autoritativ + manuell unntakskø.
- R6 refusjon/avrunding: per linje; avrunding ikke reversert.
- R8 append-only: RLS uten update/delete + servertid.
## Blokkere (stopp)
- B2 regnskapsfører (MVA prinsipal/agent + EHF) → stopper M4.
- B1 jurist (voucher art. 22 + DPIA) → stopper M5.
- Varematrise §5 ufullstendig → kun kjente regler i MVP (ingen rå melk).
