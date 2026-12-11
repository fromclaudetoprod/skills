import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tmpDir, runCli, makeRepo } from "./helpers.mjs";

const REVIEW = fileURLToPath(new URL("../plugins/multi-model-review/skills/multi-model-review/review.mjs", import.meta.url));

// A stub codex that writes its reply and, if STUB_TOUCH names a file, appends to it (a reviewer that wrote).
const STUB = String.raw`import fs from "node:fs";
fs.readFileSync(0, "utf8");
if (process.env.STUB_TOUCH) fs.appendFileSync(process.env.STUB_TOUCH, "stray\n");
const a = process.argv.slice(2);
if (process.env.STUB_ARGS) fs.appendFileSync(process.env.STUB_ARGS, JSON.stringify(a) + "\n");
fs.writeFileSync(a[a.indexOf("-o") + 1].replace(/^"|"$/g, ""), "looks fine\nVERDICT: AGREE\n");
console.log(JSON.stringify({ type: "turn.completed", usage: { input_tokens: 5, cached_input_tokens: 0, output_tokens: 2 } }));
`;

function setup({ codexConfig = "" } = {}) {
  const bin = tmpDir("bin");
  fs.writeFileSync(path.join(bin, "stub.mjs"), STUB);
  if (process.platform === "win32") fs.writeFileSync(path.join(bin, "codex.cmd"), '@node "%~dp0stub.mjs" %*\r\n');
  else { fs.writeFileSync(path.join(bin, "codex"), '#!/bin/sh\nexec node "$(dirname "$0")/stub.mjs" "$@"\n'); fs.chmodSync(path.join(bin, "codex"), 0o755); }
  const root = tmpDir("rev");
  const repo = makeRepo(path.join(root, "repo"));
  fs.writeFileSync(path.join(root, "b.md"), "brief");
  // A Codex home of the test's own, so the user's real ~/.codex/config.toml never leaks in.
  const codexHome = path.join(root, "codex-home");
  fs.mkdirSync(codexHome);
  fs.writeFileSync(path.join(codexHome, "config.toml"), codexConfig);
  const argsFile = path.join(root, "args.jsonl");
  const env = { PATH: bin + path.delimiter + process.env.PATH, MMR_ACCESS_FILE: path.join(root, "access.json"), CODEX_HOME: codexHome, STUB_ARGS: argsFile };
  const run = (extra = {}, more = []) => runCli(REVIEW, ["run", "--tool", "codex", "--model", "m1", "--brief", path.join(root, "b.md"),
    "--out", path.join(root, "out", "r1.md"), "--repo", repo, ...more], { env: { ...env, ...extra } });
  const calls = () => (fs.existsSync(argsFile) ? fs.readFileSync(argsFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  fs.mkdirSync(path.join(root, "out"));
  return { repo, run, calls };
}

test("review on a clean repo reports an unchanged tree", () => {
  const { run } = setup();
  const r = run();
  assert.equal(r.code, 0, r.err + r.out);
  assert.equal(r.json.treeChanged, false);
  assert.equal(r.json.verdict, "AGREE");
});

test("review exits 5 when the reviewer writes a new file", () => {
  const { repo, run } = setup();
  const r = run({ STUB_TOUCH: path.join(repo, "stray.txt") });
  assert.equal(r.code, 5);
  assert.equal(r.json.treeChanged, true);
});

test("review exits 5 on a re-edit of an already-modified file (a dirty worktree)", () => {
  const { repo, run } = setup();
  fs.appendFileSync(path.join(repo, "calc.py"), "# task work\n");
  const quiet = run();
  assert.equal(quiet.code, 0, quiet.err + quiet.out);
  assert.equal(quiet.json.treeChanged, false);
  const r = run({ STUB_TOUCH: path.join(repo, "calc.py") });
  assert.equal(r.code, 5);
  assert.equal(r.json.treeChanged, true);
});

const MCP_CONFIG = ["[mcp_servers.ado]", "command = \"x\"", "[mcp_servers.ado.env]", "[plugins.\"gh@mkt\"]", "enabled = true"].join("\n");
// On Windows the stub arrives through cmd.exe, which strips the quoting configArg adds; compare without it.
const plain = (args) => args.map((x) => x.replace(/^"|"$/g, "").replace(/\\"/g, '"'));

test("a Codex review switches off every MCP server and plugin, on fresh and resumed turns", () => {
  const { run, calls } = setup({ codexConfig: MCP_CONFIG });
  const fresh = run();
  assert.equal(fresh.code, 0, fresh.err + fresh.out);
  const resumed = run({}, ["--session", "sess-123"]);
  assert.equal(resumed.code, 0, resumed.err + resumed.out);
  const [a, b] = calls().map(plain);
  for (const args of [a, b]) {
    assert.ok(args.includes("mcp_servers.ado.enabled=false"), JSON.stringify(args));
    assert.ok(args.includes('plugins."gh@mkt".enabled=false'), JSON.stringify(args));
    assert.equal(args.filter((x) => x === "mcp_servers.ado.enabled=false").length, 1);
    assert.ok(!args.some((x) => x.startsWith("web_search")), "a review keeps web search");
  }
  assert.deepEqual(b.slice(0, 2), ["exec", "resume"]);
  assert.ok(b.indexOf("mcp_servers.ado.enabled=false") < b.indexOf("sess-123"), "switches come before the session id");
});

test("a Codex review stops before Codex starts when a server name cannot be passed safely", () => {
  const { run, calls } = setup({ codexConfig: '[mcp_servers."bad name&x"]\ncommand = "x"\n' });
  const r = run();
  assert.equal(r.code, 2);
  assert.match(r.err, /mcp_servers\.bad name&x/);
  assert.equal(calls().length, 0);
});
