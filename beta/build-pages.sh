#!/bin/sh
set -eu
npm run build -- --base=/beta/
for path in kontakter min-profil statistik aktiviteter kalender indberet mere notifikationer; do
  mkdir -p "dist/$path"
  cp dist/index.html "dist/$path/index.html"
done
