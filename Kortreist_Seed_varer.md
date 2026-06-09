# Kortreist — Seed-data: 130 varer (13 kategorier × 10)

Kilde næringsinnhold: **matvaretabellen.no** (Mattilsynet), pr. 100 g. Energi = kJ / kcal.
«~» = avledet/estimert fra nærmeste generiske matvare. «(generisk: …)» = nærmeste oppføring brukt.
Pakningsstørrelser/oppbevaring er norske dagligvare-konvensjoner (justerbare).

> **Verifikasjonsnote til produksjon:** for «~»-merkede rader (særlig mettet fett/salt på spekevarer, kombucha, urtete, urtesalt) skal tall verifiseres mot faktisk produktdeklarasjon fra den enkelte produsent før reell handel.

---

## Produsent-tilordning (seed)

Alle seed-produsenter (unntatt ole) knyttes til **syntetiske konti** med e-post `*@seed.kortreist.test` og et felles flagg `er_seed=true`, slik at de kan slettes samlet etterpå.

| Produsent | Konto | Eier kategorier | Rolle i test |
|---|---|---|---|
| **Huseby Gård** (Ole) — Husebyveien 70, 3280 Tjølling, Norge | **ole@bonde.no** | Egg, Honning, Grønnsaker, Frukt & bær, Syltetøy & konserves, Urter & krydder, Reddet mat | Hovedtest-bonde: nok varer + partier i klasse A/B/E + matsvinn til å teste ALL bonde-funksjonalitet |
| Berg Fiskemottak | fisk@seed.kortreist.test | Fisk & sjømat | syntetisk |
| Haug Gårdsslakteri | kjott@seed.kortreist.test | Kjøtt, Pålegg & spekevarer | syntetisk |
| Lia Gårdsysteri | meieri@seed.kortreist.test | Meieri & ost | syntetisk |
| Dalen Bakeri & Mølle | bakeri@seed.kortreist.test | Bakst & korn | syntetisk |
| Fjell Gårdsdrikke | drikke@seed.kortreist.test | Drikke | syntetisk |

**Kunde-testkonto:** `kari@kunde.no` (rolle: forbruker), passord settes i seed.

**Parti-regel:** hvert produkt får ≥1 parti. Ole sine produkter får variert kvalitetsklasse: minst 3 produkter med klasse **A** (prima), minst 3 med klasse **B**, og Reddet mat-produktene klasse **E** (eller B) med rescue-story. Hver parti: antall (lager), pris, høste-/pakkedato, kvalitetsklasse, signert Hendelse A (sporing).

---

## 1. Grønnsaker *(Ole)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Mandelpotet *(gen: potet, lagring)* | kg (1–1,5 kg) | 340/80 | 0,1 | 0 | 17,1 | 1,7 | 1,9 | 0 | Ingen | Tørt/mørkt 4–8 °C | matvaretabellen.no/potet-lagringspotet-ra |
| Gulrot, norsk | kg (1 kg) | 107/25 | 0,0 | 0 | 5,3 | 5,3 | 0,0 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/gulrot-norsk-ra |
| Brokkoli, norsk | stk (~350 g) | 99/24 | 0,0 | 0 | 2,0 | 2,0 | 2,9 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/brokkoli-norsk-ra |
| Blomkål, norsk | stk (~500 g) | 80/19 | 0,0 | 0 | 2,4 | 2,4 | 1,7 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/blomkal-norsk-ra |
| Kålrot, norsk | stk (~0,8–1 kg) | 118/28 | 0,0 | 0 | 4,9 | 4,9 | 0,8 | 0 | Ingen | Tørt/kjølig 0–8 °C | matvaretabellen.no/kalrot-kalrabi-norsk-ra |
| Løk, gul, norsk | kg (1 kg) | 124/30 | 0,0 | 0 | 4,4 | 4,4 | 1,0 | 0 | Ingen | Tørt/mørkt | matvaretabellen.no/lok-gul-norsk-ra |
| Purreløk, norsk | stk (~200 g) | 120/29 | 0,0 | 0 | 3,9 | 3,9 | 1,5 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/purrelok-norsk-ra |
| Rødbete, norsk | kg / bunt | 206/49 | 0,2 | 0,1 | 8,9 | 8,8 | 1,6 | 0,1 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/rodbete-norsk-ra |
| Spinat, norsk | pose (65/250 g) | 68/16 | 0,0 | 0 | 0,1 | 0,1 | 2,8 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/spinat-norsk-ra |
| Isbergsalat, norsk | stk (~450 g) | 48/11 | 0,0 | 0 | 1,8 | 1,8 | 1,0 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/isbergsalat-issalat-norsk-ra |

## 2. Frukt & bær *(Ole)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Eple, Rød Aroma | kg / stk (~125 g) | 210/50 | 0,1 | 0 | 11,2 | 10,8 | 0,0 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/eple-rod-aroma-ra |
| Pære, norsk | kg / stk (~145 g) | 183/44 | 0,1 | 0 | 8,0 | 7,9 | 0,4 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/paere-norsk-ra |
| Plomme | kurv / stk (~50 g) | 186/44 | 0,1 | 0 | 9,3 | 9,1 | 0,5 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/plomme-ra |
| Jordbær | kurv (0,4–0,5 kg) | 144/34 | 0,2 | 0 | 6,6 | 6,6 | 0,5 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/jordbaer-ra |
| Bringebær | kurv (125–250 g) | 122/29 | 0,4 | 0 | 3,2 | 3,2 | 1,1 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/bringebaer-ra |
| Blåbær | kurv (125–250 g) | 215/51 | 0,9 | 0 | 7,5 | 7,5 | 1,0 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/blabaer-ra |
| Solbær | kurv (~250 g) | 230/55 | 1,0 | 0,1 | 7,6 | 7,6 | 1,3 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/solbaer-ra |
| Rips | kurv (~250 g) | 223/53 | 1,2 | 0,3 | 6,9 | 6,9 | 1,2 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/rips-ra |
| Tyttebær | kurv/pose (~250 g) | 183/44 | 0,6 | 0 | 7,0 | 7,0 | 0,7 | 0 | Ingen | Kjøl 0–4 °C | matvaretabellen.no/tyttebaer-ra |
| Multer | beger (~250–500 g) | 191/46 | 1,1 | 0,1 | 4,4 | 4,4 | 1,6 | 0 | Ingen | Kjøl/frys | matvaretabellen.no/multer-molter-ra |

## 3. Egg *(Ole)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Egg fra frittgående høns L *(gen: egg, rå)* | 6-/12-pk (~63 g/stk) | 620/149 | 10,7 | 3,0 | 0,3 | 0,3 | 13,0 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra |
| Egg fra beitehøns, økologisk | 6-/12-pk | 606/146 | 10,5 | 2,8 | 0,3 | 0,3 | 12,5 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-okologisk-ra |
| Gårdsegg str. L | 6-pk | 620/149 | 10,7 | 3,0 | 0,3 | 0,3 | 13,0 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra |
| Gårdsegg str. M | 6-/12-pk | 620/149 | 10,7 | 3,0 | 0,3 | 0,3 | 13,0 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra |
| Brune egg | 12-pk | 620/149 | 10,7 | 3,0 | 0,3 | 0,3 | 13,0 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra |
| Dobbeltplomme-egg | 6-pk | 620/149 | 10,7 | 3,0 | 0,3 | 0,3 | 13,0 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra |
| Andeegg | 6-pk | 780/188 | 13,8 | 3,7 | 1,4 | 0,9 | 12,8 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra (gen.) |
| Vaktelegg | 12-pk | 660/158 | 11,1 | 3,6 | 0,4 | 0,4 | 13,1 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra (gen.) |
| Økologiske egg str. L | 6-pk | 606/146 | 10,5 | 2,8 | 0,3 | 0,3 | 12,5 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-okologisk-ra |
| Smågårdsegg blandet str. | 6-pk | 620/149 | 10,7 | 3,0 | 0,3 | 0,3 | 13,0 | 0,4 | Egg | Kjøl 0–4 °C | matvaretabellen.no/egg-ra |

## 4. Honning *(Ole)* — alle deler matvaretabellens ene honning-oppføring (1346 kJ / 317 kcal; fett 0; karbo 78,9; sukker 78,9; protein 0,3; salt 0). Kilde: matvaretabellen.no/honning

Sommerhonning flytende · Lynghonning · Skogshonning · Blomsterhonning fast/krystallisert · Kløverhonning · Rapshonning · Bringebærhonning · Fjellblomsterhonning · Honning i vokstavle · Honning flytende squeeze.
Glass/flaske 250–500 g. Oppbevaring: tørt/mørkt, romtemp. *Ikke gi til barn under 12 mnd (botulisme).*

## 5. Fisk & sjømat *(Berg Fiskemottak)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Torsk, vill (filet) | kg / ~270 g | 332/79 | 1,0 | 0,1 | 0,0 | 0,0 | 17,4 | 0,2 | Fisk | Kjøl 0–4 °C | matvaretabellen.no/torsk-vill-ra |
| Sei (filet) | kg / filet | 359/85 | 1,3 | 0,1 | 0,0 | 0,0 | 18,3 | 0,2 | Fisk | Kjøl 0–4 °C | matvaretabellen.no/sei-ra |
| Laks (filet) | kg / ~125 g | 927/223 | 15,9 | 2,3 | 0,0 | 0,0 | 19,9 | 0,1 | Fisk | Kjøl 0–4 °C | matvaretabellen.no/laks-oppdrett-ra |
| Ørret (filet) | kg / ~160 g | 693/166 | 10,0 | 2,0 | 0,0 | 0,0 | 19,0 | 0,1 | Fisk | Kjøl 0–4 °C | matvaretabellen.no/orret-oppdrett-ra |
| Makrell | kg / ~175 g | 1185/286 | 24,0 | 4,7 | 0,0 | 0,0 | 17,5 | 0,1 | Fisk | Kjøl 0–4 °C | matvaretabellen.no/makrell-august-desember-ra |
| Sild (filet) | kg / filet | 744/179 | 12,1 | 2,5 | 0,0 | 0,0 | 17,4 | 0,2 | Fisk | Kjøl 0–4 °C | matvaretabellen.no/sild-ra |
| Kveite | kg / ~175 g | 515/123 | 6,1 | 1,0 | 0,0 | 0,0 | 17,0 | 0,2 | Fisk | Kjøl 0–4 °C | matvaretabellen.no/kveite-hellefisk-ra |
| Reker, kokt | kg / 0,5 kg | 350/83 | 1,8 | 0,2 | 0,0 | 0,0 | 16,6 | 1,1 | Skalldyr | Kjøl 0–4 °C | matvaretabellen.no/reker-kokt |
| Blåskjell | nett (1/2 kg) | 309/73 | 2,0 | 0,4 | 0,0 | 0,0 | 13,8 | 0,8 | Bløtdyr | Kjøl, levende | matvaretabellen.no/blaskjell-ra |
| Kongekrabbe, kokt | kg / klopakke | 315/75 | 1,4 | 0,1 | 0,0 | 0,0 | 15,5 | 1,0 | Skalldyr | Kjøl/frys | matvaretabellen.no/kongekrabbe-rod-kokt |

## 6. Kjøtt *(Haug Gårdsslakteri)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Lammelår | stk/kg ~2–2,5 kg | 567/135 | 6,1 | 2,8 | 0,1 | 0,1 | 20,0 | 0,2 | Ingen | Kjøl/frys | matvaretabellen.no/lam-lar-stek-ra |
| Pinnekjøtt | kg ~1 kg | 951/229 | 17,5 | 8,5 | 0,1 | 0,1 | 17,8 | 0,2 | Ingen | Kjøl; vannes | matvaretabellen.no/lam-pinnekjott-ra |
| Storfe entrecôte | 2 stk ~350 g | 776/186 | 11,5 | 5,6 | 0 | 0 | 20,6 | 0,1 | Ingen | Kjøl/frys | matvaretabellen.no/storfe-entrecote-ra |
| Kjøttdeig storfe 14 % | pk 400 g | 814/195 | 13,7 | 6,7 | 0 | 0 | 17,9 | 1,1 | Ingen | Kjøl/frys | matvaretabellen.no/kjottdeig-storfe-14-fett-med-salt-og-vann-ra |
| Svinekoteletter (nakke) | pk ~600 g | 857/206 | 14,8 | 5,3 | 0,1 | 0,1 | 18,3 | 0,1 | Ingen | Kjøl/frys | matvaretabellen.no/svin-nakkekoteletter-ra |
| Reinsdyrstek (vilt) | kg ~1 kg | 451/107 | 1,8 | 0,7 | 0 | 0 | 22,6 | 0,2 | Ingen | Kjøl/frys | matvaretabellen.no/reinsdyr-stek-ra |
| Elgstek (vilt) | kg ~1 kg | 424/100 | 1,3 | 0,4 | 0 | 0 | 22,1 | 0,1 | Ingen | Kjøl/frys | matvaretabellen.no/elg-ytterlar-stek-ra |
| Kyllingfilet | pk ~500 g | 467/111 | 2,1 | 0,5 | 0 | 0 | 23,0 | 0,1 | Ingen | Kjøl/frys | matvaretabellen.no/kylling-filet-uten-skinn-ra |
| Hjortefilet (vilt) ~(gen: reinsdyr) | kg ~0,8 kg | 451/107 | 1,8 | 0,7 | 0 | 0 | 22,6 | 0,2 | Ingen | Kjøl/frys | matvaretabellen.no/reinsdyr-stek-ra |
| Lammekarbonadedeig ~(gen: lam) | pk 400 g | 567/135 | 6,1 | 2,8 | 0,1 | 0,1 | 20,0 | 0,2 | Ingen | Kjøl/frys | matvaretabellen.no/lam-lar-stek-ra |

## 7. Meieri & ost *(Lia Gårdsysteri)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Helmelk | 1 l | 267/64 | 3,6 | 2,3 | 4,5 | 4,5 | 3,4 | 0,1 | Melk | Kjøl ~4 °C | matvaretabellen.no/helmelk-uspesifisert |
| Lettmelk | 1 l | 166/39 | 0,8 | 0,5 | 4,5 | 4,5 | 3,6 | 0,1 | Melk | Kjøl ~4 °C | matvaretabellen.no/lettmelk-uspesifisert |
| Yoghurt naturell | beger 600 g | 289/69 | ~3,4 | ~2,2 | ~5 | ~5 | ~4 | ~0,1 | Melk | Kjøl ~4 °C | matvaretabellen.no/yoghurt-naturell |
| Seterrømme 35 % | beger 300 g | 1378/335 | 35,0 | 22,2 | 2,9 | 2,9 | 2,0 | 0,1 | Melk | Kjøl ~4 °C | matvaretabellen.no/seterromme-35-fett |
| Meierismør | pk 250–500 g | 3060/744 | 82,0 | 52,0 | 0,5 | 0,5 | 1,0 | 1,1 | Melk | Kjøl | matvaretabellen.no/smor |
| Brunost Gudbrandsdalen | 500 g | 1716/412 | 28,0 | 17,7 | 30,0 | 30,0 | 10,0 | 0,8 | Melk | Kjøl | matvaretabellen.no/gudbrandsdalsost-brunost |
| Norvegia gulost | 500 g | 1458/351 | 27,0 | 17,1 | 0 | 0 | 27,0 | 1,2 | Melk | Kjøl | matvaretabellen.no/norvegia-gulost |
| Jarlsberg gulost | 500 g | 1458/351 | 27,0 | 17,1 | 0 | 0 | 27,0 | 1,1 | Melk | Kjøl | matvaretabellen.no/jarlsberg-gulost |
| Gårdsis fløte/vanilje | boks 0,9–2 l | 744/178 | 9,2 | 5,8 | 20,0 | 19,7 | 3,8 | 0,1 | Melk (kan egg) | Frys −18 °C | matvaretabellen.no/iskrem-flote-vanilje |
| Kremfløte 37 % | kartong 3 dl | 1452/353 | 37,0 | 23,4 | 2,9 | 2,9 | 2,0 | 0,1 | Melk | Kjøl ~4 °C | matvaretabellen.no/kremflote-37-fett |

## 8. Bakst & korn *(Dalen Bakeri & Mølle)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Grovbrød (75–100 %) | brød ~750 g | 996/236 | 2,0 | ~0,4 | 41,0 | ~2 | 8,0 | ~1,0 | Gluten (hvete) | Romtemp/frys | matvaretabellen.no/brod-ekstra-grovt-75-100-kjopt-grovbrod-uten-hele-korn |
| Loff (0–25 %) | brød 500–750 g | 1012/240 | 2,0 | ~0,4 | 42,0 | ~3 | 8,0 | ~1,0 | Gluten (hvete) | Romtemp/frys | matvaretabellen.no/loff-fint-brod-0-25-formstekt-kjopt |
| Surdeigsbrød (75 % sammalt) | brød ~750 g | 982/232 | 1,3 | ~0,2 | 42,0 | ~1 | 9,2 | ~1,0 | Gluten (hvete) | Romtemp/frys | matvaretabellen.no/brod-75-sammalt-mel-vann-hjemmebakt |
| Knekkebrød rug | pk 200–260 g | 1299/308 | 1,0 | ~0,3 | 55,0 | ~1 | 9,0 | ~0,9 | Gluten (rug) | Tørt | matvaretabellen.no/knekkebrod-rug-grovt |
| Flatbrød | pk 200–300 g | 1359/322 | 2,0 | ~0,4 | 57,0 | ~1 | 10,0 | ~1,2 | Gluten | Tørt | matvaretabellen.no/flatbrod-kjopt |
| Potetlefse/lompe | pk 6–10 stk | 696/164 | 0,4 | 0,1 | 33,9 | 1,9 | 4,8 | 0,8 | Gluten | Kjøl/frys | matvaretabellen.no/potetlompe-potetlefse-kjopt |
| Vafler (med egg) | stk ~85 g | 892/212 | 8,5 | 2,7 | 26,0 | 6,9 | 7,3 | 0,5 | Gluten, Egg, Melk | Romtemp/frys | matvaretabellen.no/vafler-med-egg |
| Havregryn | pose 750 g–1 kg | 1553/369 | 6,7 | ~1,2 | 57,2 | ~1 | 14,1 | ~0 | Gluten (havre) | Tørt | matvaretabellen.no/havregryn |
| Hvetemel siktet | pose 1–2 kg | 1451/343 | 1,0 | ~0,2 | 68,0 | ~0,8 | 12,0 | 0 | Gluten (hvete) | Tørt | matvaretabellen.no/hvetemel-siktet |
| Sammalt hvetemel grovt | pose 1 kg | 1392/330 | 2,0 | ~0,3 | 57,0 | ~1 | 13,0 | 0 | Gluten (hvete) | Tørt | matvaretabellen.no/hvetemel-sammalt-fint-grovt |

## 9. Syltetøy & konserves *(Ole)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Jordbærsyltetøy | glass 400 g | 738/174 | 0 | 0 | 42,0 | ~42 | 0 | ~0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/jordbaersyltetoy |
| Bringebærsyltetøy | glass 400 g | 729/172 | 0 | 0 | 41,0 | ~41 | 0 | ~0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/bringebaersyltetoy |
| Blåbærsyltetøy | glass 400 g | 766/181 | 0 | 0 | 43,0 | ~42 | 0 | ~0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/blabaersyltetoy |
| Tyttebærsyltetøy (rørt) | glass 400 g | 668/157 | 0 | 0 | 37,0 | ~36 | 0 | ~0 | Ingen | Kjøl | matvaretabellen.no/tyttebaersyltetoy-rort-fryst |
| Multesyltetøy | glass 400 g | 596/141 | 0,5 | ~0 | 32,0 | ~28 | 0,7 | ~0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/multesyltetoy |
| Solbærsaft drikkeklar | flaske 0,7–1 l | 279/66 | 0 | 0 | 16,2 | ~16 | 0,1 | ~0 | Ingen | Kjøl/tørt | matvaretabellen.no/solbaersaft-500-g-sukker-pr-l-rasaft-drikkeklar |
| Eplemos (uten tilsatt sukker) | glass 350–700 g | 164/39 | 0 | 0 | 8,0 | ~8 | 0 | 0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/eplemos-uten-tilsatt-sukker |
| Surkål (fermentert) | glass 460–720 g | 124/29 | 0 | 0 | 5,0 | ~4 | 1,0 | ~1,0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/surkal-kjopt |
| Sylteagurk | glass 370–660 g | 156/37 | 0 | 0 | 6,0 | ~6 | 0 | ~1,0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/agurker-syltede |
| Rabarbrakompott ~(gen: eplemos) | glass 400 g | 164/39 | 0 | 0 | 8,0 | ~8 | 0 | 0 | Ingen | Tørt; åpnet kjøl | matvaretabellen.no/eplemos-uten-tilsatt-sukker |

## 10. Drikke *(Fjell Gårdsdrikke)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Gårdseplemost naturell | flaske 0,75 l | 179/42 | 0,1 | ~0 | 10,2 | ~10 | 0 | ~0 | Ingen | Kjølig | matvaretabellen.no/eplejuice-most |
| Alkoholfri eplecider ~(gen: eplemost) | flaske 0,33 l | ~179/~42 | 0,1 | ~0 | ~10 | ~10 | 0 | ~0 | Ingen | Kjølig | matvaretabellen.no/eplejuice-most |
| Solbærsaft drikkeklar | flaske 0,5 l | 279/66 | 0 | 0 | 16 | ~16 | 0 | ~0 | Ingen | Tørt/kjølig | matvaretabellen.no/solbaersaft-500-g-sukker-pr-l-rasaft-drikkeklar |
| Bringebærsaft drikkeklar ~(gen: saft) | flaske 0,5 l | 279/66 | 0 | 0 | 16 | ~16 | 0 | ~0 | Ingen | Tørt/kjølig | matvaretabellen.no/saft-500-g-sukker-pr-l-rasaft-drikkeklar |
| Rabarbrasaft drikkeklar ~(gen: saft) | flaske 0,5 l | 279/66 | 0 | 0 | 16 | ~16 | 0 | ~0 | Ingen | Tørt/kjølig | matvaretabellen.no/saft-500-g-sukker-pr-l-rasaft-drikkeklar |
| Plommesaft drikkeklar ~(gen: saft) | flaske 0,5 l | 279/66 | 0 | 0 | 16 | ~16 | 0 | ~0 | Ingen | Tørt/kjølig | matvaretabellen.no/saft-500-g-sukker-pr-l-rasaft-drikkeklar |
| Tyttebærsaft drikkeklar ~(gen: saft) | flaske 0,5 l | 279/66 | 0 | 0 | 16 | ~16 | 0 | ~0 | Ingen | Tørt/kjølig | matvaretabellen.no/saft-500-g-sukker-pr-l-rasaft-drikkeklar |
| Kaldpresset gulrot-ingefær ~(gen: gulrot) | flaske 0,25 l | ~140/~33 | ~0,2 | ~0 | ~6 | ~5 | ~0,8 | ~0,1 | Ingen | Kjølig | matvaretabellen.no/gulrot-norsk-ra |
| Kombucha original ~(gen) | flaske 0,33 l | ~110/~26 | ~0 | ~0 | ~5 | ~4 | ~0 | ~0 | Ingen | Kjølig | matvaretabellen.no |
| Urtete nype/hibiskus ~(gen) | pose ~2 g | ~3/~1 | 0 | 0 | ~0,2 | ~0,1 | 0 | ~0 | Ingen | Tørt | matvaretabellen.no |

## 11. Pålegg & spekevarer *(Haug Gårdsslakteri)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Fenalår | pk 80–100 g | 1098/263 | 16,8 | 6,7 | 0 | 0 | 28 | 8,0 | Ingen | Kjølig/tørt | matvaretabellen.no/fenalar |
| Spekeskinke | pk 80–100 g | 850/203 | 9,2 | 3,0 | 0 | 0 | 30 | 7,6 | Ingen | Kjølig | matvaretabellen.no/spekeskinke |
| Morrpølse/spekepølse ~(gen: salami) | pk 100–200 g | 1775/429 | 39 | ~14 | ~1 | ~0,5 | 17 | ~4,0 | Kan soya/melk | Kjølig | matvaretabellen.no/salami |
| Spesialsalami norsk ~(gen: salami) | pk 100 g | 1775/429 | 39 | ~14 | ~1 | ~0,5 | 17 | ~4,0 | Kan soya/melk | Kjølig | matvaretabellen.no/salami |
| Servelat | pk ~200 g | 824/198 | 14 | ~5 | 7 | ~2 | 9 | 2,4 | Kan melk/soya | Kjølig | matvaretabellen.no/servelat |
| Leverpostei ovnsbakt | beger 100–175 g | 940/227 | 18,1 | 3,1 | 5,7 | 2,0 | 9,6 | 1,5 | Melk (kan hvete) | Kjølig | matvaretabellen.no/leverpostei-ovnsbakt |
| Leverpostei fersk | beger ~150 g | ~900/~215 | ~18 | ~6 | ~3 | ~1 | ~11 | ~1,3 | Melk (kan hvete) | Kjølig | matvaretabellen.no/leverpostei-fersk |
| Kaviar (polarkaviar) | tube 185–250 g | 1859/450 | 43 | ~6 | 7 | ~6 | 8 | 4,3 | Fisk, egg | Kjølig | matvaretabellen.no/kaviar-polarkaviar |
| Kaviar av lodderogn | tube/glass | 457/109 | 5 | ~1 | 0 | 0 | 14 | 5,4 | Fisk | Kjølig | matvaretabellen.no/kaviar-av-lodderogn |
| Sylte ~(gen: servelat) | pk ~200 g | 824/198 | 14 | ~5 | 7 | ~2 | 9 | 2,4 | Kan melk/soya | Kjølig | matvaretabellen.no/servelat |

## 12. Urter & krydder *(Ole)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Basilikum fersk | potte ~20–40 g | 97/23 | ~0,6 | ~0,1 | ~2 | ~0,3 | 3 | ~0 | Ingen | Kjølig/lys | matvaretabellen.no/basilikum-ra |
| Persille fersk | bunt ~30 g | 135/32 | ~0,8 | ~0,1 | ~2 | ~0,9 | 3 | ~0,1 | Ingen | Kjølig | matvaretabellen.no/persille-norsk-ra |
| Gressløk fersk | potte ~25 g | ~100/24 | 0,6 | ~0,1 | 1,7 | ~1 | 2,8 | ~0 | Ingen | Kjølig | matvaretabellen.no/gresslok-ra |
| Timian tørket | glass ~15 g | 1183/285 | 7,4 | ~2,5 | 26,9 | ~1,7 | 9,1 | ~0,1 | Ingen | Tørt/mørkt | matvaretabellen.no/timian-torket |
| Dill fersk | bunt ~25 g | 200/48 | 1 | ~0,1 | 4 | ~0 | 3 | ~0,1 | Ingen | Kjølig | matvaretabellen.no/dill-ra |
| Dill tørket | glass ~12 g | 1303/309 | 3 | ~0,2 | 42 | ~3 | 19 | ~0,2 | Ingen | Tørt/mørkt | matvaretabellen.no/dill-torket |
| Mynte fersk | potte ~20 g | ~180/~44 | ~0,7 | ~0,2 | ~6 | ~0 | ~3,3 | ~0 | Ingen | Kjølig | matvaretabellen.no/mynte-ra |
| Koriander fersk | bunt ~30 g | ~95/~23 | ~0,5 | ~0 | ~1 | ~0,9 | ~2 | ~0,1 | Ingen | Kjølig | matvaretabellen.no/koriander-ra |
| Urtesalt ~(gen: salt) | glass ~90 g | ~30/~7 | ~0,3 | ~0 | ~1 | ~0,5 | ~1 | ~85 | Ingen | Tørt | matvaretabellen.no/salt |
| Urtete kamille ~(gen) | pose ~2 g | ~3/~1 | 0 | 0 | ~0,2 | ~0,1 | 0 | ~0 | Ingen | Tørt | matvaretabellen.no |

## 13. Reddet mat *(Ole — eget overskudd; klasse E/B + rescue-story)*

| Produkt | Enhet/pakning | kJ/kcal | Fett | herav mettet | Karbo | herav sukker | Protein | Salt | Allergener | Oppbevaring | Rescue-story | Kilde |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Reddede epler (små/skjeve) | pose 1 kg | 206/49 | 0 | 0 | 11 | ~10 | 0 | ~0 | Ingen | Kjølig/tørt | «For små og skjeve for ordinær butikkhylle.» | matvaretabellen.no/eple-norsk-uspesifisert-ra |
| Reddede gulrøtter (krokete) | pose 1 kg | 107/25 | 0 | 0 | 5 | ~5 | 0 | ~0 | Ingen | Kjølig | «Krokete og ujevn størrelse – fullt spiselige.» | matvaretabellen.no/gulrot-norsk-ra |
| Reddet brokkoli (kosmetisk) | stk ~300 g | ~140/~34 | ~0,4 | ~0,1 | ~4 | ~1,7 | ~2,8 | ~0 | Ingen | Kjølig | «Avvist for skjønnhetsfeil, ikke kvalitet.» | matvaretabellen.no/brokkoli-ra |
| Reddede tomater (sprukne) | pk ~400 g | ~80/~19 | ~0,2 | ~0 | ~3 | ~3 | ~0,9 | ~0 | Ingen | Kjølig | «Sprukket skall – full smak igjen.» | matvaretabellen.no/tomat-ra |
| Reddede overmodne bananer | pose ~1 kg | ~373/~89 | ~0,3 | ~0,1 | ~20 | ~17 | ~1,1 | ~0 | Ingen | Romtemp | «Brune flekker – perfekt til smoothie og baking.» | matvaretabellen.no/banan-ra |
| Gårsdagens grovbrød | stk ~750 g | 996/236 | 2 | ~0,4 | 41 | ~3 | 8 | ~1,0 | Gluten (kan melk/egg) | Tørt | «Bakt i går – fortsatt ferskt nok til middag.» | matvaretabellen.no/grovbrod-uten-hele-korn |
| Gårsdagens loff | stk ~600 g | 1084/257 | 4,6 | ~1,0 | 43,1 | ~3 | 8,9 | ~1,1 | Gluten (kan melk) | Tørt | «Dagsfersk overskudd fra bakeriet.» | matvaretabellen.no/loff-fint-brod-0-25-halvstekt-stekt |
| Reddet eplemost (kort dato) | flaske 0,75 l | 179/42 | 0,1 | ~0 | 10,2 | ~10 | 0 | ~0 | Ingen | Kjølig | «Kort dato igjen – like god i glasset.» | matvaretabellen.no/eplejuice-most |
| Overskuddsegg fra gård | brett 6–12 stk | ~603/~144 | ~10 | ~2,7 | ~0,3 | ~0,3 | ~13 | ~0,3 | Egg | Kjølig | «Overskudd fra sesongtopp – nær best-før.» | matvaretabellen.no/egg-ratt |
| Reddet leverpostei (kort dato) | beger ~150 g | 940/227 | 18,1 | 3,1 | 5,7 | 2,0 | 9,6 | 1,5 | Melk (kan hvete) | Kjølig | «Kort dato i kjøledisken – fullt holdbar.» | matvaretabellen.no/leverpostei-ovnsbakt |
