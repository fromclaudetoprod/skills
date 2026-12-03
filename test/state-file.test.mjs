// state-file plugin: hook script and setup helper.
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpDir, git } from './helpers.mjs';
import { contextTokens, bandFor, onToolUse, onCompact, windowSize, findRoot, ensureExcluded, STATE_REL } from '../plugins/state-file/scripts/state-file.mjs';
import { apply, parseArgs, run, KEY } from '../plugins/state-file/skills/setup/setup.mjs';

function transcript(dir, tokens) {
  const file = path.join(dir, 't.jsonl');
  const rows = [
    { type: 'assistant', message: { usage: { input_tokens: 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3 } } },
    { type: 'assistant', message: { usage: { input_tokens: 10, cache_read_input_tokens: tokens - 10, cache_creation_input_tokens: 0 } } },
    { type: 'user', message: { content: 'tool result' } },
  ];
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return file;
}

test('contextTokens reads the last assistant usage', () => {
  const d = tmpDir('sf');
  assert.equal(contextTokens(transcript(d, 1234)), 1234);
  assert.equal(contextTokens(path.join(d, 'missing.jsonl')), null);
});

test('windowSize and bandFor', () => {
  assert.equal(windowSize({}), 400_000);
  assert.equal(windowSize({ CLAUDE_CODE_AUTO_COMPACT_WINDOW: '200000' }), 200_000);
  assert.equal(bandFor(100_000, 400_000), 0);
  assert.equal(bandFor(240_000, 400_000), 1);
  assert.equal(bandFor(330_000, 400_000), 2);
});

test('onToolUse nudges once per mark going up, excludes STATE.md from git, and resets after compaction', () => {
  const d = tmpDir('sf');
  git(d, 'init', '-q');
  const opts = { env: {}, stateDir: path.join(d, 'bands') };
  const input = (tokens) => ({ session_id: 's1', cwd: d, transcript_path: transcript(d, tokens) });

  assert.equal(onToolUse(input(50_000), opts), null);
  const first = onToolUse(input(250_000), opts).hookSpecificOutput;
  assert.equal(first.hookEventName, 'PostToolUse');
  assert.match(first.additionalContext, /Keep .*STATE\.md.* current/);
  assert.match(first.additionalContext, /doesn't exist yet/);
  assert.doesNotMatch(first.additionalContext, /Todd/);
  assert.equal(onToolUse(input(260_000), opts), null);

  fs.mkdirSync(path.join(d, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(d, STATE_REL), '# STATE.md\n');
  assert.match(fs.readFileSync(path.join(d, '.git', 'info', 'exclude'), 'utf8'), /^\.claude\/STATE\.md$/m);
  assert.doesNotMatch(git(d, 'status', '--porcelain', '--untracked-files=all'), /STATE\.md/);

  const second = onToolUse(input(330_000), opts).hookSpecificOutput;
  assert.match(second.additionalContext, /Rewrite .*STATE\.md.* now/);
  assert.equal(onToolUse(input(40_000), opts), null);
  assert.ok(onToolUse(input(250_000), opts));
});

test('ensureExcluded is idempotent and works from a worktree', () => {
  const d = tmpDir('sf');
  git(d, 'init', '-q');
  git(d, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
  const wt = path.join(d, 'wt');
  git(d, 'worktree', 'add', '-q', wt);
  assert.equal(ensureExcluded(wt), true);
  assert.equal(ensureExcluded(d), true);
  const ex = fs.readFileSync(path.join(d, '.git', 'info', 'exclude'), 'utf8');
  assert.equal(ex.split('\n').filter((l) => l === '.claude/STATE.md').length, 1);
  assert.equal(ensureExcluded(path.join(d, 'not-a-repo-xyz')), false);
});

test('onCompact hands back STATE.md and a manager queue from the git root', () => {
  const d = tmpDir('sf');
  fs.writeFileSync(path.join(d, '.git'), 'gitdir: elsewhere\n');
  const sub = path.join(d, 'src', 'deep');
  fs.mkdirSync(sub, { recursive: true });
  assert.equal(findRoot(sub), d);
  assert.equal(onCompact({ cwd: sub }), null);
  fs.mkdirSync(path.join(d, '.claude', 'manager'), { recursive: true });
  fs.writeFileSync(path.join(d, STATE_REL), '## Dead ends\nweasyprint: too slow\n');
  fs.writeFileSync(path.join(d, '.claude', 'manager', 'state.md'), '- [ ] foo\n');
  const out = onCompact({ cwd: sub }).hookSpecificOutput;
  assert.equal(out.hookEventName, 'SessionStart');
  assert.match(out.additionalContext, /weasyprint: too slow/);
  assert.match(out.additionalContext, /manager queue/);
});

test('setup: dry run, write, keep other env, remove', () => {
  const d = tmpDir('sf');
  const file = path.join(d, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ env: { FOO: '1' }, model: 'x' }));
  assert.equal(run(['--settings', file]).written, false);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).env[KEY], undefined);
  assert.equal(run(['--settings', file, '--window', '300000', '--yes']).written, true);
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(s.env[KEY], '300000');
  assert.equal(s.env.FOO, '1');
  assert.equal(run(['--settings', file, '--window', '300000', '--yes']).written, false);
  run(['--settings', file, '--remove', '--yes']);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { env: { FOO: '1' }, model: 'x' });
  assert.deepEqual(apply({}, { remove: true }), {});
  assert.throws(() => parseArgs(['--window', 'abc']));
});
