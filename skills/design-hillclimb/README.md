# design-hillclimb

An agent skill that improves a website's look one change at a time. A panel of model judges, ideally from different providers, looks at frozen screenshots of a page without knowing which version they are looking at. Each change is kept only if the judges prefer it, and reverted otherwise.

- Each judge scores the page from 1 to 10 and the median decides, against a target score.
- On a close call, an A/B tiebreak shows the new version beside the current best as two unlabelled folders, with the order alternating between judges so a judge that favours the first page cancels out. The judges also name what the losing version does better, so the next version can merge the good parts of both.

The screenshots are deterministic: the same build gives the same bytes, with `Math.random` seeded and the clock frozen for the run.

## Install

Needs Node 22 or later and a system Chrome or Chromium (set `DESIGN_HC_CHROME` if it isn't found).

Link or copy `skills/design-hillclimb` into your agent host's skills directory (for example `~/.claude/skills/design-hillclimb`), then set up Playwright and your panel:

```sh
./scripts/setup.sh
mkdir -p ~/.cache/design-hillclimb
cp ./panel.example.json ~/.cache/design-hillclimb/panel.json
```

Then edit `panel.json` to name your judges: `via: agent` runs a judge as a subagent on the given model; any other `via` is a route your agent host offers to another provider's models.

## Use

Each site needs a profile in its repo at `.claude/design-hillclimb/`, described in [`reference/profile.md`](reference/profile.md). Then:

```
/design-hillclimb /,/blog/ 8.0
```

Run state, screenshots and the decision log live in `~/.cache/design-hillclimb/`, never in the site's repo.
