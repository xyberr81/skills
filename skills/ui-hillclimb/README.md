# ui-hillclimb

An agent skill that improves a website's UI one change at a time. A blind panel of model judges—ideally across different providers—evaluates frozen screenshots of each version without seeing prior scores or version labels. Changes that win are kept; the rest are reverted.

## How it works

- **Scored rounds:** each judge scores the page from 1 to 10 against a frozen rubric, and the median decides against your target score.
- **Close-call A/B tiebreaks:** when a delta lands just below the keep threshold, judges compare the new version and the current best side by side as unlabelled folders (`A` and `B`, with order flipped randomly and alternated across judges to cancel position bias). Judges also note what the losing version did better so split calls can be merged into the next attempt.
- **Deterministic shots:** `Math.random` is seeded and the clock is frozen for the run, so the same build produces byte-identical screenshots.

## Install

Requires Node 22+ and a system Chrome or Chromium (set `UI_HC_CHROME` if auto-detection misses it).

Link or copy `skills/ui-hillclimb` into your agent's skills directory (e.g. `~/.claude/skills/ui-hillclimb`), then install Playwright and create your judge panel:

```sh
./scripts/setup.sh
mkdir -p ~/.cache/ui-hillclimb
cp ./panel.example.json ~/.cache/ui-hillclimb/panel.json
```

Edit `~/.cache/ui-hillclimb/panel.json` to pick your judges (`via: agent` uses your host's subagent tool; any other `via` routes through your host's cross-provider delegation).

## Use

Run it in your site's repo with the routes and target score you want:

```
/ui-hillclimb /,/blog/ 8.0
```

On the first run, the agent creates a site profile at `.ui-hillclimb/` in your repo (routes, build/gate commands, design constraints, and builder brief — see [`reference/profile.md`](reference/profile.md)). Run state, screenshots, and the decision log stay in `~/.cache/ui-hillclimb/`, outside your repo.
