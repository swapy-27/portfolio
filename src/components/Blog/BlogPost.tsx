import { useEffect, useMemo, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { blogSeries, getBlogPostBySlug, getSeriesPosts } from "../../data/blogPosts";
import RooflineCalculator from "./RooflineCalculator";
import "../styles/Blog.css";

const CALC_MARKER = "<!--ROOFLINE_CALC-->";

interface TocEntry {
  level: 3 | 5;
  id: string;
  text: string;
}

interface TocGroup {
  id: string;
  text: string;
  children: TocEntry[];
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Adds stable ids to every h3/h5 in a content chunk and returns the TOC entries.
// Mirrors processContent() in scripts/generate-blog-static.js so anchors match the prerendered page.
function processContent(html: string): { html: string; toc: TocEntry[] } {
  const toc: TocEntry[] = [];
  const used = new Set<string>();
  const withIds = html.replace(
    /<(h3|h5)((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/g,
    (_match, tag: string, attrs: string, inner: string) => {
      const text = inner
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const base = slugify(text) || "section";
      let id = base;
      let n = 2;
      while (used.has(id)) {
        id = `${base}-${n}`;
        n += 1;
      }
      used.add(id);
      toc.push({ level: tag === "h3" ? 3 : 5, id, text });
      return `<${tag}${attrs} id="${id}">${inner}</${tag}>`;
    }
  );
  return { html: withIds, toc };
}

function groupToc(entries: TocEntry[]): TocGroup[] {
  const groups: TocGroup[] = [];
  for (const entry of entries) {
    if (entry.level === 3 || groups.length === 0) {
      groups.push({ id: entry.id, text: entry.text, children: [] });
    } else {
      groups[groups.length - 1].children.push(entry);
    }
  }
  return groups;
}

const BlogPostPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const post = slug ? getBlogPostBySlug(slug) : undefined;
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [slug]);

  useEffect(() => {
    if (!post) return;

    document.title = `${post.title} — Swapnil Jain`;

    const setMeta = (attr: string, key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement;
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    };

    const setLink = (rel: string, href: string) => {
      let el = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement;
      if (!el) {
        el = document.createElement("link");
        el.setAttribute("rel", rel);
        document.head.appendChild(el);
      }
      el.setAttribute("href", href);
    };

    const canonicalUrl = `${window.location.origin}/blog/${post.slug}`;

    setMeta("name", "description", post.description);
    setLink("canonical", canonicalUrl);
    setMeta("property", "og:type", "article");
    setMeta("property", "og:title", post.title);
    setMeta("property", "og:description", post.description);
    setMeta("property", "og:url", canonicalUrl);
    setMeta("property", "article:published_time", post.date);

    const div = document.createElement("div");
    div.innerHTML = post.content;
    const plainText = div.textContent || "";

    const existingLd = document.getElementById("blog-jsonld");
    if (existingLd) existingLd.remove();

    const script = document.createElement("script");
    script.id = "blog-jsonld";
    script.type = "application/ld+json";
    script.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.title,
      description: post.description,
      datePublished: post.date,
      keywords: post.tags.join(", "),
      inLanguage: "en",
      url: canonicalUrl,
      wordCount: plainText.split(/\s+/).length,
      articleBody: plainText.slice(0, 500),
      author: {
        "@type": "Person",
        name: "Swapnil Jain",
        url: window.location.origin,
      },
      publisher: {
        "@type": "Person",
        name: "Swapnil Jain",
      },
      mainEntityOfPage: canonicalUrl,
    });
    document.head.appendChild(script);

    return () => {
      document.title = "Swapnil Jain — Software Engineer";
      const el = document.getElementById("blog-jsonld");
      if (el) el.remove();
      document.querySelector('meta[property="article:published_time"]')?.remove();
      setMeta("name", "description", "Swapnil Jain builds high-throughput distributed systems, agentic AI systems, and cloud infrastructure.");
      setLink("canonical", window.location.origin);
      setMeta("property", "og:type", "website");
      setMeta("property", "og:title", "Swapnil Jain — Software Engineer");
      setMeta("property", "og:description", "High-throughput distributed systems, streaming pipelines, agentic AI, and cloud infrastructure.");
      setMeta("property", "og:url", window.location.origin);
    };
  }, [post, slug]);

  // Reading progress bar (top of viewport)
  useEffect(() => {
    if (!post) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const bar = progressRef.current;
      if (!bar) return;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.transform = `scaleX(${progress})`;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [post]);

  // Split content around the calculator placeholder and collect headings for the TOC
  const content = useMemo(() => {
    if (!post) return null;
    const idx = post.content.indexOf(CALC_MARKER);
    const beforeRaw = idx === -1 ? post.content : post.content.slice(0, idx);
    const afterRaw = idx === -1 ? "" : post.content.slice(idx + CALC_MARKER.length);
    const before = processContent(beforeRaw);
    const after = processContent(afterRaw);
    return { before, after, hasCalc: idx !== -1, toc: [...before.toc, ...after.toc] };
  }, [post]);

  if (!post || !content) {
    return (
      <div className="blog-container">
        <Link to="/" className="blog-back-link">
          &larr; Back to Portfolio
        </Link>
        <h1>Post not found</h1>
      </div>
    );
  }

  const seriesInfo = post.series ? blogSeries[post.series.id] : undefined;
  const seriesPosts = post.series ? getSeriesPosts(post.series.id) : [];
  const upcoming = seriesInfo?.upcoming ?? [];
  const tocGroups = groupToc(content.toc);

  return (
    <div className="blog-container">
      <div className="blog-progress" aria-hidden="true">
        <div ref={progressRef} className="blog-progress-bar" />
      </div>
      <Link to="/" className="blog-back-link">
        &larr; Back to Portfolio
      </Link>
      <article className="blog-post-full">
        <h1>{post.title}</h1>
        <div className="blog-post-meta">
          {new Date(post.date).toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
          <div className="blog-post-tags" style={{ marginTop: "12px" }}>
            {post.tags.map((tag) => (
              <span key={tag} className="blog-post-tag">
                {tag}
              </span>
            ))}
          </div>
        </div>

        <div className="blog-post-content">
          {seriesInfo && post.series && (
            <nav className="blog-series" aria-label={`Series: ${seriesInfo.name}`}>
              <div className="blog-series-head">
                <span className="blog-series-name">{seriesInfo.name}</span>
                <span className="blog-series-tagline">{seriesInfo.tagline}</span>
                <span className="blog-series-count">
                  Part {post.series.part} of {seriesPosts.length}
                </span>
              </div>
              <ol className="blog-series-list">
                {seriesPosts.map((p) => {
                  const num = String(p.series?.part ?? 0).padStart(2, "0");
                  const isCurrent = p.slug === post.slug;
                  return (
                    <li key={p.slug} className={isCurrent ? "is-current" : undefined}>
                      {isCurrent ? (
                        <span className="blog-series-item">
                          <span className="blog-series-num">{num}</span>
                          <span>{p.title}</span>
                          <em>you are here</em>
                        </span>
                      ) : (
                        <Link to={`/blog/${p.slug}`} className="blog-series-item">
                          <span className="blog-series-num">{num}</span>
                          <span>{p.title}</span>
                        </Link>
                      )}
                    </li>
                  );
                })}
                {upcoming.map((u) => (
                  <li key={`upcoming-${u.part}`} className="is-upcoming">
                    <span className="blog-series-item">
                      <span className="blog-series-num">{String(u.part).padStart(2, "0")}</span>
                      <span>{u.title}</span>
                      <em>coming soon</em>
                    </span>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          {tocGroups.length > 0 && (
            <details className="blog-toc" open>
              <summary>On this page</summary>
              <ol className="blog-toc-list">
                {tocGroups.map((g) => (
                  <li key={g.id}>
                    <a href={`#${g.id}`}>{g.text}</a>
                    {g.children.length > 0 && (
                      <ol className="blog-toc-sub">
                        {g.children.map((c) => (
                          <li key={c.id}>
                            <a href={`#${c.id}`}>{c.text}</a>
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                ))}
              </ol>
            </details>
          )}

          <div dangerouslySetInnerHTML={{ __html: content.before.html }} />
          {content.hasCalc && <RooflineCalculator />}
          {content.after.html && <div dangerouslySetInnerHTML={{ __html: content.after.html }} />}
        </div>

        {post.linkedinUrl && (
          <a
            href={post.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="blog-linkedin-link"
          >
            Originally posted on LinkedIn &rarr;
          </a>
        )}
      </article>
    </div>
  );
};

export default BlogPostPage;
