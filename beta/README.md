# Performio Beta

Kildekoden ligger i mappen beta på grenen `beta/navigation`. Den bruger også filer i rodmappen. GitHub Pages serverer kun den byggede udgave fra mappen beta på main.

## Byg og test

Kør i beta med Node 24 og npm.

```sh
npm ci
sh build-pages.sh
npm run preview -- --port 4173
```

Kør i en anden terminal med Python, Playwright og Chromium installeret.

```sh
BETA_URL=http://localhost:4173/beta/ python smoke.py
```

Testen forudsætter Chromium på /usr/bin/chromium. Den simulerer Supabase og kalenderen i browseren. Manuel brug af sitet benytter den eksisterende database.

## Sider og formularer

React håndterer navigation, aktivitetsoversigt, deltagere, dokumenter, transport, bestillingsoversigt, indbakke, profil og resultatoversigt. `modules.mjs` indeholder også de formularer, der genbruges fra rodmappen. Vite genererer en separat HTML-indgang pr. indlejret formular, så hvert dokument har sine egne element-id'er og hændelser. `Tools.jsx` håndterer størrelse og interne links. Tilmelding, transport, bestilling, oprettelse af aktiviteter, deltagerlister, læsevisningen af praktisk information, atletoversigt, trænerinteraktioner og atletaftaler bruger React. Hjælpere, gruppekrav og alle profilindstillinger bruger også React. Redigering af praktisk information, avanceret statistik, aktivitetsadministration og brugeradministration genbruger de oprindelige formularer.

Ved ændringer i rodmappens formularer skal de pågældende kilder også opdateres på udviklingsgrenen, før betaen bygges igen. Ved nye ruter skal `build-pages.sh` opdateres til direkte links på GitHub Pages. Udgiv kun filerne fra dist under beta/ på main. Bevar tidligere versionsmærkede filer, så eksisterende browserfaner fortsat virker.
