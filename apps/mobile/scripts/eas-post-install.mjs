import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'linux' || process.arch !== 'x64') {
  process.exit(0);
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..', '..');

const nodeModulesDirs = [
  path.join(repoRoot, 'node_modules', 'react-native-css-interop', 'node_modules'),
  path.join(repoRoot, 'node_modules'),
];

for (const nmDir of nodeModulesDirs) {
  const pkgPath = path.join(nmDir, 'lightningcss', 'package.json');
  if (!fs.existsSync(pkgPath)) continue;

  const targetDir = path.join(nmDir, 'lightningcss-linux-x64-gnu');
  const targetBin = path.join(targetDir, 'lightningcss.linux-x64-gnu.node');
  if (fs.existsSync(targetBin)) {
    console.log(`[eas-post-install] Already present: ${targetBin}`);
    continue;
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = pkg.version;
  const spec = `lightningcss-linux-x64-gnu@${version}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lcss-'));

  try {
    console.log(`[eas-post-install] Fetching ${spec} -> ${targetDir}`);
    const tgzName = execFileSync(
      'npm',
      ['pack', spec, '--pack-destination', tmpDir, '--silent'],
      { encoding: 'utf8' },
    )
      .trim()
      .split(/\r?\n/)
      .pop();

    if (!tgzName) {
      throw new Error(`npm pack returned no tarball name for ${spec}`);
    }

    const tgzPath = path.join(tmpDir, tgzName);
    fs.mkdirSync(targetDir, { recursive: true });
    execFileSync('tar', ['-xzf', tgzPath, '--strip-components=1', '-C', targetDir], {
      stdio: 'inherit',
    });

    if (!fs.existsSync(targetBin)) {
      throw new Error(`Expected binary missing after extract: ${targetBin}`);
    }
    console.log(`[eas-post-install] Installed ${spec} successfully.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
