# Kortreist — Agent-research innhenting (§19 agent-lesbarhet, §20 digital literacy)

Innhentet **2026-06-09**. Disiplin: hver påstand → primærkilde-URL, merket **[V]** (verifisert mot åpnet primærkilde) eller **[H]** (sekundær/rykte/proxy/hypotese — ikke bekreftet mot åpnet primærkilde). Alt 2026-datert er hentet live (modellens cutoff er januar 2026). Ikke oversett, ikke gjettet — manglende svar er logget per seksjon.

Metodemerknad: Apple-referansedoc er JS-rendret SPA; flere sider ga kun tittel ved henting. Der mulig er server-rendret JSON-datalag (`/tutorials/data/...json`) eller WWDC-videotranskripsjon brukt. Det er notert hvor en påstand kun stammer fra søketreff-utdrag.

---

## 1. Siri / Apple App Intents

### (a) Funn

**1.1 — Ruter «ny Siri» (iOS 27 / WWDC 2026) handlinger eksklusivt gjennom App Intents?**
**Forblir [H]. Korrigert: App Intents er Apples primære/anbefalte vei — ikke beskrevet som eksklusiv.**
- [V] WWDC26 Apple Intelligence-guide: *«The App Intents framework is how you can connect your app to Apple Intelligence and features like Siri AI.»* — «how you can», ikke «the only way». https://developer.apple.com/wwdc26/guides/apple-intelligence/
- [V] WWDC24 sesjon 10133 «Bring your app to Siri»: *«SiriKit and App Intents are the two frameworks for integrating your app with Siri. If your App does not overlap with an existing SiriKit Domain, App Intents is the right framework for you.»* https://developer.apple.com/videos/play/wwdc2024/10133/
- [V] WWDC25 sesjon 244: *«App Intents is your app's gateway to integrating with Apple Intelligence going forward.»* https://developer.apple.com/videos/play/wwdc2025/244/
- [V] De to 2026-newsroom-artiklene («Siri AI» / «next generation of Apple Intelligence») nevner ikke App Intents; tredjeparts personlig kontekst omtales via Spotlight-integrasjon. https://www.apple.com/newsroom/2026/06/apple-introduces-siri-ai-a-profoundly-more-capable-and-personal-assistant/
- [H] Rutings-mekanikk («schema valgt → request rutes til en *toolbox* av AppIntents gruppert per schema») kun fra søketreff-utdrag; kanonisk doc-side ga 404. https://developer.apple.com/documentation/AppIntents/Integrating-actions-with-siri-and-apple-intelligence
- **Konsekvens:** For en ny app er App Intents i praksis det eneste fremtidsrettede valget, men ordet «eksklusivt» er ikke belagt i Apples ordlyd. SiriKit eksisterer som eldre, domenebegrenset alternativ [V].

**1.2 — Eksponere entities, actions, App Shortcuts** (API-navn [V] fra sesjon 244 + 10133)
- **Entity (`AppEntity`)** for katalog/«Offer»: krever `DisplayRepresentation`, persistent `id`, og en `EntityQuery` (`static let defaultQuery`) som svarer `entities(for:)`. Egenskaper via `@ComputedProperty`; `typeDisplayRepresentation`. [V]
- **Action (`AppIntent`)**: `static let title` + `func perform() async throws -> some IntentResult`; input via `@Parameter` (med `requestValueDialog`); `static let supportedModes: IntentModes = .foreground`. [V]
- **App Shortcuts (`AppShortcutsProvider`)**: én provider, `static var appShortcuts: [AppShortcut]`; hver `AppShortcut` har `intent/phrases/shortTitle/systemImageName`. Hver frase **må** inneholde `\(.applicationName)`. [V]
- **Assistant schemas**: `@AssistantIntent(schema:)`, `@AssistantEntity(schema:)` gir «gratis» språkforståelse for systemdefinerte domener [V]. **Dokumenterte domener inneholder INGEN handel/checkout** — kun Audio, Calendar, Camera, …, System and In-App Search, Books, Browser, Reader, Spreadsheet, Word Processor m.fl. [V] https://developer.apple.com/documentation/appintents/app-intent-domains
  - **Konsekvens for Kortreist:** «Offer» + «bestill»/«legg i kurv»/«hentetid» har *ingen* ferdig schema → må lages som **custom `AppEntity` + custom `AppIntent` + App Shortcuts**. «Søk vare» kan vurdere domenet «System and In-App Search» [V].
- 2026-nytt i App Intents (fra sesjonsside 345, kapitler/kode — delvis placeholder): `ValueRepresentation`, `EntityCollection`, `SyncableEntity` (stabile ID-er på tvers av enheter), `LongRunningIntent`+`CancellableIntent`, `@UnionValue`. [V/placeholder] https://developer.apple.com/videos/play/wwdc2026/345/

**1.3 — App Store-regler (2026) for apper som eksponerer intents til AI-assistent** (alle [V]) https://developer.apple.com/app-store/review/guidelines/
- **2.5.11**: registrer kun intents appen kan håndtere selv og som brukeren forventer; *«do not insert ads or other marketing between the request and its fulfillment.»*
- **2.5.2**: app kan ikke laste ned/utføre kode som endrer funksjonalitet — nærmeste «forbud mot kodegenerering».
- **5.1.2(i)**: må opplyse om og innhente eksplisitt samtykke før persondata deles med tredjeparts-AI.
- **Inspiserbarhet / egen review-prosedyre for AI-eksponerte intents: ikke funnet** [V på fravær]. Nærmeste er 2.5.11 + 5.1.2(i).
- [H] 2026-tillegg om at AI-assistent/chatbot-funksjonalitet påvirker innholds-/aldersrating — kun fra Apples nyhetsutdrag, ikke åpnet datostemplet retningslinjetekst. https://developer.apple.com/news/

**1.4 — Foundation Models-rammeverket: trengs det? NEI.** [V]
- FM = on-device LLM (3 mrd. parametre) for å bygge *egen* generativ AI i appen; sesjon 286 nevner verken App Intents eller Siri. https://developer.apple.com/videos/play/wwdc2025/286/
- 2026: FM kan nå bruke Claude/Gemini via «Language Model protocol» [V] (kontekst, ikke krav). https://developer.apple.com/wwdc26/guides/apple-intelligence/
- **Kortreist eksponerer kun App Intents → trenger ikke FM.**

**1.5 — Delegert/agent-kjøp + Vipps**
- **Ingen dokumentert mekanisme der Siri fullfører kjøp autonomt** [V på fravær]. «Agentic» hos Apple 2026 = FM-app-agenter (sesjon 242), ikke Siri-betaling.
- `StoreKit.PurchaseIntent` = App Store-promo/win-back (digitale IAP), *ikke* agent-checkout. https://developer.apple.com/documentation/storekit/purchaseintent [V]
- **3.1.3(e)**: fysiske varer/tjenester konsumert utenfor appen MÅ bruke ikke-IAP (Apple Pay / kort / tilsv.) → **Vipps er tillatt** for Kortreists fysiske vare. [V] https://developer.apple.com/app-store/review/guidelines/
- **Anbefaling:** modellér «Bestill» som en `.foreground`-intent som forbereder ordren og åpner appen for Vipps-checkout. Ikke anta at Siri kan bekrefte/betale selv (ikke dokumentert).

### Skjelett — «Bestill»-AppIntent + Offer-entity (API-mønstre [V]; forretningslogikk [H])

```swift
import AppIntents

struct OfferEntity: AppEntity {                                  // [V] AppEntity: DisplayRepresentation + id + EntityQuery
    let id: String
    let name: String
    let producerName: String
    static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "Vare")
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)", subtitle: "\(producerName)")
    }
    static let defaultQuery = OfferEntityQuery()
}

struct OfferEntityQuery: EntityQuery {                           // [V] må svare "entity for denne ID?"
    func entities(for ids: [OfferEntity.ID]) async throws -> [OfferEntity] {
        try await Catalog.shared.offers(ids: ids)               // [H] bytt til RLS-sikret Supabase-kall
    }
    func suggestedEntities() async throws -> [OfferEntity] {
        try await Catalog.shared.featuredOffers()               // [H]
    }
}

struct PlaceOrderIntent: AppIntent {                            // [V] custom intent (intet checkout-schema finnes)
    static let title: LocalizedStringResource = "Bestill vare"
    static let supportedModes: IntentModes = .foreground        // [V] Siri åpner appen for Vipps-checkout

    @Parameter(title: "Vare", requestValueDialog: "Hvilken vare vil du bestille?")
    var offer: OfferEntity
    @Parameter(title: "Antall", default: 1)
    var quantity: Int

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let draft = try await Cart.shared.beginOrder(offerID: offer.id, quantity: quantity)  // [H]
        AppNavigator.shared.openCheckout(draftID: draft.id)     // [H] åpner Vipps-checkout i app
        return .result(dialog: "Klar til betaling for \(quantity)× \(offer.name).")
    }
}

struct KortreistShortcuts: AppShortcutsProvider {              // [V] én provider; frase MÅ ha \(.applicationName)
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: PlaceOrderIntent(),
            phrases: ["Bestill i \(.applicationName)", "Bestill \(\.$offer) i \(.applicationName)"],
            shortTitle: "Bestill", systemImageName: "bag.badge.plus")
    }
}
```

### (b) Kunne ikke verifiseres
1. Eksklusivitets-påstanden kunne ikke heves til [V] — ingen primærkilde sier «eksklusivt/only/required».
2. Kanonisk side «Integrating actions with Siri and Apple Intelligence» ga 404 (HTML + JSON, begge case-varianter) → rutings-«toolbox»-mekanikken forblir [H].
3. Apple-referansedoc-HTML (App Intents-landing, `AppShortcutsProvider`, HIG «In-app purchase») ga kun tittel; HIG-checkout-ordlyd ikke verifisert.
4. WWDC26 sesjon 343/345 er placeholders (kapitler/kode, ingen full transkripsjon per 2026-06-09) → 2026-API-navn fra kodeutdrag, ikke transkripsjon.
5. Schema-domeneliste oppgir ikke min-OS per domene → hvilke domener som er nye i iOS 27 er ikke verifisert.
6. 2026 App Review «AI-rating»-tillegg kun [H] (nyhetsutdrag).
7. «Agentic checkout»/Siri betaler: ingen primærkilde funnet → konkludert «ikke publisert/ikke støttet», ikke gjettet.
8. SiriKit betalings-intents (`INSendPaymentIntent` m.fl.) kun [H] (søketreff); uansett P2P/regning, ikke vare-checkout.
9. «Søk vare»-schema-detaljer (In-App Search) delvis [H] — siden lot seg ikke åpne i full tekst.

---

## 2. Bixby / Samsung (Galaxy S26)

### (a) Funn

**2.1 — «Bixby Intent Framework» / registrering for agentic task chaining**
- **«Bixby Intent Framework» finnes ikke som term i utviklerdokumentasjonen.** Offisielt tredjeparts-rammeverk er fortsatt **Capsules** (Bixby Developer Studio/Center). [V] https://bixbydevelopers.com/
- `intent` er en **type inne i** Capsule-rammeverket: *«the structured representation of a user's request»*. [V] https://bixbydevelopers.com/dev/docs/reference/type/intent
- «Intent Framework / agentic task chaining / 200+ apper» er presse-/markedsføringsspråk, ikke Samsung dev-terminologi. [H] (PhoneArena m.fl.)
- Samsung Newsroom-intervju (Jisun Park, 08.04.2026) bekrefter *intern* LLM-agent-arkitektur (*«transformed individual functions into callable agents … allows the LLM to invoke them»*), men sier intet om tredjeparts-API/registrering. [V] https://news.samsung.com/uk/interview-bixby-will-be-your-go-to-starting-point-for-every-samsung-device-meet-jisun-park-head-of-language-ai
- Dokumentert registrering (Capsule): Bixby Developer Studio → Developer Console → Release Manager → «Submit for Review» → manuell godkjenning → valgfri Marketplace-publisering. [V] https://bixbydevelopers.com/dev/docs/dev-guide/developers/deploying.can-submission

**2.2 — Multi-agent på S26 (Bixby + Gemini + «Hey Plex»): hvilken flate?**
- S26 kjører tre assistenter parallelt; bruker velger. [V] (PhoneArena) https://www.phonearena.com/news/bixby-is-finally-growing-up-with-its-new-role-on-the-samsung-galaxy-s26-series_id178521
- For ny tredjeparts-app peker det dokumenterte løypet mot **Google Gemini / Android AppFunctions (+ MCP)**, ikke Bixby:
  - Android Developers Blog (12.05.2026): apper leverer «tools … data, and actions directly to the OS and agents» via AppFunctions; nevner eksplisitt «grocery order or request a ride» med utvalgte partnere. **Status: Early Access / privat preview — ikke GA.** [V] https://android-developers.googleblog.com/2026/05/the-android-show-developers-cut-2026.html
  - AndroidX `androidx.appfunctions`: `@AppFunction`, `@AppFunctionSchemaDefinition`, `AppFunctionService`; versjon **`1.0.0-alpha09`**. [V] https://developer.android.com/jetpack/androidx/releases/appfunctions
- Gemini erstattet Bixby som standard-assistent allerede på Galaxy S25 (jan. 2025). [H/V] https://en.wikipedia.org/wiki/Bixby_(voice_assistant)
- «Hey Plex» (Perplexity): ingen dokumentert tredjeparts-SDK funnet; wake-word-detaljer kun [H].

**2.3 — Commerce task chaining: dokumentert?** Ja — sterkeste Bixby-funn.
- Bixby **Transactional Workflows** [V]: `BeginTransaction`/`UpdateTransaction`/`CancelTransaction` → `Commit` (kvittering) → `RefreshActivity`/`CancelActivity`; konsepter tagges `features { transaction }`. **Betaling håndteres ikke i Bixby** — bruker «punches out» til app/web. https://bixbydevelopers.com/dev/docs/dev-guide/developers/modeling.actions.transactional-workflows
- Eksempel-capsule «Basic Cart Transactional»: `FindShirt` → `CreateItem` → `UpdateOrder` → `CommitOrder` (m/ `confirm`) → `CheckStatus`. [V] https://bixbydevelopers.com/dev/docs/sample-capsules/walkthroughs/basic-transactional

**2.4 — Norsk relevans (avgjørende)**
- **Bixby stemmeassistent støtter IKKE norsk.** 12 språk (en-US/UK/CA/IN, fr, ko, zh-CN/HK, de, es, it, pt-BR, ja, yue-HK) — ingen nordiske. [V] https://en.wikipedia.org/wiki/Bixby_(voice_assistant)
- Fallgruve unngått: «norsk støttes» gjelder kun **Bixby Vision** (kamera-oversettelse), ikke stemmeassistenten. [V] https://www.samsung.com/us/support/answer/ANS10001400/
- Capsule-deploy: dokumenterte reserverte locales mangler **nb-NO/no-NO**. [V] https://bixbydevelopers.com/dev/docs/dev-guide/developers/deploying.prep-marketplace
- Marketplace åpnet historisk kun i USA + Korea; ingen nyere primærkilde bekrefter Norden. [H] (2019-kilde)
- Gemini er derimot norsk-tilgjengelig som assistent i Norge.

### Skjelett — Bixby Capsule (.bxb), transaksjon (mønster [V] fra kildene over)

```bxb
structure (Order) {
  features { transaction }
  property (items)       { type (Item)  max (Many) }
  property (orderNumber) { type (viv.core.Text) min (Optional) }
}
structure (Receipt) { features { activity } }            // post-commit status/cancel

action (CreateOrder) { type (BeginTransaction)
  collect { input (items) { type (Item) min (Required) max (Many) } }
  output (Order) }
action (UpdateOrder) { type (UpdateTransaction)
  collect { input (order) { type (Order) } input (items) { type (Item) max (Many) } }
  output (Order) }
action (CommitOrder) { type (Commit)
  collect { input (order) { type (Order) } }
  confirm (Confirmation) { }                              // brukerbekreftelse; betaling = punch-out
  output (Receipt) }
```

**Konklusjon:** Bixby forblir **nederst på teknisk prioritet** for et norsk produkt — (1) stemmeassistenten støtter ikke norsk [V], (2) Marketplace/locales dekker ikke Norge [V], (3) Samsung nedprioriterer Bixby selv (Gemini = default fra S25) [H/V]. Det ene sterke argumentet (dokumentert transaksjons-capsule [V]) oppveies ikke, siden flyten ikke når norskspråklige brukere. Når en agentic-flate prioriteres: sikt mot **Gemini/AppFunctions (+MCP)** — men det er ennå **alpha** (`1.0.0-alpha09`) [V].

### (b) Kunne ikke verifiseres
1. «Bixby Intent Framework»/«200+ apper»/«One UI 8.5 task chaining» som offisiell dev-term — ikke bekreftet i dev-docs; kun sekundærpresse [H].
2. Gemini Spark + MCP tredjeparts-commerce: blog.google ikke åpnet direkte (tidsbudsjett); MCP-partnerliste [H].
3. AppFunctions min-SDK/commerce-skjema: alpha bekreftet, men min-Android-versjon ikke på åpnede sider; «Android 16+» kun [H].
4. Bixby Marketplace nåværende landliste (2026): eneste konkrete liste fra 2019 (US+Korea); ingen nyere primærkilde funnet for Norden.
5. «Hey Plex»/Perplexity i Norge (språk/geo): ikke undersøkt mot Perplexity primærkilde.
6. Om Bixby Capsule-registrering er åpen vs. under avvikling i 2026: dev-portal aktiv, men ingen 2026-primærkilde bekrefter status [H].

---

## 3. OpenClaw / åpne personlige agenter (MCP-fokus)

### (a) Funn

**3.1 — Integrasjonsflate; hva er «OpenClaw»?**
- MCP-spec deler server-kapabiliteter: **tools** (modell-styrt; handlinger; JSON Schema; kan kreve samtykke), **resources** (app-styrt; read-only data; URI/MIME), **prompts** (brukerutløst). Operasjoner: `tools/list|call`, `resources/list|templates/list|read|subscribe`. [V] https://modelcontextprotocol.io/docs/learn/server-concepts
  - Mapping for Kortreist: **resources** = produktsøk/katalog/ordrehistorikk; **tools** = kurv/checkout. [V]
- Tre konsumsjonsmåter: MCP (standardisert, anbefalt) · direkte API-kall (proprietært) · browser-styring (skjørt). MCP er den eneste standardiserte, modell-lesbare kontrakten. [V]
- **«OpenClaw» ER en ekte åpen personlig AI-agent** (ikke Captain-Claw-spillet): *«OpenClaw is a personal AI assistant you run on your own devices.»* MIT-lisens, multi-kanal. [V] https://github.com/openclaw/openclaw
  - Er **MCP-klient** (config under `mcp.servers`; `openclaw mcp add/serve …`; transporter stdio/SSE/streamable-http) og kan **kjøre som MCP-server**. [V] https://docs.openclaw.ai/cli/mcp
  - **Konsekvens:** en MCP-server fra markedsplassen er direkte handlbar fra OpenClaw og alle MCP-hoster (Claude Desktop/Code) ved at brukeren legger til server-URL — ingen browser-automasjon.
  - [H] OpenClaw-eierskap/grunnlegger/«Foundation» kun fra søk/Wikipedia, ikke åpnet primærkilde (ikke kritisk).

**3.2 — MCP commerce: auth, scoping, rate-limit** (auth-spec rev. `2025-11-25`, [V]) https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- AS **MUST implementere OAuth 2.1**; MCP-server = OAuth 2.1 resource server. **PKCE (`S256`) påkrevd**. **RFC 9728** Protected Resource Metadata (MUST) + **RFC 8414**/OIDC discovery. **RFC 8707 Resource Indicators**: klient MUST sende `resource` (audience); server MUST validere audience. **Token-passthrough «explicitly forbidden»**; kortlevde tokens + refresh-rotasjon. [V]
- **Scoping** (security-best-practices, «Scope Minimization»): minimalt scope-sett (f.eks. `mcp:tools-basic`), step-up authorization, `scope` i `WWW-Authenticate` ved 401/403, unngå wildcard (`*`/`all`/`full-access`). [V] https://modelcontextprotocol.io/specification/2025-11-25/basic/security_best_practices
- **Rate-limiting**: spec gir **ingen** normative tall, men forutsetter server-side håndhevelse bundet til validert token-audience (begrunnelsen i token-passthrough-seksjonen). Konkrete RPS/burst = implementasjonsvalg. [V]

**3.3 — Sikkerhet (lokal agent, brede tillatelser)** ([V] mot auth-spec + security-best-practices)
- Valider hvert token (audience) før prosessering; avvis fremmede tokens (401). Autoriser server-side per request — ikke stol på claimede scopes alene.
- **Sessions er IKKE auth** (*«MUST NOT use sessions for authentication»*); ikke-deterministiske session-ID-er (CSPRNG), bind `<user_id>:<session_id>`.
- Navngitte angrepsmønstre i offisiell spec: **confused deputy** (per-klient consent før tredjeparts-flyt; eksakt `redirect_uri`-match; signert single-use `state`; `__Host-`-cookies; `frame-ancestors DENY`), **token passthrough**, **session hijacking**, **SSRF** (krev HTTPS, blokkér private IP-ranges, egress-proxy), **lokal server-kompromiss** (vis full startup-kommando + samtykke; sandbox).
- **Tool poisoning / prompt injection via tool-resultater er IKKE navngitte seksjoner i offisiell spec (2025-11-25)** [V på fravær]; veldokumentert i sekundær (OWASP MCP Cheat Sheet, Simon Willison; «~5,5 % av 1 899 servere»-tall) [H]. Praktisk: behandl alt tool-output som upålitelig data, ikke instruksjoner; immutable input-schema; versjonér/signér tool-definisjoner.

**3.4 — Strategisk: MCP-server først, eller vente på ACP/UCP?**
- **«OpenAI pensjonerte Instant Checkout mars 2026»: i hovedsak korrekt.** In-chat-checkout brøt ~6.–7. mars 2026 og ble trukket («moving to Apps»); *«The Agentic Commerce Protocol survives in narrower form, but the in-chat checkout layer is gone.»* [V] https://www.digitalcommerce360.com/2026/03/06/openai-shifts-checkout-plans-agentic-commerce-strategy/ · https://www.thedrum.com/opinion/kiri-masters-openai-is-killing-instant-checkout-but-don-t-dance-on-the-grave-of-agentic-shopping-just-yet
- **ACP (OpenAI + Stripe)**: aktiv, beta, Apache 2.0; **siste spec `2026-04-17`** (Product Feed, Agentic Checkout, Delegated Payment); release-noter nevner *«Cart, feed, orders, authentication, and MCP»*; checkout «via traditional API or MCP». **ACP er ikke et alternativ til MCP — ACP bruker MCP.** [V] https://github.com/agentic-commerce-protocol/agentic-commerce-protocol · https://www.agenticcommerce.dev · https://developers.openai.com/commerce/guides/key-concepts
- **UCP**: ingen autoritativ primærkilde funnet → [H]/ikke bekreftet.
- **Anbefaling: bygg MCP-server som FØRSTE tverr-plattform-flate. Ikke vent.** Begrunnelse: (1) ACP bygger på MCP — MCP-arbeidet er fundament, ikke bortkastet [V]; (2) MCP er handlbar i dag av OpenClaw + alle Claude-hoster uten plattformeiers godkjenning [V] — Instant-Checkout-historien viser risikoen ved å satse på én lukket plattforms checkout-lag [V]; (3) MCP-spec er moden/normativ på sikkerhet (OAuth 2.1, audience-binding) [V]. Sekvens: (a) MCP-server (resources + tools, OAuth 2.1, stramme scopes) → (b) legg ACP-konformitet oppå samme backend når ChatGPT-økosystemet ønskes.
- Kortreist-kobling (produktbeslutning, ikke protokollfakta): `selger_av_rekord` per ordrelinje + MVA-splitt (vare 15 % / tjeneste 25 %) må eksponeres korrekt i checkout-tool-respons; Vipps passer ACPs «delegated payment token»-modell senere.

### Skjelett — MCP commerce-server (Python `mcp`/FastMCP; API-mønstre [V], commerce-logikk [H])

```python
from mcp.server.fastmcp import FastMCP          # [V]
mcp = FastMCP("kortreist-commerce")             # [V]

@mcp.resource("katalog://sok/{query}")          # [V] resource = read-only, URI-template
def produktsok(query: str) -> str:
    """Søk i produktkatalogen."""
    treff = _sok_i_katalog(query)               # [H] bytt til RLS-sikret Supabase-spørring
    if not treff:
        return f"Ingen produkter for «{query}»."
    return "\n---\n".join(f"{p['navn']} — {p['pris_nok']} kr (id={p['id']})" for p in treff)  # [H]

@mcp.tool()                                     # [V] tool = handling; type-annotasjon → input-schema
def opprett_checkout(produkt_id: str, antall: int) -> str:
    """Opprett checkout-økt. antall >= 1."""
    if antall < 1:
        return "Antall må være minst 1."
    okt = _opprett_checkout_okt(produkt_id, antall)   # [H] ordrelinje m/ selger_av_rekord, MVA, Vipps-lenke
    return f"Checkout opprettet (okt_id={okt['id']}). Betal: {okt['betal_url']}"  # [H]

if __name__ == "__main__":
    mcp.run(transport="streamable-http")        # [V] anbefalt produksjonstransport
```
Herding (alt [V] fra spec): OAuth 2.1 resource server foran; RFC 9728-metadata på `/.well-known/oauth-protected-resource`; audience-validering; minimale scopes (`katalog:read`, `checkout:write`); aldri token-passthrough mot Vipps/Supabase; rate-limit bundet til validert audience. TS-variant: `@modelcontextprotocol/sdk`, `McpServer` + `registerTool` (input via `zod`), logg med `console.error` (aldri `console.log` på STDIO) [V]; TS-resource-signatur ikke verifisert verbatim [H].

### (b) Kunne ikke verifiseres
1. CNBC (24.03.2026) Instant-Checkout-artikkel: HTTP 403 — ikke åpnet; dato/innhold trianguleres mot Digital Commerce 360/The Drum/Forrester [V].
2. `openai.com/index/buy-it-in-chatgpt/`: HTTP 403 — opprinnelig Instant-Checkout-lanseringsdato [H].
3. UCP: ingen autoritativ primærkilde funnet → [H]/ikke funnet.
4. OpenClaw-eierskap/«Foundation»/grunnlegger: kun søk/Wikipedia [H] (produktets natur som MCP-klient+server ER [V]).
5. Captain-Claw-spillet: ikke separat verifisert (irrelevant; gjeldende repo er entydig AI-agenten).
6. Tool-poisoning-statistikk + prompt-injection-via-tool-results som navngitt mønster: sekundær [H]; fraværet i offisiell spec [V].
7. ACP Delegated-Payment token-schema + Stripe ACP-docs: ikke åpnet enkeltvis; konseptet verifisert via repo-README + OpenAI key-concepts [V], detaljert schema [H].
8. TS SDK `registerResource`/`ResourceTemplate` verbatim-eksempel: ikke åpnet → TS-resource-skjelett [H] (Python-resource [V]).

---

## 4. Digital literacy — norske småprodusenter/bønder (§20)

### (a) Funn

**Hovedfunn:** Bonde-spesifikke *literacy*-tall finnes ikke i offentlig statistikk. Beste proxy (alder) peker mot eldre populasjon, men ferske SSB-tall viser nær-universell smarttelefon-/internettbruk også hos de eldste. Terskelen ligger i *transaksjonell* atferd (netthandel) og friksjon (app-installasjon, skjema), ikke i enhetstilgang.

**4.1 — Teknologibruk**
- Internett brukt på smarttelefon (SSB tab. 12349, 2025) [V]: 45–54: **99 %**; 55–64: **98 %**; 65–74: **96 %**; 75–79: **95 %**; 16–79 samlet: **99 %**. https://www.ssb.no/statbank/table/12349 — *mest avgjørende ferske tall*.
- Smarttelefon privat (SSB tab. 12344, serie stopper 2020) [V]: 55–64: 96 %; 65–74: 75 %; 75–79: 54 %. https://www.ssb.no/statbank/table/12344/
- **Netthandel av matvarer** (SSB tab. 07001, 16–79) [V]: 13 % (2020) → 16 % (2023) → **14 % (2024)**. https://www.ssb.no/statbank/table/07001/ — *det reelle atferdsgapet (~1 av 7)*.
- Sosiale medier (SSB, 16–79, 2025): **88 %**. [V] https://www.ssb.no/teknologi-og-innovasjon/faktaside/internett-og-mobil
- **E-faktura/EHF blant bønder (andel): IKKE FUNNET.** Verifisert at tilskuddssøknad kan leveres digitalt via Altinn/ID-porten, men papir er fortsatt tillatt (§8) [V]. https://www.landbruksdirektoratet.no/nb/jordbruk/ordninger-for-jordbruk/produksjonstilskudd-og-avlosertilskudd-i-jordbruket/produksjonstilskudd-og-avlosertilskudd-kommentarer-til-regelverk/-8.soknad-og-utbetaling — andel digital innlevering: [H]/ikke funnet.

**4.2 — Alder som proxy** ([V] tall, [H] proxy-slutning)
- Snittalder bonde: **51,4 år** (2026; NRK attribuerer Landbruksdirektoratet) [V sitat / H attribusjon]. https://www.nrk.no/innlandet/bondene-er-vesentlig-eldre-enn-andre-arbeidstakere-1.17754879 — historisk 48 (1999) → ~50 (2010) [V, SSB]. Oppdragsgivers «snitt 52» er konsistent.
- Aldersfordeling (SSB tab. 05974, 2025) [V]: 50+ = **59,7 %**, 60+ = **32,7 %** (mot 17,6 % i 1999); antall personlige brukere mer enn halvert siden 1999 (→ 34 628). https://www.ssb.no/statbank/table/05974
- **[H] proxy-merknad:** «eldre = lavere digital kompetanse» er antakelse, ikke målt literacy — og svekkes kraftig av 4.1 (95–96 % internett-på-smarttelefon hos de eldste i 2025).

**4.3 — REKO-ringene** (Facebook-direktesalg)
- Norsk Bonde- og Småbrukarlag: ~**120 ringer**, ~**500 produsenter**, ~**500 000 kunder** (per okt. 2020). [V, 2020-tall] https://www.smabrukarlaget.no/politikk/mat-og-produksjon/reko-ringen/
- ~140 aktive ringer (feb. 2022) [H, Wikipedia]. https://no.wikipedia.org/wiki/REKO-ring
- Mekanikk: Facebook-post + kommentar + henting → minimal app-/skjemafriksjon. Direkte atferdsbevis for at målgruppen allerede selger digitalt via lavterskel sosialt grensesnitt.

**4.4 — Kontekst (befolkning, ikke bonde-tall)** [V]: internett-på-smarttelefon 16–79 = 99 % (2025); 36 627 jordbruksbedrifter (2025, Landbruksdirektoratet). https://www.landbruksdirektoratet.no/nb/norsk-landbruk-tall-og-fakta

**Konklusjon — hva onboarding faktisk må senke**
1. **Ikke enhetsterskelen** — smarttelefon-internett nær universelt selv hos 65–79 (95–96 %, 2025) [V]. Onboarding kan forutsette smarttelefonbruk.
2. **Senk transaksjons-/netthandelsterskelen** — kun ~14 % har kjøpt mat på nett [V]. Gapet er kontooppretting/kort/leveringsskjema, ikke enhetsbruk → minimer skjema, opinionated defaults, Vipps som kjent ett-trykks-element.
3. **Unngå app-installasjon som inngangsbarriere** — REKO viser at ~500 produsenter selger via Facebook uten app [V/H]. Samtalebasert onboarding bør kunne starte uten app og minst speile REKOs lave friksjon.
4. **Skjema-reduksjon > tale/SMS** — enhetsbruk er høy, så ren tale/SMS er trolig ikke nødvendig for *tilgang*; gevinsten ved samtale-UI er å erstatte strukturert skjemautfylling (produkt, parti, MVA-valg, levering) med dialog.
5. **Alder = svak proxy [H]** — 59,7 % er 50+ → konservativ UX (≥24px touch-mål, progressiv avsløring, ingen antatt netthandelsrutine), ikke et offline-problem.

### (b) Kunne ikke verifiseres
1. E-faktura/EHF-andel blant bønder: ingen verifisert andel funnet (SSB/Landbruksdirektoratet/Altinn).
2. Bonde-spesifikk digital-kompetanse-måling: ingen yrkessegmentert tabell; brukte alder [H] + befolkningstall [V] i stedet.
3. Snittalder 51,4 på Landbruksdirektoratets egen tallside: ikke funnet der (verifisert via NRK som attribuerer dem).
4. REKO 2024/2025-totaltall: nyeste [V] er 2020; ~140 ringer (2022) kun [H]; localfood.no ga ingen aggregert sum.
5. «Smarttelefon-eierskap 2025, ett tall hele befolkningen»: ikke funnet (12344-serien stopper 2020); erstattet av internett-på-smarttelefon 2025 [V].

---

## Foreslåtte rapport-oppdateringer (§19/§20)

**§19 (agent-lesbarhet):**
- **Siri «ruter eksklusivt via App Intents»: IKKE hev til [V].** Korriger til: *App Intents er Apples primære/anbefalte vei [V]; SiriKit er eldre, domenebegrenset alternativ [V]; «eksklusivt» er ikke belagt i Apples ordlyd [H].*
- **Hev til [V]:** Foundation Models trengs IKKE — Kortreist eksponerer kun App Intents.
- **Hev til [V]:** Vipps er tillatt for fysisk vare (App Store-regel 3.1.3(e)); Siri/Apple agentic checkout på brukers vegne er ikke dokumentert støttet — «Bestill»-intent forbereder ordre og åpner appen for Vipps-checkout.
- **Ny [V]:** «Offer»/«bestill»/«kurv» har intet ferdig Apple assistant-schema → custom `AppEntity`+`AppIntent`+App Shortcuts (søk kan bruke «In-App Search»-domenet).
- **Bixby «nederst på teknisk sti»: hev til [V] / bekreftet** — stemmeassistent støtter ikke norsk og Marketplace/locales dekker ikke Norge; Samsung nedprioriterer Bixby (Gemini default fra S25). Legg til: relevant Samsung-vei er **Gemini/Android AppFunctions (+MCP)**, men ennå alpha (`1.0.0-alpha09`) — ikke produksjonsklart.
- **Ny [V]:** MCP er den anbefalte agent-handlbare flaten; bør være Kortreists **første tverr-plattform-flate** (resources = katalog/søk/ordrehistorikk, tools = kurv/checkout, OAuth 2.1, stramme scopes). OpenClaw er verifisert som ekte MCP-klient/-server (ikke spillet).
- **Hev til [V] (med presisering):** OpenAI trakk Instant Checkout (in-chat) ~6. mars 2026; **ACP lever videre (beta, spec 2026-04-17) og bruker MCP** → MCP-arbeid er fundament for evt. senere ACP-konformitet. UCP forblir [H]/ubekreftet.

**§20 (digital literacy):**
- **Oppdater snittalder:** «52» → **51,4 (2024/2026)** [V sitat / H attribusjon]; aldersfordeling 50+ = 59,7 %, 60+ = 32,7 % (SSB 05974, 2025) [V].
- **Korriger proxy-bruken:** alder er **svak proxy [H]**, ikke literacy-tall. Hev til [V]: internett-på-smarttelefon er nær universell også 65–79 (95–96 %, 2025).
- **Nytt nøkkeltall [V]:** reell terskel er netthandel (~14 % har kjøpt mat på nett, 2024), ikke enhetstilgang → onboarding må senke **transaksjons-/skjemafriksjon**, ikke enhetsterskel; unngå app-installasjon som inngangsbarriere (REKO-bevis [V/H]).
- **Logg som åpent:** EHF/e-faktura-andel og bonde-spesifikk literacy-måling finnes ikke i offentlig statistikk — forblir [H]/ikke funnet.
