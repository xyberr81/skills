# Writing a site profile

A profile is the site-specific half of a hillclimb. It lives in the site's repo at `.ui-hillclimb/` and is committed, so the owner's decisions travel with the site. `hc.mjs init` reads it and freezes the result into the run. Editing the profile later doesn't change a running climb; the next run picks up the edits.

## `profile.json`

| field | meaning |
| --- | --- |
| `site` | run folder name under `runs/` |
| `repo`, `branch` | the checkout and the branch kept versions merge into |
| `build`, `dist` | the command that builds a static site, and its output folder (for a site that needs a server, start it and pass `--url` to the harness instead of `--dist`) |
| `gate` | the regression gate every kept version must pass |
| `context` | file holding the site context and the owner's fixed decisions |
| `builder` | the builder brief |
| `locales` | `{prefix, note}`: a route under `prefix` gets `note` appended to the page description |
| `criteria` | the scored criteria after the page's hierarchy criterion; `Overall` is appended last |
| `pages` | `{name, match, route, about, hierarchy}`: `match` is a regex on the route minus any locale prefix, the first match wins, `route` is the default when the name is given instead of a path. Optional per page: `criteria` and `context` replace the profile's; `open` is the clicks that bring up the part under test, a list of `{click: <selector>}` and `{wait: <selector>}` steps, or `{desktop: [...], mobile: [...]}` |

A small one:

```json
{
  "site": "acme-docs",
  "repo": "/path/to/acme-docs",
  "branch": "main",
  "build": "npm run build",
  "dist": "dist",
  "gate": "npm test",
  "context": "context.txt",
  "builder": "builder.md",
  "locales": [{ "prefix": "/fr", "note": "This is the French version of the page; its text and dates are in French." }],
  "criteria": ["Readability and measure", "Character and distinctiveness", "Use of space across the whole page", "Mobile"],
  "pages": [
    { "name": "home", "match": "^/$", "route": "/",
      "about": "the homepage. A developer needs to see what the library does and how to install it within five seconds.",
      "hierarchy": "Hierarchy (does the eye land on what it is, then install, then the guides)" },
    { "name": "guide", "match": "^/guides/.+", "route": "/guides/start/",
      "about": "a single guide. A developer reads it start to finish with an editor open beside it.",
      "hierarchy": "Hierarchy (does the eye find the steps in order)" }
  ]
}
```

## `panel.json` (optional)

The judges for this site's runs, when they differ from the user's default panel; same shape as [`../panel.example.json`](../panel.example.json).

## `context.txt`

It is pasted into every rubric. Write two paragraphs:

1. Who the site is for and what its visitors need, then the owner's design direction in concrete terms (colours, art, type, spacing, what sits on what). Verify palette tokens and loaded font families against the actual CSS and document `<head>` before `hc.mjs init` — judges score strictly against `context.txt` and will dock mismatches that aren't in the stylesheet.
2. **Fixed owner choices, not to be judged as such**: every decision the owner has made that a judge might otherwise mark down. Examples: a typeface, a signature mark, a missing tagline, an image treatment, section order and sides, the wide-screen frame. Judges then score how well each one is executed, not whether it was chosen. Add to this list whenever the owner settles something in conversation. That edit starts a new run.

## `builder.md`

It is the brief every builder reads first. It needs:

- **Scope.** Work only in the named worktree. Change only the listed files and fixes. Leave every unmentioned placement where it is. Include the concrete story of a past regression, so the builder knows why.
- **Design system.** The fixed choices again, phrased as what to keep.
- **Rejected.** Everything the owner has turned down, quoted where possible. Collect it from the owner's messages: "I don't like…", "remove…", "not prose".
- **Verify.** The gate, then the frozen harness into a scratch folder with `errors=0`, then `measure.mjs` for any size the builder set.
- **Commit and report.** Commit rules and a short report of the files and measured values. No scores and no self-judging.
