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
}

const byDate = (a: DispatchCard, b: DispatchCard) =>
  String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title);

// Home "Dispatches" feed (latest five, newest first). SSR from `initial`, then
// refreshed with the live posts from Firestore on the client.
export default function DispatchesLive({ initial }: { initial: DispatchCard[] }) {
  const [posts, setPosts] = useState<DispatchCard[]>(initial);

  useEffect(() => {
    readVisible<NewsPost>("news").then((live) => {
      if (!live) return;
      // Same rule as the blog: posts dated in the future wait for their day.
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Detroit" });
      const cards = live.filter((n) => String(n.date) <= today).map((n) => ({
        slug: n.slug,
        title: n.title,
        date: n.date,
        tag: n.tag,
        author: n.author || "Darktier Studios",
        excerpt: n.summary || markdownExcerpt(n.body ?? ""),
      }));
      setPosts(cards.sort(byDate).slice(0, 5));
    });
  }, []);

  return (
    <div className="dispatch-feed">
      {posts.map((n) => (
        <article className="dispatch" key={n.slug}>
          <div className="dispatch-meta">
            <span className={newsTagClass(n.tag)}>{n.tag}</span>
            <span className="dispatch-date">
              {newsDateLabel(n.date)} · {n.author}
            </span>
          </div>
          <h3 className="dispatch-title">
            <a href={`/dispatches/${n.slug}`}>{n.title}</a>
          </h3>
          <p className="dispatch-body">{n.excerpt}</p>
          <div style={{ marginTop: "14px" }}>
            <a href={`/dispatches/${n.slug}`} style={{ fontSize: "14px" }}>
              Read the dispatch ▸
            </a>
          </div>
        </article>
      ))}
    </div>
  );
}
