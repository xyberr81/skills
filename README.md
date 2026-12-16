# skills

Various agent skills, written by me. Each one lives in its own folder under `skills/` with its own README, tests and dependencies.

| Skill | What it does |
| --- | --- |
| [uml-sequence](skills/uml-sequence) | Black-and-white UML sequence diagrams as PNG, SVG or HTML |
| [data-model](skills/data-model) | Database schema diagrams: tables with column types and PK/FK keys, joined by crow's-foot relations |
| [ui-hillclimb](skills/ui-hillclimb) | Improves a website's look one change at a time, kept or reverted by a blind panel of model judges |

The two diagram skills take a `.puml` file in a small PlantUML subset and render it with a bundled Node renderer. They need Node 22.18 or later and no system libraries.

## Install

Clone once, then link each skill you want into your agent host's skills directory (for example `~/.claude/skills/`):

```sh
git clone https://github.com/xyberr81/skills ~/skills
for s in uml-sequence data-model; do
  ln -s ~/skills/skills/$s ~/.claude/skills/$s
  (cd ~/.claude/skills/$s && npm install)
done
```

ui-hillclimb installs differently; see [its README](skills/ui-hillclimb/README.md).

## License

[MIT](LICENSE)
