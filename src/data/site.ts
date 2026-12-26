// Site-wide constants. Single source for brand strings, external links, and
// SEO defaults. Used by the layout, nav, footer, and structured data.

export const site = {
  name: "Darktier Studios",
  legalName: "Darktier Studios, LLC",
  url: "https://darktierstudios.com",
  tagline: "Roll initiative. The dark tier awaits.",
  description:
    "Darktier Studios is Sterling Heibeck's one-person tabletop game studio — board games that punish greed, TTRPGs that leave marks, and the digital tools to run them all.",
  location: "Grand Rapids, MI",
  since: 2013,
  founder: "Sterling Heibeck",
  // External destinations
  gameCrafter: "https://www.thegamecrafter.com/designers/sterling-heibeck",
  ddrPlay: "https://play.google.com/store/apps/details?id=com.darktierstudiosllc.delvedierepeat",
  // EXFIL Legacy's Play listing. Empty until the game is public there; once set,
  // /exfil-legacy swaps "Coming to Google Play" for the store button.
  exfilPlay: "" as string,
  // Default social share image (1200x630), added in the SEO phase.
  ogImage: "/assets/og-default.png",
} as const;

export type NavItem = { label: string; href: string };

export const navItems: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "The Vault", href: "/games" },
  { label: "The Armory", href: "/tools" },
  { label: "Dispatches", href: "/dispatches" },
];
