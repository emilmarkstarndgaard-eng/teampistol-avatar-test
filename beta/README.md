# Performio Beta

Kildekoden ligger i mappen beta på grenen `beta/navigation`. Den bruger også filer i rodmappen. GitHub Pages serverer kun den byggede udgave fra mappen beta på main.

## Byg og test

Kør i beta med Node 24 og npm.

```sh
npm ci
sh build-pages.sh
node check-react.mjs
npm run preview -- --port 4173
```

Kun efter særskilt godkendelse af browsertest kan du køre i en anden terminal med Python, Playwright og Chromium installeret.

```sh
BETA_URL=http://localhost:4173/beta/ python smoke.py
```

Testen forudsætter Chromium på /usr/bin/chromium. Den simulerer Supabase og kalenderen i browseren. Manuel brug af sitet benytter den eksisterende database.

## Sider og formularer

Alle interne sider bruger React. Google Kalender er fortsat ekstern. Statistik bruger Results og Progress, aktivitetsadministration bruger Manage, praktisk redigering bruger EditPractical og Documents, og brugeradministration bruger Admin og AdminSettings. Controls indeholder fælles felter, forespørgsler og handlinger. modules.mjs bevarer eksisterende links. Der genereres ingen HTML-formularer fra rodmappen.

Node-kontrollen bruger syntetiske forespørgselsresultater og Reacts serverfunktioner uden browser eller netværk. Den sammenholder også kaldnavne med det oprindelige site. Det beviser ikke, at alle argumenter eller rettigheder fungerer i drift.

Ved nye ruter skal `build-pages.sh` opdateres til direkte links på GitHub Pages. Udgiv kun filerne fra dist under beta/ på main. Bevar tidligere versionsmærkede filer, så eksisterende browserfaner fortsat virker.
