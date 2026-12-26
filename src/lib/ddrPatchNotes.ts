// Build-time loader for the Delve, Die, Repeat patch notes.
//
// One Markdown file per released version lives in src/data/ddr-patch-notes/,
// named by the game's exact versionName (e.g. 2.1.0.md). The game repo
// (mazeworld: tools/patch-notes.mjs --site) writes these on each release; the
// format is documented in mazeworld's docs/patch-notes/README.md. Every file
// opens with "# Delve, Die, Repeat <version>". The pages render that title
// once, as the page heading, and strip it from the body so it never shows twice.

import { loadPatchNotes, type MarkdownModule, type PatchNotes } from "./patchNotes";

export type { PatchNotes };

const modules = import.meta.glob<MarkdownModule>("../data/ddr-patch-notes/*.md", { eager: true });

/** Every version's notes, newest first. */
export const getPatchNotes = (): Promise<PatchNotes[]> => loadPatchNotes(modules, "Delve, Die, Repeat");
