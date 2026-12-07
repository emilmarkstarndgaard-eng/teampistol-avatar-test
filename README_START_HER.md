# Profilbilleder: test med rigtige Supabase Auth-sessioner

Denne lille hjemmeside er **kun et testværktøj** til TeamPistol-Development. Den bruger Supabase Auth og den private bucket `tp-avatars-dev`. Den skal ikke offentliggøres på den eksisterende Team Pistol-produktionsside.

## Rækkefølge
1. Opret et NYT GitHub-repository til test, fx `teampistol-avatar-test` (GitHub Free Pages kræver normalt et offentligt repository). Ingen rigtige persondata eller secrets må uploades.
2. Kopiér `config.example.js` til `config.js`. Indsæt **Project URL og publishable key fra TeamPistol-Development**, ikke produktionsprojektet. Den offentlige publishable key må ligge i GitHub; service_role/secret må aldrig ligge der.
3. Upload `index.html`, `app.js`, `style.css`, `config.js` til repositoryets rod og aktivér GitHub Pages fra `main` / root.
4. I Supabase Authentication > URL Configuration tilføjes GitHub Pages-testadressens origin som tilladt redirect (til fremtidige loginflows). E-mail/password-login bruger ikke redirect i denne test.
5. Opret/brug dine eksisterende syntetiske Auth-testkonti. Til upload af en atletavatar skal den valgte Auth-konto være knyttet til en **aktiv person** i `tp_next.people.auth_user_id`.
6. Log ind som testatlet. Upload et **syntetisk JPEG** på højst 2 MB. Test derefter **Brug mit eget UUID** og **Prøv at hente billedet**.
7. Log ud, log ind som en træner i en af atletens aktive grupper, og hent billedet med atletens **Auth UUID**. Det skal lykkes.
8. Log ud, log ind som gæstetræner, og prøv samme UUID. Det skal afvises. Test også systemadministrator uden trænerrolle.
9. Kontrollér med en anden almindelig bruger, at vedkommende ikke kan uploade til atletens UUID-sti.

## Vigtigt om testdata
Du har tidligere oprettet testtræner, gæstetræner og administrator. Hvis du endnu ikke har en testatlet med en Auth-konto, skal du oprette den under Authentication > Users og tilknytte dens UUID til den syntetiske Atlet A i `tp_next.people` (se `LINK_ATHLETE_TEMPLATE.sql`). Brug aldrig rigtige atletbilleder i testmiljøet.

## Fortolkning
- En fejl som `Object not found` kan betyde enten manglende fil eller manglende adgang. Test først at filen eksisterer med atletkontoen.
- Gæstetræneren skal ikke kunne hente billeder, selvom gæstetræneren kan læse atletens resultater.
- Test både upload og læsning, og bekræft at en træner ikke kan overskrive atletens billede.
- Dette tester Storage-API'et, men er ikke en fuld penetrationstest eller produktionsgodkendelse.
