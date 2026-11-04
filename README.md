# Stoepsit Stone

A warm, music-first artist website with all 66 songs across 57 releases, locally stored cover artwork, a three-release carousel, animated vinyl, search, and year and format filters. Free Spotify previews play for the top three and advance automatically to the next when each preview ends. No ticketing, merchandise, tracking, or mailing-list backend.

The header theme slider cycles through light mode, dark mode, and **Stoepsit Hour** on each click; it can also be dragged or moved with the arrow keys. Stoepsit Hour is the default for new visitors and paints the site in Karoo and Kalahari colours over hand-painted landscape backgrounds (`assets/stoepsit/`). It has Day (06:00–18:00, soft blue-grey), Evening (18:00–midnight, orange-red sunset with silhouetted trees), and Night (midnight–06:00, blue-purple starry sky) looks, plus Auto, which follows the visitor's local clock. New visitors land on Evening; once their clock reaches night, Stoepsit Hour switches to Auto and keeps cycling with the time of day. Theme, Stoepsit Hour, and tile/list song-layout choices are saved locally and theme changes are shared between tabs. The "Behind the sound" section introduces the band and lists song, genre, and first-release statistics computed from the catalogue. Icons and decorations are SVG rather than emoji glyphs. The scrollbar is hidden without disabling mouse-wheel, touch, or keyboard scrolling. Refreshing starts at the top and clears section anchors while preserving query parameters; navigation links still scroll to their sections normally. The listening section includes verified Spotify, Apple Music, Deezer, and Tidal links. The footer credits the site's creator, XalebXEn99, with a GitHub profile link.

## Local development

Requires Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4173. `npm test` checks catalogue integrity and monthly scheduling. `npm run test:e2e` checks the responsive site in Chromium; install its browser with `npx playwright install chromium` if needed. `npm run build` produces a fully static `dist` directory.

To test with an already installed Chrome instead, set `PLAYWRIGHT_CHANNEL=chrome` before running the browser tests.

## Automatic releases

The verified Apple Music artist is **Stoepsit Stone**, ID **1669826413**. The verified Spotify artist is **1Y0tUKRTGtclzVuhYsOyxG**. `npm run update` fetches every release and song from the public South African iTunes catalogue and resolves free Spotify previews from public artist, playlist, and album embed metadata. It validates artist identities and URLs, removes duplicate IDs, downloads new cover images, and orders music newest first. The site features the newest three published releases and displays every individual song, including EP tracks, below. Future releases remain hidden until their release date.

The GitHub workflow checks at **10:00 South African time on Fridays**. Only the **first Friday of each month** refreshes the catalogue and deploys; other Fridays stop after a tiny date check, without installing dependencies, calling music APIs, or deploying. Standard GitHub cron does not support “first Friday” directly. GitHub can delay scheduled runs, and Apple Music indexing can lag release time. A manual refresh is available at **Actions → Update music and publish website → Run workflow**. Code pushes also deploy, without unnecessary music API requests.

Releases need to be available on the Apple Music artist page to appear automatically. Spotify previews and direct track links are matched by artist and song title; unverified Spotify track IDs are never guessed. At launch, 45 songs have Spotify previews; the other 21 use explicitly labelled Apple Music previews and Spotify search links. The newest three have verified Spotify previews. The main Spotify button opens the verified **The Best of Stoepsit Stone** playlist, whose membership is managed in Spotify. Spotify's public embed metadata is not a guaranteed API: if its format changes, the updater fails explicitly rather than publishing bad links.

If an API fails, returns the wrong artist, loses previously published songs or releases, reaches its 200-result limit, or has not yet indexed a Spotify preview for a new featured release, the workflow fails explicitly and leaves the last successful live site intact. Review the failed run before retrying. GitHub may disable scheduled workflows in public repositories after 60 days of inactivity; monthly catalogue commits normally keep this repository active. If it is disabled, re-enable it in Actions.

Covers are stored with the site, so every song's artwork loads without depending on an external artwork CDN. The sleeve and vinyl's centre label always show the song being previewed, including older songs, and remain synchronized when playback advances. Previews stream directly from Spotify or Apple and depend on region and availability; audio clips are not copied into the repository. The preview player identifies its source and links to the full song. Audio never starts without a click. Starting a featured preview queues the remaining top-three releases; the next-preview button skips ahead. Playback stops after the third preview rather than looping indefinitely. Reduced-motion settings stop decorative animations and automatic carousel movement. External streaming links open in a new tab.

## GitHub Pages and custom domain

The repository uses **Settings → Pages → Build and deployment → Source: GitHub Actions**. All asset paths are relative, so it also works at https://xalebxen99.github.io/stoepsit/.

To connect **stoepsit.thestone.co.za**, add this record at the DNS provider for `thestone.co.za`:

| Type | Name | Target |
| --- | --- | --- |
| CNAME | stoepsit | xalebxen99.github.io |

Do not point the CNAME at a repository path or include `https://`. If your provider offers proxying, leave this record **DNS-only** while GitHub provisions HTTPS.

After DNS resolves, set **Settings → Pages → Custom domain** to `stoepsit.thestone.co.za`, save, and enable **Enforce HTTPS** once the certificate is ready. Domain ownership verification in GitHub's account settings is recommended; GitHub supplies the exact TXT record there. A CNAME file is not required for GitHub Actions publishing.

The custom-domain CNAME record has been verified, GitHub Pages is configured for `stoepsit.thestone.co.za`, and HTTPS is enforced with an approved certificate. Canonical and sharing metadata target the custom domain.
