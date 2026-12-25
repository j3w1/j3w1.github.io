# j3w1.github.io

Personal site for 申杰 / j3w1, presented as a working Arch Linux i3-wm desktop reinterpretation of
the workstation preserved in [`j3w1/1w3j`](https://github.com/j3w1/1w3j).

The page is not a picture of a window manager — it is one. Windows tile, split, float, resize, and
close; the terminal runs commands over the site's own content; the status bar reads the visitor's
own machine. It stays readable on a phone, and renders as one plain stacked document whenever the
window manager cannot run.

The public desktop is built with Vite, Vue 3.5, and `@j3w1/ui@5.1.0` over the static semantic HTML
fallback, compiled into `dist/` and deployed to GitHub Pages by GitHub Actions (with `/admin/`,
generated entry pages, `/wiki/`, and static assets copied verbatim into `dist/`). Note that dotfiles
are not uploaded to Pages by `actions/upload-pages-artifact` under its default setting, so adding a
dotfile route such as `/.well-known/` later requires enabling `include-hidden-files` in the workflow;
`.nojekyll` stays committed in the repository so branch publishing remains available as a way back.
Its seven workspaces are deep-linked at `#home`, `#writing`, `#projects`, `#photography`, `#books`,
`#elsewhere`, and `#about`; published entries add `#writing/<slug>`, `#photography/<slug>`, and
`#books/<slug>`.

Every published entry also has a real, crawlable page — `/writing/<slug>/`, `/photography/<slug>/`,
`/books/<slug>/`, plus `/writing/`, `/photography/`, `/books/` — with its content as HTML, social
cards, and a link back into the desktop. Those paths are the canonical, shareable URLs; the hash
routes are how the desktop shows the same entries. `sitemap.xml` and the Atom `feed.xml` are
generated with them, and a path-shaped link that has no page (`/about/`, a mistyped slug) is
forwarded by `404.html` into the desktop.

Identity, the projects table, the link list and the about buffers are data too:
[`content/site.json`](content/site.json) is authoritative, and `npm run generate` writes the marked
regions of `index.html`, `wiki/index.html` and `404.html` from it, counts included.

Writing, reading notes, and photography are Git-managed. Authoritative Markdown lives in
[`content/`](content/README.md); `assets/data/content-index.json`, the entry pages, the sitemap and
the feed are deterministic generated output, committed and checked by `npm run check`; the safe DOM
renderer is shared by the public workspaces and j3w1ctl preview, and the page generator mirrors it
(a browser test holds the two to byte-for-byte parity).

## Using the site

**📖 The wiki is at <https://j3w1.github.io/wiki/>** — quick start, key points, every hotkey, the
terminal's commands, touch gestures, session and settings, privacy, and troubleshooting. It is
reachable from the site itself: the file manager's *Places → Wiki* entry on `1:home`, the `?` help
dialog, `6:elsewhere`, the launcher's `open wiki`, or `wiki` in the terminal. Source: [`wiki/index.html`](wiki/index.html).

The short version:

- `1`–`7` switch workspace, or click the names in the bar. On a phone, swipe.
- `/` opens the launcher — every command is reachable there without a keyboard shortcut.
- `?` shows the keys.
- `Shift`+`E` (or the power button in the bar) opens the session menu; `0` opens the same actions as
  the original config's system mode: lock, exit, switch user, suspend, hibernate, reboot, shut down.
  A reboot really reboots — systemd goes down, the machine boots, LightDM waits.

The desktop follows the original machine's dotfiles ([`j3w1/1w3j`](https://github.com/j3w1/1w3j)):
Hack + Noto Sans CJK SC, i3-gaps 14/−2, the Xresources palette, i3status's Chinese labels, dunst and
dmenu/rofi's colours, conky, an agnoster prompt, and the dotfiles themselves readable and editable
in the terminal (`cat ~/.config/i3/config`, `vim ~/.config/i3/config`). Where a browser cannot
honestly supply a value the block is absent.

The palette and component kit contract are defined by
[`j3w1/theme`](https://github.com/j3w1/theme), not by this repository. This site consumes
`j3w1/theme@5.1.0` via both `@j3w1/ui@5.1.0` for the desktop shell and the pinned CSS-variable
export in `theme.lock.json` for the static fallback, entry pages, and `/admin/`. It never imports a
moving branch, and there is no synchronisation from the site back into the theme.

Nothing can be broken permanently: closed windows are only hidden, and reloading always restores the
full desktop.

## Documentation

| Document | For |
| --- | --- |
| [wiki/](https://j3w1.github.io/wiki/) | **Visitors — how to use the site** |
| [wm-usage.md](docs/wm-usage.md) | The same guide in Markdown, for the repository |
| [wm-architecture.md](docs/wm-architecture.md) | How the window manager is built and why |
| [wm-accessibility.md](docs/wm-accessibility.md) | The rules the implementation must obey |
| [wm-development.md](docs/wm-development.md) | Running it, testing it, extending it |
| [j3w1ctl-architecture.md](docs/j3w1ctl-architecture.md) | The content management client and its backend |

## Local preview

From the repository root:

```bash
npm run dev      # Vite dev server
npm run build    # compile dist/
npm run preview  # preview built dist/
```

## Tests

The public site's checks live at the repository root and run against the compiled `dist/` output
in GitHub Actions. The backend keeps its own suite under `services/j3w1ctl-auth/`.

```bash
npm ci                                               # once: Vue, @j3w1/ui, Vite, Playwright, generators
npm --prefix services/j3w1ctl-auth ci                # once: the backend
npm run build                                        # build dist/
npm test                                             # tree maths, structure/accessibility contract, static security
npm run test:browser                                 # the window manager in a real browser against dist/
npm --prefix services/j3w1ctl-auth test              # backend
npm --prefix services/j3w1ctl-auth run test:browser  # j3w1ctl client against dist/
npm run check                                        # committed generated artifacts are current
```

`npm run test:all` runs every suite. The same checks run in GitHub Actions on every push and pull request.

Opening the site with `?wm=selftest` runs the pure layout assertions in the browser console.

The desktop fonts are subsetted WOFF2 builds of Hack v3.003 (Regular + Bold) and Noto Sans CJK SC
committed under `assets/fonts/` by `npm run generate`, alongside the preserved SauceCodePro text
subset for `/admin/`; MIT and OFL licenses are included alongside. See `docs/wm-architecture.md` §8.

## Asset versioning

Vite content-hashes the compiled desktop JS and CSS bundles under `dist/assets/`. Unhashed static
pass-through assets (`assets/css/site.css`, `wiki/index.html`, `404.html`, and the generated entry
pages) use the shared `?v=` token managed by `npm run bump-cache-token` followed by `npm run generate`.
`content-renderer.js`, `photo-viewer.js`, and `admin/j3w1ctl.js` keep their own tokens and are bumped
only when they change; the j3w1ctl token in `src/apps/Ctl.vue` must always equal the one in
`admin/index.html`.

## Content management

Content can be added manually with the documented templates and CLI, or through the static `/admin/`
j3w1ctl client after its service URL is configured. The narrow Node 24/Fastify service under
[`services/j3w1ctl-auth/`](services/j3w1ctl-auth/README.md) runs as Vercel Functions and owns
authentication, validation, private temporary image staging, and atomic expected-head GitHub commits.
GitHub is the published-content database; Vercel Blob is staging only and the backend is not
permanent content storage.

In production, the service is source-bound to `j3w1/j3w1.github.io@main`; no browser or deployment
setting can select another publication target. j3w1ctl requires API protocol compatibility before
enabling authentication or mutation. Save draft remains browser-local, Preview does not publish, and
Publish performs one expected-head GitHub mutation with no automatic write retry. Photography sources
may be JPG, JPEG, PNG, or WebP; j3w1ctl creates full and thumbnail WebP files locally, stages only
those generated files in private Blob, and never uploads the original source.

Backend deployment is explicit: protected Preview, staged Production without domain assignment, then
promotion of the exact accepted deployment. Automatic Git deployments are disabled. The previous
DigitalOcean publisher is not a fallback.

## Privacy

The public page has no analytics and no backend. The status bar and `neofetch` read hardware
concurrency, device memory, connection type, battery, screen size, language, and time zone from the
visitor's own browser and transmit none of it. Where a browser does not expose a value it is left
absent rather than guessed. Layout, wallpaper, and preferences are stored in `localStorage` and never
leave the visitor's machine.
