# nori-statusline-fix

Reapplies the per-project skillset fallback to the `nori-skillsets` Claude Code
status line after `npm install`, and re-copies the corrected script to
`~/.claude/nori-statusline.sh`.

## TL;DR

```bash
npm install -g /path/to/nori-statusline-fix
nori-statusline-fix apply   # patch node_modules + global, then copy to ~/.claude
nori-statusline-fix check   # confirm where the fix is present
```

> Re-run `apply` after every `npm install` in a project — see
> [Wiring as a post-install](#wiring-as-a-post-install).

## What it changes

The status line gains a `Skillset:` segment for per-project installs:

```
# Without the fix
⎇ main | Cost: $0.00 | Tokens: 1.2k | Context: 800 | Lines: +12/-3

# With the fix
⎇ main | Skillset: public/senior-swe | Cost: $0.00 | Tokens: 1.2k | Context: 800 | Lines: +12/-3
```

## Problem

`nori-skillsets install -d <dir>` installs a skillset **per project**. It does
not write a global `activeSkillset` to `~/.nori-config.json`.

The published `nori-statusline.sh` only reads that global field, so the Claude
Code status line shows no `Skillset:` for per-project installs.

The fix reads the per-project manifest at
`~/.nori/manifests/claude-code/*.json` and resolves the active skillset from the
current working directory. That fix is not yet published upstream, so every
`npm install` (which reinstalls `nori-skillsets`) and every
`nori-skillsets install` (which copies the script to `~/.claude/`) reverts it.

## Requirements

- Node.js >= 18
- `bash`, `jq` (used by the status line script itself)

## Install

The package is not published to the npm registry — install it from a local path
or a git checkout:

```bash
npm install -g /path/to/nori-statusline-fix
# or, from inside this repository:
npm install -g .
```

Or run it directly without installing:

```bash
node /path/to/nori-statusline-fix/cli.js apply
```

## Usage

```bash
# Patch the current project's node_modules and the global install, then copy
nori-statusline-fix apply

# Patch one specific project only (does not touch the global install)
nori-statusline-fix apply --project /path/to/project

# Patch the global install only
nori-statusline-fix apply --global

# Patch a project and the global install together
nori-statusline-fix apply --project /path/to/project --global

# Report where the fix is present
nori-statusline-fix check [--project <dir>] [--global]
```

With no flags, `apply`/`check` target the current directory's
`node_modules/nori-skillsets` (if present) **and** the global install.
`--project` and `--global` can be combined.

### Example: `check`

```bash
$ nori-statusline-fix check
project /home/you/project: patched
global: not-patched
```

### Exit codes

- `apply` exits `0` on success and `1` if no install is found or a patch fails.
- `check` exits `0` whenever it could inspect the target(s) — even if a target
  is `not-patched` — and `1` only when no install is found.

## Wiring as a post-install

The fix must run again after every `npm install` in a project, because that
reinstall reverts `node_modules/nori-skillsets`. Options:

1. **Alias** (recommended):

   ```bash
   alias npmi='npm install && nori-statusline-fix apply'
   ```

2. **Project postinstall**: add to the project's `package.json`:

   ```json
   { "scripts": { "postinstall": "nori-statusline-fix apply" } }
   ```

3. **Dependency postinstall**: install this package as a dependency of the
   project. Its own `postinstall` runs `apply`, and `INIT_CWD` is used to detect
   the project directory.

## Safety

- **Idempotent**: running `apply` twice inserts the block only once. The first
  line of the fallback block is used as the "already patched" guard.
- **Fails loudly**: if the anchor line (a stable comment in the script) is not
  found — e.g. a future `nori-skillsets` version changed the script — `apply`
  reports an error instead of writing a corrupt script.
- **Backwards compatible**: the fallback only runs when no global
  `activeSkillset` is set, so global installs behave exactly as before.
- **Escape-safe**: the resolved skillset name is stripped of backslashes and
  control characters before use, so an untrusted manifest cannot inject
  ANSI/OSC terminal sequences through the status line's `echo -e`.

## Removing the fix

There is no `revert` command. To undo:

1. Reinstall `nori-skillsets` to restore its original script in `node_modules`
   (a plain `npm install` already does this).
2. Delete `~/.claude/nori-statusline.sh`, or run `nori-skillsets install` again
   to re-copy the unpatched script there.

## Tests

```bash
npm test
```

The tests use the real unfixed script as a fixture and cover: idempotent patch
insertion, missing-anchor error, the full `apply` flow (patch → copy →
execution resolves `public/senior-swe`), and `check` reporting.

## License

MIT
