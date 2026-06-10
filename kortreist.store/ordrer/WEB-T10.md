# WEB-T10 — Mikset kurv (/kurv), reservasjon m/ TTL + rad-lås
INPUT: §3 (Kurv), §14-R2 (reservasjon/rad-lås); eksisterende kurv-RPC (0010_kurv_actions, 0013_legg_i_kurv_upsert).
OUTPUT: mikset kurv på tvers av produsenter via web; legg-i-kurv kaller eksisterende RPC; reservasjon ved checkout med TTL + rad-lås; «utsolgt» til taper.
OPPRETT/ENDRE: apps/web/app/kurv/page.tsx, apps/web/lib/kurv.ts (kall til @kortreist/core/RPC), scripts/verify-WEB-T10.js.
SCOPE-LÅS: KUN kurv + reservasjon. IKKE betaling (T11/T12). IKKE ny RPC — gjenbruk app-RPC.
EVIDENSKRAV: E3 (samtidighet bevises).
SELV-VERIFISERING: verify-WEB-T10.js: kurv med 2 produsenter persisteres; to samtidige kjøpere på siste enhet → nøyaktig én reservasjon vinner, andre får utsolgt; reservasjon utløper etter TTL og frigjør mengde. Exit 0 kun hvis race gir én vinner + TTL frigjør.
ARGUS-MÅL: "Mikset kurv via web bruker eksisterende reservasjons-RPC: race gir nøyaktig én vinner, TTL frigjør mengde"
