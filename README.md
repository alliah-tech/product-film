# product-film — Claude Code plugin marketplace

A single-plugin marketplace: **`product-film`**, a Claude Code skill that turns your product into a
**finished demo video**. Claude takes the real screens of your running product, directs them (camera,
cursor, captions, sound) and renders the MP4 frame by frame: constant 60 fps, exact 1920×1080 or
1080×1920. Nobody records the screen.

## Install

**Public** repository — anyone in the community can install it, no special access needed. Two
ways:

### A) From the command line (CLI / terminal)

```
/plugin marketplace add alliah-tech/product-film
/plugin install product-film@product-film-marketplace
```

Reload the plugins (`/reload-plugins`) or restart Claude Code.

> URL alternative: `/plugin marketplace add https://github.com/alliah-tech/product-film.git`

### B) From the graphical interface (Claude Code extension in VS Code)

1. In the input bar, click the **`/`** button (or type `/`) → type **`plugins`** → click
   **Manage plugins**.
2. Go to the **Marketplaces** tab → in the *"GitHub repo, URL, or path"* field paste
   **`alliah-tech/product-film`** (or the URL `https://github.com/alliah-tech/product-film`) →
   click **Add**. It shows up as **`product-film-marketplace`**.
3. Go to the **Plugins** tab → under **AVAILABLE**, find **`product-film`** → click **Install**.

Either path gets you there: the skill becomes available as **`/product-film`** — just type it in
the chat (it shows up under *Slash Commands*).

## Update

Whoever already installed it does **not** get the new version automatically: auto-update is on
only for Anthropic's official marketplaces; for third-party ones (this one) it comes off. To get
the latest version:

```
/plugin marketplace update product-film-marketplace
/plugin update product-film@product-film-marketplace
```

Both commands are needed — the first pulls the new catalog from git, the second compares the
version and downloads the plugin. In the interface, `/plugin` → **Manage plugins** does both from
the update button.

With a session open, run `/reload-plugins` (or restart Claude Code) after updating: changes to
`SKILL.md` take effect immediately, but those in `references/` only after the reload.

### Getting the next versions automatically

Turn auto-update on **once** and you no longer need the commands above: `/plugin` →
**Marketplaces** tab → `product-film-marketplace` → **Enable auto-update**.

Once that's done, every `version` bump arrives on its own. Claude Code checks for updates after
the session starts, with a random delay of up to 10 minutes; the new version comes in at the next
launch — or right away, if you accept the `/reload-plugins` it suggests. The session in progress
stays on the version it loaded, on purpose.

The author **cannot** turn this on for you: there is no field in `marketplace.json` or in
`plugin.json` that controls auto-update. The toggle is yours (or your organization admin's, via
`extraKnownMarketplaces` with `"autoUpdate": true` in the *managed settings*).

## Use

In Claude Code, run `/product-film` and describe the product/flow to demo. The skill:
1. Runs the **real** flow and notes screens and values (truth first);
2. Takes the screens from the running product — real DOM and CSS, with fictional data if needed;
3. Directs the film on the `engine-skeleton.html` engine (camera, cursor, captions, sound effects);
4. Renders the MP4, reviews it (text size, dead time, dips, contact sheets), fixes and renders again;
5. Delivers the MP4, the `.srt` and the HTML that generates them.

Needs Node, `ffmpeg` and `playwright-core` with a Chromium. A GPU makes the render several times faster.

### Coming from 1.x

Films made with 1.x keep working, and `scripts/render.mjs` renders them to MP4 as they are. To give an
old film the new camera and sound, rebuild it on the 2.0 engine: the `camera` table changed format.

### Recommended model and effort

Run it with the **most capable model available** and effort `high`. The
expensive steps of the skill — replicating the real UI without inventing states, choreographing
everything as a pure function of `t`, verifying beat by beat — depend on the model's discipline
and capability; mid-tier models tend to "prettify" the UI and break the fidelity rule.

`high` is enough as a default: above that it turns into latency/cost with no gain, because the
bottleneck is the verification cycle (navigate, screenshot, compare), not single-shot reasoning.
Escalate to `xhigh` only occasionally, for hard choreography debugging (flying cursor, loop
splice, camera easing); `max` is not necessary. Small touch-ups on a finished film (swapping a
caption, adjusting a beat) work with `medium`.

## Structure

```
.claude-plugin/marketplace.json     ← catalog (this marketplace)
plugins/product-film/
├── .claude-plugin/plugin.json      ← plugin manifest
├── SKILL.md                        ← the skill (invoked as /product-film)
├── references/
│   ├── engine-skeleton.html        ← ready-made engine (scenes, camera, cursor, captions, sound)
│   ├── direction.md                ← how to direct the film
│   └── player.md                   ← the page's own player, and recording by hand
├── scripts/
│   ├── harvest.mjs                 ← real screens → scenes
│   ├── render.mjs                  ← film → MP4 + .srt
│   ├── review.mjs                  ← checks and contact sheets
│   └── voice.mjs                   ← optional narration (Piper, offline)
└── README.md
```

## Versioning

Current version: **2.0.0**, pinned in both manifests (`plugin.json` and the plugin's entry in
`marketplace.json`). Being pinned, whoever already installed it only gets an update when you
**increment** the number and push — a push without a bump changes nothing for whoever already has
the plugin cached, because Claude Code sees the same version. (Omitting `version` would make
Claude Code follow the git SHA and treat every commit as a new version — useful during
development.)

Claude Code resolves the version by the first one that exists: `version` from `plugin.json` →
`version` from the entry in `marketplace.json` → the commit SHA. Keep both manifests on the same
number.

## License

MIT.
