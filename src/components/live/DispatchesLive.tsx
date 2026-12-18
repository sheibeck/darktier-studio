import { useEffect, useState } from "react";
import type { NewsPost, NewsTag } from "../../lib/types";
import { markdownExcerpt, newsDateLabel, newsTagClass } from "../../lib/display";
import { readVisible } from "../../lib/firebase.read";

/** The feed fields the home page bakes in at build time (see src/lib/dispatches.ts). */
export interface DispatchCard {
  slug: string;
  title: string;
  date: string;
  tag: NewsTag;
  author: string;
  excerpt: string;
  link: string | null;
  /** "admin" = Firestore `news`; "file" = src/data/dispatches/*.md (not in Firestore). */
  source: "admin" | "file";
}

const byDate = (a: DispatchCard, b: DispatchCard) =>
  String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title);

// Home "Dispatches" feed (latest five, newest first). SSR from `initial`, then
// refreshed with live admin posts from Firestore on the client. File posts
// aren't in Firestore, so they're kept from the build. `pages` lists the slugs
// that have a built /dispatches/<slug> page; a post published after the last
// deploy has no page yet, so its title isn't linked until the next deploy.
export default function DispatchesLive({ initial, pages }: { initial: DispatchCard[]; pages: string[] }) {
  const [posts, setPosts] = useState<DispatchCard[]>(initial);
  const built = new Set(pages);

  useEffect(() => {
    readVisible<NewsPost>("news").then((live) => {
      if (!live) return;
      // Same rule as the build: posts dated in the future wait for their day.
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Detroit" });
      const fromLive: DispatchCard[] = live.filter((n) => String(n.date) <= today).map((n) => ({
        slug: n.slug,
        title: n.title,
        date: n.date,
        tag: n.tag,
        author: n.author || "Darktier Studios",
        excerpt: n.summary || markdownExcerpt(n.body ?? ""),
        link: n.link ?? null,
        source: "admin",
      }));
      const liveSlugs = new Set(fromLive.map((p) => p.slug));
      const files = initial.filter((p) => p.source === "file" && !liveSlugs.has(p.slug));
      setPosts([...fromLive, ...files].sort(byDate).slice(0, 5));
    });
  }, []);

  return (
    <div className="dispatch-feed">
      {posts.map((n) => {
        const href = built.has(n.slug) ? `/dispatches/${n.slug}` : null;
        return (
          <article className="dispatch" key={n.slug}>
            <div className="dispatch-meta">
              <span className={newsTagClass(n.tag)}>{n.tag}</span>
              <span className="dispatch-date">
                {newsDateLabel(n.date)} · {n.author}
              </span>
            </div>
            <h3 className="dispatch-title">{href ? <a href={href}>{n.title}</a> : n.title}</h3>
            <p className="dispatch-body">{n.excerpt}</p>
            {(href || n.link) && (
              <div style={{ marginTop: "14px" }}>
                {href ? (
                  <a href={href} style={{ fontSize: "14px" }}>
                    Read the dispatch ▸
                  </a>
                ) : (
                  <a href={n.link!} target="_blank" rel="noopener" style={{ fontSize: "14px" }}>
                    Read more ▸
                  </a>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
