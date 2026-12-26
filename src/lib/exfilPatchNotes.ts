// Build-time loader for the EXFIL Legacy patch notes.
//
// One Markdown file per version released on Google Play goes in
// src/data/exfil-patch-notes/, named by the app's versionName (e.g. 1.0.0.md) and
// opening with "# EXFIL Legacy <version>". The folder doesn't exist until the first
// release; until then the list is empty and the game page hides its link.
import { loadPatchNotes, type MarkdownModule, type PatchNotes } from "./patchNotes";

export type { PatchNotes };

const modules = import.meta.glob<MarkdownModule>("../data/exfil-patch-notes/*.md", { eager: true });

/** Every version's notes, newest first. */
export const getPatchNotes = (): Promise<PatchNotes[]> => loadPatchNotes(modules, "EXFIL Legacy");
