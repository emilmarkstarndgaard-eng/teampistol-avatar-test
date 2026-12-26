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

- [Repository](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test) · [main](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test/tree/main) indeholder det oprindelige site og bygget beta. Seneste registrerede udgivelse er [974db65](https://github.com/emilmarkstarndgaard-eng/teampistol-avatar-test/commit/974db65).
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
