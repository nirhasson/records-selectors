// WaxRiffle analytics: sends named events to the dataLayer for Google Tag Manager.
// GTM needs one Custom Event trigger for these names and one GA4 event tag that passes
// the parameters below along. Pages call window.wrTrack(name, params); clicks on links
// are picked up here, so most pages need no code of their own.
(function () {
  var w = window
  w.dataLayer = w.dataLayer || []

  // Every key any event uses. Each push sets all of them (unused ones to undefined) so a value
  // from an earlier event never leaks into the next one through GTM's data model.
  var KEYS = ["page_type", "source", "album_slug", "album_genre", "editors_pick", "platform", "area",
    "destination", "method", "genre", "selected", "status", "price", "link_location"]

  function pageType(path) {
    if (path === "/" || path === "/index.html") return "home"
    var m = path.match(/^\/(album|genre|picks|magazine|artists|share-your-picks)(\/[^/]+)?/)
    if (!m) return "other"
    var one = { album: "album", genre: "genre", picks: "issue", magazine: "article", artists: "artist", "share-your-picks": "submit" }
    var index = { picks: "picks_index", magazine: "magazine_index", artists: "artists_index" }
    return m[2] ? one[m[1]] : index[m[1]] || one[m[1]]
  }
  var PAGE = pageType(location.pathname)

  // The album the visitor is looking at: the album page's own data, or the one the
  // random-album screen sets through window.wrSetAlbum.
  var current = null
  var pageAlbum = document.querySelector("[data-album]")
  if (pageAlbum) current = { album_slug: pageAlbum.dataset.album, album_genre: pageAlbum.dataset.genre || undefined, editors_pick: pageAlbum.dataset.pick === "1" ? "yes" : "no" }
  w.wrSetAlbum = function (album) { current = album }

  function track(event, params) {
    var push = { event: event }
    for (var i = 0; i < KEYS.length; i++) push[KEYS[i]] = undefined
    push.page_type = PAGE
    if (params) for (var k in params) if (params[k] !== undefined && params[k] !== "") push[k] = params[k]
    w.dataLayer.push(push)
  }
  w.wrTrack = track

  function withAlbum(params) {
    var out = {}
    if (current) for (var k in current) out[k] = current[k]
    for (var p in params) out[p] = params[p]
    return out
  }

  function platformOf(href) {
    if (/spotify\.com/.test(href)) return "spotify"
    if (/music\.apple\.com/.test(href)) return "apple_music"
    if (/bandcamp\.com/.test(href)) return "bandcamp"
    if (/youtube\.com|youtu\.be/.test(href)) return "youtube"
    return "other"
  }

  // Which part of the page a link sits in
  var AREAS = [
    [".site-nav", "nav"], [".logo-link", "logo"], [".crumbs", "breadcrumb"], [".site-footer", "footer"],
    [".home-strip", "home_strip"], [".home-card", "home_card"], [".home-feed", "home_feed"],
    [".discover-bar", "discover_bar"], [".album-actions", "album_card"], [".picks-strip", "picks_strip"],
    [".more-by-artist", "more_by_artist"], [".related-albums", "related"], [".album-grid", "album_grid"],
    [".featured-in", "featured_in"], [".page-cta", "page_cta"]
  ]
  function areaOf(el) {
    for (var i = 0; i < AREAS.length; i++) if (el.closest(AREAS[i][0])) return AREAS[i][1]
    return "content"
  }

  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("a, button") : null
    if (!el) return
    if (el.id === "saved-counter") return track("open_saved", { source: PAGE })
    if (el.tagName !== "A" || !el.href) return
    var href = el.href
    var inSaved = !!el.closest("#saved-screen")
    if (el.matches(".listen-btn, .saved-service-btn")) {
      return track("listen_click", inSaved ? { platform: platformOf(href), link_location: "saved" } : withAlbum({ platform: platformOf(href), link_location: PAGE === "home" ? "random_album" : PAGE }))
    }
    if (el.matches(".buy-link")) return track("buy_click", withAlbum({ destination: href, price: el.dataset.price }))
    var url
    try { url = new URL(href) } catch (err) { return }
    if (url.origin !== location.origin) return // other outbound links: GA4 enhanced measurement
    track("internal_click", { area: areaOf(el), destination: url.pathname + (url.search || "") })
  }, true)

  // The Spotify player is an iframe, so a click inside it only shows up as the page losing focus.
  // Counted once per player.
  w.addEventListener("blur", function () {
    setTimeout(function () {
      var frame = document.activeElement
      if (!frame || frame.tagName !== "IFRAME" || frame.dataset.wrTracked) return
      if (!frame.closest(".spotify-embed, #spotify-embed-container")) return
      frame.dataset.wrTracked = "1"
      track("player_interact", withAlbum({ link_location: PAGE === "home" ? "random_album" : PAGE }))
    }, 0)
  })
})()
