import tailwind from "@tailwindcss/vite";
export default {
  plugins: [tailwind()],
  resolve: { dedupe: ["@supabase/supabase-js"] },
  server: { fs: { allow: [".."] } },
};
