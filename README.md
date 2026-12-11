# Pathfinder Character Sheet Program

A self-contained web app for Pathfinder characters built on the Google Sheets
template I made for our campaign: bring a workbook (or start from a blank sheet), and
get a live sheet with full recalculation and a player-authored, GM-inspectable
custom tracker system. Everything runs in the browser — nothing is uploaded, nothing
is installed, and what you make is stored in your browser only.

It is a static site, so it runs from any file host (GitHub Pages included) or from a
local folder; the sheet itself is a standard custom element, so it drops into an
existing website unchanged. **The app ships with no characters** — the ones it was
built and tested against belong to their players and stay off the repository (see
[Your characters, and the fixtures](#your-characters-and-the-fixtures)).

Everything past the basics — how each tab computes, the sub-systems, formulas and
trackers, embedding, conversion — is in [docs/](docs/); the index is at the end of
this page.

---

## Why this exists

Our table played on Myth-Weavers, and the characters outgrew it. Everyone ran a
gestalt track, mythic was in play, and between Spheres of Power, Spheres of Might,
Path of War and the then-new Akashic classes a single character carried four
sub-systems at once — several of them with a companion underneath. A fixed form has a
fixed number of slots and does no arithmetic; ours needed both to give.

So I built the sheet from scratch in Google Sheets: not for one character but for the
whole group, auto-calculating, with room for whatever a player brought to it. Nothing
free did that job at the time.

This app is that sheet, ported — the same calculation and the same layout, in
something that loads in a browser and keeps its rules in swappable packs instead of
baked into the cells.

---

## Quick start

```bash
node tools/serve.mjs
```

Then open <http://localhost:8777/app/index.html>. Pass a port to use another one
(`node tools/serve.mjs 8778`). `tools/serve.mjs` listens on `127.0.0.1` and answers
localhost requests only (pass `--host 0.0.0.0` to expose it on the network). If you
have Python instead, `python -m http.server 8777 --bind 127.0.0.1` from the repository
root does the same job for the sheet.

The sheet's **GM tools** button opens the tools in `gm-module/` (the session
planner and its player view). On this computer the Node server also mounts their
server parts, so the planner keeps its plans as files, and it answers this
computer only. On the public site the planner keeps its plans in the browser,
apart from the characters. See [gm-module/README.md](gm-module/README.md).

> On Windows, `python` may resolve to a 0-byte Microsoft Store *app execution alias*
> rather than a real interpreter, which fails with `The system cannot find the path
> specified`. Nothing here needs Python: use the Node server above, and
> `tools/convert.mjs` instead of `tools/convert.py` to convert a workbook.

The picker starts empty: press **+ New** for a blank sheet, or **+ Import** (or drop a
file on the page) for a workbook exported from Google Sheets or a JSON this app wrote.
A new sheet can open in the setup guide, which goes through the character one step at a
time (see [Using the sheet](docs/using-the-sheet.md#the-setup-guide)).
Tick **GM / inspector view** in the GM tools menu to reveal the Formula Audit tab. `app/embed-example.html`
shows the same sheet embedded in a hostile-looking host page.

### Publishing it (Cloudflare, GitHub Pages or any static host)

There is no build step. Push the repository and serve its root: on GitHub Pages, set
the source to the branch root, and the app is at `https://<you>.github.io/<repo>/` (the
root `index.html` forwards to `app/`; `.nojekyll` keeps Pages from touching the
files). Visitors' characters live in their own browsers, so a read-only host is all
it needs.

On Cloudflare, connect the GitHub repository as a Worker (Workers & Pages → Create →
Import a repository): build command empty, deploy command `npx wrangler deploy`, path
`/`. `wrangler.jsonc` makes the repository the Worker's static files, with
`.assetsignore` keeping the test suites, tooling and `private/` off the address, and
`worker.js` answering `/api/c` (below). Every push to `main` then deploys, and every
other branch gets a preview address. To deploy from the command line instead, run
`node tools/deploy-site.mjs` (`--dry-run` to see what would ship); it exports the
committed tree and uploads that, never a checkout.

The same Worker carries the **relay** that hands a card-casting squad member to the GM
(the Squad panel's *Hand over to the GM*): a Durable Object per published character,
bound as `RELAY` in `wrangler.jsonc` and SQLite-backed, which is the kind the free plan
includes. Without the binding the sheet works and *Hand over* reports that this copy has
no relay.

**Publish**, on a sheet's ⋯ menu, puts the character on the site and gives a link
(`published.html?s=<id>`) that anyone can open: the read-only view that **Preview
published** shows, carrying only the pack entries the character has. Publishing again keeps the link and adds a revision (`&r=<n>` opens an earlier one),
and **Unpublish** deletes every revision and revokes active GM control links
(`DELETE /api/c/<id>`). Writes are limited to 10 per minute per address when
`PUBLISH_LIMIT` is bound in `wrangler.jsonc`. The store behind it
is one Workers KV namespace: create it (Storage & Databases → KV), put its id in
`wrangler.jsonc` under `kv_namespaces` as the `SHEETS` binding, and push. Bindings come
from that file, not the dashboard. Without one the button says this copy of the app has
no publishing server, and everything else still works. The free plan allows 1,000 KV
writes a day; a publish is two. With the id in place, `npx wrangler dev --persist-to ../sheets-state`
runs the site locally with a store of its own; the state has to live outside the
repository, because the repository is the watched asset folder and a store inside it
reloads the server on its own writes.

**Sign in with Discord** lets a player save characters to the server and open them on
another device. A signed-in player's character is sent to the server on each **Save**
(see [Saving to the server](docs/importing-and-saving.md#saving-to-the-server)). To turn
it on for a deployment:

1. Create an application in the Discord Developer Portal. Under OAuth2, add the redirect
   `https://<your site>/api/auth/discord/callback`.
2. Set the Worker's secrets (Settings → Variables and Secrets, type Secret, or
   `wrangler secret put`): `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` and
   `SESSION_SECRET` (any long random text). Add `DISCORD_GUILD_ID` to limit server saves
   to the members of one Discord server.
3. Deploy. `wrangler.jsonc` already binds `ACCOUNTS`, the Durable Object that stores the
   characters, one object per account.

Without the secrets the app shows no sign-in and works as before. A link published while
signed in belongs to the account, so any of the player's devices can publish to it.

To pre-load a roster on a deployment of your own, drop each character's JSON into
`data/characters/` and list it in `data/characters/index.json` — `tools/convert.mjs`
does both when it converts a workbook (below). Anything listed there is public to
whoever can reach the site, which is why the repository's own list is empty.
Content packs work the same way under `data/extensions/` (see [Extensions](docs/extensions.md)).
The repository's list is empty too: the app ships no packs, and players import the packs
they use.

---

## Layout

```
index.html              forwards to app/ (so a host serving the repo root lands on the app)
data/characters/        bundled character JSON + index.json -- empty in the repository
data/extensions/        bundled extension packs + index.json (see docs/extensions.md) -- empty in
                        the repository
tools/convert.py        xlsx -> JSON converter (Python, needs openpyxl)
tools/convert.mjs       the same converter as a Node CLI, no dependencies
tools/dump_tab.py       debugging aid: print a worksheet as a coordinate grid
tools/maneuvers_ref.py  build the disciplines pack from a workbook's maneuversRef tab
tools/extension_pack.py what the *_ref tools use to write a table as a pack
tools/audit-diff.mjs    the audit diff between two character JSON documents, for a GM
tools/deploy-pages.mjs  upload the committed tree to Cloudflare Pages (never a checkout)
tools/scrape-pack.mjs   a directory of scraper markdown into packs, using the same
                        reader the Paste text… panel uses
tools/forge-pack.mjs    a Homebrew Workbench export into a pack under private/extensions,
                        index rewritten (docs/extensions.md, From Homebrew Workbench)
app/index.html          local host page (character picker)
app/embed-example.html  embedding demo
app/js/xlsx.js          dependency-free .xlsx reader (ZIP + OOXML)
app/js/zip.js           dependency-free .zip writer, for Export all
app/js/convert.js       xlsx -> JSON converter, shared by the browser and Node
app/js/formula.js       sandboxed expression language
app/js/formula-format.js  formula display: highlighting, re-spacing, showing the working
app/js/formula-guide.js   the Formulas tab: problems, scratchpad, value index, in-app guide
app/js/inline.js        the {...} forms in prose: values, names and forwarded bonuses
app/js/rules.js         Pathfinder tables + derived-stat definitions
app/js/model.js         live character model
app/js/history.js       saved versions, snapshots and checkpoints (IndexedDB)
app/js/model/undo.js    one step back from a removed row or an action at the table, and the Ctrl+Z behind it
app/js/extensions.js    extension packs: format, local store, table merge, attaching blocks
app/js/extension-runtime.js  the page's one set of active packs, registered with the model
app/js/extension-manager.js  the Extensions and Rules dialog a host page mounts
app/js/paste-import.js  rules text off a page -> extension blocks + leftovers to tag
app/js/monster/         the GM's monster tool, kept to itself: import.js (a stat block off a page ->
                        a document, numbers reconciled), block.js (its shape), panel.js (the Stat
                        Block tab), sheet.js and picker.js (the one-line hooks the sheet and the
                        picker page call)
app/js/companions.js    familiar / animal companion / eidolon tables and sums
app/js/roll20.js        a row's totals as text a Roll20 chat box will roll
app/js/tracker-style.js tracker appearance: palette, zones, gradients, bar geometry
app/js/publish.js       a character as a third party receives it: only the pack entries it
                        actually carries, never the catalogues they came from
app/published.html      what a published character looks like to someone who is not you
functions/api/c/        the publishing store: request handlers over one KV namespace
functions/api/auth.js   sign-in with Discord and the session cookie
functions/api/saves.js  server saves: a signed-in account's characters, one Durable Object per account
app/js/account.js       the app's calls for sign-in and server saves, and the rule for send, load or ask
app/js/server-saves.js  keeps the picker's characters and their server copies the same
worker.js               the Cloudflare Worker: static files, plus /api/c, /api/auth and /api/saves
wrangler.jsonc          the Cloudflare deployment (assets, Worker, KV and Durable Object bindings); .assetsignore lists what stays home
404.html                the not-found page a deployment serves
app/cards.html          the card table, or the hand, in a window of its own (js/card-window.js):
                        drawn by the sheet that opened it, for a streamed game
forge/                  Homebrew Workbench, the homebrew workbench: index.html, forge.css, js/
                        (schema, store, pack, forge) -- entries in this browser, packs out
                        to the sheet (docs/extensions.md, From Homebrew Workbench)
app/js/forge-pack.js    a Forge project as an extension pack: the one mapping, shared by
                        the Forge page and tools/forge-pack.mjs
app/js/sheet-element.js the <character-sheet> custom element
app/js/ui/palette.js    the Ctrl+K search palette: the character as searchable rows
app/js/styles.js        loads the stylesheet and shares it as one adopted sheet
app/css/sheet.css       the component stylesheet itself (shadow-scoped)
tests/                  node test suites
docs/                   the long-form documentation, one file per area (index below)
tests/fixtures.mjs      where the suites find characters to test against
tests/fixtures/public/  the invented character a checkout without private/ falls back to
private/                git-ignored: real characters and their workbooks, if you have them
.github/workflows/      CI: every suite, on each push and pull request
```

Run the tests with:

```bash
node tests/formula.test.mjs && node tests/formula-format.test.mjs && node tests/formula-guide.test.mjs && node tests/tracker-style.test.mjs && node tests/column-widths.test.mjs && node tests/model.test.mjs && node tests/diff.test.mjs && node tests/publish.test.mjs && node tests/convert.test.mjs && node tests/history.test.mjs && node tests/zip.test.mjs && node tests/extensions.test.mjs && node tests/forge-pack.test.mjs && node tests/forge.test.mjs && node tests/paste-import.test.mjs && node tests/roll20.test.mjs && node tests/palette.test.mjs && node tests/panels.test.mjs
```

Every suite passes in a fresh clone. The ones that sweep a roster fall back to the
public fixture; `convert.test` needs the source workbooks and so still says what it
skipped and exits 0, as do the checks written against a named character. See the next
section for where they look.

For browser checks, start the local server and open
<http://localhost:8777/tests/browser.html>, then press **Run browser checks**.
These use disposable test characters to exercise real IndexedDB saves, unsaved-edit
recovery, checkpoints, version recovery, tab rendering and print CSS. They do not
replace a visual print-preview check for pagination.

To check character exports for values that drift each time they are reopened:

```bash
node tools/check-characters.mjs private/review-characters
```

The checker reads the files without rewriting them and tests five export/reload cycles.
It uses the content carried in the exports; it does not load private catalogue packs.
The focused `hp-roundtrip`, `storage-recovery` and `companion-html` test suites run
automatically in CI alongside the existing suites.

---

## Your characters, and the fixtures

The app was built against five real characters from one campaign — the worked
examples throughout this document (Angou's essence, Bryva's spell-school table, Nico's
deck …) are them. They are players' characters, not sample data, so they are **not in
the repository**: the published app starts with an empty picker, and each visitor's
characters live in that visitor's browser.

Locally, the same five are what the regression suites run against. They and their
source workbooks sit in a git-ignored `private/` folder that mirrors the old layout:

```
private/characters/index.json    the roster, in the app's own index format
private/characters/<id>.json     converted documents
private/raw/<id>.xlsx            the workbooks they were converted from
```

`tests/fixtures.mjs` is the one place that knows this; set `CHARACTER_FIXTURES` to
point the suites somewhere else. `model.test.mjs` iterates the roster it finds, so a
character added to `private/characters/index.json` is tested without being listed
anywhere else.

A checkout without `private/` — a fresh clone, and every CI run — gets the roster in
`tests/fixtures/public/` instead: one invented twelfth-level character, committed, so
that the suites which sweep *a roster* keep running rather than standing down. She is
generated rather than hand-written, because a fixture has to reload to exactly the
numbers stored on it:

```bash
node tools/make-public-fixture.mjs           # rewrite her
node tools/make-public-fixture.mjs --check   # fail if the committed copy is stale
```

What still needs the real five is what names them: the bulk of `model.test.mjs`, whose
expected values were read off five particular workbooks, and `convert.test.mjs`, which
re-converts the `.xlsx` files themselves and so cannot run without them. Both say which
characters they wanted and exit 0.

To rebuild the private set after a workbook changes:

```bash
node tools/convert.mjs --out private/characters --raw private/raw
```

All five descend from one template (24–27 tabs each) plus character-specific tabs
(a Technique List/AutoTechnique pair, a Cardcaster Deck, an Auto-Cooking tab), which
is what the converter's `extraTabs` capture is for.

---

## Documentation

| | |
|---|---|
| [Using the sheet](docs/using-the-sheet.md) | How the sheet is edited and what its core tabs compute — the Overview and its panels, the d20 buttons that copy a roll for Roll20, the wallet, hit points, the Stats tab (point buy, enhancement cap, save and AC bonuses, progression picks, attunement), classes and traits, granted feats, skills, character colour, the tab bar, and the Ctrl+K search palette. |
| [Equipment & progression](docs/equipment-and-progression.md) | The gear list and what it feeds, the Item Crafting calculator, mythic tiers and paths, the Progression tab (column rule groups, schedules, owed slots), and templates. |
| [Sub-systems](docs/sub-systems.md) | The modelled sub-systems, each read once off its worksheet: Martial and Magic Spheres training, Guile Spheres, Primordia techniques (the panel, and the Technique List / AutoTechnique tabs), Akashic, Maneuvers and Vancian, Card casting, Auto-Cooking, and the three companions. |
| [Formulas & trackers](docs/formulas-and-trackers.md) | The **ƒx Formulas** tab (scratchpad, value index, in-app guide), the sandboxed formula language: `{name = expr}` and `{dest += expr}` in prose, custom trackers and meters, their appearance (zones, gradients, pips), the GM / inspector view and why player-written formulas are safe. |
| [Embedding](docs/embedding.md) | The `<character-sheet>` custom element: attributes, events, theming through custom properties, and the audit API. |
| [Extensions](docs/extensions.md) | Content packs: the engine ships content-free and classes, disciplines, races and building blocks arrive in JSON packs — bundled or local, written, imported and shared from the Extensions dialog; the paste importer that reads a rules page into blocks, with its review stage. |
| [Monsters](docs/monsters.md) | The GM's side: **+ Monster** reads a pasted stat block into a sheet whose numbers come out exactly as printed and still recalculate, the **Stat Block** tab prints any sheet as a Bestiary would with every figure live, and a monster is given a sub-system the way a character is. |
| [To do](docs/todo.md) | Agreed but not built: a picker for option menus, reading menu pages, the names still hard-coded in the engine. |
| [Importing & saving](docs/importing-and-saving.md) | How the converters read a workbook (defined names, label-anchored scans, reconciliation), the four ways a character comes in, Export all, and saving, snapshots, checkpoints and the schema. |

---

## Legal

This project uses trademarks and/or copyrights owned by Paizo Inc., used under Paizo's
Community Use Policy ([paizo.com/licenses/communityuse](https://paizo.com/licenses/communityuse)).
We are expressly prohibited from charging you to use or access this content. This project is
not published, endorsed, or specifically approved by Paizo. For more information about Paizo
Inc. and Paizo products, visit [paizo.com](https://paizo.com).

Pathfinder is a registered trademark of Paizo Inc. Other product names are trademarks of their
owners. This project is not affiliated with any game publisher.

Open Game Content is used under the Open Game License 1.0a. The full text is in
[app/ogl.html](app/ogl.html).
