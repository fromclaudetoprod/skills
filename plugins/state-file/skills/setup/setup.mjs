// Sets the auto-compact window in the user's Claude Code settings (a plugin cannot set env itself).
// node setup.mjs [--window 400000] [--yes] [--remove] [--settings <file>]
// Without --yes it only shows the change. A backup is made before writing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const KEY = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW';
export const DEFAULT_WINDOW = 400_000;

export function parseArgs(args) {
  const out = { window: DEFAULT_WINDOW, yes: false, remove: false, settings: null };
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--yes') out.yes = true;
    else if (a === '--remove') out.remove = true;
    else if (a === '--window') { out.window = Number(args[i + 1]); i += 1; }
    else if (a === '--settings') { out.settings = args[i + 1]; i += 1; }
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!out.remove && (!Number.isInteger(out.window) || out.window < 50_000)) {
    throw new Error('--window must be a whole number of tokens, at least 50000');
  }
  return out;
}

export function apply(settings, { window, remove }) {
  const out = structuredClone(settings ?? {});
  out.env = out.env && typeof out.env === 'object' && !Array.isArray(out.env) ? out.env : {};
  if (remove) delete out.env[KEY];
  else out.env[KEY] = String(window);
  if (Object.keys(out.env).length === 0) delete out.env;
  return out;
}

export function run(args, home = os.homedir()) {
  const opts = parseArgs(args);
  const file = opts.settings || path.join(home, '.claude', 'settings.json');
  const before = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const after = apply(before, opts);
  const was = before.env?.[KEY] ?? '(unset: Claude Code default)';
  const now = after.env?.[KEY] ?? '(unset: Claude Code default)';
  const lines = [`Settings file: ${file}`, `${KEY}: ${was} -> ${now}`];
  if (JSON.stringify(before) === JSON.stringify(after)) {
    lines.push('No change needed.');
    return { text: lines.join('\n'), written: false };
  }
  if (!opts.yes) {
    lines.push('Dry run. Run again with --yes to write it (a backup is made first).');
    return { text: lines.join('\n'), written: false };
  }
  if (fs.existsSync(file)) {
    const bak = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.copyFileSync(file, bak);
    lines.push(`Backup: ${bak}`);
  } else fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(after, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
  lines.push('Written. It applies to Claude Code sessions started from now on.');
  return { text: lines.join('\n'), written: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(run(process.argv.slice(2)).text);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
