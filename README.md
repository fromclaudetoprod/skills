# From Claude to Prod: free Claude Code plugins

Plugins from the [From Claude to Prod](https://www.fromclaudetoprod.dev) channel. Each one is its own plugin, so you
install only what you want. Independent project; not affiliated with or endorsed by Anthropic, OpenAI, GitHub or xAI.

## Install
In Claude Code, add the catalog once:
```
/plugin marketplace add fromclaudetoprod/skills
```
If your Claude app says `/plugin` isn't available, run the same two steps in a terminal, then start a new chat
(or run `/reload-plugins`):
```
claude plugin marketplace add fromclaudetoprod/skills
claude plugin install multi-model-review@from-claude-to-prod
```

Then install what you want:

| Plugin | What it does | Install |
|---|---|---|
| [multi-model-review](plugins/multi-model-review/README.md) | Several AI models review your code or draft in turn, read-only, with Claude checking every claim. Also hands plan tasks to other models, each in its own git worktree, and commits each task with the agent that did it | `/plugin install multi-model-review@from-claude-to-prod` |
| [state-file](plugins/state-file/README.md) | Long runs keep their facts through compaction. Claude keeps a small `.claude/STATE.md` current, is nudged as the context fills, and gets the file back after every compaction. Automatic in every project | `/plugin install state-file@from-claude-to-prod` |

### In Codex
The same plugin also runs with Codex as the manager. In a terminal:
```
codex plugin marketplace add fromclaudetoprod/skills
codex plugin add multi-model-review@from-claude-to-prod
```
Start a new Codex session with full access (`codex --sandbox danger-full-access`, or **Agent (full access)** in the
VS Code extension): the skills start other command-line tools, which Codex's sandbox blocks.

Coming next: **daily-routine** (`/start-of-day`, `/end-of-day` and a team dashboard kept in git).

MIT licensed.
