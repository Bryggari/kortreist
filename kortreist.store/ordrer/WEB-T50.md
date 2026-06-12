# WEB-T50 — apps/json: MCP-adapter (tier T3) over handlingslaget
INPUT: spec/06 (§M3 T3, §M11 MCP); kanon §19; MCP = JSON-RPC 2.0 [V]; handlingslag T49.
OUTPUT: MCP-server som eksponerer **samme core-handlinger som T49** (resolve/quote/checkout-sesjon) som MCP-tools over JSON-RPC — tynt adapter, ingen ny logikk. Tool-skjema med **påkrevde bekreftelsesfelt** (uvanlig mengde, betalingsplikt) og **scope/auth** (token/OAuth, N1/N2/N3). Paritet med REST-laget (samme RPC i bunn). `agent.json` (T47) oppdateres fra `status:"planlagt"` → aktiv URL når denne er grønn.
OPPRETT/ENDRE: apps/json/mcp/**, packages/core (gjenbruk T49-handlinger), apps/json `.well-known/agent.json` (aktivér MCP-peker), scripts/verify-WEB-T50.js.
SCOPE-LÅS: KUN MCP-eksponering av eksisterende handlinger. IKKE ny forretningslogikk. Annonsér først når aktiv (ingen 404-peker).
EVIDENSKRAV: E3.
SELV-VERIFISERING: verify-WEB-T50.js: MCP-klient lister tools + kjører resolve→quote→checkout; bekreftelsesfelt påkrevd; scope (N1/N2/N3) håndhevet; samme atomiske RPC i bunn som REST (paritet bevist); agent.json peker kun til aktiv MCP. Exit 0 kun hvis alle.
ARGUS-MÅL: "MCP-adapter eksponerer T49-handlingene som JSON-RPC-tools med påkrevde bekreftelsesfelt og scope, i paritet med REST-laget"
