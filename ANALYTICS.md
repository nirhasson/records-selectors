# Analytics

WaxRiffle sends named events to the `dataLayer`. Google Tag Manager (`GTM-M8F9XH4D`) forwards them to GA4 (`G-3HPVJ7154B`).

## Where the code lives

- **`analytics.js`** is loaded on every page.
  - It defines `window.wrTrack(event, params)`.
  - It picks up link clicks (listen, buy and internal links) and Spotify player interaction on its own.
- **Page type:** every page pushes `{ page_type }` to the `dataLayer` before GTM loads.
  - Inner pages do this through `analyticsHead()` in `lib/render.js`.
  - The home page does it in `index.html`.
- **`script.js`** sends the random-album screen events: find, shown, save, share and genre filter.
- **`lib/render.js`** sends:
  - the album page Save button events;
  - the picks form events (`/share-your-picks`).

When you add an event, add its name to the GTM trigger regex and its parameters to the GA4 tag, and update this file.

## Events

| Event | What happened | When it fires |
|---|---|---|
| `find_album` | Someone asked for a random album | Find Album on the home page, Next Album, or "Next random album" on an album page |
| `album_shown` | A random album appeared on screen | Right after `find_album`, once the album has loaded |
| `listen_click` | Someone went to listen on a streaming service | Clicks on Spotify / Apple Music / Bandcamp / YouTube |
| `player_interact` | Someone used the Spotify player inside the page | A click inside the player, counted once per player. It shows interaction, not necessarily Play. |
| `buy_click` | Someone went to buy the record | "Buy the record" or "View on Discogs" |
| `save_album` | An album was saved | ♡ Save on the random-album screen or on an album page |
| `unsave_album` | An album was removed from Saved | Clicking Save again, or Remove in the Saved list |
| `open_saved` | Someone opened their saved albums | Saved in the header |
| `share_album` | An album was shared | The Share button |
| `genre_filter` | A genre was switched on or off on the home page | The genre buttons |
| `internal_click` | Someone moved to another page on the site | Any internal link (menu, related albums, Editor's Picks, articles…) |
| `picks_form_start` | Someone started the artist picks form | First click in any field |
| `picks_form_submit` | The form was submitted | After sending, with `status` |

Page views, scrolling and outbound links that aren't listen or buy links come from GA4 Enhanced Measurement.

## Parameters

| Parameter | What it says | Values |
|---|---|---|
| `page_type` | The page it happened on (every event, and page views) | `home`, `album`, `issue`, `picks_index`, `article`, `magazine_index`, `artist`, `artists_index`, `genre`, `submit`, `other` |
| `source` | What started the album search | `home` (Find Album), `next` (Next Album), `from_album` (button on an album page) |
| `album_slug` | Which album | The album's page address, e.g. `kaidi-tatham-its-a-world-before-you` |
| `album_genre` | The album's main genre | `Electronic`, `Jazz`, `Funk / Soul`… |
| `editors_pick` | Whether the album is an Editor's Pick | `yes` / `no` |
| `platform` | Where they went to listen | `spotify`, `apple_music`, `bandcamp`, `youtube`, `other` |
| `link_location` | Where on the site the click happened | `random_album`, `album`, `saved`, or a page type such as `issue` / `article` |
| `area` | The part of the page an internal link was in (`internal_click`) | See below |
| `destination` | Where the link went | e.g. `/picks`, `/album/...`; for `buy_click`, the Discogs URL |
| `method` | How the album was shared | `shared` (phone share sheet), `copied` (link copied), `failed` |
| `genre` | The genre switched (`genre_filter`) or the filter in use (`find_album`) | e.g. `jazz`; `all` means no filter |
| `selected` | Whether the genre was switched on | `yes` / `no` |
| `status` | Form result | `sent` / `failed` |
| `price` | Record price (`buy_click`) | e.g. `32.69 EUR` |

### Values of `area`

| Value | Meaning |
|---|---|
| `nav` | Top menu |
| `logo` | Logo |
| `breadcrumb` | The Home / … path at the top of the page |
| `album_card` | The album card ("Next random album") |
| `more_by_artist` | "More from [artist]" |
| `related` | "If you like this" |
| `picks_strip` | "From Editor's Picks" on album pages |
| `home_strip` | The album row on the home page |
| `home_card` | Latest issue and latest article cards on the home page |
| `home_feed` | Anything else in the home page feed |
| `album_grid` | Album grids on other pages (genres, issues, articles) |
| `featured_in` | "Featured in…" links on album pages |
| `page_cta` | Buttons at the bottom of the page |
| `footer` | Footer |
| `content` | A link inside the text of an article or issue |

## GTM setup

1. **Variables.** Create one Data Layer Variable named `DLV - <name>` for each parameter above.
2. **Trigger.** Create a Custom Event trigger `WR - all events`. Tick "Use regex matching" and use this event name:
   ```
   ^(find_album|album_shown|listen_click|player_interact|buy_click|save_album|unsave_album|open_saved|share_album|genre_filter|internal_click|picks_form_start|picks_form_submit)$
   ```
3. **Tag.** Create a GA4 Event tag `GA4 - WR events`.
   - Measurement ID: `G-3HPVJ7154B`.
   - Event Name: `{{Event}}`.
   - Add one event parameter per variable.
   - Trigger: `WR - all events`.
4. **Google tag.** Add the configuration parameter `page_type` = `{{DLV - page_type}}`.

## GA4 setup

- **Custom dimensions** (event scope):
  - `page_type`, `source`, `album_slug`, `album_genre`, `editors_pick`, `platform`, `area`, `destination`, `link_location`, `method`, `status`.
  - GA4 reports a dimension only from the day it is created.
- **Key events:** `listen_click`, `player_interact`, `save_album`, `find_album`.

## Questions to ask the data

- **Do visitors from Google listen?** Use `listen_click` + `player_interact` where `page_type` = `album`.
- **Do they stay on the site?** Use `find_album` with `source` = `from_album`, plus `internal_click` on album pages, split by `area`.
- **Which recommendation section works best?** Compare `internal_click` for `related`, `more_by_artist` and `picks_strip`.
- **Which listening service is more popular?** Split `listen_click` by `platform`.
- **Do people move on after a random album?** Compare `find_album` with `source` = `next` against `album_shown`.
