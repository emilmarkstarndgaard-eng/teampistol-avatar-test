# Performio

## Design og brugervenlighed

Gør Performio så overskueligt og brugervenligt som muligt. Brugeren skal hurtigt kunne se, hvor de er, hvad der er relevant, og hvad de kan gøre. Følg reglerne her, når du tilføjer eller ændrer brugerfladen.

- **Design til mobil først.** Gør de vigtigste oplysninger og handlinger lette at finde og bruge på en smal skærm. Giv trykflader luft, og undgå vandret rulning i almindelige visninger.
- **Vis det vigtigste først.** Vis brugerens valgte klubber og discipliner i en kort oversigt. Gør lange kataloger søgbare, og vis dem, når brugeren vil tilføje noget. Bevar brugerens valg under søgning.
- **Hold oversigter rolige.** Vis f.eks. navn, status og roller i medlemslisten, og saml ændringer bag én tydelig redigeringshandling. Vis, hvad der sker, når en handling er gemt eller afvist.
- **Brug den fælles navigation.** Brug Performios fælles navigationslinje på indloggede sider, og hold loginsiden enkel uden menu.
- **Tilpas visningen til bruger og data.** Vis kun relevante handlinger for brugerens rolle. Vis det faktiske antal serier for den valgte disciplin, og forklar, hvad der mangler, hvis en visning er tom.
- **Skriv kort og tydeligt på dansk.** Brug genkendelige ord og synlige feltnavne. Udelad gentagelser og oplysninger, der allerede er tydelige i konteksten.
- **Genbrug kendte mønstre.** Genbrug projektets knapper, formularer og statusvisninger, så samme handling ser ud og fungerer ens på tværs af sider.

- **Begræns datovalg under aktiviteter.** Brug en menu med datoerne fra aktivitetens start- til slutdato. Begræns valgene yderligere, hvor f.eks. kun aktive overnatningsnætter kan vælges. Aktivitetens egen periode og frister har selvstændige datofelter.
- **Skriv månedsnavnet i viste datoer.** Brug fx 1. januar 2027. Bevar standardværdier i datofelter og maskinlæsbare formater i dataudveksling.
- **Brug 24-timersformat.** Vis og indtast klokkeslæt i 24-timersformat på alle sider.

## Arbejdsdeling og forbrug

- ChatGPT står for analyse, fejlfinding, kravspecifikation og planlægning. Codex implementerer den aftalte opgave. En diskussion eller et forslag er ikke en bestilling på kode.
- Læs [STATUS.md](STATUS.md) og den relevante del af [ROADMAP.md](ROADMAP.md). Genbrug konteksten. Søg målrettet i relevante filer og begræns værktøjsoutput. Undgå brede kodegennemgange, gentagne opslag, ekstra agenter og fulde testkørsler uden behov.
- Hold ændringerne inden for bestillingen. Ved manglende krav eller behov for ny fejlanalyse skal du beskrive den konkrete afklaring til ChatGPT. Gæt ikke.
- Opdatér status, testresultater, åbne punkter og relevante beslutninger i projektdokumentationen i samme ændring. Skeln mellem aftalt, implementeret, testet og udgivet. Bevar delnumre og markér huller som uafklarede.

## Test og sikkerhed

- Ingen browserbaseret eller visuel test uden udtrykkelig godkendelse. Det gælder også headless Chromium, Playwright, beta/smoke.py, skærmbilleder og visuelle forhåndsvisninger. En implementeringsbestilling giver ikke i sig selv denne tilladelse.
- Vælg den mindste relevante ikke-visuelle kontrol. Ved godkendt UI-test kontrolleres vigtigste arbejdsgang på mobil og desktop samt relevante roller, fejl og tomme tilstande. Angiv hvilke kontroller der udestår.
- Arbejd med syntetiske data og simulerede tjenester. Beta deler backend med det offentliggjorte site. Ingen testmails til medlemmer eller ændringer af virkelige persondata. Undgå personoplysninger, tokens, private nøgler og sessionsdata i Git, logs og eksempler.
- Håndhæv adgang på serversiden med RLS og kontrollerede funktioner. Kontrollér person, gruppe, medlemsstatus, rolle, samtykke og gyldighed efter den konkrete regel. Skjulte knapper er ikke adgangskontrol. Hold privilegerede nøgler på serveren.
- Bevar person-id, historik, relationer og data på tværs af grupper. Undgå dubletter. Brug transaktioner og validering ved sammenhørende ændringer. Kontrollér projekt, sikkerhedskopi og mulighed for tilbagerulning før indgreb med risiko for datatab.
- Brug beta/navigation til betaens kildekode. Kontrollér Git-status og medtag kun opgavens filer. Bevar andres ændringer. Udfør kun migrationer, sletninger, mailudsendelse og udgivelser efter konkret bestilling. Et push til main kan udløse GitHub Pages.
