# Close calls: the A/B tiebreak

Judge noise is about ±0.3 and the incumbent's score is a single draw, so a delta just under the threshold is a coin flip. `hc.mjs score` calls a delta in `[threshold - band, threshold)` (default `0` to `< +0.3`) a close call. Clear wins (`>= threshold`) and clear losses (`< threshold - band`) skip the tiebreak.

1. `hc.mjs prep <run> <route> <version> --tiebreak`. The version and the incumbent go to the judges side by side as unlabelled folders A and B, one send per judge with the starting letter flipped at random and alternating between judges, so a judge that favours whichever page comes first cancels out. A lone judge gets both orders. Send them as in a scored round; each reply ends `WINNER: A|B|TIE`.
2. `hc.mjs score <run> <route> <version> <the scores again> --tiebreak "<votes in send order>"`. **Keep** when the version wins more votes than it loses. Log the same way with `log … --tiebreak …`.
3. **Merge after a split.** Each reply names what the other version does better. When the votes split or tie and both sides have something the judges want, the next version is the incumbent plus the named good parts of the other: one builder task, judged like any other version.
