# Performio · overdragelse til ChatGPT og Codex

Læs fra [beta/navigation](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test/tree/beta/navigation). [Arbejdsregler](AGENTS.md) · [Plan og beslutninger](ROADMAP.md) · [Byggevejledning](beta/README.md).

## Aktuel version

Performio er i testfasen. Den oprindelige hjemmeside og React-betaen er tilgængelige parallelt ifølge seneste udgivelseskontrol. Betaen har fælles navigation, direkte adresser uden .html og React-komponenter til alle fire tidligere indlejrede formularområder. Der er ikke dokumenteret en endelig produktionsgodkendelse.

| Miljø | Adresse og afgrænsning |
|---|---|
| Offentlig hovedside | [https://performio.dk/](https://performio.dk/) på GitHub Pages fra main. Selvstændigt produktionsmiljø med isoleret database er uafklaret. |
| Offentlig beta | [https://performio.dk/beta/](https://performio.dk/beta/) med samme backend. Ændringer her kan påvirke rigtige brugere. |
| Lokal test | [http://127.0.0.1:4188/beta/](http://127.0.0.1:4188/beta/) ved hidtidig lokal testserver. [http://localhost:4173/beta/](http://localhost:4173/beta/) ved Vite preview efter bygning. Kun tilgængelige med lokal server. |
| Særskilt online testside | Uafklaret. GitHub Pages blev oprindeligt brugt til test. En separat aktiv testadresse er ikke dokumenteret. |

### GitHub

- [Repository](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test) · [main](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test/tree/main) indeholder det oprindelige site og bygget beta. Seneste registrerede udgivelse er [8cd0188](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test/commit/8cd0188).
- [Betaens kildekode](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test/tree/beta/navigation/beta) bruger også filer i roden. Ved særskilt aftalt betaudgivelse kopieres kun indholdet af beta/dist til beta/ på main. Bevar ældre versionsmærkede filer til åbne faner. Flet ikke udviklingsgrenen direkte ind i main.
- [Historisk del 21](docs/del-21-skytteadministration.md) stammer fra codex/del-21-skytteadministration. Andre codex/* og fix/* er opgavegrene. Ingen separat releasegren er bekræftet.

### Supabase

| Projekt | Formål |
|---|---|
| [TeamPistol-Development](https://supabase.com/dashboard/project/jclhpdsfyfdojeeptbfr) · [API](https://jclhpdsfyfdojeeptbfr.supabase.co) | Performio, Auth, skemaet tp_next, privat billedlager tp-avatars-dev og funktioner til bl.a. invitationer. Projektreference fra config.js og miljønavn fra udviklingsdokumentationen. |
| [woowctivebukuxuchxkr](https://supabase.com/dashboard/project/woowctivebukuxuchxkr) | Ifølge ejerens oplysninger ranglister fra to sæsoner til bl.a. klubkataloget. Projektnavn og løbende synkronisering er uafklarede. |
| Separat produktion | Projektreference og eventuel adskillelse er uafklaret. |

[Den oprindelige testvejledning](README_START_HER.md) beskriver avatartesten. Den er historisk. Projektindstillinger og aktive job er ikke genkontrolleret ved overdragelsen.

## Seneste implementering og tidligere kontrol

### Kommunikation · beta

Kilde e37ca2b på beta/navigation og udgivelse 8cd0188 på main. Kun beta/ blev opdateret på Pages. Alle 11 udgivne filer matchede buildet ved HTTP-kontrol. Supabase-projektet er fælles. Den [nye migration](supabase/migrations/20261228120000_communication.sql) er anvendt. Begge hjemmesiders fremtidige gemte handlinger kan udløse interne beskeder. Der blev ikke kørt en historisk indlæsning eller sendt testmails. Auth, de 13 skabeloner og SMTP blev ikke ændret.

- [Profil](https://performio.dk/beta/min-profil/) gemmer otte valg. Fravalg gælder også ved vigtige ændringer. En træner kan i aktivitetsadministration markere egne seneste ændringer i program, kørsel og overnatning inden for 30 minutter. Uden eksplicit fravalg kan disse ændringer give mail. Aflysning er særskilt fra lukning for tilmelding og giver en intern besked. Afprøv kun på en aktivitet til test.
- Eksisterende user_notifications og activity_notification_outbox genbruges. Interne beskeder, modtagerrelationer og køjob oprettes i samme transaktion. Nye ubesvarede forhåndstilmeldinger tjekkes hvert kvarter i sidste døgn, tidligst en time efter invitationen. Trænerinteraktioner og resultater giver ingen beskeder. Aftaletekst indgår aldrig i mailen.
- [Systemadministration](https://performio.dk/beta/mere/?vis=brugere&niveau=system) → Kommunikation viser accepterede og leverede separat. Brugerens mailprogram og Supabase Auth er uden for loggen. Blokerede job frigives ikke automatisk senere. Udsendelse forsøges højst fem gange med voksende intervaller, tre minutters lås og samme Resend-idempotensnøgle. Serveren kontrollerer aktiv adgang, svarstatus og præferencer igen. Ændringer af samme type i én transaktion samles. Nærtliggende program-, transport-, overnatnings- og aktivitetsændringer samles også i mailkøen.
- Udgivet tp-communication og tp-retention-digest med [fælles skabelon](supabase/functions/_shared/mail.ts). Sletningsoversigten bevarer særskilt godkendelse, tidsplan og idempotens. Modtager og mailto-kontakt til profilsletning ligger i performio_mail.config under admin. Kaldet til privacy_contact giver den aftalte kontakt til en bruger med profil. Sletningsanmodning starter stadig i eget mailprogram, efterfulgt af manuel verifikation. Gruppens politik er fortsat kun til kopiering. Ingen nye administrative udsendelser.

**Drift og begrænsninger**

1. Nye mails er spærret. Der er intet produktionsvalg i den nye worker. Begge cron-job er registreret, men minuttjekket laver ingen HTTP-kald uden et kvalificeret job og serveropsætning. Ingen tilladte testpersoner. Eksisterende aktiviteter fra før installation og demo-/testtitler er udelukket fra aktivitetsmail. Test altid med særskilt ny syntetisk aktivitet og kontrolleret konto.
2. Kun efter særskilt godkendelse af en testmail kan driftsansvarlig opsætte COMMUNICATION_MODE=test, COMMUNICATION_TEST_ALLOWLIST med den godkendte adresse og COMMUNICATION_JOB_SECRET på Edge. Registrér præcis person og bekræftet Auth-adresse i den private performio_mail.test_recipients. Genbrug PRIVACY_NOTICE_RESEND_API_KEY med rettigheder til mail.performio.dk. Automatisk testkørsel kræver pg_net og samme hemmelighed på mindst 32 tegn under worker_secret i den private konfiguration. Ingen værdier i Git eller klienten. Fjern tilladelserne igen efter test.
3. Resend-webhook kræver RESEND_WEBHOOK_SECRET og https://jclhpdsfyfdojeeptbfr.supabase.co/functions/v1/tp-communication/webhook med email.delivered, email.bounced, email.failed og email.suppressed. Ingen ekstern webhooklevering verificeret. En accept er ikke dokumentation for levering.
4. Supabase Auth settings viste e-mail. Recovery peger på https://performio.dk/reset.html (HTTP 200). reset.js håndterer recovery og invite. Invitationer benytter INVITE_REDIRECT_URL eller Supabase-standard. Den faktiske værdi, redirect-tilladelsesliste, sikkerhedsmails, kliksporing, nøgler, afsendergodkendelse og planlagt digest-afvikling er ikke verificeret. DNS viste SPF på send.mail.performio.dk og DKIM på resend._domainkey.mail.performio.dk. Ingen DMARC TXT fundet på _dmarc.mail.performio.dk eller _dmarc.performio.dk. Kontrollér igen hos DNS-udbyderen.

**Kontrol**

Build, Node-komponentprøver inkl. 107 tidligere kaldnavne, Deno-typekontrol og simuleret Resend med skabeloner, escaping, signatur, tidsvindue, netværksfejl og 429 bestod. [SQL-prøver](supabase/tests/communication.sql) og tidligere adgangstest bestod med rollback, også to samtidige gennemløb med forskellige syntetiske profiler. Dækkede bl.a. rollegrænser, RLS, kladder, udtagelser, indstillinger, frister, aflysning, samkørsel, aftaler, samling, genforsøg og statusrækkefølge. Samme job blev forsøgt hentet to gange under lås. Samtidige eksterne leveringer er ikke testet. Uautoriserede HTTP-kald til begge funktioner og usigneret webhook gav 401. Tom kø og tom tilladelsesliste bekræftet. Vite advarer fortsat om en samlet JS-fil over 500 kB. Ingen browsertest.

Emil kan ændre et mailvalg, genindlæse profilen og kontrollere valget. Brug en lukket testgruppe med egne testprofiler til kladde, udtagelse, svar og ændret program. Kontrollér indbakke, links, blokering i log og manglende logadgang som skytte. Brug ingen rigtige medlemmer. Undlad at aktivere udsendelser under denne prøve.

### Accepttest · rettelsesrunde 2

- Kilde 103ebad, betaudgivelse ccebcfb. Kun beta/ på main. Alle 11 filer matchede buildet ved HTTP-kontrol. [Administration](https://performio.dk/beta/mere?vis=brugere) bruger niveau og valg i adressen. Hver visning kontrollerer valget mod de tilladte organisationer og grupper. Systemrollen vises for den aktuelle systemadministrator. Der findes ingen eksisterende tilladelse i denne grænseflade til at tildele systemroller. Den særskilte skytteadministration gælder trænergrupper uden gruppeadministration.
- Build, git diff --check og node check-react.mjs bestod. 107 oprindelige kaldnavne genfundet. Node-prøver omfattede bl.a. svarstatus, unikke deltagere, eksportantal, rollevisninger og ugyldigt gruppevalg, administratorhandlinger, navnesammenfald, kontaktfelter fra træneroversigten, tidszoner, sommertid, datogruppering og kravfarver. Kun læseadgang i Supabase. Ingen migrationer eller nye rettigheder. reply_to_event_preregistration registrerer allerede bekræftede i event_participants. pending_event_seats tæller kun ubesvarede gyldige reservationer. Holdvalg følger fortsat den normale arbejdsgang.
- Ingen browser, visuel test, loginprøve, mails eller notifikationer. Praktisk accept udestår for mobil og desktop, især skift mellem roller og grupper, medlemsredigering, tilmelding gennem hold, transport og overnatning, eksportens indhold samt grafens læsbarhed.

#### Maribo · godkendt og gennemført

[Original](https://performio.dk/beta/aktiviteter?id=322ac607-b6c0-4671-b887-398bd94dbb63) og [demo](https://performio.dk/beta/aktiviteter?id=91d5bece-56f6-4eeb-b7b3-5ef59cdbe5d9) blev kontrolleret før overførsel. Kun originalen fik nye data. Originalen har åben synlighed og tilmelding, frist 22. januar 2027 kl. 01.59, periode 29.–31. januar kl. 01.59 dansk tid. Bevaret ved overførsel er to tilmeldinger for profiler på pause, tilhørende dage og discipliner, tre AIR10-hold med to eksisterende pladstildelinger samt Maribo B&B med værelser 12, 237 og 238 og to eksisterende værelsestilknytninger. Lørdag kl. 09.00 er fyldt (1/1). Ændring af slutdato eller tid aktiverer log_event_date_change og opretter notifikationer.

Efter særskilt godkendelse og prøvekørsel med rollback er 15 aktive skytter og tre trænere tilføjet originalen. Fredag fik holdene 8 og 7 nye tilmeldinger. Lørdag er tilføjet som aktivitetsdag med finaler og hjemrejse. Ti programpunkter, tre holdlinks, mødetid og to rejseetaper. Tre biler med 5, 5 og 4 passagerer. Én mangler kørsel. Natten 29.–30. januar har fem ekstra trepersonersværelser på Maribo B&B. Trænervalg til test giver 15 fælles, to egne og ét manglende svar. Trænervalg låser deltagernes eget overnatningsvalg, indtil de fjernes. Ingen personlige svar, særskilte udtagelser eller hjælperrettigheder oprettet.

Efterkontrol i fælles Supabase viste 18 aktive deltagere, uændret synlighed og tilmeldingsstatus samt nul notifikationer og køposter. Ingen migration eller ny udgivelse. Testfordelingen er ingen faktisk rejse- eller hotelreservation. Demo og testprofiler er bevaret. Oprydning kræver særskilt godkendelse.

### Accepttest · rettelsesrunde 1

- Kilde 6bbb52f, betaudgivelse 2610445. Kun beta/ ændret på main. Alle 11 udgivne filer matchede buildet ved HTTP-kontrol. [Kontakter](https://performio.dk/beta/kontakter) har egen indgang. Se ROADMAP.md for alle 11 punkter.
- Migration [20261227090000](supabase/migrations/20261227090000_acceptance_coaching_and_seasons.sql) anvendt i fælles tp_next. Den tidligere aftalevisning og React kunne arbejde med eksisterende versioner, men manglede oprettelse af første aftale. Ny create_athlete_agreement opretter aftale og første version samlet. delete_coach_interaction kræver forfatter og aktuel træneradgang. Begge handlinger logges. available_qualification_seasons genbruger adgangsreglerne for krav. Kontaktlisten bruger eksisterende shared_contact_book.
- Build, git diff --check og node check-react.mjs bestod inkl. 107 tidligere kaldnavne, syntetisk React-rendering, kontaktgruppering, tom aftaleliste, afstande, farver og tom sæsonliste. [SQL-prøve](supabase/tests/acceptance_coaching.sql) bestod med rollback. Kontrollerede delte felter, direkte tabeladgang som skytte, udenforstående, træneradgang, forkert gruppe, version 1 og 2, afvisning af anden forfatter og audit.
- [Maribo-demo](https://performio.dk/beta/aktiviteter?id=91d5bece-56f6-4eeb-b7b3-5ef59cdbe5d9) 29.–31. januar 2027 er efter ejerens præcisering synlig i Team Pistol på den fælles backend. Tilmelding lukket. Den oprindelige aktivitet blev kun læst. 18 syntetiske skytter og 3 trænere uden login eller kontaktdata. 13 tilmeldte, 3 udtagne og 3 trænere deltager. Af fem forhåndstilmeldinger er tre bekræftet, én afvist og én ubesvaret. Kontrolleret 6/6, 5/8 og 5/8 på holdene, 13 passagerer i fem biler, én mangler kørsel, 29 tildelinger over to nætter i fem trepersonersværelser, ingen overbelægning. Ingen beskeder i notifikationer eller aktivitetskø ved oprettelse.
- Demoen er vedvarende. De 21 aktive profiler med præfikset [M27] kan også fremgå af gruppens øvrige lister. Før oprydning skal aktivitets-id, præfiks, deltager-, træner- og forhåndstilmeldingsrelationer sammenholdes. Stop ved nye relationer, login, virkelige data eller afvigende antal. Afprøv særskilt godkendt oprydning med rollback først. Slet aldrig alene efter navn.
- Ingen browser eller visuel test i denne runde. Afprøv manuelt mobilvisning, eksport, sletningsdialog, aftalegodkendelser, delingsændringer, kravvalg og demoens deltager-, transport- og overnatningsoversigter med passende roller.

### Tidligere udgivelser

- 80f1a28 flyttede avanceret statistik, aktivitetsadministration, praktisk redigering og brugeradministration til React. Kun Google Kalender bruger stadig iframe. Ingen databaseændringer. [Statistik](https://performio.dk/beta/statistik?vis=analyse) og [brugeradministration](https://performio.dk/beta/mere?vis=brugere). Åbn administration og praktisk information fra den konkrete aktivitet.
- 974db65 udgav otte indgange og to versionsmærkede filer under beta/. Alle ti filer matchede buildet ved HTTP-kontrol. De ældre filer er bevaret. Build, git diff --check og node check-react.mjs bestod. 107 direkte kaldnavne fra de tilhørende oprindelige scripts blev genfundet. Syntetiske Node-kontroller dækkede bl.a. synlighed, kladde, tilmelding, adgangsafvisning, datoer, filtre, serier og ruteindgange. Ingen browser, live-login, mails eller dataændringer i test.
- 24b52bc flyttede gruppekrav, aktivitetshjælpere og de resterende profilindstillinger til React. Sletningsanmodning via mail er bevaret.
- 5a7462f flyttede bl.a. tilmelding, praktisk læsevisning, atletoversigt, interaktioner, hold og atletaftaler. f173a6f udvidede bl.a. transport, bestillinger, profil og statistik.
- Den forrige beta-build bestod. Simuleret browserforløb bestod ved 375 og 1280 px med forskellige roller. Der blev bl.a. kontrolleret disciplin og klasse ved lagring, hjælperrettigheder, validering og mail-link. Alle 27 byggede filer matchede udgivelsen. Det dokumenterer hverken live-adgangskontrol eller fuld rolletest på begge bredder.
- Del 21 dokumenterer tilbagerullede databaseprøver, 17 simulerede handler-scenarier, fire mobilscenarier og afvisning uden login. Se delrapporten for afgrænsning. Brugeren bekræftede senere en invitation til en eksisterende profil efter gensendelse.


## Kendte problemer og næste skridt

1. Ejerens praktiske og visuelle accept udestår. Brug syntetiske profiler. Kontrollér filtre, krav, historik og rettelser, kladde og publicering, hold, venteliste, eksport, frister, program, rejser, dokumenter og værelser samt adgang ved forskellige roller, medlemsændringer og invitation til en kontrolleret adresse.
2. Kontrol af kaldnavne dækker ikke alle argumenter, RLS eller maillevering. Datoer, grunddata og sted gemmes fortsat via separate kald. Ved delvise fejl skal gemte værdier kontrolleres før gentagelse. Heller ingen garanti for fuld visuel funktion på alle skærmstørrelser.
3. Tidligere fejl med loginblink, inaktive deltagere og invitationslevering er behandlet. Ingen ny bekræftet reproduktion foreligger. Del 21 efterlod en praktisk invitationstest med ren trænerrolle og en sikkerhedsrevision. Gæstetræneradgang har siden fået en brugerflade. Fuld live-kontrol udestår.
4. Afklar driftsmiljø, backup, aktive slettejob, godkendelsesflow, mailopsætning og juridisk vurdering før bred lancering. Se [planen](ROADMAP.md). Der foreligger ingen samlet verificeret fejlliste.
