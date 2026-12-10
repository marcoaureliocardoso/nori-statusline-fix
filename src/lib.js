import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const ANCHOR = '# Resolve the running CLI version from the binary itself.';
export const FALLBACK_BLOCK = fs
  .readFileSync(path.join(HERE, 'fallback.sh'), 'utf8')
  .trimEnd();
export const GUARD = FALLBACK_BLOCK.split('\n')[0];

const STATUSLINE_REL = path.join(
  'build', 'src', 'cli', 'features', 'claude-code', 'statusline', 'config', 'nori-statusline.sh',
);

export function applyPatch(text) {
  if (text.includes(GUARD)) {
    return { applied: false, text };
  }
  const idx = text.indexOf(ANCHOR);
  if (idx === -1) {
    throw new Error(`anchor not found: "${ANCHOR}"`);
  }
  const patched = `${text.slice(0, idx)}${FALLBACK_BLOCK}\n\n${text.slice(idx)}`;
  return { applied: true, text: patched };
}

export function statuslinePath(noriRoot) {
  return path.join(noriRoot, STATUSLINE_REL);
}

export function patchInstall(noriRoot) {
  const file = statuslinePath(noriRoot);
  const text = fs.readFileSync(file, 'utf8');
  const { applied, text: patched } = applyPatch(text);
  if (applied) {
    fs.writeFileSync(file, patched);
  }
  return { applied, file };
}

export function projectNoriRoot(projectDir) {
  return path.join(projectDir, 'node_modules', 'nori-skillsets');
}

export function findGlobalInstall() {
  let root;
  try {
    root = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
  const nori = path.join(root, 'nori-skillsets');
  return fs.existsSync(path.join(nori, 'package.json')) ? nori : null;
}

export function copyToClaude(src) {
  const home = process.env.HOME || os.homedir();
  const dest = path.join(home, '.claude', 'nori-statusline.sh');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  fs.chmodSync(dest, 0o755);
  return dest;
}
