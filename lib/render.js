// Server-rendered public pages: /album/:slug and /genre/:genre.
// Used by api/page.js on Vercel and by local-server.js. Data comes from scripts/build-pages.js.

const fs = require("fs")
const path = require("path")
const { SITE_URL, GENRES, storeName, storeUrl, shardOf, radioShow } = require("./site.js")
const { albumMatchesGenres } = require("../discogs.js")

const DATA_DIR = path.join(__dirname, "../data/site")
const GENRE_PAGE_SIZE = 48
const RELATED_COUNT = 6

// Files are loaded once per server instance
const cache = new Map()
function load(file, fallback) {
  if (!cache.has(file)) {
    try {
      cache.set(file, JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")))
    } catch {
      cache.set(file, fallback)
    }
  }
  return cache.get(file)
}
const MAGAZINE_DIR = path.join(__dirname, "../data/magazine")

// Editor's Picks issues, newest first (data/magazine/picks/*.json)
function getPicks() {
  if (!cache.has("picks")) {
    let issues = []
    try {
      const dir = path.join(MAGAZINE_DIR, "picks")
      issues = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
        .sort((a, b) => b.date.localeCompare(a.date))
    } catch {}
    cache.set("picks", issues)
  }
  return cache.get("picks")
}
// album slug → the issues that featured it
function getArticles() {
  if (!cache.has("articles")) {
    let articles = []
    try {
      const dir = path.join(MAGAZINE_DIR, "articles")
      articles = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
        .sort((a, b) => b.date.localeCompare(a.date))
    } catch {}
    cache.set("articles", articles)
  }
  return cache.get("articles")
}
// Guest lists from artists, DJs and producers (data/magazine/artists/*.json)
function getArtists() {
  if (!cache.has("artists")) {
    let artists = []
    try {
      const dir = path.join(MAGAZINE_DIR, "artists")
      artists = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
        .sort((a, b) => b.date.localeCompare(a.date))
    } catch {}
    cache.set("artists", artists)
  }
  // Hidden pages (examples to show artists) open by direct link only: no menu, index, sitemap or search
  return cache.get("artists").filter((a) => !a.hidden)
}
const findArtist = (slug) => (getArtists(), cache.get("artists").find((a) => a.slug === slug))
const artistPath = (artist) => `/artists/${artist.slug}`
function artistsFeaturing(albumSlug) {
  return getArtists().filter((a) => a.albums.some((p) => p.slug === albumSlug))
}

const articleAlbums = (article) => [...(article.featured ? [article.featured] : []), ...(article.albums || [])]
// The picture for an article card: its own photo (introImage) if it has one, else the first album cover
const articleCover = (article) => article.introImage?.src || issueCovers({ albums: articleAlbums(article) }, 1)[0]
// A photo in an article, with its credit and license (Wikimedia Commons and similar)
const figure = (img) =>
  img
    ? `<figure class="mag-figure">
<img src="${esc(img.src)}" alt="${esc(img.alt || "")}" loading="lazy"${img.width ? ` width="${img.width}" height="${img.height}"` : ""}>
<figcaption>${img.caption ? `${esc(img.caption)} ` : ""}<span class="mag-credit">Photo: ${img.sourceUrl ? `<a href="${esc(img.sourceUrl)}" target="_blank" rel="noopener">${esc(img.credit)}</a>` : esc(img.credit)}${img.license ? `, ${img.licenseUrl ? `<a href="${esc(img.licenseUrl)}" target="_blank" rel="noopener license">${esc(img.license)}</a>` : esc(img.license)}` : ""}</span></figcaption>
</figure>`
    : ""
// Text sections in an article: paragraphs, and optionally a list of names with a line each
// Article paragraphs: plain text, with [link text](/path) or [link text](https://...) turned into links
const para = (t) =>
  esc(t).replace(/\[([^\]]+)\]\(((?:\/|https:\/\/)[^)\s]*)\)/g, (_, text, href) =>
    href.startsWith("/") ? `<a href="${href}">${text}</a>` : `<a href="${href}" target="_blank" rel="noopener">${text}</a>`,
  )
const textSection = (s) => `<section class="mag-section mag-text">
${figure(s.image)}
${s.heading ? `<h2>${esc(s.heading)}</h2>` : ""}
${(s.text || []).length ? `<div class="prose">${s.text.map((t) => `<p>${para(t)}</p>`).join("")}</div>` : ""}
${(s.items || []).length ? `<dl class="mag-members">${s.items.map((i) => `<div><dt>${esc(i.name)}</dt><dd>${esc(i.text)}</dd></div>`).join("")}</dl>` : ""}
${(s.after || []).length ? `<div class="prose">${s.after.map((t) => `<p>${para(t)}</p>`).join("")}</div>` : ""}
</section>`
// Further reading, with Amazon search links (tagged when an Associates ID is set)
function booksSection(article) {
  if (!(article.books || []).length) return ""
  const { AMAZON_TAG } = require("./site.js")
  const link = (b) => `https://www.amazon.com/s?k=${encodeURIComponent(b.search || `${b.title} ${b.author}`)}&i=stripbooks${AMAZON_TAG ? `&tag=${encodeURIComponent(AMAZON_TAG)}` : ""}`
  return `<section class="mag-section mag-books">
<h2>${esc(article.booksHeading || "Further reading")}</h2>
${(article.booksIntro || []).length ? `<div class="prose">${article.booksIntro.map((t) => `<p>${esc(t)}</p>`).join("")}</div>` : ""}
<ul class="book-list">
${article.books
  .map(
    (b) => `<li class="book">
<p class="book-title">${esc(b.title)}</p>
<p class="book-meta">${esc(b.author)}${b.year ? ` · ${esc(b.year)}` : ""}</p>
<p class="book-text">${esc(b.text)}</p>
<a class="book-link" href="${esc(link(b))}" target="_blank" rel="sponsored nofollow noopener">Find it on Amazon</a>
</li>`,
  )
  .join("")}
</ul>
${AMAZON_TAG ? `<p class="book-disclosure">Book links go to Amazon. As an Amazon Associate, WaxRiffle earns from qualifying purchases.</p>` : ""}
</section>`
}
const articlePath = (article) => `/magazine/${article.slug}`
function articlesFeaturing(albumSlug) {
  return getArticles().filter((a) => articleAlbums(a).some((p) => p.slug === albumSlug))
}

function issuesFeaturing(albumSlug) {
  return getPicks().filter((issue) => issue.albums.some((a) => a.slug === albumSlug))
}
const picksPath = (issue) => `/picks/${issue.slug}`
const picksName = (issue) => `Editor's Picks #${issue.issue}`

const getAlbum = (slug) => load(`albums/${shardOf(slug)}.json`, {})[slug] || null
const getGenreList = (genre) => load(`genres/${genre}.json`, [])

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
const jsonLd = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`
const truncate = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`)

function formatDate(iso) {
  const d = new Date(`${iso}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
}

// The filter pill (genre key) an album belongs to first, for breadcrumbs and "more like this"
function primaryGenre(album) {
  return Object.keys(GENRES).find((g) => albumMatchesGenres(album, [g])) || null
}

const NO_COVER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23444'/%3E%3Ccircle cx='50' cy='50' r='30' fill='none' stroke='%23666' stroke-width='2'/%3E%3Ccircle cx='50' cy='50' r='5' fill='%23666'/%3E%3C/svg%3E"

const SPOTIFY_ICON = `<svg class="listen-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1DB954"/><g fill="none" stroke="#121212" stroke-linecap="round"><path d="M5.6 9.1c4-1.25 9-.95 12.6 1.2" stroke-width="2"/><path d="M6.3 12.7c3.4-1 7.5-.65 10.4 1.15" stroke-width="1.7"/><path d="M7 16.1c2.8-.75 5.8-.45 8.1.9" stroke-width="1.4"/></g></svg>`
// Discogs tells same-name labels apart with "(2)" and repeats a label once per release; readers need neither
const cleanLabels = (labels) => [...new Set(String(labels || "").replace(/ \(\d+\)/g, "").split(/,\s*/).filter(Boolean))].join(", ")

const BANDCAMP_ICON = `<svg class="listen-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1DA0C3"/><path d="M4.2 16.2 9.1 7.8h10.7l-4.9 8.4Z" fill="#fff"/></svg>`
const APPLE_ICON = `<svg class="listen-icon" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="apple-music-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FB5C74"/><stop offset="1" stop-color="#FA233B"/></linearGradient></defs><rect width="24" height="24" rx="5.5" fill="url(#apple-music-gradient)"/><g fill="#fff" transform="translate(0.8 0)"><path d="M9.2 7.7 17.6 5.6v9.6h-1.35V8.75L10.55 10.2v6.6H9.2Z"/><ellipse cx="8.1" cy="16.9" rx="2.25" ry="1.75" transform="rotate(-18 8.1 16.9)"/><ellipse cx="15.15" cy="15.3" rx="2.25" ry="1.75" transform="rotate(-18 15.15 15.3)"/></g></svg>`

// Same page types as analytics.js, pushed before GTM loads so page_view can carry them
function pageTypeOf(path) {
  if (path === "/") return "home"
  const m = path.match(/^\/(album|genre|picks|magazine|artists|share-your-picks)(\/[^/]+)?/)
  if (!m) return "other"
  const one = { album: "album", genre: "genre", picks: "issue", magazine: "article", artists: "artist", "share-your-picks": "submit" }
  const index = { picks: "picks_index", magazine: "magazine_index", artists: "artists_index" }
  return m[2] ? one[m[1]] : index[m[1]] || one[m[1]]
}
const analyticsHead = (path) => `<script>window.dataLayer=window.dataLayer||[];dataLayer.push({page_type:"${pageTypeOf(String(path || ""))}"});</script>\n<script src="/analytics.js" defer></script>`
const GTM_HEAD = `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-M8F9XH4D');</script>`

function layout({ title, description, canonicalPath, image, ogType = "website", structuredData = [], body, noindex, section = "", bodyClass = "" }) {
  const url = `${SITE_URL}${canonicalPath}`
  const ogImage = image || `${SITE_URL}/images/og-image.png`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`}
<meta property="og:site_name" content="WaxRiffle">
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(ogImage)}">
<meta name="twitter:card" content="${image ? "summary" : "summary_large_image"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(ogImage)}">
<meta name="theme-color" content="#FAFAFA" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#232326" media="(prefers-color-scheme: dark)">
<link rel="icon" type="image/png" href="/my-favicon/favicon-96x96.png" sizes="96x96">
<link rel="icon" type="image/svg+xml" href="/my-favicon/favicon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/my-favicon/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Jockey+One&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/pages.css">
${structuredData.map(jsonLd).join("\n")}
${analyticsHead(canonicalPath)}
${GTM_HEAD}
</head>
<body class="seo-page${bodyClass ? " " + bodyClass : ""}">
<header class="site-header">
<a href="/" class="logo-link"><img src="/images/WaxRiffle-logo-white.svg" alt="WaxRiffle home" id="logo"></a>
<nav class="site-nav" aria-label="Main">
<a class="nav-discover" href="/"${section === "discover" ? ' aria-current="page"' : ""}>Discover</a>
<a href="/picks"${section === "picks" ? ' aria-current="page"' : ""}>Editor's Picks</a>
${getArtists().length ? `<a href="/artists"${section === "artists" ? ' aria-current="page"' : ""}><span class="nav-full">Artist Picks</span><span class="nav-short">Artists</span></a>` : ""}
<a href="/magazine"${section === "magazine" ? ' aria-current="page"' : ""}>Magazine</a>
<a id="saved-counter" href="/#saved" aria-label="Saved albums"><span id="saved-heart">♡</span><span id="saved-count-label">Saved</span><span id="saved-count" style="display:none">(<span id="saved-num">0</span>)</span></a>
<script>try{var n=JSON.parse(localStorage.getItem("waxriffle_saved")||"[]").length;if(n){document.getElementById("saved-num").textContent=n;document.getElementById("saved-count").style.display="inline";document.getElementById("saved-counter").classList.add("has-saves")}}catch(e){}</script>
</nav>
</header>
<main class="page-main">
${body}
</main>
${siteFooter()}
</body>
</html>`
}

function siteFooter() {
  return `<footer class="site-footer">
<p>Want to collaborate or have questions? <a href="mailto:hello@wax-riffle.com">hello@wax-riffle.com</a></p>
<p class="footer-social"><a href="https://www.instagram.com/wax_riffle/" target="_blank" rel="noopener">Instagram</a>
<a href="https://open.spotify.com/playlist/1hcU9zfdCzaLwcFmMK1wHl" target="_blank" rel="noopener">Song of the Day playlist</a></p>
</footer>`
}

function breadcrumbs(items) {
  const html = items
    .map((item, i) =>
      i === items.length - 1 ? `<span aria-current="page">${esc(item.name)}</span>` : `<a href="${item.path}">${esc(item.name)}</a>`,
    )
    .join('<span class="crumb-sep" aria-hidden="true">/</span>')
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  }
  return { html: `<nav class="crumbs" aria-label="Breadcrumb">${html}</nav>`, data }
}

function albumGrid(items, { showDate = false } = {}) {
  if (!items.length) return ""
  return `<ul class="album-grid">${items
    .map(
      (a) => `<li><a class="grid-card" href="/album/${esc(a.s)}">
<img src="${esc(a.i || NO_COVER)}" alt="${esc(a.t)} by ${esc(a.a)}" loading="lazy" width="300" height="300">
<span class="grid-title">${esc(a.t)}</span>
<span class="grid-artist">${esc(a.a)}</span>
${showDate && a.d ? `<span class="grid-meta">${esc(formatDate(a.d))}</span>` : a.y ? `<span class="grid-meta">${esc(a.y)}</span>` : ""}
</a></li>`,
    )
    .join("")}</ul>`
}

function spotifyEmbed(album) {
  const m = String(album.spotifyLink || "").match(/open\.spotify\.com\/(album|track|playlist)\/([A-Za-z0-9]+)/)
  if (!m) return ""
  return `<div class="spotify-embed"><iframe title="${esc(album.title)} on Spotify" src="https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe></div>`
}

function listenLinks(album) {
  const q = encodeURIComponent(`${album.artist} ${album.title}`)
  const spotify = album.spotifyLink || `https://open.spotify.com/search/${q}`
  const apple = album.links?.appleMusic || `https://music.apple.com/us/search?term=${q}`
  const bandcamp = album.links?.bandcamp
  // A Bandcamp-only album: skip the search fallbacks, which would lead nowhere
  const searchOnly = bandcamp && !album.spotifyLink
  return `<div class="listen-on"><p class="listen-on-label">Listen on</p><div class="listen-links">
${bandcamp ? `<a href="${esc(bandcamp)}" target="_blank" rel="noopener" class="listen-btn" aria-label="Listen to ${esc(album.title)} on Bandcamp">${BANDCAMP_ICON}<span class="listen-name">Bandcamp</span></a>` : ""}
${searchOnly ? "" : `<a href="${esc(spotify)}" target="_blank" rel="noopener" class="listen-btn" aria-label="Listen to ${esc(album.title)} on Spotify">${SPOTIFY_ICON}<span class="listen-name">Spotify</span></a>`}
${searchOnly && !album.links?.appleMusic ? "" : `<a href="${esc(apple)}" target="_blank" rel="noopener" class="listen-btn" aria-label="Listen to ${esc(album.title)} on Apple Music">${APPLE_ICON}<span class="listen-name">Apple Music</span></a>`}
</div></div>`
}

// Small stable hash, so ties are broken the same way on every request but differently per album
function hashOf(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return h >>> 0
}
const artistKey = (name) => String(name || "").toLowerCase().replace(/\s*\(\d+\)$/, "").replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()
const isVarious = (name) => /^various( artists)?$/i.test(String(name || "").trim())

// Other records by the same artist (from the album's genre list)
function moreByArtist(album, genre) {
  if (!genre || isVarious(album.artist)) return []
  const key = artistKey(album.artist)
  if (!key) return []
  return getGenreList(genre).filter((a) => a.s !== album.slug && artistKey(a.a) === key).slice(0, RELATED_COUNT)
}

// Records that sound alike: shared Discogs styles count most, then a similar era.
// Falls back to neighbours in the genre list when nothing shares a style.
function relatedAlbums(album, genre, exclude = new Set()) {
  if (!genre) return []
  const list = getGenreList(genre)
  const styles = new Set(album.stylesRaw || [])
  const key = artistKey(album.artist)
  const scored = []
  for (const a of list) {
    if (a.s === album.slug || exclude.has(a.s) || (key && artistKey(a.a) === key)) continue
    let score = 0
    for (const st of a.st || []) if (styles.has(st)) score += 3
    if (!score) continue
    if (album.year && a.y) {
      const gap = Math.abs(album.year - a.y)
      score += gap <= 5 ? 2 : gap <= 10 ? 1 : 0
    }
    if (a.i) score += 0.5
    scored.push([score, hashOf(album.slug + a.s), a])
  }
  scored.sort((x, y) => y[0] - x[0] || x[1] - y[1])
  const picked = scored.slice(0, RELATED_COUNT).map((x) => x[2])
  if (picked.length < RELATED_COUNT) {
    const i = Math.max(0, list.findIndex((a) => a.s === album.slug))
    const taken = new Set(picked.map((a) => a.s))
    for (const a of [...list.slice(i + 1), ...list.slice(0, i)]) {
      if (picked.length >= RELATED_COUNT) break
      if (a.s === album.slug || taken.has(a.s) || exclude.has(a.s) || (key && artistKey(a.a) === key)) continue
      picked.push(a)
    }
  }
  return picked
}

// Albums that sound like the ones in an article: each album's closest matches, taken in turn,
// leaving out the article's own albums and artists
function similarToAlbums(albums, count = RELATED_COUNT) {
  const exclude = new Set(albums.map((a) => a.slug))
  const artists = new Set(albums.map((a) => artistKey(a.artist)))
  const lists = albums.map((a) => relatedAlbums(a, primaryGenre(a), exclude).filter((x) => !artists.has(artistKey(x.a))))
  const out = []
  const seen = new Set()
  for (let i = 0; out.length < count && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const a = l[i]
      if (!a || seen.has(a.s)) continue
      seen.add(a.s)
      out.push(a)
      if (out.length >= count) break
    }
  }
  return out
}

// Six Editor's Picks albums for an album page. Chosen by the album's own slug, so the
// page is the same for everyone (and for Google) but different pages show different picks.
function picksStripFor(album, count = 6) {
  const all = load("picks-strip.json", []).filter((a) => a.s !== album.slug)
  return all
    .map((a) => [hashOf(album.slug + a.s), a])
    .sort((x, y) => x[0] - y[0])
    .slice(0, count)
    .map((x) => x[1])
}

function renderAlbum(slug) {
  const album = getAlbum(slug)
  if (!album) return null
  const genre = primaryGenre(album)
  const g = genre ? GENRES[genre] : null
  const show = radioShow(album)
  const store = storeName(album.store)
  const year = album.year ? String(album.year) : ""
  const genreText = album.genre || (g ? g.label : "")

  const pick = album.editorsPick && !show
  const pickedBy = !show && album.pickedBy ? getArtists().find((a) => a.slug === album.pickedBySlug) : null
  const sourceLine = pickedBy
    ? `Picked by <a href="${artistPath(pickedBy)}">${esc(pickedBy.name)}</a>`
    : show
    ? `Heard on ${esc(show.title)}${album.broadcastDate ? `, ${esc(formatDate(album.broadcastDate))}` : ""}`
    : pick
      ? "Editor's Pick"
      : store
      ? `Found at <a href="${esc(storeUrl(album.store))}" target="_blank" rel="noopener">${esc(store)}</a>`
      : "Hand-picked by WaxRiffle"

  // Original descriptive text built from the album's own data
  const about = []
  about.push(
    `<em>${esc(album.title)}</em> is ${year ? `a ${esc(year)} ` : "an "}${genreText ? `${esc(genreText.toLowerCase().replace(/folk, world, & country/, "folk and world"))} ` : ""}record by ${esc(album.artist)}${album.labels ? `, released on ${esc(album.labels)}` : ""}.`,
  )
  if (show) {
    about.push(
      `A track from it was played on ${esc(show.title)}${album.broadcastDate ? ` on ${esc(formatDate(album.broadcastDate))}` : ""}, and WaxRiffle added the full album to its crate.`,
    )
  } else if (pickedBy) {
    about.push(`It was picked by ${esc(pickedBy.name)} for WaxRiffle's Artist Picks.`)
  } else if (pick) {
    about.push(`It was chosen as an Editor's Pick${album.pickedDate ? ` in ${esc(formatDate(album.pickedDate).replace(/^\d+ /, ""))}` : ""}.`)
  } else if (store) {
    about.push(
      `WaxRiffle found it in the crate of ${esc(store)}, a record seller on Discogs${album.inPool && album.price ? `, where a copy was listed at ${esc(album.price)}` : ""}.`,
    )
  }
  if (album.stylesRaw?.length && !show) about.push(`Styles: ${album.stylesRaw.map(esc).join(", ")}.`)

  // The full write-up from Editor's Picks, a Magazine article or an artist's list, when there is one.
  // Original text is what makes an album page worth ranking.
  const editorial = (() => {
    for (const source of [...issuesFeaturing(album.slug), ...articlesFeaturing(album.slug), ...artistsFeaturing(album.slug)]) {
      const entry = (source.featured ? [source.featured, ...(source.albums || [])] : source.albums || []).find((p) => p.slug === album.slug)
      if (entry?.text?.length) return entry.text
    }
    return null
  })()
  about.push("Listen to the full album on Spotify or Apple Music, or let WaxRiffle pick another record for you at random.")

  const buyLink =
    album.inPool && album.listingUrl
      ? `<a class="buy-link" href="${esc(album.listingUrl)}"${album.price ? ` data-price="${esc(album.price)}"` : ""} target="_blank" rel="noopener">Buy the record${album.price ? ` · ${esc(album.price)}` : ""}</a>`
      : album.discogsUrl
        ? `<a class="buy-link" href="${esc(album.discogsUrl)}" target="_blank" rel="noopener">View on Discogs</a>`
        : ""

  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: album.title, path: `/album/${album.slug}` },
  ])

  const byArtist = moreByArtist(album, genre)
  const related = relatedAlbums(album, genre, new Set(byArtist.map((a) => a.s)))
  const picksStrip = picksStripFor(album)
  // What the Save button stores: the same fields the random-album screen saves
  const saveData = {
    title: album.title, artist: album.artist, image: album.image, year: album.year, genre: album.genre,
    spotifyLink: album.spotifyLink, links: album.links, discogsId: album.discogsId, pageUrl: `/album/${album.slug}`,
    editorsPick: album.editorsPick || undefined,
  }
  const sameAs = [album.spotifyLink, album.links?.appleMusic, album.discogsUrl].filter(
    (u) => u && !u.includes("/search"),
  )
  const albumData = {
    "@context": "https://schema.org",
    "@type": "MusicAlbum",
    name: album.title,
    url: `${SITE_URL}/album/${album.slug}`,
    byArtist: { "@type": "MusicGroup", name: album.artist },
    ...(album.image ? { image: album.image } : {}),
    ...(year ? { datePublished: year } : {}),
    ...(album.genresRaw?.length ? { genre: album.genresRaw } : genreText ? { genre: genreText } : {}),
    ...(album.labels ? { recordLabel: { "@type": "Organization", name: album.labels.split(",")[0].trim() } } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  }

  // Artist first: people search "artist album"
  const title = `${album.artist} – ${album.title}${year ? ` (${year})` : ""} | WaxRiffle`
  const description = editorial
    ? truncate(editorial.join(" "), 160)
    : truncate(
    `Listen to ${album.title} by ${album.artist}${year ? `, a ${year}` : ", a"} ${genreText ? genreText.split(",")[0].toLowerCase() + " " : ""}record ${
      show ? `heard on ${show.title}` : pick ? "chosen as an Editor's Pick" : store ? `found at ${store}` : "picked by WaxRiffle"
    }. Stream it on Spotify or Apple Music.`,
    160,
  )

  const body = `${crumbs.html}
<article class="result-card album-card" data-album="${esc(album.slug)}" data-genre="${esc(String(album.genre || "").split(",")[0].trim())}" data-pick="${pick ? 1 : 0}">
<img class="result-cover" src="${esc(album.image || NO_COVER)}" alt="${esc(album.title)} by ${esc(album.artist)}, album cover" width="600" height="600">
<h1 class="result-title">${esc(album.title)}</h1>
<p class="result-artist">${esc(album.artist)}</p>
<p class="result-meta">${[year, album.genre, cleanLabels(album.labels)].filter(Boolean).map(esc).join(" · ")}</p>
<p class="result-source">${sourceLine}</p>
${spotifyEmbed(album)}
${listenLinks(album)}
<div class="album-actions">
<button type="button" class="page-save" id="page-save" data-album-json="${esc(JSON.stringify(saveData))}">♡ Save</button>
<a class="page-next" href="/?go=album">Next random album →</a>
</div>
${buyLink}
</article>
${
  related.length
    ? `<section class="page-section related-albums"><h2>If you like this</h2>${albumGrid(related)}</section>`
    : ""
}
${
  byArtist.length
    ? `<section class="page-section more-by-artist"><h2>More from ${esc(album.artist)}</h2>${albumGrid(byArtist)}</section>`
    : ""
}
<section class="page-section about-album">
<h2>About this record</h2>
${
  editorial
    ? `<div class="prose album-story">${editorial.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
<p class="album-facts">${about.join(" ")}</p>`
    : `<p>${about.join(" ")}</p>`
}
${issuesFeaturing(album.slug)
  .map((issue) => `<p class="featured-in">Featured in <a href="${picksPath(issue)}#${esc(album.slug)}">${esc(picksName(issue))}: ${esc(issue.title)}</a></p>`)
  .join("")}
${artistsFeaturing(album.slug)
  .map((a) => `<p class="featured-in">Picked by <a href="${artistPath(a)}#${esc(album.slug)}">${esc(a.name)}</a></p>`)
  .join("")}
${articlesFeaturing(album.slug)
  .map((a) => `<p class="featured-in">Featured in <a href="${articlePath(a)}#${esc(album.slug)}">${esc(a.title)}</a></p>`)
  .join("")}
</section>
${
  picksStrip.length
    ? `<section class="page-section picks-strip"><div class="home-row-head"><h2>From Editor's Picks</h2><a href="/picks">All issues →</a></div>
<ul class="home-strip">${picksStrip
        .map((a) => `<li><a href="/album/${esc(a.s)}"><img src="${esc(a.i)}" alt="" loading="lazy" width="140" height="140"><span class="home-strip-title" dir="auto">${esc(a.t)}</span><span class="home-strip-artist" dir="auto">${esc(a.a)}</span></a></li>`)
        .join("")}</ul></section>`
    : ""
}
<script src="/float-actions.js" defer></script>
<div class="page-cta">
<a class="cta-primary" href="/?go=album">Find a random album</a>
${g ? `<a class="cta-secondary" href="/genre/${esc(genre)}">More ${esc(g.name)}</a>` : ""}
</div>
<script>
(function () {
  var btn = document.getElementById("page-save")
  if (!btn) return
  var album = JSON.parse(btn.getAttribute("data-album-json"))
  var id = album.discogsId ? String(album.discogsId) : album.artist + "|" + album.title
  var idOf = function (a) { return a.discogsId ? String(a.discogsId) : a.artist + "|" + a.title }
  var read = function () { try { return JSON.parse(localStorage.getItem("waxriffle_saved") || "[]") } catch (e) { return [] } }
  var paint = function () {
    var saved = read(), on = saved.some(function (a) { return idOf(a) === id })
    btn.textContent = on ? "♥ Saved" : "♡ Save"
    btn.classList.toggle("saved", on)
    var n = document.getElementById("saved-num"), c = document.getElementById("saved-count"), link = document.getElementById("saved-counter")
    if (n && c && link) { n.textContent = saved.length; c.style.display = saved.length ? "inline" : "none"; link.classList.toggle("has-saves", saved.length > 0) }
  }
  btn.addEventListener("click", function () {
    var saved = read(), on = saved.some(function (a) { return idOf(a) === id })
    saved = on ? saved.filter(function (a) { return idOf(a) !== id }) : [Object.assign({ savedAt: Date.now() }, album)].concat(saved)
    try { localStorage.setItem("waxriffle_saved", JSON.stringify(saved)) } catch (e) {}
    if (window.wrTrack) window.wrTrack(on ? "unsave_album" : "save_album", { album_slug: album.pageUrl.split("/").pop(), album_genre: String(album.genre || "").split(",")[0].trim() || undefined, editors_pick: album.editorsPick ? "yes" : "no", link_location: "album" })
    paint()
  })
  paint()
})()
</script>`

  return layout({
    title,
    description,
    canonicalPath: `/album/${album.slug}`,
    image: album.image,
    ogType: "music.album",
    structuredData: [albumData, crumbs.data],
    body,
  })
}

function renderGenre(genre, page = 1) {
  const g = GENRES[genre]
  if (!g) return null
  const list = getGenreList(genre)
  const pageCount = Math.max(1, Math.ceil(list.length / GENRE_PAGE_SIZE))
  if (!Number.isInteger(page) || page < 1 || page > pageCount) return null
  const items = list.slice((page - 1) * GENRE_PAGE_SIZE, page * GENRE_PAGE_SIZE)
  const pagePath = (p) => (p === 1 ? `/genre/${genre}` : `/genre/${genre}/page/${p}`)

  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: g.label, path: `/genre/${genre}` },
  ])
  const pager =
    pageCount > 1
      ? `<nav class="pager" aria-label="Pages">${page > 1 ? `<a href="${pagePath(page - 1)}" rel="prev">← Newer</a>` : "<span></span>"}<span>Page ${page} of ${pageCount}</span>${page < pageCount ? `<a href="${pagePath(page + 1)}" rel="next">Older →</a>` : "<span></span>"}</nav>`
      : ""

  const heading = `${g.label} records`
  const title = `${heading}: random ${g.name} albums from real record stores${page > 1 ? ` (page ${page})` : ""} | WaxRiffle`
  const body = `${crumbs.html}
<section class="page-intro">
<h1>${esc(heading)}</h1>
<p>${esc(g.intro)} ${list.length} records so far, with more added every day.</p>
<div class="page-cta"><a class="cta-primary" href="/">Find a random album</a></div>
</section>
${albumGrid(items)}
${pager}`

  return layout({
    title,
    description: truncate(`${g.intro} Listen on Spotify and Apple Music.`, 160),
    canonicalPath: pagePath(page),
    structuredData: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: heading,
        url: `${SITE_URL}${pagePath(page)}`,
        description: g.intro,
      },
      crumbs.data,
    ],
    body,
  })
}


// ===== Magazine =====

const youtubeEmbed = (id, title) =>
  `<div class="video-embed"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?rel=0" title="${esc(title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`

function pickEmbed(pick, album) {
  // No player id in the issue file: fall back to the album's own Spotify link
  if (!pick.spotify && !pick.bandcamp) {
    const id = String(album?.spotifyLink || "").match(/album\/([A-Za-z0-9]+)/)?.[1]
    if (id) pick = { ...pick, spotify: id }
  }
  if (pick.spotify)
    return `<div class="pick-embed"><iframe title="${esc(album?.title || "Album")} on Spotify" src="https://open.spotify.com/embed/album/${esc(pick.spotify)}?utm_source=generator" height="152" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe></div>`
  if (pick.bandcamp)
    return `<div class="pick-embed">${["light", "dark"].map((mode) => `<iframe class="only-${mode}" title="${esc(album?.title || "Album")} on Bandcamp" src="https://bandcamp.com/EmbeddedPlayer/album=${esc(pick.bandcamp)}/size=large/bgcol=${mode === "light" ? "ffffff" : "232326"}/linkcol=${mode === "light" ? "5150e0" : "9d9cff"}/tracklist=false/artwork=none/transparent=true/" height="120" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe>`).join("")}</div>`
  return ""
}

// Four covers from an issue, for cards and the page header
function issueCovers(issue, count = 4) {
  return issue.albums
    .map((p) => getAlbum(p.slug)?.image)
    .filter(Boolean)
    .slice(0, count)
}

function issueCard(issue) {
  const [cover] = issueCovers(issue, 1)
  return `<li><a class="issue-card" href="${picksPath(issue)}">
${cover ? `<img class="issue-cover" src="${esc(cover)}" alt="" loading="lazy" width="300" height="300">` : ""}
<span class="issue-number">${esc(picksName(issue))} · ${esc(formatDate(issue.date))}</span>
<span class="issue-title">${esc(issue.title)}</span>
</a></li>`
}

// The newest issue, shown large at the top of the index
function issueFeature(issue) {
  const [lead, ...rest] = issueCovers(issue, 5)
  return `<a class="issue-feature" href="${picksPath(issue)}">
${lead ? `<img class="issue-feature-cover" src="${esc(lead)}" alt="" width="400" height="400">` : ""}
<span class="issue-feature-text">
<span class="issue-number">${esc(picksName(issue))} · ${esc(formatDate(issue.date))}</span>
<span class="issue-feature-title">${esc(issue.title)}</span>
${issue.description ? `<span class="issue-feature-desc">${esc(issue.description)}</span>` : ""}
${rest.length ? `<span class="issue-strip" aria-hidden="true">${rest.map((c) => `<img src="${esc(c)}" alt="" loading="lazy" width="72" height="72">`).join("")}</span>` : ""}
</span>
</a>`
}

// One album inside an issue or an article: cover, titles, text, player. n numbers the albums in a list article.
// coverless: skip the small cover when the Spotify player below already shows it
function pickSection(pick, n, { coverless = false } = {}) {
  const album = getAlbum(pick.slug)
  if (!album) return ""
  const meta = [album.year, cleanLabels(album.labels) || pick.label].filter(Boolean).map(esc).join(" · ")
  const embed = pickEmbed(pick, album)
  // Direct links to the album on each service we actually know about (no search fallbacks)
  const spotifyUrl = pick.spotify ? `https://open.spotify.com/album/${pick.spotify}` : album.spotifyLink
  const services = [
    spotifyUrl && ["Spotify", spotifyUrl, SPOTIFY_ICON],
    album.links?.appleMusic && ["Apple Music", album.links.appleMusic, APPLE_ICON],
    album.links?.bandcamp && ["Bandcamp", album.links.bandcamp, BANDCAMP_ICON],
  ].filter(Boolean)
  const listen = services.length
    ? `<p class="pick-listen"><span>Listen on</span>${services
        .map(([name, url, icon]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${icon}${name}</a>`)
        .join("")}</p>`
    : ""
  const showCover = !(coverless && embed.includes("open.spotify.com"))
  return `<section class="pick${showCover ? "" : " is-coverless"}" id="${esc(pick.slug)}">
<div class="pick-head">
${showCover ? `<a class="pick-cover" href="/album/${esc(album.slug)}"><img src="${esc(album.image || NO_COVER)}" alt="${esc(album.title)} by ${esc(album.artist)}, album cover" width="160" height="160" loading="lazy"></a>` : ""}
<div class="pick-titles">
${n ? `<p class="pick-num">${n}</p>` : ""}
<h3><a href="/album/${esc(album.slug)}">${esc(album.title)}</a></h3>
<p class="pick-artist">${esc(album.artist)}</p>
${meta ? `<p class="pick-meta">${meta}</p>` : ""}
</div>
</div>
<div class="prose">${pick.text.map((t) => `<p>${para(t)}</p>`).join("")}</div>
${embed}
${listen}
</section>`
}

// Guides and lists (data/magazine/articles/*.json). Until the first one is out, a holding page Google skips.
function renderMagazine() {
  const articles = getArticles()
  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: "Magazine", path: "/magazine" },
  ])
  const intro = "Guides and deep dives for curious listeners: where to start with a sound, a label or an artist, told through the records that matter."
  const list = articles.length
    ? `<ul class="issue-list article-list">${articles
        .map((a) => {
          const cover = articleCover(a)
          return `<li><a class="issue-card" href="${articlePath(a)}">
${cover ? `<img class="issue-cover" src="${esc(cover)}" alt="" loading="lazy" width="300" height="300">` : ""}
<span class="issue-number">${esc(formatDate(a.date))}</span>
<span class="issue-title">${esc(a.title)}</span>
<span class="article-dek">${esc(a.description)}</span>
</a></li>`
        })
        .join("")}</ul>`
    : `<p class="coming-soon">The first stories are on their way.</p>
<div class="page-cta"><a class="cta-primary" href="/picks">Read the Editor's Picks</a></div>`
  const body = `${crumbs.html}
<section class="page-intro">
<h1>Magazine</h1>
<p>${intro}</p>
</section>
${list}`
  return layout({
    title: "Magazine: guides to music worth discovering | WaxRiffle",
    description: "Guides and deep dives for curious listeners: where to start with a sound, a label or an artist.",
    canonicalPath: "/magazine",
    section: "magazine",
    noindex: !articles.length,
    structuredData: [crumbs.data],
    body,
  })
}

function renderArtistsIndex() {
  const artists = getArtists()
  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: "Artist Picks", path: "/artists" },
  ])
  const intro = "Musicians, DJs and producers share the albums everyone should hear, in their own words."
  const list = artists.length
    ? `<ul class="issue-list">${artists
        .map((a) => {
          const cover = a.photo || issueCovers(a, 1)[0]
          return `<li><a class="issue-card" href="${artistPath(a)}">
${cover ? `<img class="issue-cover${a.photo ? " is-photo" : ""}" src="${esc(cover)}" alt="" loading="lazy" width="300" height="300">` : ""}
<span class="issue-title">${esc(a.name)}</span>
${a.role ? `<span class="issue-number">${esc(a.role)}</span>` : ""}
</a></li>`
        })
        .join("")}</ul>`
    : `<p class="coming-soon">The first lists are on their way.</p>`
  const body = `${crumbs.html}
<section class="page-intro">
<h1>Artist Picks</h1>
<p>${intro}</p>
</section>
${list}`
  return layout({
    title: "Artist Picks: albums chosen by musicians, DJs and producers | WaxRiffle",
    description: "Musicians, DJs and producers share the albums everyone should hear, in their own words. Listen to every pick.",
    canonicalPath: "/artists",
    section: "artists",
    noindex: !artists.length,
    structuredData: [crumbs.data],
    body,
  })
}

function renderArtist(slug) {
  const artist = findArtist(slug)
  if (!artist) return null
  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: "Artist Picks", path: "/artists" },
    { name: artist.name, path: artistPath(artist) },
  ])
  const albums = artist.albums.map((p) => getAlbum(p.slug)).filter(Boolean)
  const covers = albums.map((a) => a.image).filter(Boolean)
  const heading = `${artist.name}'s picks`
  const data = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${heading}: ${albums.length} albums everyone should hear`,
    datePublished: artist.date,
    author: { "@type": "Person", name: artist.name, ...(artist.link ? { url: artist.link } : {}) },
    publisher: { "@type": "Organization", name: "WaxRiffle", url: SITE_URL },
    mainEntityOfPage: `${SITE_URL}${artistPath(artist)}`,
    ...(covers.length ? { image: artist.photo ? [artist.photo, ...covers] : covers } : {}),
    about: albums.map((a) => ({ "@type": "MusicAlbum", name: a.title, byArtist: { "@type": "MusicGroup", name: a.artist }, url: `${SITE_URL}/album/${a.slug}` })),
  }
  const links = [
    ...(artist.links || []).map((l) => `<a class="artist-link" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`),
    artist.link ? `<a class="artist-link" href="${esc(artist.link)}" target="_blank" rel="noopener">Listen to ${esc(artist.name)}</a>` : "",
    artist.instagram ? `<a class="artist-link" href="https://www.instagram.com/${esc(artist.instagram)}/" target="_blank" rel="noopener">Instagram</a>` : "",
  ].join("")
  const body = `${crumbs.html}
<article class="mag-article">
<div class="mag-head artist-head">
<h1>${esc(heading)}</h1>
${artist.role ? `<p class="mag-meta">${esc(artist.role)}</p>` : ""}
${artist.photo ? `<img class="artist-photo" src="${esc(artist.photo)}" alt="${esc(artist.name)}" width="640" height="640">` : ""}
${links ? `<div class="artist-links">${links}</div>` : ""}
${artist.bio?.length ? `<div class="prose mag-lede">${artist.bio.map((t) => `<p>${esc(t)}</p>`).join("")}</div>` : ""}
</div>
<section class="mag-section mag-list">
${artist.albums.map((pick) => pickSection(pick, 0, { coverless: true })).join("")}
</section>
<div class="page-cta"><a class="cta-primary" href="/">Find a random album</a><a class="cta-secondary" href="/artists">More Artist Picks</a></div>
</article>`
  return layout({
    title: `${heading}: ${albums.length} albums everyone should hear | WaxRiffle`,
    description: truncate(`${artist.name}${artist.role ? `, ${artist.role},` : ""} picks ${albums.length} albums everyone should hear: ${albums.slice(0, 4).map((a) => `${a.title} by ${a.artist}`).join(", ")} and more.`, 160),
    canonicalPath: artistPath(artist),
    image: artist.photo || covers[0],
    ogType: "article",
    section: "artists",
    noindex: Boolean(artist.hidden),
    structuredData: [data, crumbs.data],
    body,
  })
}

// The form artists fill in (/share-your-picks). Link only: not in the menu or the sitemap.
// Answers are emailed to the site inbox (waxriffle@gmail.com) through Web3Forms.
// The access key is public by design: it only lets the form send mail to that inbox.
const WEB3FORMS_KEY = "78e4ee1d-16bc-4791-9e77-de54bfd639df"
const SUBMIT_FALLBACK_EMAIL = "hello@wax-riffle.com"
function renderSubmit(sent) {
  const field = (name, label, { type = "text", required = false, placeholder = "", hint = "" } = {}) =>
    `<label class="form-field"><span class="form-label">${esc(label)}${required ? "" : ' <em>optional</em>'}</span>
${hint ? `<span class="form-hint">${esc(hint)}</span>` : ""}
<input type="${type}" name="${esc(name)}"${required ? " required" : ""}${placeholder ? ` placeholder="${esc(placeholder)}"` : ""}></label>`
  const albumRow = (i) => {
    const req = i === 1
    return `<fieldset class="album-row">
<legend>Album ${i}${req ? "" : ' <em>optional</em>'}</legend>
<input type="text" name="Album ${i} artist" placeholder="Artist"${req ? " required" : ""} aria-label="Album ${i}: artist">
<input type="text" name="Album ${i} title" placeholder="Album"${req ? " required" : ""} aria-label="Album ${i}: album title">
<textarea name="Album ${i} why" rows="2" placeholder="A line or two on why it matters to you (optional)" aria-label="Album ${i}: why"></textarea>
</fieldset>`
  }
  const body = sent
    ? `<section class="page-intro">
<h1>Thank you!</h1>
<p>Your picks are in. We'll put your page together and send you the link before it goes live.</p>
<div class="page-cta"><a class="cta-primary" href="/">Find a random album</a></div>
</section>`
    : `<article class="mag-article submit-page">
<div class="mag-head">
<h1>Share your picks</h1>
<div class="prose mag-lede"><p>WaxRiffle is a music discovery site built on human picks, not algorithms. Tell us up to 10 albums you think everyone should hear: any genre, any era. You'll get your own page with your picks, a player for each album and links to your music.</p></div>
</div>
<form class="submit-form" id="picks-form" action="https://api.web3forms.com/submit" method="POST">
<input type="hidden" name="access_key" value="${WEB3FORMS_KEY}">
<input type="hidden" name="subject" value="New Artist Picks submission">
<input type="hidden" name="from_name" value="WaxRiffle">
<input type="hidden" name="redirect" value="${SITE_URL}/share-your-picks?sent=1">
<input type="checkbox" name="botcheck" class="form-honey" tabindex="-1" autocomplete="off" aria-hidden="true">

<h2>About you</h2>
${field("Name", "Name as you'd like it to appear", { required: true })}
${field("About", "One line about you", { required: true, placeholder: "DJ and producer, Brooklyn" })}
${field("Email", "Email", { type: "email", hint: "If you would like to see your page before it goes live. Never shown on the site." })}

<h2>Your links</h2>
<p class="form-note">Anything you'd like on your page. Leave out what you don't use.</p>
${field("Instagram", "Instagram", { placeholder: "@yourname" })}
${field("Mixcloud", "Mixcloud", { type: "url", placeholder: "https://" })}
${field("SoundCloud", "SoundCloud", { type: "url", placeholder: "https://" })}
${field("Bandcamp", "Bandcamp", { type: "url", placeholder: "https://" })}
${field("Spotify", "Spotify", { type: "url", placeholder: "https://" })}
${field("Website", "Website or anything else", { type: "url", placeholder: "https://" })}
${field("Photo", "Link to a photo of you", { type: "url", placeholder: "https://", hint: "A square photo works best. You can also send one by email later." })}

<h2>Your albums</h2>
<p class="form-note">Up to 10. Three is great too. Only the first one is required.</p>
${Array.from({ length: 10 }, (_, i) => albumRow(i + 1)).join("\n")}

<label class="form-check"><input type="checkbox" name="Consent" value="Yes" required> <span>I agree that WaxRiffle may publish my name, photo, links and words on the site.</span></label>
<button type="submit" class="cta-primary">Send my picks</button>
<p class="form-status" role="status" hidden></p>
</form>
<div class="form-done" id="picks-done" hidden>
<h2>Thank you!</h2>
<p>Your picks are on their way to us. We'll put your page together and get back to you.</p>
<p class="form-done-status" role="status">Sending… keep this page open for a few seconds.</p>
<div class="page-cta"><a class="cta-primary" href="/">Find a random album</a></div>
</div>
<script>
// The form service can take a while to answer.
// So the thank-you note shows at once while the picks send in the background; if sending
// fails, the form comes back with everything still filled in. Without JavaScript the form
// still posts the ordinary way.
(function () {
  var form = document.getElementById("picks-form");
  var done = document.getElementById("picks-done");
  var doneStatus = done.querySelector(".form-done-status");
  var status = form.querySelector(".form-status");
  var button = form.querySelector("button[type=submit]");
  var track = function (e, p) { if (window.wrTrack) window.wrTrack(e, p) };
  form.addEventListener("focusin", function () { if (!form.dataset.started) { form.dataset.started = "1"; track("picks_form_start") } });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (form.elements.botcheck.checked) return;
    var body = new FormData();
    new FormData(form).forEach(function (value, key) {
      if (key !== "redirect" && key !== "botcheck" && String(value).trim()) body.append(key, value);
    });
    form.hidden = true;
    status.hidden = true;
    done.hidden = false;
    doneStatus.className = "form-done-status";
    doneStatus.textContent = "Sending… keep this page open for a few seconds.";
    window.scrollTo({ top: 0, behavior: "smooth" });
    fetch("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: body,
      keepalive: true
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (String(res.success) !== "true") throw new Error(res.message || "Not sent");
        track("picks_form_submit", { status: "sent" });
        doneStatus.className = "form-done-status is-sent";
        doneStatus.textContent = "Sent. You can close this page.";
      })
      .catch(function () {
        track("picks_form_submit", { status: "failed" });
        done.hidden = true;
        form.hidden = false;
        button.disabled = false;
        status.hidden = false;
        // If the form service is down, hand the picks over as a ready-made email so nothing is lost.
        var lines = [];
        body.forEach(function (value, key) { if (["access_key", "subject", "from_name"].indexOf(key) < 0) lines.push(key + ": " + value); });
        var mailto = "mailto:${SUBMIT_FALLBACK_EMAIL}?subject=" + encodeURIComponent("My Artist Picks") + "&body=" + encodeURIComponent(lines.join("\\n"));
        status.textContent = "Something went wrong and your picks were not sent. ";
        var link = document.createElement("a");
        link.href = mailto;
        link.textContent = "Email my picks instead";
        status.appendChild(link);
        status.appendChild(document.createTextNode(" (everything you filled in is already in the email), or try again in a little while."));
        status.scrollIntoView({ behavior: "smooth", block: "center" });
      });
  });
})();
</script>
</article>`
  return layout({
    title: "Share your picks | WaxRiffle",
    description: "Tell us up to 10 albums everyone should hear and get your own Artist Picks page on WaxRiffle.",
    canonicalPath: "/share-your-picks",
    noindex: true,
    bodyClass: "light-page",
    body,
  })
}

function renderArticle(slug) {
  const article = getArticles().find((a) => a.slug === slug)
  if (!article) return null
  const url = `${SITE_URL}${articlePath(article)}`
  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: "Magazine", path: "/magazine" },
    { name: article.title, path: articlePath(article) },
  ])
  const albums = articleAlbums(article).map((p) => getAlbum(p.slug)).filter(Boolean)
  const covers = [
    ...(article.introImage?.src ? [SITE_URL + article.introImage.src] : []),
    ...albums.map((a) => a.image).filter(Boolean),
  ]
  const data = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description,
    datePublished: article.date,
    author: { "@type": "Person", name: article.author },
    publisher: { "@type": "Organization", name: "WaxRiffle", url: SITE_URL },
    mainEntityOfPage: url,
    ...(covers.length ? { image: covers } : {}),
    about: albums.map((a) => ({ "@type": "MusicAlbum", name: a.title, byArtist: { "@type": "MusicGroup", name: a.artist }, url: `${SITE_URL}/album/${a.slug}` })),
  }
  // The genre most of the article's albums share: the button at the end shuffles through it
  const genreCount = {}
  for (const a of albums) { const g = primaryGenre(a); if (g) genreCount[g] = (genreCount[g] || 0) + 1 }
  const mainGenre = Object.entries(genreCount).sort((x, y) => y[1] - x[1])[0]?.[0] || null
  const similar = similarToAlbums(albums, 8) // two full rows in the article column
  const related = (article.related || [])
    .map(
      (r) => `<li><a href="${esc(r.path)}">${esc(r.title)}</a>${r.text ? `<span>${esc(r.text)}</span>` : ""}</li>`,
    )
    .join("")
  const body = `${crumbs.html}
<article class="mag-article">
<div class="mag-head">
<h1>${esc(article.title)}</h1>
<p class="mag-meta">${esc(formatDate(article.date))} · By ${esc(article.author)}</p>
<div class="prose mag-lede">${article.intro.map((t) => `<p>${para(t)}</p>`).join("")}</div>
${figure(article.introImage)}
</div>
${(article.sections || []).map(textSection).join("")}
${
  article.featured
    ? `<section class="mag-section mag-featured">
<h2>${esc(article.featured.heading || "The album")}</h2>
${(article.featured.intro || []).length ? `<div class="prose">${article.featured.intro.map((t) => `<p>${esc(t)}</p>`).join("")}</div>` : ""}
${pickSection(article.featured)}
</section>`
    : ""
}
${(article.albums || []).length ? `<section class="mag-section mag-list">
${article.listHeading ? `<h2>${esc(article.listHeading)}</h2>` : ""}
${article.albums.map((pick, i) => pickSection(pick, i + 1)).join("")}
</section>` : ""}
${(article.closing || []).map(textSection).join("")}
${booksSection(article)}
${related ? `<section class="mag-section"><h2>Keep digging</h2><ul class="related-list">${related}</ul></section>` : ""}
${similar.length ? `<section class="mag-section related-albums"><h2>If you like this, you may also like</h2>${albumGrid(similar)}</section>` : ""}
<div class="page-cta"><a class="cta-primary" href="/?go=article${mainGenre ? `&genre=${esc(mainGenre)}` : ""}">${mainGenre ? `Find more ${esc(GENRES[mainGenre].name)} albums` : "Find a random album"}</a></div>
</article>`
  return layout({
    title: `${article.title} | WaxRiffle Magazine`,
    description: truncate(article.description, 160),
    canonicalPath: articlePath(article),
    image: covers[0],
    ogType: "article",
    section: "magazine",
    structuredData: [data, crumbs.data],
    body,
  })
}

function renderPicksIndex() {
  const issues = getPicks()
  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: "Editor's Picks", path: "/picks" },
  ])
  const body = `${crumbs.html}
<section class="page-intro">
<h1>Editor's Picks</h1>
<p>Every week, the new albums the editor couldn't stop playing, with the stories behind them and a player for each one.</p>
</section>
${issues.length ? issueFeature(issues[0]) : ""}
<ul class="issue-list">${issues.slice(1).map(issueCard).join("")}</ul>`
  return layout({
    title: "Editor's Picks: the best new albums, every week | WaxRiffle",
    description: "Every week, the new albums the editor couldn't stop playing, with the stories behind them. Listen on Spotify and Bandcamp.",
    canonicalPath: "/picks",
    section: "picks",
    structuredData: [crumbs.data],
    body,
  })
}

function renderPicksIssue(slug) {
  const issues = getPicks()
  const index = issues.findIndex((i) => i.slug === slug)
  if (index === -1) return null
  const issue = issues[index]
  const newer = issues[index - 1]
  const older = issues[index + 1]
  const url = `${SITE_URL}${picksPath(issue)}`

  const crumbs = breadcrumbs([
    { name: "Home", path: "/" },
    { name: "Editor's Picks", path: "/picks" },
    { name: `#${issue.issue}`, path: picksPath(issue) },
  ])

  const albumsHtml = issue.albums.map((pick) => pickSection(pick)).join("")

  const moreHtml = (issue.more || [])
    .map(
      (item) => `<section class="more-item">
<h3>${item.link ? `<a href="${esc(item.link)}" target="_blank" rel="noopener">${esc(item.title)}</a>` : esc(item.title)}</h3>
<div class="prose">${item.text.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
${item.youtube ? youtubeEmbed(item.youtube, item.title) : ""}
${item.youtubeExtra ? youtubeEmbed(item.youtubeExtra, item.title) : ""}
${item.spotifyPlaylist ? `<div class="pick-embed"><iframe title="${esc(item.title)} on Spotify" src="https://open.spotify.com/embed/playlist/${esc(item.spotifyPlaylist)}?utm_source=generator&theme=0" height="352" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe></div>` : ""}
${item.link ? `<p class="more-link"><a href="${esc(item.link)}" target="_blank" rel="noopener">Open ${esc(new URL(item.link).hostname.replace(/^www\./, ""))} ↗</a></p>` : ""}
</section>`,
    )
    .join("")

  const covers = issueCovers(issue, 5)
  const article = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${picksName(issue)}: ${issue.title}`,
    description: issue.description,
    datePublished: issue.date,
    author: { "@type": "Person", name: issue.author },
    publisher: { "@type": "Organization", name: "WaxRiffle", url: SITE_URL },
    mainEntityOfPage: url,
    ...(covers.length ? { image: covers } : {}),
    about: issue.albums
      .map((p) => getAlbum(p.slug))
      .filter(Boolean)
      .map((a) => ({ "@type": "MusicAlbum", name: a.title, byArtist: { "@type": "MusicGroup", name: a.artist }, url: `${SITE_URL}/album/${a.slug}` })),
  }

  const body = `${crumbs.html}
<article class="mag-article">
<div class="mag-head">
<h1>${esc(issue.title)}</h1>
<p class="mag-meta">${esc(picksName(issue))} · ${esc(formatDate(issue.date))} · By ${esc(issue.author)}</p>
<div class="prose mag-lede">${issue.intro.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
</div>
<section class="mag-section">
<h2>This week's records</h2>
${albumsHtml}
</section>
${moreHtml ? `<section class="mag-section"><h2>More music this week</h2>${moreHtml}</section>` : ""}
<nav class="issue-nav" aria-label="More issues">
${older ? `<a class="issue-nav-older" href="${picksPath(older)}"><span>Previous issue</span>${esc(picksName(older))}</a>` : "<span></span>"}
${newer ? `<a class="issue-nav-newer" href="${picksPath(newer)}"><span>Next issue</span>${esc(picksName(newer))}</a>` : "<span></span>"}
</nav>
<div class="page-cta"><a class="cta-primary" href="/">Find a random album</a></div>
</article>`

  return layout({
    title: `${picksName(issue)}: ${issue.title} | WaxRiffle`,
    description: truncate(issue.description, 160),
    canonicalPath: picksPath(issue),
    image: covers[0],
    ogType: "article",
    section: "picks",
    structuredData: [article, crumbs.data],
    body,
  })
}

function renderNotFound() {
  return layout({
    title: "Page not found | WaxRiffle",
    description: "This page doesn't exist.",
    canonicalPath: "/",
    noindex: true,
    body: `<section class="page-intro"><h1>This record isn't in the crate</h1><p>The page you're looking for doesn't exist.</p><div class="page-cta"><a class="cta-primary" href="/">Find a random album</a></div></section>`,
  })
}

// route: { type: "album" | "genre", slug, genre, page }
function renderRoute(route) {
  let html = null
  if (route.type === "album" && route.slug) html = renderAlbum(String(route.slug))
  else if (route.type === "genre") html = renderGenre(String(route.genre || ""), Number(route.page || 1))
  else if (route.type === "submit") html = renderSubmit(String(route.sent || "") === "1")
  else if (route.type === "artists") html = route.slug ? renderArtist(String(route.slug)) : renderArtistsIndex()
  else if (route.type === "magazine") html = route.slug ? renderArticle(String(route.slug)) : renderMagazine()
  else if (route.type === "picks") html = route.slug ? renderPicksIssue(String(route.slug)) : renderPicksIndex()
  return html ? { status: 200, html } : { status: 404, html: renderNotFound() }
}

// Home page feed under the Find Album button: latest issue, latest article, recent picks.
// Written into index.html by scripts/build-pages.js, so the home page stays static.
function renderHomeFeed() {
  const [issue] = getPicks()
  const [article] = getArticles()
  const recent = []
  const seen = new Set()
  for (const iss of getPicks()) {
    for (const p of iss.albums) {
      const a = getAlbum(p.slug)
      if (!a?.image || seen.has(p.slug)) continue
      seen.add(p.slug)
      recent.push(a)
    }
  }
  // Shuffled: a different set on every build, and again in the browser on every visit
  for (let i = recent.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[recent[i], recent[j]] = [recent[j], recent[i]]
  }
  const card = (href, label, cover, title, desc) => `<a class="home-card" href="${href}">
${cover ? `<img class="home-card-cover" src="${esc(cover)}" alt="" loading="lazy" width="160" height="160">` : ""}
<span class="home-card-text">
<span class="home-card-label">${label}</span>
<span class="home-card-title">${esc(title)}</span>
${desc ? `<span class="home-card-desc">${esc(desc)}</span>` : ""}
</span>
</a>`
  const parts = []
  if (issue || article) {
    parts.push(`<div class="home-cards">
${issue ? card(picksPath(issue), `Latest ${esc(picksName(issue))}`, issueCovers(issue, 1)[0], issue.title, issue.description) : ""}
${article ? card(articlePath(article), "From the Magazine", articleCover(article), article.title, article.description) : ""}
</div>`)
  }
  if (recent.length) {
    parts.push(`<div class="home-recent">
<div class="home-row-head"><h2>From Editor's Picks</h2><a href="/picks">All issues →</a></div>
<ul class="home-strip" id="home-strip">
${recent
  .slice(0, 12)
  .map(
    (a) => `<li><a href="/album/${esc(a.slug)}">
<img src="${esc(a.image)}" alt="" loading="lazy" width="140" height="140">
<span class="home-strip-title" dir="auto">${esc(a.title)}</span>
<span class="home-strip-artist" dir="auto">${esc(a.artist)}</span>
</a></li>`,
  )
  .join("")}
</ul>
<script type="application/json" id="home-strip-data">${JSON.stringify(recent.map((a) => [a.slug, a.title, a.artist, a.image])).replace(/</g, "\\u003c")}</script>
<script>
(function () {
  try {
    var all = JSON.parse(document.getElementById("home-strip-data").textContent)
    for (var i = all.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = all[i]; all[i] = all[j]; all[j] = t }
    var esc = function (v) { return String(v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) }
    document.getElementById("home-strip").innerHTML = all.slice(0, 12).map(function (a) {
      return '<li><a href="/album/' + encodeURIComponent(a[0]) + '"><img src="' + esc(a[3]) + '" alt="" loading="lazy" width="140" height="140"><span class="home-strip-title" dir="auto">' + esc(a[1]) + '</span><span class="home-strip-artist" dir="auto">' + esc(a[2]) + '</span></a></li>'
    }).join("")
  } catch (e) {}
})()
</script>
</div>`)
  }
  if (!parts.length) return ""
  return `<section class="home-feed" aria-label="From the editors">
${parts.join("\n")}
</section>`
}

module.exports = { renderRoute, renderHomeFeed }
