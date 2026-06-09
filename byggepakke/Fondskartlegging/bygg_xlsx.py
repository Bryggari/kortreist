# -*- coding: utf-8 -*-
"""Bygger Fondskartlegging_scorecard.xlsx fra verifiserte data (2026-06-07).
Ark: Ordninger, Kommuner, Rangering (justerbare vekter), Kildelogg.
Alle tall-celler er kildefestet i Kildelogg / kilde_url-kolonnen.
"""
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

DATO = "2026-06-07"

# ---------- stil ----------
HEAD_FILL = PatternFill("solid", fgColor="1F4E5F")
SUB_FILL  = PatternFill("solid", fgColor="DCE6EA")
JA_FILL   = PatternFill("solid", fgColor="C6E0B4")
BET_FILL  = PatternFill("solid", fgColor="FFE699")
NEI_FILL  = PatternFill("solid", fgColor="F4CCCC")
WEIGHT_FILL = PatternFill("solid", fgColor="FCE4D6")
HEAD_FONT = Font(bold=True, color="FFFFFF", size=10)
BOLD = Font(bold=True, size=10)
NORM = Font(size=10)
WRAP = Alignment(wrap_text=True, vertical="top")
TOP  = Alignment(vertical="top")
CTR  = Alignment(horizontal="center", vertical="center", wrap_text=True)
thin = Side(style="thin", color="BFBFBF")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)

wb = openpyxl.Workbook()

def style_header(ws, row, ncols):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.fill = HEAD_FILL; cell.font = HEAD_FONT
        cell.alignment = CTR; cell.border = BORDER

def kval_fill(v):
    v = (v or "").upper()
    if v.startswith("JA"): return JA_FILL
    if v.startswith("BET"): return BET_FILL
    if v.startswith("NEI"): return NEI_FILL
    return None

# ============================================================
# ARK 1 — ORDNINGER
# ============================================================
ws = wb.active
ws.title = "Ordninger"
ORD_COLS = ["ordning","forvalter","nivaa","pott_eller_tildeling","geografi","fase",
            "sektor_fit","soekerkrav","egenandel","krever_kommunal_medfin","frist",
            "kvalifisert","kvalifiseringsgrunn","kilde_url","verifisert_dato","epistemisk"]

# Hver rad = verdiene i ORD_COLS-rekkefølge. verifisert_dato settes til DATO automatisk.
O = []
def ordn(navn,forv,niv,pott,geo,fase,sekt,krav,egen,kommedfin,frist,kval,grunn,url,ep):
    O.append([navn,forv,niv,pott,geo,fase,sekt,krav,egen,kommedfin,frist,kval,grunn,url,DATO,ep])

# --- Innovasjon Norge ---
ordn("Oppstartstilskudd 1 (tidl. markedsavklaringstilskudd)","Innovasjon Norge","nasjonal",
 "Maks 150 000 kr (live tjenestekort). MOTSTRID: lanseringsartikkel 2023/søkeindeks oppgir inntil 200 000 kr — begge notert",
 "Landsdekkende","idé/oppstart (markedsavklaring)","mat, digital",
 "Innovativ oppstartsbedrift m/teknologiutvikling og markedspotensial; ansvarlig forretningsdrift; GBER. Org.form/alder ikke spesifisert",
 "ukjent — ikke gjettet","nei","Løpende (3–4 ukers behandling)","BETINGET",
 "Sektor/fase passer (markedsavklaring av digital plattform). Betinget: IN krever registrert foretak som tilskuddsmottaker — org.nr ikke tildelt ennå",
 "https://www.innovasjonnorge.no/tjeneste/oppstartstilskudd-1","[V] (beløp i motstrid)")

ordn("Oppstartstilskudd 2","Innovasjon Norge","nasjonal","Inntil 1 000 000 kr (typisk tildeling ukjent — ikke gjettet)",
 "Landsdekkende","oppstart (videreutvikling)","mat, digital",
 "Oppstartsbedrift; ansvarlig forretningsdrift; GBER. Forutsetter normalt gjennomført fase 1","ukjent — ikke gjettet","nei","Løpende","BETINGET",
 "Fase/sektor passer. Forutsetter gjennomført Oppstartstilskudd 1 + registrert foretak (org.nr ikke tildelt)",
 "https://www.innovasjonnorge.no/tjeneste/oppstartstilskudd-2","[V]")

ordn("Oppstartsfinansiering fase 3 (pilotering/vekst)","Innovasjon Norge","nasjonal","Tilskudd inntil 2 000 000 kr; krever 2/3 privat kapital",
 "Landsdekkende","vekst/kommersialisering","mat, digital",
 "Oppstartsbedrift m/høyt vekstpotensial og betydelig kapitalbehov","2/3 (≈67 %) privat kapital","nei","Løpende","NEI",
 "Krever 2/3 privat medfinansiering — uforenlig med lav egenkapital nå. Vekstfase, ikke oppstart. Relevant først etter dokumentert vekst",
 "https://www.innovasjonnorge.no/nyhetsartikkel/ny-oppstartsfinansiering","[V]")

ordn("Mentor for gründere (mentortjenesten)","Innovasjon Norge","nasjonal","30 timer subsidiert mentorrådgivning (kroneverdi/egenbetaling ukjent — ikke gjettet)",
 "Landsdekkende","oppstart","mat, digital, inkludering",
 "Innovativ oppstartsbedrift; daglig leder er mottaker; GBER; opplysningsplikt om annen støtte","ukjent — ikke gjettet","nei","Løpende","BETINGET",
 "Lavterskel, passer lav EK. Betinget: mottaker må normalt være registrert innovativ oppstartsbedrift",
 "https://www.innovasjonnorge.no/tjeneste/mentor-for-grundere","[V]")

ordn("Regionale distriktsmidler","Innovasjon Norge (oppdrag fra fylkeskommunene)","regional","Varierer (kronebeløp/% ukjent — ikke gjettet; regionale prioriteringer)",
 "Distriktspolitisk virkeområde (Nord-Norge i hovedsak innenfor)","etablering/vekst","mat, digital, inkludering",
 "Bedrift lokalisert i distriktene; modifiserte kvalifiseringskrav for distrikt","ukjent — ikke gjettet","ukjent — ikke gjettet","Løpende","BETINGET",
 "Geografisk fit (Nord-Norge) + distriktsformål passer sterkt. Betinget av fullført registrering, at kommune er i virkeområdet, og årets prioriteringer. Avklar med IN Nordland/Arktis",
 "https://www.innovasjonnorge.no/tjeneste/regionale-distriktsmidler","[V] (struktur; tall ikke publisert)")

ordn("Distriktsrettet investeringsstøtte (forskriftshjemlet)","Innovasjon Norge (RUP-midler via fylkeskommunene)","regional",
 "Maks støtteintensitet: små bedrifter (<50 ans.) inntil 40 %, mellomstore (50–250) inntil 30 %, store inntil 20 % av godkjente investeringskostnader",
 "Alle kommuner i Nordland, Troms og Finnmark (FOR-2021-12-14-3661 §3)","investering/etablering","mat, digital",
 "Registrert foretak (org.nr) med reelt investeringsprosjekt i virkeområdet","Resten av investeringen (60–80 %)","nei","Løpende","BETINGET",
 "Forskrift gir hele Nord-Norge virkeområde. Betinget: krever tildelt org.nr + reelt investeringsprosjekt (ikke driftstilskudd til plattform)",
 "https://lovdata.no/dokument/SF/forskrift/2021-12-14-3661/KAPITTEL_2","[V] forskrift/satser")

ordn("Grønt investeringstilskudd i distriktene","Innovasjon Norge","regional",
 "Maks 40 % av kostnad; øvre grense 3,5 mill. kr (gjelder IKKE Troms/Finnmark). 2023-tall — verifiser 2026",
 "Distriktspolitisk virkeområde; særregel Troms/Finnmark","investering (fysisk)","matsvinn/sirkulær",
 "Industribedrift m/større fysisk investeringsprosjekt med positiv miljøeffekt","Minst 60 %","nei","Løpende","NEI",
 "Krever fysisk industriinvestering (bygg/anlegg/maskiner). En digital plattform har ikke denne investeringstypen. Kun relevant ved fysisk foredlingsanlegg",
 "https://www.innovasjonnorge.no/tjeneste/gront-investeringstilskudd-i-distriktene","[E] (2023-tall)")

ordn("Tilskudd til næringsmiddelbedrifter i Troms og Finnmark","Innovasjon Norge","regional","Avhenger av prosjekt (ukjent — ikke gjettet)",
 "Kun Troms og Finnmark (IKKE Nordland)","etablering/utvikling","mat, landbruk",
 "Næringsmiddelbedrift som mottar råvarer fra primærproduksjon (landbruk/reindrift)","ukjent — ikke gjettet","nei","Løpende","BETINGET",
 "Geografisk kun Troms/Finnmark. Betinget av at virksomheten foredler råvarer fra primærproduksjon — ren formidlingsplattform faller trolig utenfor. Avklar med IN Arktis",
 "https://www.innovasjonnorge.no/tjeneste/tilskudd-til-naeringsmiddelbedrifter-i-troms-og-finnmark","[V] geografi/innretning")

ordn("Bedriftsutvikling i landbruksbaserte næringer / Lokalmat og opplevelser (inkl. etablerertilskudd landbruk)","Innovasjon Norge (Utviklingsprogrammet, jordbruksavtalen)","regional",
 "Inntil 50 % av godkjente kostnader. OBS: midlene oppbrukt i Nordland/Troms — ny søknad fra 01.09.2026",
 "Regional, distriktsprofil","etablering/kommersialisering","landbruk, mat",
 "Eier av landbrukseiendom som driver landbruksbasert næring på gården; GBER","Minst 50 %","nei","Løpende (stengt i NO/TF til 01.09.2026)","NEI",
 "Hardt vilkår: søker må være eier av landbrukseiendom. En plattform-AS uten landbrukseiendomseie oppfyller ikke dette. Pott også tom i NO/TF til 01.09.2026",
 "https://www.innovasjonnorge.no/tjeneste/bedriftsutvikling-i-andre-landbruksbaserte-naeringer","[V]")

ordn("Utviklingstilskudd for Finnmark","Innovasjon Norge Arktis (midler fra Finnmark fk)","regional","Varierer per prosjekt (ukjent — ikke gjettet)",
 "Alle Finnmark-kommuner UNNTATT Alta og Hammerfest","lokal/regional næringsutvikling","mat, digital",
 "Bedrifter; ansvarlig næringsliv; registrert foretak forutsatt","ukjent — ikke gjettet","nei","Løpende","BETINGET",
 "Betinget av org.nr (ikke tildelt) + lokalisering i Finnmark-kommune utenom Alta/Hammerfest",
 "https://www.innovasjonnorge.no/tjeneste/utviklingstilskudd-for-finnmark","[V] geografi/formål")

# --- Landbruksdirektoratet / mat ---
ordn("Utviklingsprogrammet — reindriftsbasert vekst (Reinprogrammet)","Innovasjon Norge (reindriftsavtalen)","nasjonal","ukjent — ikke gjettet",
 "Reindriftsområdene (Nordland/Troms/Finnmark)","etablering/vekst","landbruk, mat",
 "Reineier, foredlingsbedrift eid av reineier, eller samarbeid om reinkjøtt/biprodukt","ukjent — ikke gjettet","nei","ukjent — ikke gjettet","NEI",
 "Krever reindriftstilknytning (eierskap/samarbeid om reinkjøtt). Et plattform-AS uten slik tilknytning faller utenfor søkerkretsen",
 "https://www.innovasjonnorge.no/no/finansiering/reinprogrammet/","[V] søkerkrav; [E] pott")

ordn("Midler til regionale kompetansenettverk for lokalmat","Landbruksdirektoratet (delegert 5 fylkeskommuner)","nasjonal","15 mill. kr totalt (2025-tall); leverer kurs/kompetanse, ikke kontanttilskudd",
 "Nasjonal (regionale nettverk dekker nord)","idé/forprosjekt/etablering","mat, landbruk",
 "Tilskuddet går til nettverkene; bedrift mottar kurs. Målgruppe: små matbedrifter basert på lokale råvarer","ikke relevant","nei","ukjent — ikke gjettet","BETINGET",
 "Utbetaler ikke penger til søkerbedrift — leverer kurs/kompetanse til matbedrifter basert på lokale råvarer. Ren markedsplass er i gråsonen av målgruppen",
 "https://www.landbruksdirektoratet.no/nb/prosjektmidler/alle-prosjektmidler/midler-til-regionale-kompetansenettverk-for-lokalmat","[V] mekanisme; [E] pott")

ordn("Regionale tilretteleggingsmidler i landbruket (RT-midler)","Landbruksdirektoratet (forvaltes av fylkeskommunen)","regional","ukjent — ikke gjettet (avsettes over jordbruksavtalen per fylke)",
 "Regional (per fylke; også de tre nordfylkene)","forprosjekt/tilrettelegging","landbruk",
 "Kommuner, organisasjoner, FoU. Foretak kun hvis tiltaket fremmer fellesgoder","ukjent — ikke gjettet","ukjent — ikke gjettet","15. februar og 15. september","NEI",
 "Finansierer fellesgoder/tilrettelegging, ikke kommersiell vekst i ett enkelt AS. Plattform-AS til egen produktutvikling faller utenfor",
 "https://www.landbruksdirektoratet.no/nb/prosjektmidler/alle-prosjektmidler/midler-til-regionale-tilretteleggingstiltak-i-landbruket","[V] søkerkrav/frist")

ordn("Bionova (bioøkonomi/klimatiltak i landbruk)","Innovasjon Norge (Bionova)","nasjonal","ukjent — ikke gjettet",
 "Nasjonal","vekst/investering","landbruk, sirkulær",
 "Bedrifter i landbruk/skogbruk/havbruk; produksjons-/teknologinære tiltak","ukjent — ikke gjettet","nei","Løpende","NEI",
 "Tiltakene forutsetter fysisk produksjon/teknologi i landbruk/skog/havbruk. En digital plattform har ikke et slikt teknologitiltak å investere i",
 "https://www.innovasjonnorge.no/artikkel/bionova-tilskudd-til-biookonomi-og-klimatiltak","[V] tiltakstype/sektor")

ordn("Matnasjonen Norge","Regjeringen (LMD)","nasjonal","Ingen egen søkbar pott (strategi)",
 "Nasjonal","—","mat","Ingen direkte søknad — strategi kanaliseres via eksisterende ordninger","ikke relevant","nei","—","NEI",
 "Matnasjonen er en strategi, ikke en søkbar tilskuddsordning. Tiltak kanaliseres gjennom bl.a. IN/Utviklingsprogrammet",
 "https://www.regjeringen.no/no/dokumenter/matnasjonen-norge/id2834496/","[V] (strategi)")

# --- Privat / matsvinn ---
ordn("Handelens Miljøfond — søk støtte","Handelens Miljøfond","privat","~175 mill. kr (generelt fondstall); ingen matsvinn-utlysning åpen — kun plast",
 "Nasjonal","forprosjekt/vekst","matsvinn (nei p.t.); plast",
 "Alle virksomheter m/org.nr i Brønnøysund kan søke plastpose-utlysningen","ukjent — ikke gjettet","nei","31.12.2026 (plastpose-utlysning)","NEI",
 "Ingen åpen matsvinn-utlysning; eneste åpne utlysning gjelder redusert plastposebruk. Matsvinn-/markedsplassformålet treffer ikke en aktiv utlysning",
 "https://handelensmiljofond.no/sok-stotte","[V] (ingen matsvinn-utlysning åpen)")

ordn("Matvett / Bransjeavtalen om matsvinn","Matvett AS (bransje + 5 departementer)","privat/bransje","Ingen — ikke en søkbar tilskuddsordning",
 "Nasjonal","drift/forpliktelse","matsvinn",
 "Alle virksomheter kan tilslutte seg via tilslutningserklæring (forplikter til kartlegging/rapportering)","ikke relevant","nei","Løpende tilslutning","NEI",
 "Gir ingen kroner til søker; en frivillig forpliktelse med rapporteringskrav. Relevant som troverdighet/nettverk, ikke som finansiering",
 "https://www.matvett.no/bransje/aktuelt/bransjeavtale-om-matsvinn","[V]")

# --- NAV / inkludering ---
ordn("Midlertidig lønnstilskudd","NAV","nasjonal","Refusjon: 40 % av lønn (6 mnd), så 30 %. Nedsatt arbeidsevne: 60 % (1 år), så 50 %",
 "Hele landet","krever drift m/ansatt","inkludering",
 "Registrert foretak; ansette kandidat NAV har vurdert har behov; trepartsavtale godkjent før oppstart; yrkesskadeforsikring","Arbeidsgiver dekker resten (60–70 %)","nei","Løpende (refusjon ≤2 mnd etter periode)","BETINGET",
 "Forutsetter (a) registrert foretak m/org.nr, (b) konkret arbeidstaker NAV har vurdert, (c) godkjent trepartsavtale. Ikke aktiverbart uten org.nr + ansatt",
 "https://www.nav.no/arbeidsgiver/midlertidig-lonnstilskudd","[V]")

ordn("Varig lønnstilskudd","NAV","nasjonal","Refusjon maks 75 % (år 1), maks 67 % (år 2+). Tak 5 G = 682 745 kr/år (G=136 549, 2026)",
 "Hele landet","krever drift m/ansatt","inkludering",
 "Registrert foretak; ordinær ansettelse; arbeidstaker m/varig nedsatt arbeidsevne vurdert av NAV","Arbeidsgiver dekker 25–33 %","nei","Løpende","BETINGET",
 "Krever registrert foretak + konkret arbeidstaker med NAV-vurdert varig nedsatt arbeidsevne. Ikke aktiverbart uten org.nr og slik ansettelse",
 "https://www.nav.no/arbeidsgiver/varig-lonnstilskudd","[V]")

ordn("Inkluderingstilskudd","NAV","nasjonal","Refusjon av merutgifter til tilrettelegging, opp til 160 400 kr per tilfelle (oppdatert 30.04.2026)",
 "Hele landet","krever person i NAV-tiltak","inkludering",
 "Virksomhet m/merutgifter til tilrettelegging for person i NAV-godkjent tiltak/oppfølgingsavtale","Overskytende over 160 400 kr selv","nei","Løpende","BETINGET",
 "Forutsetter registrert foretak + person allerede i NAV-tiltak/oppfølgingsavtale. Avhengig av at lønnstilskudd/arbeidstrening først er etablert",
 "https://www.nav.no/arbeidsgiver/inkluderingstilskudd","[V]")

ordn("Mentortilskudd (NAV)","NAV","nasjonal","Dekker mentorens timelønn + arb.giveravgift for avtalte timer",
 "Hele landet","krever person i NAV-tiltak","inkludering",
 "Personen må delta i NAV-tiltak eller ha nedsatt arbeidsevne; trepartsavtale godkjent før oppstart","ukjent — ikke gjettet","nei","Løpende (auto-refusjon fra 01.01.2026)","BETINGET",
 "Forutsetter registrert foretak + person i NAV-tiltak hos virksomheten. Avhengig av at et underliggende tiltak er etablert",
 "https://www.nav.no/arbeidsgiver/mentor","[V]")

ordn("Tilskudd til sommerjobb","NAV","nasjonal","Dekker 50 % av lønn inntil 4 uker (75 % ved nedsatt arbeidsevne)",
 "Hele landet","krever registrert foretak","inkludering",
 "Registrert foretak; trepartsavtale før oppstart; deltaker 16–29 år m/NAV-behov; ikke ved permitteringer","Arbeidsgiver dekker 25–50 %","nei","Tiltak 1. juni–31. aug","BETINGET",
 "Krever ferdig registrert foretak + trepartsavtale før sommeren. Tidsvinduet for 2026 lukkes nå (dagens dato 2026-06-07)",
 "https://www.nav.no/arbeidsgiver/sommerjobb","[V]")

ordn("Arbeidstrening (tiltaksplass i ordinær virksomhet)","NAV","nasjonal","0 kr til arbeidsgiver (NAV betaler deltakers livsopphold)",
 "Hele landet","passer oppstart (ingen lønnsplikt)","inkludering",
 "Enhver virksomhet kan være vertsbedrift; deltaker via NAV i tillegg til ordinær bemanning","nei","nei","Løpende (inntil 1 år)","BETINGET",
 "Krever registrert foretak + NAV-henvist deltaker. Gir ingen direkte penger — inngangsdør til mentor-/inkluderingstilskudd, ikke inntekt",
 "https://www.nav.no/arbeidsgiver/arbeidstrening","[V]")

ordn("Tilskudd til ekspertbistand","NAV","nasjonal","Refusjon maks 24 900 kr",
 "Hele landet","krever ansatt m/fravær","—",
 "Arbeidsgiver m/ansatt som har langvarig/gjentatt fravær; enighet arb.giver/ansatt/NAV","Overskytende selv","nei","Løpende","NEI",
 "Forutsetter eksisterende ansatt med fraværsproblematikk. Foretaket har verken org.nr eller ansatte — ingen aktuell sak nå",
 "https://www.nav.no/arbeidsgiver/ekspertbistand","[V]")

ordn("Varig tilrettelagt arbeid i ordinær virksomhet (VTA-O)","NAV","nasjonal","Fast tilskudd 7 321 kr/mnd til arbeidsgiver (deltaker mottar uføretrygd)",
 "Hele landet","krever registrert foretak","inkludering",
 "Ordinær arbeidsgiver (krever IKKE forhåndsgodkjenning); deltaker på uføretrygd; NAV-godkjenning før oppstart","nei","nei","Løpende","BETINGET",
 "VTA-O i ordinær virksomhet er åpent for vanlig arbeidsgiver, men forutsetter org.nr + NAV-godkjent deltaker på uføretrygd",
 "https://www.nav.no/arbeidsgiver/varig-tilrettelagt-arbeid","[V]")

ordn("AFT / VTA i skjermet virksomhet (tiltaksarrangør)","NAV","nasjonal","Driftstilskudd til tiltaksplasser (krever godkjenning)",
 "Hele landet","—","inkludering",
 "Krever forhåndsgodkjent arrangør: AS med kommunal/fylkeskommunal aksjemajoritet, eller ideell org. m/arbeidsinkludering som hovedformål","ikke relevant","nei","—","NEI",
 "Krever offentlig majoritetseierskap + forhåndsgodkjenning (tiltaksforskriften kap. 13/14). En oppstart-AS kan ikke bli arrangør, kun ta imot deltakere",
 "https://lovdata.no/dokument/SF/forskrift/2015-12-11-1598/kap13","[V] lovdata")

# --- Regionale fylkeskommune ---
ordn("FORREGION Nordland — forprosjekt 2026","Nordland fylkeskommune","regional","200 000–400 000 kr per prosjekt; inntil 50 %",
 "Hele Nordland (forretningsadresse i Nordland)","forprosjekt FoU/innovasjon","mat, digital",
 "Registrert foretak m/forretningsadresse i Nordland; må utbetale lønn og ha ansatte (dokumenteres); godkjent kompetansemegler","Minst 50 %; ≥50 % av støtten kjøpe FoU","nei","15.10.2026 kl. 23.59","BETINGET",
 "Krever registrert foretak i Nordland MED ansatte og lønn. AS under registrering uten org.nr/ansatte oppfyller ikke vilkåret før dette er på plass",
 "https://www.regionaleforskningsfond.no/rff-nordland/rffnordland/2026/forregion-nordland-forprosjekt-2026/","[V]")

ordn("BIO Nordland (bedriftsintern opplæring)","Nordland fylkeskommune","regional","Maks 200 000 kr per bedrift; normalt inntil 70 % av kostnader",
 "Hele Nordland","drift/vekst (krever ansatte)","sektornøytral",
 "Bedrifter/ENK MED ansatte lokalisert i Nordland; opplæring inntil 26 uker per deltaker","Normalt ≥30 %","nei","ukjent for 2026 — ikke gjettet","NEI",
 "Krever ansatte å lære opp. Et AS under registrering uten ansatte oppfyller ikke målgruppen",
 "https://www.nfk.no/tjenester/tilskudd/bio-nordland-bedriftsintern-opplaring-nordland.7924.aspx","[V] vilkår; [E] 2026-frist")

ordn("Samfunnsutviklingsmidler (Nordland fk)","Nordland fylkeskommune","regional","De to største ordningene ~60 mill. kr samlet; inntil 50 %; maks 500 000 kr forprosjekt / 2 000 000 kr/år hovedprosjekt (maks 3 år)",
 "Hele Nordland","forprosjekt/hovedprosjekt (utvikling)","inkludering, mat, digital",
 "Bredt (også bedrifter), men prosjektet må ha samfunns-/regional utviklingseffekt utover egen bedrift; prosjektskisse før søknad","Minst 50 % egenfinansiering","ukjent — ikke gjettet","1. september (årlig)","BETINGET",
 "Bedrift kan søke, men kan ikke finansiere ordinær drift — kun utviklings-/forprosjekt med bredere samfunnseffekt. 50 % egenandel tung ved lav EK. Krever registrert mottaker",
 "https://www.nfk.no/tjenester/tilskudd/tilskudd-for-kommuner/samfunnsutviklingsmidler.39842.aspx","[V] beløp/vilkår; [E] årstall frist")

ordn("Finnmarksfondet — næringsutvikling","Finnmark fylkeskommune","regional","Pott 11 107 800 kr (2025); inntil 400 000 kr (forprosjekt) / 1 500 000 kr (hovedprosjekt); maks 50 %",
 "Hele Finnmark","drift av tilrettelegger","digital (prioritert)",
 "Målgruppe: kommuner, næringshager/inkubatorer, FoU, ideelle org., klynger, næringsforeninger. Enkeltbedrifter henvises Innovasjon Norge Arktis","Maks 50 % tilskudd","nei","Løpende (>400k til fylkesutvalget)","NEI",
 "Enkeltbedrift kan IKKE søke direkte — henvises eksplisitt til Innovasjon Norge Arktis. Kun indirekte via næringshage/inkubator/klynge som prosjekteier",
 "https://www.ffk.no/tjenester/stotte-stipend-og-priser/okonomisk-stotte-og-stipend/naringsutvikling/finnmarksfondet-naringsutvikling/","[V] (ordrett verifisert)")

ordn("Tilretteleggende næringsutvikling 2026 (Troms fk)","Troms fylkeskommune","regional","Inntil 50 % av prosjektkostnader (2026-pott ukjent — ikke gjettet)",
 "Hele Troms","prosjekt (ikke enkeltbedrift)","—",
 "Bransje-/interesseorg., klynger/nettverk, næringshager/inkubatorer, FoU, kommuner","Minst 50 %","nei","ukjent — ikke gjettet","NEI",
 "Gjelder ikke etablering/utvikling av enkeltbedrifter — bedrifter henvises Innovasjon Norge. AS som enkeltbedrift faller utenfor",
 "https://www.tromsfylke.no/tjenester/tilskudd-stipend-og-priser/tilskudd-og-stipend/naringsutvikling/tilretteleggende-naringsutvikling-2026/","[V] søkergruppe; [E] pott/frist")

ordn("Bærekraftig matproduksjon og verdiskaping i nord","Troms fylkeskommune (for LMD; Partnerskap landbruk Nord-Norge)","regional","Ramme ≥10,2 mill. kr; inntil 75 % (inntil 100 % særskilt)",
 "Nordland, Troms og Finnmark","prosjekt (inntil 3 år)","mat, landbruk",
 "Lag/organisasjoner, kommuner, FoU. Foretak kun hvis tiltaket fremmer fellesgoder og målet ikke er økt fortjeneste hos enkeltforetak","Normalt 25 %","nei","10.03.2026 (passert)","NEI",
 "Kommersiell matmarkedsplass har fortjeneste hos enkeltforetak som mål → uttrykkelig unntatt; ikke ordinær drift/investering. Frist 10.03.2026 dessuten passert",
 "https://www.tromsfylke.no/tjenester/tilskudd-stipend-og-priser/tilskudd-og-stipend/naringsutvikling/barekraftig-matproduksjon-og-verdiskaping-i-nord/","[V]")

# --- Rammevilkår (automatiske) ---
ordn("Differensiert arbeidsgiveravgift — sone V (0 %)","Skatteetaten / Stortinget (FOR-2025-12-18-2748)","nasjonal-rammevilkår","0 % arbeidsgiveravgift på lønn (sone V). Øvrige soner: IV 5,1 %, IVa 7,9 %, I 14,1 %",
 "Hele Finnmark + Nord-Troms (Karlsøy, Kvænangen, Kåfjord, Lyngen, Nordreisa, Skjervøy, Storfjord)","fra første ansatte","universell",
 "Ingen søknad — automatisk etter registrert forretnings-/underenhetssted (lokalisering avgjør sone)","ikke relevant","nei","Ingen","JA",
 "Lokaliser virksomheten i sone V → 0 % arbeidsgiveravgift på lønn. Inntrer automatisk ved registrering i sonen. Sterk kostnadsfordel for distriktsansatte/inkludering",
 "https://lovdata.no/dokument/STV/forskrift/2025-12-18-2748","[V] (avgiftsåret 2026)")

ordn("Innsatssonen (tiltakssonen) — personrettede virkemidler","KDD; Lånekassen/Skatteetaten/NAV","nasjonal-rammevilkår",
 "Nedskriving studielån 60 000 kr/år; finnmarksfradrag inntil 45 000 kr; skatt 18,5 %; el-avgift redusert; ekstra barnetrygd 6 144 kr/barn; gratis barnehage",
 "Alle 18 Finnmark-kommuner + 7 Nord-Troms-kommuner","gjelder bosatt+arbeidende i sonen","inkludering (rekruttering)",
 "Ingen søknad for foretaket — personrettede fordeler utløses via skattemelding/Lånekassen for ansatte bosatt i sonen","ikke relevant","nei","Ingen","JA",
 "Lokalisering + bosted i sonen utløser fordelene automatisk. Styrker rekruttering og 'inkluderende distriktsarbeid'. Foretaks-fordelen er AGA-nullsats",
 "https://www.regjeringen.no/no/tema/kommuner-og-regioner/regional--og-distriktspolitikk/nordomradepolitikk/virkemidler-i-tiltakssonen/id2362290/","[V]")

# --- Kommunale næringsfond ---
ordn("Nordreisa — kommunalt nærings- og utviklingsfond","Nordreisa kommune","kommunal (fylkesmatet)","Inntil 400 000 kr per sak (under 100 000 kr administrativt). Årlig ramme ukjent — ikke gjettet",
 "Nordreisa (Nord-Troms, sone V/tiltakssone)","etablering/utvikling","mat, landbruk, fiskeri",
 "Nyetablerere/etablerte bedrifter; kostnadsoverslag, budsjett, finansieringsplan, forretningsidé. Org.nr kreves ved utbetaling","Maks 50 % (aldri >75 %); 15 % ved oppstart","nei","Løpende","BETINGET",
 "Org.nr må være tildelt før innsending; virksomhet rettet mot næringslivet i Nordreisa (lokaliseringskrav). Fylkesmatet — kommunen skyter ikke inn egen kapital",
 "https://www.nordreisa.kommune.no/kommunalt-naerings-og-utviklingsfond-samt-laaneordninger-for-fiskeri-og-landbruk.538418.no.html","[V] finansiering/beløpsgrense")

ordn("Båtsfjord — næringsfond","Båtsfjord kommune","kommunal (fylkesmatet)","Fikk 1 000 000 kr ekstraordinært (2024); ordinær ramme ukjent — ikke gjettet",
 "Båtsfjord (Finnmark, sone V/tiltakssone)","nyetablering/videreutvikling","mat, fiskeri/sjømat",
 "Nyetablering/videreutvikling; bagatellmessig støtte (EØS). AS-status ikke spesifisert","Hovedregel 50 % (forskrift)","nei","Næringsstyremøter (verifiser møteplan)","BETINGET",
 "Org.nr kreves. Høy sektor-fit (eksplisitt sjømat-prioritet). Fylkesmatet under forskrift for distrikts- og regionalpolitiske virkemidler",
 "https://www.batsfjord.kommune.no/naeringsfondet.410297.no.html","[V] sektorprioritet/hjemmel")

ordn("Berlevåg — næringsfond","Berlevåg kommune","kommunal (fylkesmatet)","ukjent — ikke gjettet",
 "Berlevåg (Finnmark, sone V/tiltakssone)","etablering/utvikling","mat, fiskeri/sjømat",
 "Nye arbeidsplasser + videreutvikling; prioriterer fiskeri/sjømat, industri/service, opplevelse","Hovedregel 50 % (forskrift)","nei","Løpende (t.o.m. 31.08.2028)","BETINGET",
 "Org.nr kreves; sektorprioritet matcher sjømat/mat. Fylkesmatet. Linken Næringshage gir gratis oppstartsveiledning",
 "https://www.berlevag.kommune.no/hvordan-soeke-om-midler-fra-naeringsfond.6330369-31201.html","[V] sektorprioritet/frist")

ordn("Sør-Varanger — næringsfond","Sør-Varanger kommune","kommunal","Inntil 60 000 kr administrativt; over til Utvalg for næringsfond. Samlet pott ukjent — ikke gjettet",
 "Sør-Varanger / Kirkenes (Finnmark, sone V/tiltakssone)","bedriftsutvikling/etablering","mat, digital",
 "Kommunens søknadsskjema; vilkår i vedtekter. AS under stiftelse ikke spesifisert","Se vedtekter (hovedregel 50 %)","ukjent — ikke gjettet","Løpende for små; ellers 4 uker før utvalgsmøte","BETINGET",
 "Org.nr kreves; finansieringskilde (fylkesmatet vs. egen pung) må avklares med kommunen. OBS: Sør-Varanger er på ROBEK",
 "https://sor-varanger.kommune.no/naeringsfondet.593600.no.html","[V] beløpsgrense; ukjent kilde")

ordn("Vestvågøy — næringsfond","Vestvågøy kommune","kommunal (kommunens egne midler)","Tilføres via kommunestyrets budsjett; pott ukjent — ikke gjettet",
 "Vestvågøy / Lofoten (Nordland, sone IV)","nyetablering","mat, miljø/energi",
 "Bedrifter i alle bransjer; personalia, prosjektbeskrivelse, forretningsmodell, marked","Maks 50 % (aldri >75 %); 15 % ved oppstart","n/a (kommunens egne midler)","Årlig (åpner Q1, frist feb/mars)","BETINGET",
 "Org.nr kreves. KONTRAST: her bærer kommunen selv kostnaden (egen pung), ikke fylkesmatet — kommune-avhengigheten er reell",
 "https://www.vestvagoy.kommune.no/naring-og-havn/naringsfond/","[V] finansieringskilde (egen pung)")

ordn("Ofoten — regionalt næringsfond (Futurum/Ofoten regionråd)","Ofoten regionråd / Futurum AS","regional","ukjent — ikke gjettet (krisepakke 2020 ga >5,3 mill. kr til Ofoten)",
 "Ofoten-regionen / Narvik m.fl. (Nordland)","etablering/utvikling","mat, digital",
 "Bedrifter; prosjekt skal skape aktivitet i minst 2 kommuner i regionen","Maks 50 % (aldri >75 %)","nei (men krav om aktivitet i ≥2 kommuner)","Se Futurum/regionalforvaltning.no","BETINGET",
 "Org.nr kreves; krav om flerkommunal effekt — passer hvis markedsplassen dekker flere Ofoten-kommuner",
 "https://www.futurum.no/naringsfondet","[E] tall (delvis 2020); [V] flerkommune-krav")

# --- Privat / Sametinget ---
ordn("Sametinget — Variert næringsliv","Sametinget (Sámediggi)","halvoffentlig","Hovedregel inntil 40 %, maks 800 000 kr; lokal matforedling/økt matsalg inntil 50 %, maks 800 000 kr (2021-regelverk)",
 "Virkeområdet for tilskudd til næringsutvikling (STN) — 31 kommuner i NO/TR/FI","etablering/bedriftsutvikling","mat, landbruk, inkludering",
 "Foretak må være registrert i Enhetsregisteret; mottaker må høre til/være lokalisert innenfor de 31 STN-kommunene (geografisk, ikke etnisk vilkår)","Minst 50 % (samlet offentlig ≤50 %)","nei","Løpende (behandles ≤3 mnd)","BETINGET",
 "Sterk sektor-fit (matforedling/salg prioritert; AS kan søke). To harde betingelser: (1) ferdig registrert i Enhetsregisteret, (2) lokalisert i STN-områdets 31 kommuner — ikke hele NO/TR/FI",
 "https://sametinget.no/stipend-og-tilskudd/oversikt-over-tilskuddsordninger/naring/variert-naringsliv/","[V] søkerkrav/geografi; [E] satser (2021)")

ordn("Sametinget — Samisk reiseliv, kreative næringer og samisk mat","Sametinget (Sámediggi)","halvoffentlig","60 000–400 000 kr per mottaker (tidligere runde); eksakt sats ukjent — ikke gjettet",
 "STN-virkeområdet (31 kommuner)","etablering/utvikling","mat, inkludering",
 "AS kan søke (AS er blant mottakerne); registrering i Enhetsregisteret + lokalisering i virkeområdet","ukjent — ikke gjettet","nei","Løpende","BETINGET",
 "Sterkest tematisk treff (samisk mat/matopplevelser). Samme betingelser som Variert næringsliv + krav om samisk matprofil/forankring. Generisk plattform uten samisk profil kan falle utenfor",
 "https://sametinget.no/stipend-og-tilskudd/oversikt-over-tilskuddsordninger/naring/samisk-reiseliv-kreative-naringer-og-samisk-mat/","[V] eksistens/tema/AS-mottakere")

ordn("Samfunnsløftet (SpareBank 1 Nord-Norge)","SpareBank 1 Nord-Norge","privat","Tidligfase prosjektutvikling inntil 400 000 kr; maks 50 % av prosjektsum (>312 mill. kr utdelt 2024)",
 "Nord-Norge + Svalbard (krav om lokal forankring)","prosjekt-/utviklingsfase","matsvinn, inkludering",
 "Bedrifter/org./foreninger kan søke forutsatt prosjekt m/lokal forankring og samfunnsnytte","Minst 50 %","nei","Gjenklang 1.9.2026; Lokalsamfunn okt. 2026","BETINGET",
 "AS ikke ekskludert, men midlene gis til samfunnsnyttige prosjekter (ikke kommersiell drift). Et matsvinn-/inkluderingsprosjekt m/tydelig samfunnsnytte kan kvalifisere som prosjekt. Krever 50 % egenfinansiering + org.nr",
 "https://samfunnsloftet.snn.no/sok-stotte","[V] søkerkrets/50 %/frist")

ordn("Sparebankstiftelsen SpareBank 1 Nord-Norge","Sparebankstiftelsen SNN","privat","~308,5 mill. kr / 421 gaver i 2025; beløp per gave ukjent — ikke gjettet",
 "Nord-Norge + Svalbard","prosjekt","—",
 "Gaver kun til allmennyttige formål","ukjent — ikke gjettet","ukjent — ikke gjettet","Neste runde åpner 1.9.2026","NEI",
 "Deler ut til allmennyttige formål, ikke kommersiell AS-drift. Et AS som søker drifts-/etableringskapital faller utenfor",
 "https://snnstiftelsen.no/","[V] allmennyttig formål; [E] AS-eksklusjon utledet")

ordn("Gjensidigestiftelsen","Gjensidigestiftelsen","privat","ukjent for relevant ramme — ikke gjettet",
 "Hele Norge","prosjekt (ikke drift)","—",
 "KUN organisasjoner i Frivillighetsregisteret. 'Privatpersoner eller aksjeselskap kan ikke få støtte'","ikke relevant","ikke relevant","Vår 1.3 / høst 1.9","NEI",
 "AS eksplisitt ekskludert; næringsvirksomhet og driftskostnader ikke støtteberettiget; krav om Frivillighetsregisteret som et AS ikke kan stå i",
 "https://www.gjensidigestiftelsen.no/om-gjensidigestiftelsen/veiledninger/hvem-kan-fa-stotte/","[V]")

# --- Lån / garanti (notater, per oppdragsgivers ønske) ---
ordn("IN Oppstartslån (LÅN)","Innovasjon Norge","lån/garanti-notat","Inntil 2 000 000 kr (kan innvilges to ganger); dekker inntil 50 % (fase 3)",
 "Landsdekkende","oppstart","mat, digital",
 "Registrert foretak; bruk til organisasjonsutvikling/markedsarbeid","—","nei","Løpende","BETINGET",
 "LÅN, ikke tilskudd. Gunstig ved lav EK: 2 år rente-/avdragsfritt, INGEN krav til kausjon. Krever registrert foretak (org.nr)",
 "https://www.innovasjonnorge.no/tjeneste/oppstartslan","[V]")

ordn("IN Innovasjonslån (LÅN)","Innovasjon Norge","lån/garanti-notat","Inntil 25 000 000 kr",
 "Landsdekkende","vekst/investering","mat, digital",
 "Lønnsomme utviklings-/investeringsprosjekt der bedriften ikke kan stille full sikkerhet; EIF garanterer deler","—","nei","Løpende","NEI",
 "LÅN, ikke tilskudd. Større utviklings-/investeringslån — forutsetter finansiell historikk/lønnsomhet. Ikke relevant på oppstartsstadiet",
 "https://www.innovasjonnorge.no/tjeneste/innovasjonslan","[V]")

ordn("IN Lavrisikolån (LÅN)","Innovasjon Norge","lån/garanti-notat","ukjent — ikke gjettet",
 "Landsdekkende","etablert drift","—",
 "Langsiktig anleggsfinansiering på konkurransedyktige vilkår","—","nei","Løpende","NEI",
 "LÅN, ikke tilskudd. Markedsbasert anleggslån — ikke et oppstarts-/tilskuddsvirkemiddel",
 "https://www.innovasjonnorge.no/seksjon/videreutvikle-forretningsmodell-og-kommersialisere","[V]")

ordn("IN Vekstgaranti (GARANTI)","Innovasjon Norge","lån/garanti-notat","IN garanterer 75 % av bankens tap på lånet",
 "Landsdekkende","vekst","mat, digital",
 "Innovative/raskt voksende SMB uten nok sikkerhet (via bank)","—","nei","Løpende","NEI",
 "GARANTI, ikke tilskudd. Forutsetter banklån + vekstprofil. Ikke relevant på oppstartsstadiet",
 "https://www.innovasjonnorge.no/seksjon/videreutvikle-forretningsmodell-og-kommersialisere","[V]")

# skriv Ordninger-ark
ws.append(ORD_COLS); style_header(ws, 1, len(ORD_COLS))
for row in O:
    ws.append(row)
for r in range(2, len(O) + 2):
    for c in range(1, len(ORD_COLS) + 1):
        cell = ws.cell(row=r, column=c)
        cell.alignment = WRAP; cell.font = NORM; cell.border = BORDER
    kc = ws.cell(row=r, column=12)  # kvalifisert
    f = kval_fill(kc.value)
    if f: kc.fill = f; kc.font = BOLD; kc.alignment = CTR
widths = [30,24,16,30,24,16,16,34,18,14,18,12,40,40,13,16]
for i, w in enumerate(widths, 1):
    ws.column_dimensions[get_column_letter(i)].width = w
ws.freeze_panes = "A2"; ws.auto_filter.ref = f"A1:{get_column_letter(len(ORD_COLS))}{len(O)+1}"
ws.row_dimensions[1].height = 30

# ============================================================
# ARK 2 — KOMMUNER
# ============================================================
wk = wb.create_sheet("Kommuner")
KOM_COLS = ["kommune","fylke","virkemiddelsone (AGA)","tiltakssone","kommuneokonomi (frie innt.-indeks 2024 / NDR 2024 / NDR 2025)",
            "robek","naeringsfond","kommunen_om_naering","kontortilgang","mottakelighet_score","kilde_url","verifisert_dato"]
# rekkefølge MÅ matche Rangering kommune-tabell
K = []
def kom(navn,fylke,sone,tilt,okon,robek,fond,omnaering,kontor,url):
    K.append([navn,fylke,sone,tilt,okon,robek,fond,omnaering,kontor,None,url,DATO])

kom("Nordkapp","Finnmark","Sone V — 0 %","Ja","Indeks 117 (alt.4=134) / +5,9 % / +3,8 %","Nei",
 "Ja — Nordkapp kommunes næringsfond (regionalforvaltning.no)","Vedtatte planer/planoversikt",
 "Ja — Nordkappregionen Næringshage AS (Honningsvåg)","https://www.nordkapp.kommune.no/planoversikt.565140.no.html")
kom("Lebesby","Finnmark","Sone V — 0 %","Ja","Indeks 128 (alt.4=169) / +5,5 % / +4,7 %","Nei",
 "Ja — kommunalt næringsfond (arbeidsplasser/bosetting)","Egen 'Starte egen bedrift?'-side; fiske/havbruk/landbruk",
 "Ja — Nordkappregionen Næringshage","https://www.lebesby.kommune.no/kommunalt-naeringsfond.6323444-37278.html")
kom("Berlevåg","Finnmark","Sone V — 0 %","Ja","Indeks 134 (alt.4=174) / +3,4 % / +4,7 %","Nei",
 "Ja — Berlevåg næringsfond (fiskeri/sjømat, industri, reiseliv)","'Blå sektor' >50 % av driftsinntekt; grønn industri",
 "Ja — Linken Næringshage AS (SIVA-inkubator; 10 t gratis veiledning)","https://www.berlevag.kommune.no/naering-og-utvikling.6305327-162298.html")
kom("Måsøy","Finnmark","Sone V — 0 %","Ja","Indeks 132 (alt.3=180) / +3,2 % / −5,4 %","Nei",
 "Ja — flere fond via Måsøy Næring og Havn KF (KNF, KNUF, fiskerifond, kvinnefond)","Måsøy Næring og Havn KF driver bedriftsutvikling/rådgivning",
 "Ja — Nordkappregionen Næringshage + lokalt apparat","https://mnh-kf.no/naering/kommunalt-naeringsfond/")
kom("Nordreisa","Troms","Sone V — 0 %","Ja","Indeks 105 (alt.4=115) / −1,0 % / −2,1 %","Nei",
 "Ja — kommunalt nærings- og utviklingsfond (fylkesmatet; inntil 400k)","Råd/veiledning, næringstomter; strategisk + bærekraftig næringsplan",
 "Ja — Halti Næringshage (SIVA, Storslett)","https://www.nordreisa.kommune.no/ny-bedrift.538241.no.html")
kom("Skjervøy","Troms","Sone V — 0 %","Ja","Indeks 111 (alt.3=136) / +8,6 % / −0,8 %","Nei",
 "ukjent — ikke gjettet","ukjent — ikke gjettet (egen næringssidetekst ikke hentet)",
 "Ja — Nord-Troms dekkes av Halti Næringshage (bekreft kommunespesifikt)","https://www.haltinh.no/om-oss")
kom("Kvænangen","Troms","Sone V — 0 %","Ja","Indeks 124 (alt.3=160) / +4,6 % / −2,5 %","Nei",
 "ukjent — ikke gjettet","ukjent — ikke gjettet",
 "Ja — Nord-Troms / Halti Næringshage","https://www.haltinh.no/om-oss")
kom("Storfjord","Troms","Sone V — 0 %","Ja","Indeks 116 (alt.4=134) / +1,9 % / +0,8 %","Nei",
 "ukjent — ikke gjettet (har næringsarealer)","Markedsfører ledige næringsarealer/-tomter",
 "Ja — samarbeid med Halti Næringshage","https://www.storfjord.kommune.no/naeringsarealer.5947005-395634.html")
kom("Lyngen","Troms","Sone V — 0 %","Ja","Indeks 113 (alt.4=122) / −0,6 % / −3,9 %","Nei",
 "ukjent — ikke gjettet","Egen side om Halti Næringshage som næringsapparat",
 "Ja — Halti Næringshage (SIVA)","https://www.lyngen.kommune.no/halti-naeringshage.588237.en.html")
kom("Båtsfjord","Finnmark","Sone V — 0 %","Ja","Indeks 121 (alt.4=134) / −6,7 % / −0,7 %","Nei",
 "Ja — Båtsfjord næringsfond (sjømat-prioritet)","Egen 'Bedriftsetablering'-side; støtte via Linken Næringshage",
 "Ja — Linken Næringshage AS (hovedkontor; SIVA-inkubator)","https://www.batsfjord.kommune.no/bedriftsetablering.607442.no.html")
kom("Loppa","Finnmark","Sone V — 0 %","Ja","Indeks 135 (alt.3=185, høyest) / −0,3 % / −4,2 %","Nei",
 "Ja — kommunalt næringsfond + krisefond","ukjent — ikke gjettet (base: fiske/fiskeforedling/oppdrett, Øksfjord)",
 "ukjent — ikke gjettet (ingen bekreftet SIVA-næringshage for Loppa)","https://www.loppa.kommune.no/")
kom("Tana","Finnmark","Sone V — 0 %","Ja","Indeks 121 (alt.4=125) / −0,2 % / ukjent","Nei",
 "Ja — kommunalt næringsfond + primærnæringsfond (landbruk; etabl.tilskudd ved gen.skifte)","Egen landbruks-/næringsavdeling; Utvalg for utmark og næring",
 "ukjent — ikke gjettet (ikke entydig i Linkens portefølje)","https://www.tana.kommune.no/tjenester/naering-miljo-og-utvikling/landbruk")
kom("Steigen","Nordland","Sone IV — 5,1 %","Nei","Indeks 105 (alt.3=131) / +4,5 % / −3,9 %","Nei",
 "Ja — kommunalt næringsfond (regionalforvaltning.no)","Primærnæring: landbruk + sterk havbruksverdikjede (full kjede)",
 "ukjent — ikke gjettet (Egga Utvikling dekker Lofoten/Vesterålen, ikke Salten)","https://www.regionalforvaltning.no/Startside/Velkommen.aspx?Ordning_Id=255&Cookie=0")
kom("Hamarøy","Nordland","Sone IV — 5,1 %","Nei","Indeks 112 (alt.3=149) / +2,3 % / −3,6 %","Nei",
 "ukjent — ikke gjettet","ukjent — ikke gjettet",
 "ukjent — ikke gjettet (samme Salten-situasjon som Steigen)","https://snl.no/Steigen")

wk.append(KOM_COLS); style_header(wk, 1, len(KOM_COLS))
for row in K:
    wk.append(row)
for r in range(2, len(K) + 2):
    for c in range(1, len(KOM_COLS) + 1):
        cell = wk.cell(row=r, column=c); cell.alignment = WRAP; cell.font = NORM; cell.border = BORDER
    rb = wk.cell(row=r, column=6)  # robek
    if (rb.value or "").lower().startswith("ja"): rb.fill = NEI_FILL
    elif (rb.value or "").lower().startswith("nei"): rb.fill = JA_FILL
    wk.cell(row=r, column=10).alignment = CTR; wk.cell(row=r, column=10).font = BOLD
komwidths = [14,12,18,12,40,10,34,30,34,16,40,13]
for i, w in enumerate(komwidths, 1):
    wk.column_dimensions[get_column_letter(i)].width = w
wk.freeze_panes = "A2"; wk.auto_filter.ref = f"A1:{get_column_letter(len(KOM_COLS))}{len(K)+1}"
wk.row_dimensions[1].height = 42

# ============================================================
# ARK 3 — RANGERING (justerbare vekter)
# ============================================================
wr = wb.create_sheet("Rangering")
wr.column_dimensions["A"].width = 46
for col in "BCDEFGHI":
    wr.column_dimensions[col].width = 12

def title(row, text):
    c = wr.cell(row=row, column=1, value=text); c.font = Font(bold=True, size=12, color="1F4E5F")

title(1, "RANGERING — score 1–5 × justerbar vekt. Endre vektene i den oransje raden; totalkolonnen oppdateres automatisk.")
wr.cell(row=2, column=1, value="Scorene (1–5) er skjønnsmessige [E]-vurderinger basert på de verifiserte dataene i arket Ordninger/Kommuner. Sortér på nytt ved endrede vekter: Data → Sortér.").font = Font(italic=True, size=9, color="7F7F7F")

# ---- A: Ordning-rangering ----
title(4, "A) ORDNINGER (realistisk søkbare JA/BETINGET)")
ORD_DRV = ["Pott/tildeling","Kvalifiserings-\nsannsynlighet","Lav egenandel","Lav kommune-\navhengighet","Strategisk treff","Lav søknads-\ninnsats vs odds","Tidslinje/frist"]
ORD_W   = [0.20, 0.25, 0.20, 0.10, 0.10, 0.10, 0.05]
hdr_row = 5
wr.cell(row=hdr_row, column=1, value="Ordning")
for j, d in enumerate(ORD_DRV):
    wr.cell(row=hdr_row, column=2 + j, value=d)
wr.cell(row=hdr_row, column=2 + len(ORD_DRV), value="VEKTET TOTAL")
style_header(wr, hdr_row, 2 + len(ORD_DRV) + 1 - 1)
for c in range(1, 2 + len(ORD_DRV) + 1):
    wr.cell(row=hdr_row, column=c).alignment = CTR
wr.row_dimensions[hdr_row].height = 42

wrow = hdr_row + 1  # vektrad (oransje, redigerbar)
wr.cell(row=wrow, column=1, value="◄ VEKT (juster her, sum=1,00)").font = BOLD
for j, w in enumerate(ORD_W):
    cell = wr.cell(row=wrow, column=2 + j, value=w)
    cell.fill = WEIGHT_FILL; cell.font = BOLD; cell.alignment = CTR
    cell.number_format = "0.00"; cell.border = BORDER
sumcell = wr.cell(row=wrow, column=2 + len(ORD_DRV),
                  value=f"=SUM(B{wrow}:{get_column_letter(1+len(ORD_DRV))}{wrow})")
sumcell.font = BOLD; sumcell.alignment = CTR; sumcell.number_format = "0.00"; sumcell.border = BORDER
W_ROW_ORD = wrow
last_w_col = get_column_letter(1 + len(ORD_DRV))

# ordning-scorer: [navn, 7 scorer]
ORD_SCORES = [
 ["Innovasjon Norge — Oppstartstilskudd 1", 2,4,4,5,4,4,5],
 ["Innovasjon Norge — Oppstartstilskudd 2", 4,3,3,5,4,3,5],
 ["Innovasjon Norge — Mentor for gründere", 1,5,5,5,3,5,5],
 ["Innovasjon Norge — Regionale distriktsmidler / distriktsrettet investeringsstøtte", 4,3,2,4,4,3,5],
 ["Kommunalt næringsfond (fylkesmatet, sone V-sjømatkommune)", 3,4,3,4,5,4,5],
 ["Sametinget — Variert næringsliv", 4,3,2,5,4,3,5],
 ["Sametinget — Samisk reiseliv/kreative/samisk mat", 2,3,3,5,4,3,4],
 ["Samfunnsløftet (SpareBank 1 Nord-Norge)", 2,3,2,5,4,3,3],
 ["NAV — Midlertidig lønnstilskudd", 4,3,2,5,5,3,5],
 ["NAV — Inkluderingstilskudd", 3,3,4,5,5,3,5],
 ["Nordland fk — Samfunnsutviklingsmidler", 5,2,2,4,3,2,4],
 ["Innovasjon Norge — Utviklingstilskudd for Finnmark", 3,3,3,5,4,3,5],
]
# forhåndssortér på default-vektet total
def wtotal(scores, weights):
    return round(sum(s * w for s, w in zip(scores, weights)), 4)
ORD_SCORES.sort(key=lambda r: wtotal(r[1:], ORD_W), reverse=True)

first_data = wrow + 1
for i, r in enumerate(ORD_SCORES):
    rr = first_data + i
    wr.cell(row=rr, column=1, value=r[0]).alignment = WRAP
    for j in range(7):
        c = wr.cell(row=rr, column=2 + j, value=r[1 + j]); c.alignment = CTR; c.border = BORDER; c.font = NORM
    # SUMPRODUCT(score-rad, vekt-rad absolutt)
    f = f"=SUMPRODUCT(B{rr}:{last_w_col}{rr},B${W_ROW_ORD}:{last_w_col}${W_ROW_ORD})"
    tc = wr.cell(row=rr, column=2 + 7, value=f)
    tc.font = BOLD; tc.alignment = CTR; tc.number_format = "0.00"; tc.border = BORDER
    tc.fill = SUB_FILL
    wr.cell(row=rr, column=1).border = BORDER
ord_last = first_data + len(ORD_SCORES) - 1

# ---- B: Kommune-rangering ----
b_title = ord_last + 3
title(b_title, "B) KOMMUNER (mottakelighet — 'hvor er vi mest mottatt uten å investere selv')")
KOM_DRV = ["Sone/AGA-fordel","Næringsapparat\n(næringshage)","Økonomi /\nikke-ROBEK","Matprofil-fit","Fylkesmatet fond\n(ikke egen pung)","Tiltakssone-\nbonus"]
KOM_W   = [0.20, 0.20, 0.20, 0.15, 0.15, 0.10]
khdr = b_title + 1
wr.cell(row=khdr, column=1, value="Kommune")
for j, d in enumerate(KOM_DRV):
    wr.cell(row=khdr, column=2 + j, value=d)
wr.cell(row=khdr, column=2 + len(KOM_DRV), value="MOTTAKELIGHET")
style_header(wr, khdr, 2 + len(KOM_DRV))
for c in range(1, 2 + len(KOM_DRV) + 1):
    wr.cell(row=khdr, column=c).alignment = CTR
wr.row_dimensions[khdr].height = 42

kwrow = khdr + 1
wr.cell(row=kwrow, column=1, value="◄ VEKT (juster her, sum=1,00)").font = BOLD
for j, w in enumerate(KOM_W):
    cell = wr.cell(row=kwrow, column=2 + j, value=w)
    cell.fill = WEIGHT_FILL; cell.font = BOLD; cell.alignment = CTR; cell.number_format = "0.00"; cell.border = BORDER
kc_last = get_column_letter(1 + len(KOM_DRV))
ksum = wr.cell(row=kwrow, column=2 + len(KOM_DRV), value=f"=SUM(B{kwrow}:{kc_last}{kwrow})")
ksum.font = BOLD; ksum.alignment = CTR; ksum.number_format = "0.00"; ksum.border = BORDER
W_ROW_KOM = kwrow

# scorer i SAMME rekkefølge som Kommuner-arket (K-listen)
KOM_SCORES = {
 "Nordkapp":  [5,5,5,5,4,5],
 "Lebesby":   [5,5,5,5,4,5],
 "Berlevåg":  [5,5,5,5,4,5],
 "Måsøy":     [5,5,3,5,4,5],
 "Nordreisa": [5,5,3,4,5,5],
 "Skjervøy":  [5,3,4,5,3,5],
 "Kvænangen": [5,3,4,5,3,5],
 "Storfjord": [5,4,4,4,3,5],
 "Lyngen":    [5,4,3,4,3,5],
 "Båtsfjord": [5,5,2,5,4,5],
 "Loppa":     [5,2,3,5,4,5],
 "Tana":      [5,2,3,4,4,5],
 "Steigen":   [3,2,3,5,4,2],
 "Hamarøy":   [3,2,3,4,3,2],
}
kfirst = kwrow + 1
for i, row in enumerate(K):  # samme rekkefølge som Kommuner-arket
    navn = row[0]
    sc = KOM_SCORES[navn]
    rr = kfirst + i
    wr.cell(row=rr, column=1, value=navn).alignment = TOP; wr.cell(row=rr, column=1).border = BORDER
    for j in range(len(sc)):
        c = wr.cell(row=rr, column=2 + j, value=sc[j]); c.alignment = CTR; c.border = BORDER; c.font = NORM
    f = f"=SUMPRODUCT(B{rr}:{kc_last}{rr},B${W_ROW_KOM}:{kc_last}${W_ROW_KOM})"
    tc = wr.cell(row=rr, column=2 + len(KOM_DRV), value=f)
    tc.font = BOLD; tc.alignment = CTR; tc.number_format = "0.00"; tc.border = BORDER; tc.fill = SUB_FILL

# koble Kommuner!mottakelighet_score -> Rangering total (samme rekkefølge)
for i in range(len(K)):
    krow_komark = 2 + i
    rrow_rangering = kfirst + i
    total_col = get_column_letter(2 + len(KOM_DRV))
    wk.cell(row=krow_komark, column=10,
            value=f"='Rangering'!{total_col}{rrow_rangering}").number_format = "0.00"

# ============================================================
# ARK 4 — KILDELOGG
# ============================================================
wl = wb.create_sheet("Kildelogg")
LOG_COLS = ["tema / ordning","kilde_url","hva som er verifisert","verifisert_dato","epistemisk"]
L = []
def log(tema, url, hva, ep="[V]"):
    L.append([tema, url, hva, DATO, ep])

log("AGA-soner og satser 2026","https://lovdata.no/dokument/STV/forskrift/2025-12-18-2748","Stortingsvedtak avgifter folketrygden 2026 §2 soner + §3 satser; sone V=0 %")
log("Distriktsrettet investeringsstøtte","https://lovdata.no/dokument/SF/forskrift/2021-12-14-3661/KAPITTEL_2","Virkeområde §3 (alle kommuner NO/TR/FI) + satser små 40/mellom 30/store 20 %")
log("Tiltakssonen/innsatssonen","https://www.regjeringen.no/no/tema/kommuner-og-regioner/regional--og-distriktspolitikk/nordomradepolitikk/virkemidler-i-tiltakssonen/id2362290/","Kommuneliste (18 Finnmark + 7 Nord-Troms); studielån 60k, finnmarksfradrag, el-avgift, barnetrygd")
log("ROBEK-liste","https://www.regjeringen.no/no/tema/kommuner-og-regioner/kommuneokonomi/robek-2/kommuner-som-er-oppfort-i-registeret/id415422/","Gjeldende ROBEK (oppdatert 26.05.2026): NO 6, TR 1 (Kåfjord), FI 4 (Sør-Varanger, Vadsø, Kautokeino, Gamvik)")
log("Korrigerte frie inntekter 2024","https://www.regjeringen.no/no/dokumenter/prop.-142-s-20242025/id3100616/?ch=14","Prop. 142 S (2024–2025) kap. 14 — indeks per kommune (landsgj.snitt=100)")
log("Netto driftsresultat (KOSTRA)","https://www.ssb.no/statbank/table/12134/","SSB tabell 12134; 2024 reviderte, 2025 foreløpige (endelige ventes 15.06.2026)")
log("Tiltaksforskriften AFT/VTA","https://lovdata.no/dokument/SF/forskrift/2015-12-11-1598/kap13","Kap. 13/14 — forhåndsgodkjent arrangør m/kommunal/fylkeskommunal majoritet")
log("Forskrift distrikts-/regionalpolitiske virkemidler","https://lovdata.no/dokument/SF/forskrift/2018-05-23-747","FOR-2018-05-23-747 — fylkeskommunen kan delegere næringsfond til kommuner/regionråd; investerings-/utviklingstilskudd til enkeltbedrifter")
log("Grunnbeløpet 2026","https://www.nav.no/regulering-2026","G = 136 549 kr fra 1. mai 2026 (gir tak 5 G varig lønnstilskudd)")
log("IN Oppstartstilskudd 1","https://www.innovasjonnorge.no/tjeneste/oppstartstilskudd-1","Maks 150 000 kr (live kort); motstrid mot 200 000 kr (lanseringsartikkel)","[V]")
log("IN Oppstartstilskudd 2","https://www.innovasjonnorge.no/tjeneste/oppstartstilskudd-2","Inntil 1 mill. kr; forutsetter fase 1")
log("IN Oppstartsfinansiering fase 3 + oppstartslån","https://www.innovasjonnorge.no/nyhetsartikkel/ny-oppstartsfinansiering","Tilskudd inntil 2 mill. (2/3 privat); oppstartslån inntil 2 mill., 2 år avdragsfritt, ingen kausjon")
log("IN Mentor for gründere","https://www.innovasjonnorge.no/tjeneste/mentor-for-grundere","30 timer mentorrådgivning; daglig leder mottaker")
log("IN Regionale distriktsmidler","https://www.innovasjonnorge.no/tjeneste/regionale-distriktsmidler","Struktur verifisert; konkrete tall ikke publisert på kort","[V]")
log("IN Grønt investeringstilskudd","https://www.innovasjonnorge.no/tjeneste/gront-investeringstilskudd-i-distriktene","40 %/3,5 mill. (2023-tall; ingen øvre grense Troms/Finnmark)","[E]")
log("IN Næringsmiddelbedrifter Troms/Finnmark","https://www.innovasjonnorge.no/tjeneste/tilskudd-til-naeringsmiddelbedrifter-i-troms-og-finnmark","Kun T&F; krever foredling av råvarer fra primærproduksjon")
log("IN Bedriftsutvikling landbruksbaserte næringer","https://www.innovasjonnorge.no/tjeneste/bedriftsutvikling-i-andre-landbruksbaserte-naeringer","Inntil 50 %; målgruppe 'eier av landbrukseiendom'; pott tom NO/TF til 01.09.2026")
log("IN Utviklingstilskudd Finnmark","https://www.innovasjonnorge.no/tjeneste/utviklingstilskudd-for-finnmark","Alle Finnmark-kommuner unntatt Alta og Hammerfest","[V]")
log("IN Innovasjonslån / Vekstgaranti","https://www.innovasjonnorge.no/seksjon/videreutvikle-forretningsmodell-og-kommersialisere","Innovasjonslån inntil 25 mill.; vekstgaranti 75 % av bankens tap")
log("Landbr.dir. Kompetansenettverk lokalmat","https://www.landbruksdirektoratet.no/nb/prosjektmidler/alle-prosjektmidler/midler-til-regionale-kompetansenettverk-for-lokalmat","15 mill. (2025); leverer kurs, ikke kontanttilskudd","[V]/[E]")
log("Landbr.dir. RT-midler","https://www.landbruksdirektoratet.no/nb/prosjektmidler/alle-prosjektmidler/midler-til-regionale-tilretteleggingstiltak-i-landbruket","Fellesgode/kommune-rettet; frister 15.2 og 15.9")
log("IN Bionova","https://www.innovasjonnorge.no/artikkel/bionova-tilskudd-til-biookonomi-og-klimatiltak","Krever produksjons-/teknologitiltak i landbruk/skog/havbruk")
log("Handelens Miljøfond","https://handelensmiljofond.no/sok-stotte","Kun plast-utlysning åpen (frist 31.12.2026); ingen matsvinn-utlysning")
log("Matvett bransjeavtale","https://www.matvett.no/bransje/aktuelt/bransjeavtale-om-matsvinn","Frivillig forpliktelse, ikke søkbar pott")
log("NAV Midlertidig lønnstilskudd","https://www.nav.no/arbeidsgiver/midlertidig-lonnstilskudd","40/30 %, 60/50 % nedsatt arbeidsevne; trepartsavtale + NAV-vurdering")
log("NAV Varig lønnstilskudd","https://www.nav.no/arbeidsgiver/varig-lonnstilskudd","75/67 %; tak 5 G")
log("NAV Inkluderingstilskudd","https://www.nav.no/arbeidsgiver/inkluderingstilskudd","Maks 160 400 kr (oppdatert 30.04.2026)")
log("NAV Mentortilskudd","https://www.nav.no/arbeidsgiver/mentor","Dekker mentors timelønn + AGA; auto-refusjon fra 01.01.2026")
log("NAV Sommerjobb","https://www.nav.no/arbeidsgiver/sommerjobb","50/75 %, inntil 4 uker, 1. juni–31. aug")
log("NAV Arbeidstrening","https://www.nav.no/arbeidsgiver/arbeidstrening","0 kr til arbeidsgiver; deltaker i tillegg til ordinær bemanning")
log("NAV Ekspertbistand","https://www.nav.no/arbeidsgiver/ekspertbistand","Maks 24 900 kr; krever ansatt m/fravær")
log("NAV VTA ordinær virksomhet","https://www.nav.no/arbeidsgiver/varig-tilrettelagt-arbeid","7 321 kr/mnd; ordinær virksomhet uten forhåndsgodkjenning")
log("FORREGION Nordland forprosjekt 2026","https://www.regionaleforskningsfond.no/rff-nordland/rffnordland/2026/forregion-nordland-forprosjekt-2026/","200–400k, inntil 50 %, frist 15.10.2026; krever foretak i Nordland m/ansatte+lønn")
log("BIO Nordland","https://www.nfk.no/tjenester/tilskudd/bio-nordland-bedriftsintern-opplaring-nordland.7924.aspx","Maks 200k/bedrift; krever ansatte","[V]/[E]")
log("Nordland Samfunnsutviklingsmidler","https://www.nfk.no/tjenester/tilskudd/tilskudd-for-kommuner/samfunnsutviklingsmidler.39842.aspx","~60 mill.; maks 500k forpr./2 mill. hovedpr.; 50 % egenandel; frist 01.09")
log("Statsbudsjett 2026 Nordland (ramme)","https://www.regjeringen.no/no/statsbudsjett/2026/fylkesoversikten/statsbudsjettet-2026-nordland/id3122339/","154,93 mill. kr regionale utviklingsmidler (kanaliseres via IN/næringshager/kommuner)")
log("Finnmarksfondet næringsutvikling","https://www.ffk.no/tjenester/stotte-stipend-og-priser/okonomisk-stotte-og-stipend/naringsutvikling/finnmarksfondet-naringsutvikling/","11,1 mill.; maks 400k/1,5 mill.; enkeltbedrifter henvises IN Arktis")
log("Troms tilretteleggende næringsutvikling 2026","https://www.tromsfylke.no/tjenester/tilskudd-stipend-og-priser/tilskudd-og-stipend/naringsutvikling/tilretteleggende-naringsutvikling-2026/","Inntil 50 %; ikke enkeltbedrifter (henvises IN)","[V]/[E]")
log("Bærekraftig matproduksjon i nord","https://www.tromsfylke.no/tjenester/tilskudd-stipend-og-priser/tilskudd-og-stipend/naringsutvikling/barekraftig-matproduksjon-og-verdiskaping-i-nord/","Inntil 75 %; foretak kun ved fellesgode; frist 10.03.2026 (passert)")
log("Nordreisa kommunalt næringsfond","https://www.nordreisa.kommune.no/kommunalt-naerings-og-utviklingsfond-samt-laaneordninger-for-fiskeri-og-landbruk.538418.no.html","Inntil 400k; årlige midler fra Troms fk (fylkesmatet)")
log("Båtsfjord næringsfond","https://www.batsfjord.kommune.no/naeringsfondet.410297.no.html","Sjømat-prioritet; 1 mill. ekstraordinært 2024; forskriftshjemlet")
log("Berlevåg næringsfond","https://www.berlevag.kommune.no/hvordan-soeke-om-midler-fra-naeringsfond.6330369-31201.html","Fiskeri/sjømat-prioritet; løpende t.o.m. 31.08.2028; Linken Næringshage")
log("Sør-Varanger næringsfond","https://sor-varanger.kommune.no/naeringsfondet.593600.no.html","Inntil 60k administrativt; finansieringskilde uavklart; kommunen på ROBEK")
log("Vestvågøy næringsfond","https://www.vestvagoy.kommune.no/naring-og-havn/naringsfond/","Kommunens egne budsjettmidler (ikke fylkesmatet); maks 50 %")
log("Ofoten/Futurum regionalt næringsfond","https://www.futurum.no/naringsfondet","Krav om aktivitet i ≥2 kommuner; tall delvis fra 2020","[E]/[V]")
log("Sametinget Variert næringsliv","https://sametinget.no/stipend-og-tilskudd/oversikt-over-tilskuddsordninger/naring/variert-naringsliv/","40–50 %, maks 800k; krav Enhetsregisteret + STN-lokalisering","[V]/[E]")
log("Sametinget STN-virkeområde","https://sametinget.no/stipend-og-tilskudd/oversikt-over-tilskuddsordninger/naring/virkeomradet-for-tilskudd-til-naringsutvikling-stn-omradet/","31 kommuner; geografisk (ikke etnisk) vilkår")
log("Sametinget Samisk mat","https://sametinget.no/stipend-og-tilskudd/oversikt-over-tilskuddsordninger/naring/samisk-reiseliv-kreative-naringer-og-samisk-mat/","60–400k per mottaker; AS blant mottakerne")
log("Samfunnsløftet (SNN)","https://samfunnsloftet.snn.no/sok-stotte","Inntil 400k tidligfase, maks 50 %; samfunnsnytte + lokal forankring; frist 1.9.2026")
log("Sparebankstiftelsen SNN","https://snnstiftelsen.no/","Kun allmennyttige formål; 308,5 mill./421 gaver 2025","[V]/[E]")
log("Gjensidigestiftelsen","https://www.gjensidigestiftelsen.no/om-gjensidigestiftelsen/veiledninger/hvem-kan-fa-stotte/","AS og næringsvirksomhet eksplisitt ekskludert")
log("Halti Næringshage (SIVA)","https://www.haltinh.no/om-oss","Dekker Nord-Troms (Storslett/Nordreisa)")
log("Nordkappregionen Næringshage","https://nordkappnh.custompublish.com/om-oss.73510.no.html","Dekker Nordkapp, Lebesby, Måsøy, Porsanger, Hammerfest")
log("Linken Næringshage (SIVA)","https://www.linken-nh.no/","Hovedkontor Båtsfjord; inkubator; Berlevåg m.fl.")

wl.append(LOG_COLS); style_header(wl, 1, len(LOG_COLS))
for row in L:
    wl.append(row)
for r in range(2, len(L) + 2):
    for c in range(1, len(LOG_COLS) + 1):
        cell = wl.cell(row=r, column=c); cell.alignment = WRAP; cell.font = NORM; cell.border = BORDER
logwidths = [34, 62, 52, 14, 12]
for i, w in enumerate(logwidths, 1):
    wl.column_dimensions[get_column_letter(i)].width = w
wl.freeze_panes = "A2"; wl.auto_filter.ref = f"A1:{get_column_letter(len(LOG_COLS))}{len(L)+1}"

# ---- lagre ----
out = "/Users/stianb/Projects/kortreist/byggepakke/Fondskartlegging/Fondskartlegging_scorecard.xlsx"
wb.save(out)
print("LAGRET:", out)
print("Ordninger:", len(O), "| Kommuner:", len(K), "| Ordning-rang:", len(ORD_SCORES), "| Kildelogg:", len(L))
