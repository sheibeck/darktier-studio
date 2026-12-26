// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import icon from "astro-icon";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

// The canonical production origin. All absolute URLs (canonical, OG image,
// sitemap) derive from this. Firebase Hosting serves the static `dist/` output.
export default defineConfig({
  site: "https://darktierstudios.com",
  trailingSlash: "ignore",
  // Astro 7's default ("jsx") drops the space where a line of text ends right
  // before a link or bold word. `true` keeps it.
  compressHTML: true,
  build: {
    // Emit `about.html` rather than `about/index.html` — cleaner on Firebase Hosting.
    format: "file",
  },
  vite: {
    // Tailwind v4 is compiled ONLY for the Burning Banners island's own
    // scoped stylesheet (src/styles/armory-bb-tailwind.css). No global
    // Tailwind entrypoint exists anywhere in the build.
    plugins: [tailwindcss()],
  },
  integrations: [
    sitemap({
      // /admin is a private editor and /dispatch-shell is a template — keep both
      // out. Blog posts have their own live sitemap at /dispatches/sitemap.xml.
      filter: (page) => !page.includes("/admin") && !page.includes("/dispatch-shell"),
    }),
    icon({
      include: {
        ph: ["*"],
      },
    }),
    // React powers the /admin island, the live public catalog components,
    // and the /armory in-site companion apps.
    react({ include: ["**/admin/**", "**/live/**", "**/components/armory/**"] }),
  ],
});
