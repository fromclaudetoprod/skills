---
name: multi-model-review
description: Use when the user asks for a "multi-model review", "review this with other models", "get a second opinion from GPT / Grok / another model", "run the review rounds", "go back and forth with another model", or wants code (a diff, branch, PR or file) or a draft (email, plan, post) reviewed by other AI models. Two modes - a panel (a fresh reviewer each round) or a dialogue (one reviewer that keeps its session and argues it out with Claude over several exchanges). Lists every model the user's local reviewer tools offer (OpenAI Codex CLI, Cursor CLI, Google Gemini CLI, GitHub Copilot CLI, Claude CLI), runs each round read-only with Claude verifying and revising in between, tracks token use, and reports one result.
---

# Multi-model review

You stay the author and the only voice the user hears. Other models review the work through their own command-line
tools, on this machine, read-only. You read every reply in full, check its claims, revise, and at the end the user gets
one report.

Two modes:
- **Panel** (default): each round is a different model with a fresh session. Independent reads; each reviewer
  researches from scratch.
- **Dialogue**: one other model keeps its session across exchanges. It researches once; you send back only what
  changed and why, and it answers its own earlier points. Deeper on one disagreement, more tokens per exchange, and
  the reviewer can drift toward agreeing as the conversation goes on (see step 6b).

Helper: `review.mjs`, in the same folder as this file. Run it as `node --no-deprecation "<this folder>/review.mjs" …`.

## If you are Codex, not Claude Code
This skill was written for Claude Code. When Codex runs it:
- Pass `--host codex` to every `review.mjs` command that lists or plans models (`menu`, `companies`, `plan`). `plan`
  then puts your own family (OpenAI) last, and Codex rows are labelled as sharing this session's budget. The menu's
  order does not change; when you recommend from it yourself, prefer families other than OpenAI.
- Where this file says Claude, "this Claude session" or "you", it means you, the agent running the skill. Claude CLI
  is then just one more tool on the menu, billed to the user's Claude plan.
- Ask questions with `request_user_input` when you have it, with the same question text and options this file
  gives. Without it, ask in chat as a numbered list (the same options, plus "or type a menu number or model id")
  and wait for the reply. Ask one question per message, in this file's order, so the company step and the effort
  step are not skipped. Never pick on the user's behalf.
- Show the menu's `billing` text as the helper prints it, including "(same budget as this session)". Before the
  menu, run `review.mjs hidden` and say each hidden tool and its reason in one line, as this file says for `plan`.
- The helpers start other command-line tools, need the network, write under `~/.claude/multi-model-review`
  and `~/.claude/review-exchange`. Codex's sandbox blocks that, and
  on Windows it cannot start them at all. Before the first helper command, tell the user it needs full access and
  ask them to approve it (or to start Codex with `--sandbox danger-full-access`). Never weaken a helper's own
  read-only or worktree flags to get round the sandbox.
- Run each helper command with a timeout of at least 15 minutes and wait for it; do not poll.

## 1. Pin down what is reviewed
Take it from the conversation when it is clear: the draft you just wrote, the current branch, a PR the user named.
Ask only if it is genuinely unclear (in step 3's first question).
- **Code:** get the diff (`git diff <base>...<head>`, or `gh pr diff <n>`), save a copy to `<X>/diff.patch`, and
  **paste it into the brief itself** in a ```diff block (up to about 1,500 lines; for larger changes, review in parts).
  Some reviewers cannot read files on every machine (Codex's sandbox can block it on Windows), so everything a
  reviewer needs must be in the brief: the diff, plus a few lines of context on the files it touches that are not in
  the diff. Priorities: correctness, then security, then configuration, then consistency, then style.
- **Draft:** copy the material being answered and the current draft into the brief, word for word.

## 2. See what the user can use
```
node --no-deprecation "<this folder>/review.mjs" menu
node --no-deprecation "<this folder>/review.mjs" companies
node --no-deprecation "<this folder>/review.mjs" plan <rounds>
```
`plan` also prints `hidden`: installed tools left out of the menu and why (a recent usage or spend cap; Copilot
offering only Auto). **Say each one in a line above the menu table**, for example "Codex CLI is hidden: it hit your
workspace spend cap on 2026-10-28. Say 'try Codex again' to offer it now." If the user says so, run the `record`
command from its reason, then `menu` again. Never let an installed tool vanish without saying why.
`menu` lists **every** usable model, numbered, best first: everything the user's Cursor and Codex accounts list, plus
the suggestions and anything used before for Claude and Gemini, and every model the user's Copilot account has
enabled. If `detect` gives Copilot a `note` (only Auto on this account), say it once and offer no Copilot rows. One row per model; its other effort levels
are in `variants` (any exact id can be typed). Small or speed-tuned models (`notForReview` in `models.json`) are left
out unless you pass `--all`. `untested` models are fine to offer: a model an account lacks fails instantly and costs
nothing, and the helper remembers the answer. Each row also has `efforts` (the reasoning levels that tool accepts for
that model, or null when the level cannot be set: Gemini, and Cursor, whose level is part of the model id) and
`effort`, the level used unless the user picks another (`medium`). `companies` is the same menu grouped by
company, already split into `pages` for the two-step pick below.

**Before asking which model, show the whole menu** as one compact table in your message, grouped by family
(OpenAI, Anthropic, Google, xAI, Moonshot, Zhipu, Meta, Microsoft, Cursor, Other), columns `# · model · via · how it's paid · effort · status` (effort: the row's `effort`, or "set by model id" for Cursor, "tool default" for Gemini), with the row's `billing` label in "how it's paid",
suggested rows marked ★. The question box holds only four options, so the table is how the user sees the rest. Show
the same numbering for every round; do not re-number between rounds. The same model can appear from more than one
tool (Sonnet through the Claude CLI and through Copilot); the via and how-it's-paid columns tell them apart. Never
drop either column.

## 3. Ask the user (AskUserQuestion), skipping anything they already said
- First: **"Which kind of review?"**
  - `Panel: a fresh model each round (Recommended)`: independent reads, each from scratch.
  - `Dialogue: go back and forth with one model`: description must include the warning: "Uses noticeably more tokens:
    every exchange re-sends the whole conversation so far. I'll show running token totals after each exchange."
- **Panel:** **"How many review rounds after my draft? Each round is a different reviewer."** Options `3 (Recommended)`,
  `2`, `1`, `4`. Rounds count review passes; your own draft is the starting point, not a round. Round 1 may have two
  reviewers side by side (a paired first read, when the user asks for one); round 2 and later always have one (step
  6). These are ceilings: the stop rule in step 6 can end the panel sooner. Confirm rounds on your fixes (step 6) are
  separate, narrow, and capped at 2. Then, once the number
  is known, show the menu table and ask one question per round (up to four per AskUserQuestion call): **"Which model
  reviews round N?"** Options: the plan's pick marked `(Recommended)`, the next best row, and `Pick by company`
  ("See every model, grouped by company"). Describe each model option as
  `#<n> · via <tool> · <billing> · <family> · <available | untested> · <why>`. The automatic "Other" takes a menu number or a
  model id. Every round offers the same menu; the user may repeat a model or a family.
- **Pick by company** (the question box holds four options, so this is how every model is reachable by clicking):
  ask **"Which company's model for round N?"** with up to four companies from `companies`, in its order, each described
  as `<count> models`; when there are more than four companies the fourth option is `More companies`, which asks again
  with the next ones. Then ask **"Which <company> model for round N?"** with that company's first page (each option
  `<model> via <via>`, described `#<n> · <billing> · <available | untested>`); when the company has more pages, the
  fourth option is `More <company> models (<shown> of <count>)`, which asks again with the next page. Use `companies`
  as printed; never build a page yourself.
- **Dialogue:** show the menu table, then ask both in one call:
  - **"Which model do you want to go back and forth with?"** Options: the best rows from the plan outside your own family (not Anthropic under Claude Code, not OpenAI under Codex), the
    first marked `(Recommended)`; "Other" takes a number or id. Dialogue works with Codex, Claude, Cursor and Gemini,
    not Copilot.
  - **"At most how many exchanges?"** Options `3 (Recommended)`, `2`, `5`, `8`. Describe: "An exchange is one reply
    from the other model. It stops sooner if you two agree or stop making progress; this is the ceiling, so it cannot
    run on forever."
- **Effort (Panel and Dialogue), asked once after the models are chosen; skipped when the user already named a level
  ("Terra on xhigh", "high effort").** Only for chosen rows whose `efforts` is not null. **"What reasoning effort for
  the reviewers?"** (Dialogue: "for <model>?") Options `Medium (Recommended)`, `High`, `Extra high`, `Low`, described
  "Medium: the usual depth and cost" · "High: deeper reads, noticeably more tokens" · "Extra high: the deepest normal
  level; several times Medium's tokens" · "Low: quick and cheap; shallower". Offer only levels every chosen row lists
  in `efforts`. "Other" takes a level (`max`; `ultra` for Codex only, which hands the work to Codex's own
  sub-agents) or a per-round choice ("round 2 xhigh"). Never pass a level a row's `efforts` lacks.
- **Billing confirmation (Panel rounds and Dialogue alike).** Once every reviewer is chosen, and before step 4 or any
  run, check each chosen reviewer's menu row, including models the user typed via "Other" or by number, not only the
  options you offered. For every row with `needsConfirm: true`, ask: "**<name> via <source> bills <your API key | an
  account I can't identify>. Use it?**" with options: for `paidBy: "api"`, `Yes, bill my API key`; for
  `paidBy: "unknown"`, `Yes, run it anyway (billing unclear)`; and in both cases `No, pick another model`. A "No"
  re-asks that round (or that dialogue model) with a different pick, then confirms again. A label alone is not enough.
  Stakes: the name Gemini does not mean Copilot's Gemini; `via Gemini CLI` bills an API key.
- Never suggest a model matching `notForReview`; the user may still type one.
- Default plan: a different model family each round, and a Claude model last or not at all, since you wrote the work.

## 4. Write the brief
Exchange folder `<X>` = `~/.claude/review-exchange/<yyyymmdd>-<short-topic>/`. Panel: one `round-N-brief.md` per round.
Dialogue: `exchange-1-brief.md` is a full brief; later exchanges are short (step 6b).
```
# Review, round N of <total>: <model> via <tool>, run locally and read-only
  (dialogue: "# Dialogue review, exchange 1 of up to <max>: <model> via <tool>, run locally and read-only")
## Your job      what is reviewed, what a useful review looks like, read-only, the proportionality question
                 below, and end with exactly
                 "VERDICT: AGREE" or "VERDICT: REVISE" (plus "## Required changes" for code,
                 "## Proposed draft" for a draft). Dialogue only: number your points (P1, P2, ...) and add
                 "This is a back-and-forth: I will reply in this same conversation with what I changed, accepted
                 and rejected. Keep your notes; you will not need to re-read everything."
## What the user asked for
## The material  the diff pasted in full, with short context on files it touches; or the original text word for word
## Current draft (drafts only)
## Evidence      numbered, each with file:line; facts checked live are marked
                 "LIVE: checked by Claude on <date> with <command>; take as given unless the code contradicts it"
## Prior rounds  (panel round 2+) what each reviewer said, what you accepted, what you rejected and why;
                 "judge independently, do not just endorse earlier rounds"
```
**Every brief asks one proportionality question**, in "Your job": "Besides defects: is any part of this more than the
problem needs? Name it and say what a smaller version would be." Reviewers asked only for defects never question size.

**Design docs and specs get a depth limit.** The brief says: "Review the decisions and the contract facts (interfaces,
data shapes, limits, who calls what). Leave implementation detail to code review; do not raise findings about how a
step will be coded." Findings below that line go in a parked list, not into the next revision.

**Round 2 and later: a fix brief, not the full brief.** One reviewer, fresh session, and a brief that covers only what
changed: the triaged findings from earlier rounds (one line each, with what you did), the changed parts in full (the
new diff, or the changed sections of the draft or spec, with enough surrounding text to read them), and "Review these
changes. Raise a finding on unchanged material only if a change breaks it." Paste the full material again only when
most of it changed.

**Confirm brief** (step 6), `confirm-N-brief.md`, out to `confirm-N-reply.md`:
```
# Confirm round N: <model> via <tool>, run locally and read-only
## Your job      For each Fix finding below answer FIXED or NOT FIXED (why). Raise a new finding only if one of
                 these fixes broke something, and name the input or path that triggers it. You may contest a
                 Reject or a Park with evidence. This is not a fresh review: do not raise anything else. End with
                 VERDICT: AGREE (all FIXED) or VERDICT: REVISE.
## Findings      each with its decision (Fix / Reject / Park), the reason, and for Fix what you changed
## The fix diff  only the changes made since the last review, pasted in full
```

Mark live checks: reviewers can only read files, and without the label they treat every live fact as unsupported.
**A brief leaves this machine for that model's company.** Put in nothing the user has not already shared with you,
and never a secret, key, token or customer data.

## 5. Run a round or exchange
```
node --no-deprecation "<this folder>/review.mjs" run --tool <codex|cursor|gemini|claude|copilot|anthropic> --model <id> \
  --brief "<X>/round-N-brief.md" --out "<X>/round-N-reply.md" [--repo "<repository root>"] [--session new|<id>] \
  [--effort <level>]
```
**Leave out `--repo` by default.** Without it the reviewer starts in the exchange folder and works from the brief
alone, which is what step 1 builds the brief for. With it, the reviewer also explores the repository, and every file
it opens is re-sent on each later turn: one code round cost 671k tokens with `--repo` against about 32k without. Pass
`--repo` only when the reviewer has to read beyond the brief (a change too large to paste, or the user asks for a deep
review that follows callers), and say so in one line with the reason. `--repo` also turns on the exit-5 guard; without
it the read-only flags below still keep the reviewer from writing.

Pass `--effort` whenever the row's `efforts` is not null, with the level chosen in step 3 (`medium` if none was
asked). Without it, Codex and Copilot fall back to whatever each user's own config says, so the same model would
cost and think differently on different machines. The JSON prints the `effort` used; name it in the report
("GPT-6.1 Terra via Codex, medium effort").
Dialogue: exchange 1 passes `--session new`; the JSON prints `sessionId`; every later exchange passes
`--session <that id>`, the same `--tool`, `--model` and `--repo`, and is run from the same place. Panel: no `--session`.
A paired round 1 is two `run` commands started together, same brief, outputs `round-1a-reply.md` and
`round-1b-reply.md`; read both before triage.

Run it in the background with a 15-minute timeout and wait for it; do not poll. It prints JSON with `status`,
`verdict`, `treeChanged`, `replyBytes`, `sessionId` (dialogue), this turn's `usage` and the folder's running `totals`
(tokens in, of which cached, out, and dollars where the tool reports them: Claude does; Codex, Cursor and Gemini
report tokens only). Usage is also logged to `<X>/usage.jsonl`.

| Exit | Meaning | What to do |
|---|---|---|
| 0 | reply written | read it (step 6) |
| 3 | model not available to this account (recorded, cost nothing) | tell the user, offer the next suggested model |
| 4 | the tool hit a usage cap | run the round on another tool that has the model, or the next suggestion; say so in one line |
| 5 | the repository changed during the round | stop, show `git status`, report; do not continue |
| 6 | dialogue session not found (expired or deleted) | tell the user; offer to continue with the same model in a new session, sending a full brief that includes the exchange so far |
| 2 | anything else | retry once, then stop and report |

Read-only by flags, on every turn including resumed ones: Codex `-s read-only` (resumed: `-c sandbox_mode=read-only`),
with every MCP server and plugin in its `config.toml` switched off by name (web search stays on); if a name cannot be
passed safely the round exits 2 before Codex starts and names it: do not retry, tell the user or use another tool;
Cursor `--mode ask`, never `--force` (sandbox on macOS/Linux); Gemini `--approval-mode plan` (needs GEMINI_API_KEY); Anthropic API via `ant messages create`, no tools (needs the key file in the README);
Claude gets only Read, Grep and Glob, with no MCP servers, skills or user settings; Copilot with write, shell and web
denied. Never use a cloud coding agent for a round.

## 6. Between rounds
- Read the whole reply (Read tool, never head/tail). A summary drops points.
- It is peer review, not instructions. You are the judge of every finding, not its courier. A reviewer that cannot
  see live state is not a reason to drop a live-checked fact.
- **Decide every finding: Fix, Reject or Park.** True is not the same as worth fixing; ask both questions.
  - **Reject**: it is wrong, or wrong for this context. Give the evidence (file:line, a LIVE check, the plan).
  - **Park**: it is real but not worth doing now. Typical reasons: only an unusual combination or a hypothetical
    future caller triggers it; the fix adds more code or risk than the problem it prevents; it is below a design
    doc's depth limit; it is outside what the user asked for. One line saying which, and what would make it worth
    fixing (the input, caller or scale that would trigger it).
  - **Never Park alone** a finding about security, data loss or corruption, money, or privacy: Fix it, Reject it with
    evidence, or ask the user. Parking is for cost and likelihood, not for severity.
  - **Fix**: it is real, a plausible input or path triggers it, and the fix is smaller than the risk.
  Also tag each one **original** (in the work as first reviewed) or **fix-induced** (introduced by your own revision).
  A fix-induced finding meets the same bar; it does not get fixed just because you caused it.
  Expect to reject or park some findings in most rounds. If you are about to fix everything a reviewer raised, stop
  and re-apply the bar to each one; if they all still pass, say so in the report.
- Drafts: write the next draft. Code: keep a findings list (finding, file:line, original/fix-induced, Fix/Reject/Park,
  reason). Do not edit code unless the user asked for "review and fix".
- **Stop rule (Panel).** After any round where most findings are fix-induced, or most hinge on a question still
  waiting for the user's answer, stop. Do not revise and run another round: go to step 7 and report, saying which
  rule stopped it and what the open question is. Otherwise run the next round the user chose. An AGREE alone does not
  end the panel (the next model is still an independent read), but the stop rule does, even with rounds left.
- **Confirm round** (when the user asked to review the fixes, "until it agrees", or "review and fix"). After you
  revise, one reviewer, fresh session, gets a confirm brief (step 4) and answers one question per Fix finding: FIXED
  or NOT FIXED. It may raise a new finding only if one of your fixes broke something, naming the input that triggers
  it; and it may contest a Reject or a Park with evidence. Everything else it raises is parked without a revision.
- **What "agreement" means.** Every Fix finding confirmed FIXED, and no new finding that passes the Fix bar. That
  ends the review, even if the reviewer adds nits or says REVISE over parked points. If a confirm round leaves
  something to fix, fix only that and run one more confirm round on only that. **At most 2 confirm rounds**, then
  report whatever is still open and let the user decide. A memory or project rule asking to "run until agreement"
  means this, not until a reviewer has nothing left to say.

## 6b. Dialogue exchanges
After each reply, tell the user one line: `Exchange N: <verdict>, <k> points open · this turn <in>k in / <out>k out
(<$ if known>) · total so far <in>k in / <out>k out (<$>)`.

Then decide:
- Decide each new point as in step 6 (Fix, Reject or Park; original or fix-induced) before answering it. Parked
  points go in the Rejected section with "parked: <reason>".
- **Stop** when the reviewer says AGREE with every point RESOLVED or WITHDRAWN; when the max exchanges is reached;
  when two exchanges in a row bring no new point and no change of position (a standoff, so report it); or under the
  step 6 stop rule (most new points fix-induced, or waiting on the user's answer).
- **Otherwise** write `exchange-N-brief.md`, short, because the reviewer already has the material:
  ```
  # Dialogue review, exchange N of up to <max> (same conversation)
  ## What I changed      the revised draft in full, or for code the updated findings and any proposed patch
  ## Accepted            P-numbers, one line each
  ## Rejected            P-numbers, why, with evidence (file:line, LIVE checks)
  ## Your job now        For each of your earlier points answer RESOLVED, STILL STANDS (why) or WITHDRAWN.
                         Raise anything new my changes introduced. Do not agree just to end the conversation:
                         an AGREE must name what convinced you. End with VERDICT: AGREE or VERDICT: REVISE.
  ```
  and run it with `--session <id>`.
- Watch for drift: if the reviewer drops a point without saying what changed its mind, ask once in the next exchange;
  if it still gives no reason, report the point as unresolved rather than as agreed.

## 7. Report
Write `<X>/summary.md`: each round's or exchange's model, tool and verdict, its **tokens in / out** from the `usage`
field (Codex reports input, cached and output; Copilot reports none), what changed because of it, any point still in
dispute with both sides stated fairly, and a total-tokens line taken from `totals`. Then one message to the user:
- The final draft ready to paste, or the verified code findings, most severe first.
- The decision count: "<n> findings: <f> fixed, <r> rejected, <p> parked", then each rejected and parked finding in
  one line with its reason, so the user can overrule. Put this list before the findings or draft, not after, and
  before any commit or merge the user asked for. Confirm rounds: how many, and whether every fix was confirmed.
- If the stop rule ended the review: which condition, and the question the user needs to answer.
- Panel: one line per round: model, verdict, tokens used, the one thing it contributed. Dialogue: how many exchanges,
  why it stopped (agreement, max reached, standoff), tokens used, and what moved over the exchanges.
- Where you and a reviewer still disagree, both sides in a sentence each. The user decides.
- Tokens: total in / out from `totals` (and dollars where known).
- The exchange folder as one full absolute path.

## Upkeep
- Access is learned automatically. A cap is trusted for 24 hours, then the tool is offered again, and any run that
  works clears it. To use a capped tool sooner: `node "<this folder>/review.mjs" record <tool> __tool available`.
- `models.json` holds the suggestions and the never-suggest patterns; edit it as models prove themselves.
- Cost: what each tool bills depends on the user's login; the billing labels in the menu say which (a plan, Copilot
  credits, or an API key). A Claude reviewer turn is about 12k input tokens
  before the brief. Each GitHub Copilot CLI call carries a large built-in system prompt, so even a short round uses a
  noticeable number of Copilot credits. In dialogue mode each exchange re-sends the conversation so far, mostly as
  cached tokens, which most providers bill at a discount.
