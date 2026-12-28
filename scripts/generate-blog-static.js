// Prerenders /blog and /blog/<slug> as static HTML into dist/ at build time.
// Crawlers, LinkedIn unfurlers, and JS-disabled visitors get real content;
// the SPA bundle is also injected so browsers boot React on the same URL
// (interactive calculator, TOC, progress bar, client-side navigation).

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

const SITE_URL = "https://www.swapniljain.me";
const SOCIAL = {
  linkedin: "https://www.linkedin.com/in/swapnil2233/",
  github: "https://github.com/swapy-27",
};

// Keep in sync with blogSeries in src/data/blogPosts.ts
const SERIES = {
  "inference-lab": {
    name: "Inference lab",
    tagline: "Learning LLM inference by measuring it on a Mac",
    upcoming: [{ part: 3, title: "My inference infrastructure setup" }],
  },
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseBlogPosts() {
  const file = readFileSync("src/data/blogPosts.ts", "utf-8");
  const re =
    /\{\s*slug:\s*"([^"]+)",\s*title:\s*"([^"]+)",\s*date:\s*"([^"]+)",\s*description:\s*"([^"]+)",\s*content:\s*`([\s\S]*?)`,\s*linkedinUrl:\s*([^,]+),\s*tags:\s*\[([^\]]*)\](?:,\s*series:\s*\{\s*id:\s*"([^"]+)",\s*part:\s*(\d+)\s*\})?\s*,?\s*\}/g;
  const posts = [];
  let m;
  while ((m = re.exec(file)) !== null) {
    const [, slug, title, date, description, content, linkedinRaw, tagsRaw, seriesId, seriesPart] = m;
    const linkedinUrl =
      linkedinRaw.trim() === "undefined"
        ? null
        : linkedinRaw.trim().replace(/^"|"$/g, "");
    const tags = [...tagsRaw.matchAll(/"([^"]+)"/g)].map((t) => t[1]);
    const series = seriesId ? { id: seriesId, part: Number(seriesPart) } : null;
    posts.push({ slug, title, date, description, content, linkedinUrl, tags, series });
  }
  posts.sort((a, b) => new Date(b.date) - new Date(a.date));
  return posts;
}

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// ---- heading anchors + table of contents (must match processContent in BlogPost.tsx) ----

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function processContent(html) {
  const toc = [];
  const used = new Set();
  const out = html.replace(/<(h3|h5)((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/g, (match, tag, attrs, inner) => {
    const rawText = inner
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const base = slugify(rawText) || "section";
    let id = base;
    let n = 2;
    while (used.has(id)) {
      id = `${base}-${n}`;
      n += 1;
    }
    used.add(id);
    toc.push({ level: tag === "h3" ? 3 : 5, id, text: rawText });
    return `<${tag}${attrs} id="${id}">${inner}</${tag}>`;
  });
  return { html: out, toc };
}

function buildTocHtml(toc) {
  if (!toc.length) return "";
  const groups = [];
  for (const h of toc) {
    if (h.level === 3 || groups.length === 0) groups.push({ ...h, children: [] });
    else groups[groups.length - 1].children.push(h);
  }
  const items = groups
    .map(
      (g) => `<li><a href="#${g.id}">${escapeHtml(g.text)}</a>${
        g.children.length
          ? `<ol class="blog-toc-sub">${g.children
              .map((c) => `<li><a href="#${c.id}">${escapeHtml(c.text)}</a></li>`)
              .join("")}</ol>`
          : ""
      }</li>`
    )
    .join("");
  return `<details class="blog-toc" open><summary>On this page</summary><ol class="blog-toc-list">${items}</ol></details>`;
}

// ---- series nav ----

function buildSeriesHtml(post, posts) {
  if (!post.series) return "";
  const info = SERIES[post.series.id];
  if (!info) return "";
  const inSeries = posts
    .filter((p) => p.series && p.series.id === post.series.id)
    .sort((a, b) => a.series.part - b.series.part);
  const items = inSeries
    .map((p) => {
      const num = String(p.series.part).padStart(2, "0");
      if (p.slug === post.slug) {
        return `<li class="is-current"><span class="blog-series-item"><span class="blog-series-num">${num}</span><span>${escapeHtml(p.title)}</span><em>you are here</em></span></li>`;
      }
      return `<li><a class="blog-series-item" href="${SITE_URL}/blog/${p.slug}"><span class="blog-series-num">${num}</span><span>${escapeHtml(p.title)}</span></a></li>`;
    })
    .concat(
      (info.upcoming || []).map(
        (u) =>
          `<li class="is-upcoming"><span class="blog-series-item"><span class="blog-series-num">${String(u.part).padStart(2, "0")}</span><span>${escapeHtml(u.title)}</span><em>coming soon</em></span></li>`
      )
    )
    .join("");
  return `<nav class="blog-series" aria-label="Series: ${escapeHtml(info.name)}">
      <div class="blog-series-head"><span class="blog-series-name">${escapeHtml(info.name)}</span><span class="blog-series-tagline">${escapeHtml(info.tagline)}</span><span class="blog-series-count">Part ${post.series.part} of ${inSeries.length}</span></div>
      <ol class="blog-series-list">${items}</ol>
    </nav>`;
}

// ---- static fallback for the interactive roofline calculator ----

function buildRooflineStatic() {
  const params = 1.544;
  const bpw = 0.635;
  const bw = 120;
  const tf = 4.3;
  const weightGB = params * bpw;
  const readMs = (weightGB / bw) * 1000;
  const mathMs = (2 * params) / tf; // GFLOP ÷ (TFLOPS = GFLOP/ms)
  const passMs = Math.max(readMs, mathMs);
  const ceiling = 1000 / passMs;
  const ridge = (tf * 1000) / bw;
  const intensity = 2 / bpw;
  const crossover = ridge / intensity;
  return `<section class="calc calc-static" aria-label="Roofline calculator (interactive on the live site)">
      <div class="calc-eyebrow">Try the formula</div>
      <div class="calc-title">Roofline calculator</div>
      <p class="calc-sub">Defaults: Qwen2.5-1.5B Q4_K_M on an Apple M4 — 120 GB/s bandwidth, 1.544 B parameters, 0.635 bytes per weight, 4.3 TFLOPS. Open this page in a browser for the interactive version.</p>
      <div class="calc-tiles">
        <div class="calc-tile"><div class="calc-tile-value">${weightGB.toFixed(2)} <small>GB</small></div><div class="calc-tile-label">weights read per pass</div></div>
        <div class="calc-tile"><div class="calc-tile-value">${passMs.toFixed(2)} <small>ms</small></div><div class="calc-tile-label">decode floor per token</div></div>
        <div class="calc-tile calc-tile-accent"><div class="calc-tile-value">${Math.round(ceiling)} <small>tok/s</small></div><div class="calc-tile-label">single-stream ceiling</div></div>
      </div>
      <dl class="calc-facts">
        <div><dt>Read vs math</dt><dd>${readMs.toFixed(2)} / ${mathMs.toFixed(2)} ms</dd></div>
        <div><dt>Ridge point</dt><dd>${ridge.toFixed(1)} FLOP/B</dd></div>
        <div><dt>Decode intensity</dt><dd>${intensity.toFixed(2)} FLOP/B</dd></div>
        <div><dt>Crossover</dt><dd>≈ ${crossover.toFixed(1)} tokens / pass</dd></div>
      </dl>
      <p class="calc-verdict">Memory-bound: one token needs ${readMs.toFixed(2)} ms of reads against ${mathMs.toFixed(2)} ms of math. A pass with more than ~${Math.ceil(crossover)} tokens flips to compute-bound.</p>
    </section>`;
}

// ---- SPA assets so the prerendered pages also boot React ----

function readSpaAssets() {
  const html = readFileSync(join("dist", "index.html"), "utf-8");
  const tags = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc="\/assets\/[^"]+"[^>]*><\/script>/g)) tags.push(m[0]);
  for (const m of html.matchAll(/<link\b[^>]*\bhref="\/assets\/[^"]+"[^>]*>/g)) tags.push(m[0]);
  return tags.join("\n");
}

const sharedStyles = `
  :root { --accent: #c98f5e; --accentBright: #e8b98a; --bg: #0a0807; --fg: #efe8e0; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    line-height: 1.6;
  }
  a { color: var(--accent); }
  .container { max-width: 800px; margin: 0 auto; padding: 80px 24px 60px; }
  .back-link { display: inline-block; color: var(--accent); text-decoration: none; font-size: 14px; opacity: 0.8; margin-bottom: 24px; }
  .back-link:hover { opacity: 1; }
  header.page-header h1 { font-size: 48px; font-weight: 400; text-transform: uppercase; margin: 0 0 16px; letter-spacing: 0.02em; }
  header.page-header p { opacity: 0.6; font-size: 16px; margin: 0 0 60px; }
  .post-card { display: block; border-bottom: 1px solid rgba(255,255,255,0.1); padding: 32px 0; color: inherit; text-decoration: none; transition: opacity 0.2s; }
  .post-card:hover { opacity: 0.85; }
  .post-card .post-series { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.09em; color: var(--accent); opacity: 0.85; margin: 0 0 8px; }
  .post-card h2 { font-size: 24px; font-weight: 500; margin: 0 0 8px; }
  .post-date { font-size: 14px; opacity: 0.5; margin: 0 0 12px; }
  .post-excerpt { font-size: 16px; opacity: 0.75; margin: 0 0 12px; }
  .tags { display: flex; gap: 8px; flex-wrap: wrap; }
  .tag { font-size: 12px; padding: 4px 10px; border: 1px solid rgba(255,255,255,0.2); border-radius: 4px; color: var(--accent); opacity: 0.8; }
  article h1 { font-size: 36px; font-weight: 500; margin: 0 0 16px; }
  article .meta { font-size: 14px; opacity: 0.5; margin-bottom: 40px; }
  .linkedin-link { display: inline-block; margin-top: 40px; padding: 12px 24px; border: 1px solid rgba(255,255,255,0.2); border-radius: 4px; color: var(--accent); text-decoration: none; font-size: 14px; }
  .linkedin-link:hover { border-color: var(--accent); }
  footer.site-footer { max-width: 800px; margin: 80px auto 0; padding: 32px 24px; border-top: 1px solid rgba(255,255,255,0.1); display: flex; flex-wrap: wrap; gap: 16px 24px; font-size: 14px; opacity: 0.7; }
  footer.site-footer a { color: var(--fg); text-decoration: none; }
  footer.site-footer a:hover { color: var(--accent); }
  @media (max-width: 768px) {
    .container { padding: 60px 20px 40px; }
    header.page-header h1 { font-size: 32px; }
    .post-card h2 { font-size: 20px; }
    article h1 { font-size: 28px; }
  }
`;

// Post body styles shared with the React page (single source of truth)
const postStyles = readFileSync("src/components/styles/BlogContent.css", "utf-8");

function siteFooter() {
  return `
  <footer class="site-footer">
    <a href="${SITE_URL}/">Home</a>
    <a href="${SITE_URL}/blog">Blog</a>
    <a href="${SOCIAL.linkedin}" target="_blank" rel="noopener">LinkedIn</a>
    <a href="${SOCIAL.github}" target="_blank" rel="noopener">GitHub</a>
  </footer>`;
}

function buildIndexHtml(posts, spaAssets) {
  const cards = posts
    .map(
      (p) => `
      <a class="post-card" href="${SITE_URL}/blog/${p.slug}">
        ${p.series && SERIES[p.series.id] ? `<p class="post-series">${escapeHtml(SERIES[p.series.id].name)} · Part ${p.series.part}</p>` : ""}
        <h2>${escapeHtml(p.title)}</h2>
        <p class="post-date">${formatDate(p.date)}</p>
        <p class="post-excerpt">${escapeHtml(p.description)}</p>
        <div class="tags">${p.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
      </a>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Blog — Swapnil Jain</title>
<meta name="description" content="Thoughts by Swapnil Jain on distributed systems, streaming, big data, agentic AI, and cloud platforms." />
<link rel="canonical" href="${SITE_URL}/blog" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${SITE_URL}/blog" />
<meta property="og:title" content="Blog — Swapnil Jain" />
<meta property="og:description" content="Thoughts by Swapnil Jain on distributed systems, streaming, big data, agentic AI, and cloud platforms." />
<meta property="og:image" content="${SITE_URL}/og-image.svg" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="Blog — Swapnil Jain" />
<meta name="twitter:description" content="Thoughts by Swapnil Jain on distributed systems, streaming, big data, agentic AI, and cloud platforms." />
<meta name="twitter:image" content="${SITE_URL}/og-image.svg" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>${sharedStyles}</style>
${spaAssets}
</head>
<body>
<div id="root">
<main class="container">
  <a class="back-link" href="${SITE_URL}/">&larr; Back to Portfolio</a>
  <header class="page-header">
    <h1>Blog</h1>
    <p>Thoughts on distributed systems, streaming, big data, agentic AI, and cloud platforms.</p>
  </header>
  <section>${cards}</section>
</main>
${siteFooter()}
</div>
</body>
</html>
`;
}

function buildPostHtml(post, posts, spaAssets) {
  const url = `${SITE_URL}/blog/${post.slug}`;
  const processed = processContent(post.content);
  const contentHtml = processed.html.replace("<!--ROOFLINE_CALC-->", buildRooflineStatic());
  const plain = post.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const wordCount = plain.split(/\s+/).filter(Boolean).length;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    keywords: post.tags.join(", "),
    inLanguage: "en",
    url,
    wordCount,
    articleBody: plain.slice(0, 500),
    author: { "@type": "Person", name: "Swapnil Jain", url: SITE_URL },
    publisher: { "@type": "Person", name: "Swapnil Jain" },
    mainEntityOfPage: url,
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(post.title)} — Swapnil Jain</title>
<meta name="description" content="${escapeHtml(post.description)}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="article" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${escapeHtml(post.title)}" />
<meta property="og:description" content="${escapeHtml(post.description)}" />
<meta property="og:image" content="${SITE_URL}/og-image.svg" />
<meta property="article:published_time" content="${post.date}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(post.title)}" />
<meta name="twitter:description" content="${escapeHtml(post.description)}" />
<meta name="twitter:image" content="${SITE_URL}/og-image.svg" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<style>${sharedStyles}
${postStyles}</style>
${spaAssets}
</head>
<body>
<div id="root">
<main class="container">
  <a class="back-link" href="${SITE_URL}/blog">&larr; Back to Blog</a>
  <article>
    <h1>${escapeHtml(post.title)}</h1>
    <div class="meta">
      ${formatDate(post.date)}
      <div class="tags" style="margin-top:12px">${post.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
    </div>
    <div class="content">${buildSeriesHtml(post, posts)}${buildTocHtml(processed.toc)}${contentHtml}</div>
    ${post.linkedinUrl ? `<a class="linkedin-link" href="${post.linkedinUrl}" target="_blank" rel="noopener">Originally posted on LinkedIn &rarr;</a>` : ""}
  </article>
</main>
${siteFooter()}
</div>
</body>
</html>
`;
}

function ensureDir(p) {
  if (!existsSync(p)) mkdirSync(p, { recursive: true });
}

const distRoot = "dist";
if (!existsSync(distRoot)) {
  console.error(`generate-blog-static: ${distRoot}/ not found — run vite build first.`);
  process.exit(1);
}

const posts = parseBlogPosts();
if (posts.length === 0) {
  console.error("generate-blog-static: parsed 0 posts from src/data/blogPosts.ts — check the regex.");
  process.exit(1);
}

const spaAssets = readSpaAssets();

const blogDir = join(distRoot, "blog");
ensureDir(blogDir);
writeFileSync(join(blogDir, "index.html"), buildIndexHtml(posts, spaAssets));

for (const post of posts) {
  const dir = join(blogDir, post.slug);
  ensureDir(dir);
  writeFileSync(join(dir, "index.html"), buildPostHtml(post, posts, spaAssets));
}

console.log(`generate-blog-static: wrote ${posts.length} posts + index to ${blogDir}/`);
