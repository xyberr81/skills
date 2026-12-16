# skills

A collection of standalone agent skills. Each skill lives in its own folder under `skills/` with its own README, tests, and dependencies.

## Skills

| Skill | Description | Requirements |
| --- | --- | --- |
| [uml-sequence](skills/uml-sequence) | Draws black-and-white UML sequence diagrams (PNG, SVG, or HTML) from a small PlantUML subset | Node 22.18+ |
| [data-model](skills/data-model) | Draws physical database schema diagrams with column types, keys, and crow's-foot relations | Node 22.18+ |
| [ui-hillclimb](skills/ui-hillclimb) | Iteratively improves a website's UI one change at a time, judged blind by a panel of models | Node 22+, Chrome/Chromium |

## Install

Clone the repo and symlink whichever skills you want into your agent's skills directory (for example `~/.claude/skills/`):

```sh
git clone https://github.com/xyberr81/skills ~/skills
```

- **Diagram skills** (`uml-sequence`, `data-model`): symlink into your skills directory and run `npm install` inside each skill folder.
- **`ui-hillclimb`**: symlink into your skills directory, run `./scripts/setup.sh`, and configure your judge panel — see [skills/ui-hillclimb/README.md](skills/ui-hillclimb/README.md).

## License

[MIT](LICENSE)
