---
name: setup
description: Use when the user runs /state-file:setup, or asks to set, change or remove the compaction limit (auto-compact window) for the state-file plugin. Shows the change to ~/.claude/settings.json first and writes it only after the user says yes.
---

# state-file setup

The state-file plugin's hooks work without setup. This step only sets **when compaction fires**, which a plugin
cannot set by itself: the `CLAUDE_CODE_AUTO_COMPACT_WINDOW` env value in the user's `~/.claude/settings.json`.
The plugin's nudges fire at 60% and 80% of that number, and compaction at the number itself.

Helper: `setup.mjs`, in the same folder as this file. Run it as `node "<this folder>/setup.mjs" …`.

1. Ask the user which limit they want, with these options:
   - **400,000 tokens (recommended)**: compacts well before quality drops on a 1M-context model.
   - **200,000 tokens**: for 200k-context models, or to compact sooner.
   - **Remove it**: go back to Claude Code's default.
   - Or a number they type.
2. Run the helper without `--yes` (`--window <n>`, or `--remove`) and show the user its output: the file and the
   before and after value.
3. Only after the user says yes, run the same command with `--yes`. Report the backup path it prints.
4. Tell the user it applies to sessions started from now on, and that the current session keeps its old limit.

Never edit `settings.json` any other way, and never write without the user's yes.
