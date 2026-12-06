// Writes the web loader (index.html) and the file index (starhermit-files.json)
// into the game's folder with `starhermit package --web .` — the folder is what
// the platform serves. The engine leaves development files out of the package
// (its default rules plus .starhermitignore). Run after every change, then
// commit both files. STARHERMIT can override the published Linux tools.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = readFileSync(join(root, 'starhermit.txt'), 'utf8').match(/^engine\.version=(\S+)/m)[1];
const releaseDir = join(homedir(), 'sh/runtime', version);
const exe = process.env.STARHERMIT || [
  join(releaseDir, `starhermit-tools-${version}-linux-x86_64/starhermit-tools`),
  join(releaseDir, `starhermit-${version}-linux-x86_64/starhermit`),
].find(existsSync);
if (!exe) { console.error('set STARHERMIT to the published StarHermit tools or runtime'); process.exit(1); }
execFileSync(exe, ['package', '--web', '.'], { cwd: root, stdio: 'inherit' });
