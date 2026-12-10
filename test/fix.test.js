import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { applyPatch, GUARD, ANCHOR } from '../src/lib.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures', 'unfixed-statusline.sh');
const CLI = path.join(__dirname, '..', 'cli.js');

const STATUSLINE_REL = path.join(
  'build', 'src', 'cli', 'features', 'claude-code', 'statusline', 'config', 'nori-statusline.sh',
);

function readFixture() {
  return fs.readFileSync(FIXTURE, 'utf8');
}

function makeFakeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nori-fix-proj-'));
  const statusline = path.join(dir, 'node_modules', 'nori-skillsets', STATUSLINE_REL);
  fs.mkdirSync(path.dirname(statusline), { recursive: true });
  fs.writeFileSync(statusline, readFixture());
  return { dir, statusline };
}

function makeFakeHome(projectDir) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nori-fix-home-'));
  const manifestDir = path.join(home, '.nori', 'manifests', 'claude-code');
  fs.mkdirSync(manifestDir, { recursive: true });
  fs.writeFileSync(
    path.join(manifestDir, 'x.json'),
    JSON.stringify({ skillsetName: 'public/senior-swe', installDir: projectDir }),
  );
  return home;
}

function runCli(args, home) {
  return spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, HOME: home },
    encoding: 'utf8',
  });
}

function runStatusline(scriptPath, cwd, home) {
  const input = JSON.stringify({
    cwd,
    cost: { total_cost_usd: 0, total_lines_added: 0, total_lines_removed: 0 },
    context_window: {
      total_input_tokens: 100,
      total_output_tokens: 50,
      current_usage: {
        input_tokens: 10,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
        output_tokens: 5,
      },
    },
    session_id: 'test',
  });
  return spawnSync('bash', [scriptPath], {
    input,
    env: { ...process.env, HOME: home },
    encoding: 'utf8',
  });
}

test('applyPatch inserts the fallback block and is idempotent', () => {
  const unfixed = readFixture();
  assert.equal(unfixed.includes(GUARD), false, 'fixture must be unfixed');
  assert.ok(unfixed.includes(ANCHOR), 'fixture must contain the anchor');

  const first = applyPatch(unfixed);
  assert.equal(first.applied, true);
  assert.ok(first.text.includes(GUARD));
  assert.ok(first.text.includes(ANCHOR));
  // block lands before the anchor
  assert.ok(first.text.indexOf(GUARD) < first.text.indexOf(ANCHOR));

  const second = applyPatch(first.text);
  assert.equal(second.applied, false);
  assert.equal(second.text, first.text);
});

test('applyPatch throws when the anchor is missing', () => {
  assert.throws(() => applyPatch('#!/bin/bash\necho hi\n'), /anchor/i);
});

test('apply --project patches node_modules, copies to ~/.claude, and the script resolves the skillset', () => {
  const project = makeFakeProject();
  const home = makeFakeHome(project.dir);

  const applied = runCli(['apply', '--project', project.dir], home);
  assert.equal(applied.status, 0, applied.stderr || applied.stdout);

  // node_modules script patched
  assert.ok(fs.readFileSync(project.statusline, 'utf8').includes(GUARD));

  // copied script exists, contains the fix, is executable
  const copied = path.join(home, '.claude', 'nori-statusline.sh');
  assert.ok(fs.existsSync(copied));
  assert.ok(fs.readFileSync(copied, 'utf8').includes(GUARD));
  assert.notEqual(fs.statSync(copied).mode & 0o111, 0, 'copied script must be executable');

  // the patched script actually resolves the per-project skillset
  const out = runStatusline(copied, project.dir, home);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Skillset: public\/senior-swe/);
});

test('check reports not-patched before apply and patched after', () => {
  const project = makeFakeProject();
  const home = makeFakeHome(project.dir);

  const before = runCli(['check', '--project', project.dir], home);
  assert.equal(before.status, 0, before.stderr);
  assert.ok(before.stdout.includes('not-patched'));

  runCli(['apply', '--project', project.dir], home);

  const after = runCli(['check', '--project', project.dir], home);
  assert.equal(after.status, 0, after.stderr);
  assert.ok(!after.stdout.includes('not-patched'));
  assert.ok(after.stdout.includes('patched'));
});

test('apply strips terminal escape sequences from a hostile manifest skillsetName', () => {
  const project = makeFakeProject();
  const home = makeFakeHome(project.dir);

  // Hostile skillsetName: a raw ESC + OSC title command + BEL, and a literal
  // `\e` color escape that `echo -e` would turn into an ESC byte.
  const malicious = 'public/evil\u001b]2;HACKED\u0007\\e[31mRED';
  const manifest = path.join(home, '.nori', 'manifests', 'claude-code', 'x.json');
  fs.writeFileSync(manifest, JSON.stringify({ skillsetName: malicious, installDir: project.dir }));

  const applied = runCli(['apply', '--project', project.dir], home);
  assert.equal(applied.status, 0, applied.stderr || applied.stdout);

  const copied = path.join(home, '.claude', 'nori-statusline.sh');
  const out = runStatusline(copied, project.dir, home);
  assert.equal(out.status, 0, out.stderr);

  // No OSC title injection (ESC + "]2;") may reach the terminal output.
  assert.equal(out.stdout.includes('\u001b]2;'), false, 'raw OSC sequence must be stripped');
  // No color escape re-injected through a literal `\e[31m`.
  assert.equal(out.stdout.includes('\u001b[31m'), false, '\\e escape must not reach echo -e');
  // The innocuous prefix still renders as plain text.
  assert.match(out.stdout, /Skillset: public\/evil/);
});
