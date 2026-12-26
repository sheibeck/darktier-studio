// Shared build-time loader for the games' patch notes. import.meta.glob needs a
// literal path, so each game has its own small file (ddrPatchNotes.ts,
// exfilPatchNotes.ts) that passes its Markdown files in here.

export interface MarkdownModule {
  compiledContent: () => Promise<string>;
  getHeadings: () => { depth: number; slug: string; text: string }[];
}

export interface PatchNotes {
  version: string;
  /** The file's own h1 text, e.g. "Delve, Die, Repeat 2.1.0". */
  title: string;
  /** Rendered HTML of the notes, minus the leading h1. */
  html: string;
}

/** Semver-ish compare: numeric major.minor.patch, then a release beats its pre-releases. */
function compareVersions(a: string, b: string): number {
  const [aCore, aPre = ""] = a.split("-", 2);
  const [bCore, bPre = ""] = b.split("-", 2);
  const aParts = aCore.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const bParts = bCore.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
    const d = (aParts[i] ?? 0) - (bParts[i] ?? 0);
    if (d !== 0) return d;
  }
  if (aPre === bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  return aPre.localeCompare(bPre, "en", { numeric: true });
}

/** Every version's notes, newest first, from one game's Markdown files (named <version>.md). */
export async function loadPatchNotes(modules: Record<string, MarkdownModule>, game: string): Promise<PatchNotes[]> {
  const notes = await Promise.all(
    Object.entries(modules).map(async ([path, mod]) => {
      const version = path.split("/").pop()!.replace(/\.md$/, "");
      const h1 = mod.getHeadings().find((h) => h.depth === 1);
      const html = (await mod.compiledContent()).replace(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>\s*/, "");
      return { version, title: h1?.text ?? `${game} ${version}`, html };
    }),
  );
  return notes.sort((a, b) => compareVersions(b.version, a.version));
}
