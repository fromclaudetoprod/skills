// state-file plugin: one script, two hook events, so it works in every project:
//   PostToolUse          -> when the context passes the nudge / rewrite marks, tell the agent to keep
//                           <git root>/.claude/STATE.md current (once per mark per session).
//   SessionStart compact -> after a compaction, hand STATE.md (and a manager queue, if any) back
//                           to the agent so the facts survive however lossy the summary was.
// Thresholds are fractions of the auto-compact window (CLAUDE_CODE_AUTO_COMPACT_WINDOW, default 400k).
// STATE.md is added to the repo's local .git/info/exclude, so it is never committed.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATE_REL = path.join('.claude', 'STATE.md');
export const MANAGER_REL = path.join('.claude', 'manager', 'state.md');
export const DEFAULT_WINDOW = 400_000;
export const MARKS = [
  { band: 1, at: 0.6, kind: 'nudge' },
  { band: 2, at: 0.8, kind: 'rewrite' },
];
const MAX_INJECT_CHARS = 16_000;

export const FORMAT = [
  '# STATE.md',
  '## Goal',
  '## Status / next',
  '## Tests (passing / failing and why)',
  '## Findings (facts and decisions that matter)',
  '## U-turns (changed approach, and whether the user was told)',
  '## Dead ends (tried, failed, do not retry)',
].join('\n');

export function findRoot(start) {
  let dir = path.resolve(start || '.');
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return path.resolve(start || '.');
    dir = up;
  }
}

export function windowSize(env = process.env) {
  const n = Number(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_WINDOW;
}

// Context size = the last assistant turn's input tokens (fresh + cache read + cache write).
export function contextTokens(transcriptPath, tailBytes = 256 * 1024) {
  let fd;
  try {
    fd = fs.openSync(transcriptPath, 'r');
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, tailBytes);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const line = lines[i].trim();
      if (!line.startsWith('{')) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      const u = row?.message?.usage;
      if (row?.type !== 'assistant' || !u) continue;
      return (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
    }
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  return null;
}

export function bandFor(tokens, window) {
  let band = 0;
  for (const m of MARKS) if (tokens >= m.at * window) band = m.band;
  return band;
}

export function nudgeText(band, statePath, exists, tokens, window) {
  const pct = Math.round((tokens / window) * 100);
  const where = `\`${statePath}\``;
  const head = `Context is at ${pct}% of the ${Math.round(window / 1000)}k compaction limit.`;
  const create = exists ? '' : ` It doesn't exist yet: create it now in this shape (keep it under ~4k tokens, rewrite in place, never append a log):\n${FORMAT}\n`;
  if (band === 2) {
    return `${head} Compaction is close. Rewrite ${where} now with everything a fresh session needs to carry on: goal, status and next step, test state, findings, U-turns, dead ends.${create} After compaction this file is handed back to you, so anything not in it may be lost.`;
  }
  return `${head} Keep ${where} current as you work (it is handed back after compaction).${create}`;
}

// Add .claude/STATE.md to the repo's own exclude file (shared by all its worktrees). Local only, never committed.
export function ensureExcluded(root) {
  try {
    const rel = execFileSync('git', ['-C', root, 'rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim();
    if (!rel) return false;
    const file = path.resolve(root, rel);
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (text.split(/\r?\n/).some((l) => l.trim() === '.claude/STATE.md')) return true;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const sep = text && !text.endsWith('\n') ? '\n' : '';
    fs.appendFileSync(file, `${sep}.claude/STATE.md\n`);
    return true;
  } catch {
    return false;
  }
}

function bandFile(sessionId, dir) {
  return path.join(dir, `${String(sessionId).replace(/[^\w.-]/g, '_')}.json`);
}

export function onToolUse(input, { env = process.env, stateDir = path.join(os.tmpdir(), 'claude-state-file') } = {}) {
  if (!input?.transcript_path || !input?.session_id) return null;
  const tokens = contextTokens(input.transcript_path);
  if (tokens == null) return null;
  const window = windowSize(env);
  const band = bandFor(tokens, window);
  const file = bandFile(input.session_id, stateDir);
  let last = 0;
  try { last = JSON.parse(fs.readFileSync(file, 'utf8')).band || 0; } catch { /* first time */ }
  if (band !== last) {
    try {
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ band }));
    } catch { /* best effort */ }
  }
  if (band <= last) return null; // only fire when a mark is crossed going up (resets after compaction)
  const root = findRoot(input.cwd);
  ensureExcluded(root);
  const statePath = path.join(root, STATE_REL);
  const text = nudgeText(band, statePath, fs.existsSync(statePath), tokens, window);
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } };
}

function readCapped(file) {
  try {
    const s = fs.readFileSync(file, 'utf8').trim();
    if (!s) return null;
    return s.length > MAX_INJECT_CHARS ? `${s.slice(0, MAX_INJECT_CHARS)}\n…(truncated)` : s;
  } catch {
    return null;
  }
}

export function onCompact(input) {
  const root = findRoot(input?.cwd);
  const parts = [];
  const statePath = path.join(root, STATE_REL);
  const state = readCapped(statePath);
  if (state) parts.push(`The conversation was just compacted. This is your state file (\`${statePath}\`), written by you before compaction. Trust it over the summary where they differ, and keep it current:\n\n${state}`);
  const managerPath = path.join(root, MANAGER_REL);
  const queue = readCapped(managerPath);
  if (queue) parts.push(`/manager queue (\`${managerPath}\`). If you are the manager running that queue, reread it and carry on:\n\n${queue}`);
  if (parts.length === 0) return null;
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: parts.join('\n\n---\n\n') } };
}

export function main(argv = process.argv.slice(2), stdin = 0) {
  try {
    const input = JSON.parse(fs.readFileSync(stdin, 'utf8') || '{}');
    const event = argv.includes('--compact') ? 'compact' : 'tool';
    const out = event === 'compact' ? onCompact(input) : onToolUse(input);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  } catch {
    // never block a session
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
