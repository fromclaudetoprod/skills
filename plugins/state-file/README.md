# state-file

Long Claude Code runs lose facts when they compact. Every turn resends the whole context, so as it fills, cost goes
up and quality goes down (context rot). When it finally compacts, the default summary fires late, you don't control
what it keeps, and one wrong fact can be summarised and carried forward (context poisoning).

This plugin swaps that for a state file:

1. **Claude writes the facts down early.** It keeps `.claude/STATE.md` at the repo root: goal, status and next step,
   tests, findings, U-turns and dead ends. Under ~4k tokens, rewritten in place, never a log.
2. **It gets nudged as the context fills.** At 60% of the compaction limit: "keep STATE.md current" (or "create it").
   At 80%: "rewrite it now". Each fires once per climb, so short sessions never see them.
3. **After every compaction the file is handed back.** Claude is told to trust it over the summary. If the repo has a
   manager queue at `.claude/manager/state.md`, that is handed back too.

`STATE.md` is added to the repo's own `.git/info/exclude`, so it never shows up in `git status` and is never
committed. Worktrees share that file, so parallel agents each keep their own `STATE.md` in their own worktree.

The idea comes from Kem at Glitch Cat Club ("I compacted yo mamma").

## Install
```
/plugin marketplace add fromclaudetoprod/skills
/plugin install state-file@from-claude-to-prod
```
Then, once per computer, set when compaction fires:
```
/state-file:setup
```
It shows the change to `~/.claude/settings.json` (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, 400,000 recommended) and writes
it only after you say yes. A plugin can't set this by itself. Without it the plugin still works, against a 400k
limit it assumes, while Claude Code compacts at its own default.

## Do I have to do anything?
No. Once it's installed, it runs in every project by itself. If you want, you can:
- Open `.claude/STATE.md` to see where a long run stands.
- Ask Claude to "update STATE.md" before you walk away from a long task.
- Delete the file when a task is finished, so the next task starts clean.

## Needs
Claude Code and Node.js 18+. Git, for the exclude step (without git the plugin still works, but you ignore the file
yourself).

MIT licensed.
