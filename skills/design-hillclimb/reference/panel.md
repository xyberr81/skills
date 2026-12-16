# The judge panel

`init` takes the first of `--panel <file>`, the profile's `panel.json`, then `$DESIGN_HC_HOME/panel.json` (the user's default), and freezes it into the run. [`../panel.example.json`](../panel.example.json) shows the shape.

Each entry is `{name, via, model, …}`. `via: agent` is your own subagent tool on that model. Any other `via` names a route your host offers to another provider, and the remaining fields are its arguments; in T3 Code, `via: t3` is `delegate_task` with `target: {providerInstanceId, model}`, `role: review`. Pick vision-capable models, ideally from different providers, and compare each judge with itself across versions, since providers calibrate differently.
