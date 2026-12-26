import tailwind from "@tailwindcss/vite";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { modules } from "./modules.mjs";

// Each form keeps its own document, element IDs and lifecycle. Bundle the same
// source as the original pages, with local assets and no duplicate navigation.
mkdirSync("moduler", { recursive: true });
const input = ["index.html"];
for (const [key, [source, title]] of Object.entries(modules)) {
  if (
    [
      "hold",
      "deltagerliste",
      "transport",
      "bestilling",
      "tilmelding",
      "opret",
      "interaktioner",
      "aftaler",
      "hjaelpere",
      "profilvalg",
      "atleter",
    ].includes(key)
  )
    continue;
  const path = "moduler/" + key + ".html";
  const html = readFileSync("../" + source + ".html", "utf8")
    .replace(/<script[^>]+src="navigation.js"[^>]*><\/script>/g, "")
    .replace(/(src|href)="([\w-]+\.(?:css|js))(?:\?[^"]*)?"/g, '$1="../../$2"')
    .replace(
      "</head>",
      '<meta name="robots" content="noindex"><link rel="stylesheet" href="../module.css"></head>',
    )
    .replace(/<title>.*?<\/title>/, "<title>" + title + " – Performio</title>");
  writeFileSync(path, html);
  input.push(path);
}
export default {
  plugins: [
    tailwind(),
    {
      name: "performio-forms",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/shared.js"))
          return code.replace(
            "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm",
            "@supabase/supabase-js",
          );
      },
    },
  ],
  resolve: { dedupe: ["@supabase/supabase-js"] },
  server: { fs: { allow: [".."] } },
  build: { rollupOptions: { input } },
};
