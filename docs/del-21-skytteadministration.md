# DEL 21 · Skytteadministration

Testmiljøet bruger GitHub Pages fra `main` og Supabase-projektet TeamPistol-Development. Migration `20261210230802_coach_athlete_administration` og Edge Function `tp-admin-invite` v7 er anvendt på udviklingsprojektet.

- Trænere kan oprette skytter uden login og sende invitation til en ny skytte i egne aktive grupper.
- En eksisterende skytte kan tilføjes med samme person-id, hvis vedkommende er aktiv skytte i en aktiv gruppe i samme organisation og aldrig har haft et medlemskab i målgruppen. Et eksisterende medlemskab kan håndteres af gruppeadministratoren.
- Kandidatlisten viser navn og bruger en intern personreference til handlingen. Adgangen følger den aktive trænerrolle og det aktive medlemskab. Tilføjelsen logger aktør, skytte og målgruppe.
- Kontolink til en eksisterende person kræver systemadministrator. Invitation bruger fortsat det eksisterende mailflow med kompensation ved efterfølgende databasefejl.
- Organisationsadministratorer kan tildele gruppeadministratorrollen til gyldige medlemmer af egen organisation. Slutdatoen for organisationsmedlemskabet er inklusiv.

## Verificeret

- Syntetiske databasefixtures i udviklingsprojektet blev rullet tilbage. Trænerens oprettelse og tilføjelse bestod. Dublet, pause, forkert gruppe og forsøg på rolletildeling blev afvist. Audit og genbrug af person-id blev kontrolleret. Gæstetræner, skytte og anonym havde ingen træneradgang. Organisationsadministration på slutdatoen bestod. Fremtidige og tilbagekaldte roller gav ingen adgang.
- 17 scenarier for Edge Function-handleren med simuleret Supabase og mail bestod. Det omfattede manipuleret gruppe, rolle, personlink, input og session. Den udrullede funktion returnerede HTTP 401 ved kald uden login.
- Fire mobilscenarier i Chromium med simuleret API bestod for træner, skytte, gruppeadministrator og kombinerede roller.
- Datatællingen var 13 personer, 151 resultater og 888 serier både før og efter.
- Supabase Advisors viste tre yderligere advarsler for de tre nye RPC'er, som bevidst kan kaldes af `authenticated` og kontrollerer aktiv gruppe-, organisations- og træneradgang. `anon` har ingen execute-adgang til de nye RPC'er. Øvrige security- og performance-antal var uændrede, og health viste ingen fund.

## Praktisk accept

Log ind på testwebstedet med en aktiv trænerkonto uden gruppe- eller systemadministration. Kontrollér genvejen **Skytteadministration**, gruppelisten, oprettelse uden brugerkonto, tilføjelse af en eksisterende skytte og invitation med en e-mailadresse, du kan åbne. Test login via mailen. Kontrollér derefter med en almindelig skyttekonto, at genvejen mangler, og at direkte adgang til administrationssiden afvises.

Den praktiske coach-only mail- og loginrunde, gæstetrænerens UI til resultattilladelser og en fuld sikkerhedsrevision af de historiske funktioner står åbne.
