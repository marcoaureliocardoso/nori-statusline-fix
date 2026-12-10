#!/usr/bin/env node
import fs from 'node:fs';
import {
  patchInstall,
  projectNoriRoot,
  findGlobalInstall,
  copyToClaude,
  statuslinePath,
  GUARD,
} from './src/lib.js';

function parseArgs(argv) {
  const args = { command: null, project: null, global: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project') {
      args.project = argv[++i];
    } else if (a === '--global') {
      args.global = true;
    } else if (!args.command) {
      args.command = a;
    }
  }
  return args;
}

function collectTargets(args) {
  const targets = [];
  const addGlobal = () => {
    const g = findGlobalInstall();
    if (g) targets.push({ label: 'global', root: g });
  };
  if (args.project) {
    targets.push({ label: `project ${args.project}`, root: projectNoriRoot(args.project) });
  }
  if (args.global) {
    addGlobal();
  }
  if (!args.project && !args.global) {
    const cwd = process.env.INIT_CWD || process.cwd();
    const proj = projectNoriRoot(cwd);
    if (fs.existsSync(proj)) targets.push({ label: `project ${cwd}`, root: proj });
    addGlobal();
  }
  return targets;
}

function runApply(args) {
  const targets = collectTargets(args);
  if (targets.length === 0) {
    console.error('Error: no nori-skillsets install found. Use --project <dir> or --global.');
    process.exit(1);
  }
  let copySource = null;
  let hadError = false;
  for (const t of targets) {
    try {
      const r = patchInstall(t.root);
      copySource = copySource || r.file;
      console.log(`${r.applied ? 'patched' : 'already patched'} ${r.file}`);
    } catch (err) {
      hadError = true;
      console.error(`Error patching ${t.root}: ${err.message}`);
    }
  }
  if (!copySource) {
    console.error('Error: nothing could be patched; not copying.');
    process.exit(1);
  }
  const dest = copyToClaude(copySource);
  console.log(`copied to ${dest}`);
  if (hadError) process.exit(1);
}

function runCheck(args) {
  const targets = collectTargets(args);
  if (targets.length === 0) {
    console.error('Error: no nori-skillsets install found. Use --project <dir> or --global.');
    process.exit(1);
  }
  for (const t of targets) {
    let ok = false;
    try {
      ok = fs.readFileSync(statuslinePath(t.root), 'utf8').includes(GUARD);
    } catch {
      ok = false;
    }
    console.log(`${t.label}: ${ok ? 'patched' : 'not-patched'}`);
  }
}

function printHelp() {
  console.log(`Usage: nori-statusline-fix <command> [options]

Commands:
  apply   Patch the status line script and copy it to ~/.claude/nori-statusline.sh
  check   Report whether the fix is present

Options:
  --project <dir>   Target <dir>/node_modules/nori-skillsets
  --global          Also target the global nori-skillsets install

With no flags, the current directory project (INIT_CWD or cwd) and the global
install are both targeted.
`);
}

const args = parseArgs(process.argv.slice(2));

switch (args.command) {
  case 'apply':
    runApply(args);
    break;
  case 'check':
    runCheck(args);
    break;
  case undefined:
  case 'help':
  case '--help':
  case '-h':
    printHelp();
    break;
  default:
    console.error(`Unknown command: ${args.command}`);
    printHelp();
    process.exit(1);
}
