---
name: design-hillclimb
description: Hillclimb a website's visual design against a blind panel of model judges, with frozen screenshots, scored rounds, A/B tiebreaks on close calls and keep-or-revert. Use for a design hillclimb, or scoring pages with independent model judges.
---

# Design hillclimb

A hillclimb of one site's look: one builder change per version, judged by a blind panel of models, kept or reverted. You are the coordinator: you own the harness, the judges' blindness and the decision log. Builders type the changes; judges judge; you never judge.

Invocation: `/design-hillclimb <routes> <target>`, e.g. `/design-hillclimb /,/vi/,/blog/ 8.0`. Routes are paths, or page names from the site profile (`home`, `post`, …).

## Principles

- **Each hypothesis names a mechanism** tied to a problem the judges named: "the 15px meta line under each card pulls the eye from the title; set it to 13px muted", not "polish the cards". A win is what the judges saw, never what the diff promises.
- **Correctness and simplicity outrank the score.** Revert a win that breaks behaviour; keep a simplification that ties, and say so in the note.

## Where things live

- **This skill**: the harness and run tooling in `scripts/`, the judge prompts in `templates/` (`judge.txt` scored, `judge-ab.txt` the tiebreak), `reference/`, and `panel.example.json`.
- **The judge panel**: where it comes from and how each judge is sent, in [`reference/panel.md`](reference/panel.md).
- **The site profile**: `.claude/design-hillclimb/` in the site's repo, committed. `profile.json` (routes to pages, build and gate commands), `context.txt` (who the site is for and the owner's fixed decisions, pasted into every rubric), `builder.md` (the builder brief with everything the owner rejected). No profile yet: write one first, per [`reference/profile.md`](reference/profile.md).
- **Run state**: `~/.cache/design-hillclimb/` (`DESIGN_HC_HOME` overrides). `tools/` holds playwright-core, `runs/<site>/<run>/` holds `run.json`, `decision.tsv`, `rubrics/` and `shots/<route>/<version>/`. `blind/` holds the judges' folders until their round is logged, `wt/` the worktrees.

`H` below is this skill's `scripts/` directory. The browser is the system Chrome or Chromium (`DESIGN_HC_CHROME` overrides).

## Hard rules

- **Blind, independent judges.** Every send is a fresh agent that gets one line: `Read <blind/ID.txt> and do exactly what it says.` That file names a randomly named folder holding only PNGs. A judge never sees a score, a version name or another judge; in a tiebreak it sees two unlabelled versions. Never continue or message an existing judge and never paste the rubric into the call.
- **Frozen instrument.** `init` freezes the rubrics, panel, threshold, band and the clock the shots see; the harness stays fixed for the whole run. Verdicts compare only within one run. Changing any of them (a new viewport, a reworded rubric, another model) starts a new run with a new baseline.
- **Measure before acting.** Judges estimate sizes by eye. Before any fix that answers a size, weight or spacing complaint, run `node $H/measure.mjs --dist <dist> --route <r> [--width 390] <selector> ...` and act on the measured value. A real defect found that way (one margin overriding another) is worth fixing even at a flat verdict.
- **Actual-size screens.** Judges read sizes from the `desktop-N` and `mobile-N` tiles. A reader shrinks a full-page shot about 0.5x, and six of six judges once misread 44px headings as 28px from one. Keep the tiles.

## Steps

1. **Set up.** `$H/setup.sh` (idempotent). Read the profile and the panel. Confirm every judge's model is reachable from this host; if one is missing, tell the user which and ask for a replacement.
2. **Open the run.** `node $H/hc.mjs init --profile <repo>/.claude/design-hillclimb --routes <r,r> --target <t> --name <run>`. Done when it prints the run dir, the panel and the frozen rubrics.
3. **Prove the harness.** Make a worktree of the profile's branch tip under `~/.cache/design-hillclimb/wt/<run>-v0`, symlink the repo's `node_modules` into it, and run the profile's `build`. Build only in worktrees, never in the user's checkout. Run `node $H/hc.mjs check <run> <route> --dist <wt>/dist` once. Done when it prints `errors=0` twice and `deterministic`.
4. **Baseline each route.** `hc.mjs shoot <run> <route> v0 --dist <wt>/dist`, then `hc.mjs prep <run> <route> v0`. Prep prints one line per send; send them all in one message, each to a fresh agent in the background, routed by its `via`. Collect each reply's last line. Check that the reply's evidence names things really on the page (titles, dates, sections): a judge describing things the page lacks did not see the screenshots, so re-prep and re-send that judge once, and if it fails again tell the user that model can't judge images. Log with `hc.mjs log <run> <route> v0 <scores in panel order> --verdict baseline --note "<problems 2 or more judges named>"`.
5. **Climb, one hypothesis per version.** Read `decision.tsv` before each attempt.
   - Pick the problem two or more judges agree on, measure it (rule above), and write the builder's task: the worktree (branch `hc/<run>/<route-slug>-vN` from the route's incumbent, `node_modules` symlinked), the route, the files it may change, and the exact fix in sizes and placements. Start the task with `Read <repo>/.claude/design-hillclimb/builder.md and follow it.`
   - Builder: a subagent on the session's default coding model. Independent routes may climb in parallel, one worktree each.
   - Review the diff yourself before judging. Revert any unrequested move or anything on the profile's rejected list before it reaches the judges.
   - Run the profile's `gate` in the worktree, then shoot, prep and judge as in step 4.
   - `hc.mjs score <run> <route> <version> <scores>` prints the median, its delta and the per-judge deltas. On a close call it says so: settle it per [`reference/tiebreak.md`](reference/tiebreak.md). **Keep** when the median beats the incumbent's by the run's threshold (default +0.3) or the version wins its tiebreak, the gate is green and the diff holds no regression; otherwise **revert**: delete the worktree and its branch.
   - Log every version with `hc.mjs log … --verdict kept|reverted --hypothesis … --change … --gate … --note …`. Logging frees the round's blind folders. Kept versions become the route's incumbent.
   - Merge each kept version into the profile's branch: first merge the branch's current tip into the version branch, then run the gate there, then merge it into the branch following the repo's commit conventions and any commit trailer the user's instructions require. The user's checkout may hold other work: stage only your own files and leave untracked files alone. Never push.
6. **Push past plateaus.** After 2 to 3 reverts in a row, change category (layout, then type scale, then the art's placement, then content order within the owner's rules), combine near-misses (merge a split tiebreak's good parts), or reread the judges' evidence rather than their fixes.
7. **Stop** a route when its incumbent median reaches the target **and** a fresh confirmation round (new prep, same shots) also reaches it. Stop the run when every route has stopped, or when the remaining hypotheses are marginal; then say so and leave the target as set, never relaxed.

**Reply:** per route: the baseline and the final incumbent with the judges' results, versions kept and reverted, each kept change in one line; the run dir and `decision.tsv` path; the strongest remaining consensus problem.
