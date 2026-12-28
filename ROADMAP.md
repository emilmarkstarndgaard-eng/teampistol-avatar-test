# Performio · udviklingsplan og beslutninger

[Status og miljøer](STATUS.md) · [Arbejdsregler](AGENTS.md). Grundlaget er ejerens samtale, tidligere dokumenter, Git-historik og migrationsnavne. Senere beslutninger erstatter tidligere forslag. En beslutning er ikke dokumentation for drift eller juridisk godkendelse.

## Oprindelige udviklingsdele

| Del | Status og kilder |
|---|---|
| 1–20 | Uafklaret for hver enkelt del. Oprindelige titler, indhold, eventuelle underdele og godkendelser kan ikke entydigt knyttes til numrene. Filnavnet practical-5g.js er ikke tilstrækkeligt til at rekonstruere planen. |
| [21 · Skytteadministration](docs/del-21-skytteadministration.md) | Implementeret og delvist verificeret på udviklingsprojektet. Oprettelse uden login, invitation, genbrug af personreference, afgrænsning til egne grupper, audit og rolletildeling. Praktisk accept og sikkerhedsrevision er beskrevet i delrapporten. |
| Eventuelle senere delnumre | Uafklarede. Indsæt de oprindelige betegnelser, når den nummererede plan foreligger. |

## Kendte leverancer på tværs af delene

**Beta** betyder at området har en React-visning. **Delvis** betyder at verifikation udestår. **Aftalt** beskriver krav med uafklaret implementeringsgrad. Ingen af mærkerne garanterer fuld test.

| Område | Status | Krav og beslutninger |
|---|---|---|
| Navigation og forside | Beta | Performio, ens navigation efter login, ingen menu ved login, undgå loginblink. Vis gruppe- og klubnavne, kommende aktiviteter med mødetid og sted, kalender, statistik og indberetning for alle. Min profil i menuen. Tilbageknapper og direkte links uden .html i beta. |
| Profil og klubber | Beta | Kontrollér navn, kræv fødselsdato og konkurrencekategori ved oprettelse. Fold Performio-id og discipliner sammen. Søg i fælles klubkatalog og anmod om manglende klubber. Klub kan være registreret uden aktiv organisation. Helsingør og Helsingør Salon er forskellige. Kolding og Kolding-Bramdrup samles. Primær klub afgør nation. |
| Brugere og roller | Delvis | Skeln mellem person, login og medlemskab. Invitér en eksisterende person uden dublet. Understøt kombinerede roller og skrivebeskyttet »Vis som«. Bevar adgangsgrænser ved direkte kald. Administration bruger React. |
| Discipliner og resultater | Beta / delvis | Gruppeadmin kan definere lokale discipliner, serieformat og version. Bevar historiske formater. Stort begyndelsesbogstav og Militær hurtigskydning. Skytte og autoriseret træner kan indberette med løbende total. Riffeludvidelse er en mulighed uden aftalt katalog. |
| Statistik og krav | Delvis | Dynamisk antal seriegennemsnit uden gentaget skudantal. Periode, historik, seneste resultater, rekord, graf, trend og valgbare udtagelseskrav. Klasse fra fødselsdato og konkurrencekategori. Nationale krav pr. land, sæson, disciplin og klasse. Danske EM/VM-krav fra Skydesport Danmark for 2026/2027. Årlig vedligeholdelse. Trænere og gruppeadmin kan oprette gruppekrav eller kopiere nationale. Avanceret statistik er integreret i React. |
| Aktiviteter og udtagelser | Delvis | Vis relevante aktiviteter på tværs af grupper efter adgang. Oprettelse, særskilt offentliggørelse og åbning af tilmelding. Gem hemmelige udtagelser indtil offentliggørelse, fjern og genvælg skytter uden dubletter. Kontrollér synlighed før frigivelse. |
| Tilmelding og deltagere | Beta / delvis | Forhåndstilmelding reserverer plads, sender notifikation og kræver svar. Frist i dage før start. Vis afventende svar og relevante afslag separat. Bekræftede indgår i den almindelige deltagerliste. Frigiv plads ved afslag. Hold, venteliste, deltagertal, filtrering og CSV. Udelad inaktive profiler fra aktuelle lister. |
| Praktisk information | Delvis | Atletvisning som standard. Træner vælger Ret information. Brug første dags start og sted, tillad særskilt mødetid. Program med valgbare eksisterende samlinger, dokumenter og hjælperrettigheder. Datoer fra aktivitetens periode, danske månedsnavne og 24-timers tider. Redigering er flyttet til React. |
| Transport og overnatning | Beta / delvis | Vis altid transportbehov. Biler, passagerer og pladser. Rejsevalg Bil, Bus, Tog, Fly og Færge med tidszoner og omregning til dansk tid. Knyt værelser til sted og nat, kontrollér kapacitet. Bestillingsoversigt sidst med fælles, egen og manglende svar. Regional samling var et eksempel, ikke en fast dataskabelon. |
| Trænerværktøjer | Beta | Atletoversigt med interaktioner pr. skytte. Instruktion, coaching eller samtale med dato, beskrivelse og rettelser. Interne noter til koordinering i trænerteamet. Versionsstyrede atletaftaler med fælles mål, arbejdspunkter og godkendelse. |
| Kalender og beskeder | Beta / delvis | Delt Google-kalender på egen side og som genvej, månedsvisning og dansk tidszone. Direkte kalenderredigering er et ønske med uafklaret adgang og omfang. Notifikationer, invitation og nulstilling via Performio. Levering og afsender for alle mailtyper kræver særskilt kontrol. |

## Privatliv, adgang og datalivscyklus

Der findes [migrationsfiler](supabase/migrations), [offentlig politik](https://performio.dk/privacy.html) og en [arbejdsgang for oversigtsmail](.github/workflows/retention-digest.yml). Aktiv konfiguration, faktisk håndhævelse og lovlighed er uafklarede ved denne overdragelse.

| Emne | Seneste aftale og status |
|---|---|
| Ansvar og information | Aftalt model er gruppen som dataansvarlig for egne formål, organisationen som administrativ ramme. Faktisk juridisk ansvar, behandlingsgrundlag og databehandleraftaler skal vurderes. Gruppeadmin angiver navn, adresse og gruppemail. Generel politik ved login. Gruppeadmin kopierer udkast og informerer selv. Direkte udsendelse af gruppepolitikken er fravalgt. |
| Medlemsregister | Også medlemmer uden login. Navn, mail, telefon og adresse til kontakt og medlemsadministration, herunder brevpost. Team Pistol leverer årligt navn, mail og adresse til Dansk Skytte Union – Skydesport Danmark for kontingent. Se [forbundet](https://skytteunion.dk/). Informér om interne noter og vis vejledning ved fritekst. |
| Adgang | Gruppens trænere ser som udgangspunkt resultater, også opdateringer under medlemskabspause. Skytten godkender gæstetrænerens resultatadgang og kan særskilt dele seneste godkendte atletaftale. Ingen automatisk adgang til tidligere versioner eller interne noter. |
| Atletaftaler | Team Pistol kræver aftaleforløbet. Ønske om ophør dokumenteres i ny fælles version. Historik bevares for aktive medlemmer og kan ses af gruppens trænere indtil trænerrollen ophører eller aftalen slettes. Godkendelse af en obligatorisk aftale dokumenterer ikke i sig selv frivilligt GDPR-samtykke. |
| Pause | Efter 12 måneder uden genaktivering skal gruppetilknytning, gruppens aftaler og interne noter fjernes efter godkendelse. Bevar personlig profil, egne resultater, data fra andre grupper og deltagelseshistorik efter særskilt regel. |
| Deltagelse | Bevar altid deltagerantal. Anonymisér tidligere deltagere, der ikke længere er aktive, efter to år fra aktivitetens afslutning. Kontrollér at optællingen bevares uden personhenførbare rester. |
| Kontrol og sletning | Daglig automatisk kontrol med besked til systemadministrator og manuel endelig godkendelse af sletning. Under test håndterer kun Emil fuld profilsletning efter direkte verifikation via kontaktlinket på Min profil. Behandl verificerede ønsker straks, uafhængigt af pausefristen. Kontrollér aktiv tidsplan og godkendelseskrav før drift. |
| Backup | Sidst oplyst af ejer var ingen egen backup. Planen er daglig backup med syv dages opbevaring. Leverandørbackup, aktivering, gendannelsestest og håndtering af slettede data ved gendannelse er uafklarede. |

## Videre udvikling

- **A · Avanceret statistik** – implementeret i beta med periode, filtre, trend, nationale krav, gruppekrav og begrundede rettelser.
- **B · Aktivitetsadministration** – implementeret i beta med separate trin for kladde, udtagelser, publicering og tilmelding samt adgang til deltagere, hold, eksport og venteliste.
- **C · Praktisk redigering** – implementeret i beta med mødetider, program, rejser, steder, værelsestildeling, dokumenter og adgang til hjælpere.
- **D · Brugeradministration** – implementeret i beta med gruppe- og organisationsadgang, tilknytning, invitationer, roller, disciplinversioner, klubber, nationale krav og privatliv.
- **Status A–D** – tekniske kontroller bestået, offentliggjort som 974db65. Ejerens praktiske accept og kontrol af reale rettigheder udestår. Se STATUS.md.
- **Før bred lancering** – afklar miljøadskillelse, adgangsrevision, maillevering, retentionsjob, backup og privatliv. Planlæg afgrænsede acceptprøver. Browser og visuel kontrol kræver udtrykkelig godkendelse.
- **Senere muligheder** – flere våbentyper, yderligere nationale krav og redigering af kalender. Ingen fast dato eller aftale om at erstatte hovedsiden endnu.

## Accepttest · rettelsesrunde 1

Implementeret i 6bbb52f og udgivet under beta/ i 2610445. Teknisk kontrol gennemført, praktisk accept udestår. Se STATUS.md for test og afgrænsning.

1. Forfatteren kan slette en trænerinteraktion med bekræftelse, serverkontrol og audit.
2. Kompakt atletliste med foldbare detaljer, markering, filtre, kopiering og eksport.
3. Trænere kan vælge skytte og gruppe og oprette første aftale med eksisterende versions- og godkendelsesflow.
4. Afstande i lukkede disciplinmenuer med antal valgte og automatisk åbning ved søgning.
5. Søgbar kontaktliste i fælles navigation med delingsfiltre og én række pr. person.
6. Hvem har adgang samler grupper og roller efter person-id.
7. Overflødig klubforklaring fjernet. Fejl ved manglende land bevares.
8. Krav vises uden gruppepræfiks. Gruppen kan skelne ens navne.
9. Oprindelige kravfarver knyttes til rang eller placering i hele kravlisten før valg.
10. Sæsoner filtreres efter tilgængelige krav. Gyldigt valg bevares, ellers vælges seneste sæson.
11. Særskilt Maribo-demo med hold, program, møde, rejser, biler, overnatninger, bestilling og hjælpere. Ejeren valgte gruppesynlighed. Lukket for nye tilmeldinger. Testpersonerne er aktive i gruppen og skal gennemgås inden bred lancering.

## Accepttest · rettelsesrunde 2

Kilde 103ebad, udgivelse ccebcfb. Se STATUS.md for test og udestående praktisk accept.

1. Maribo-overførsel godkendt og gennemført med 18 aktive deltagere, fredag og lørdag samt én nat. Eksisterende data, demo og testprofiler bevaret. Se STATUS.md for kontrol og afgrænsning.
2. Faste farver for Top 8 (#EF0000), Top 15 (#00B050) og Top 30 (#000000) i graf og forklaring. Resultater forbliver petrol.
3. Bekræftede skytter vises og eksporteres med almindelige deltagere. Afventende og relevante afslag har egen sektion. Historik bevares.
4. Fælles statusmærker med tekst til deltagere, tilmelding, transport og overnatning. Én ledig plads markeres som begrænset kapacitet.
5. Kronologisk dagsprogram med én datooverskrift og separat tidskolonne, også ved redigering.
6. Rejser sammenlignes med Performios danske visningstidszone efter tidszoneidentitet. Andre zoner og dansk ankomsttid bevares. Ingen ændring af tidsdata.
7. Atletoversigt med tabel og mobilvisning, én række pr. person, gruppespecifikke links og kun kontaktfelter fra my_coach_roster.
8. Administrative niveauer med eksplicit organisations- og gruppevalg, tilbageveje, person- og medlemstabeller og bevaret skytteadministration. Eksisterende adgangsmodel er uændret.

## Kommunikation

Implementeret i e37ca2b og udgivet i beta som 8cd0188. Den fælles Supabase-backend har interne notifikationer, en afgrænset mailkø, otte personlige mailvalg, vigtig markering for praktiske ændringer og en systembeskyttet leveringslog. Resend bruges også til sletningsoversigten. Auth-skabeloner og sikkerhedsmails er uden for mailvalgene. Nye udsendelser er blokeret. Se STATUS.md for testresultater, begrænsninger og opsætning før en særskilt godkendt test. Produktion er ikke aktiveret.
