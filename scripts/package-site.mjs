import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const versionName = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const commitHash = /^[a-f0-9]{40}$/;
const capture = { stdio: ['ignore', 'pipe', 'pipe'] };
const repository = execFileSync('git', ['rev-parse', '--show-toplevel'], { ...capture, encoding: 'utf8' }).trim();

function git(args, options = {}) {
  return execFileSync('git', args, { cwd: repository, ...capture, ...options });
}

function versionMenu(versions, selected) {
  const links = versions.map(({ name }) => {
    const current = name === selected ? ' aria-current="page"' : '';
    return `<li><a href="../${name}/"${current}>${name}</a></li>`;
  }).join('');
  return `<nav class="version-picker shell" aria-label="ゲームのバージョン">
  <details>
    <summary>バージョン <strong>${selected}</strong></summary>
    <ul>${links}</ul>
  </details>
</nav>`;
}

const menuStyle = `<style>
.version-picker { display: flex; justify-content: flex-end; margin-top: .8rem; }
.version-picker details { position: relative; z-index: 1; font-size: .875rem; }
.version-picker summary {
  cursor: pointer; color: #ded1ff; background: #24203a;
  border: 1px solid #322d4d; border-radius: .55rem; padding: .5rem .75rem;
}
.version-picker summary strong { margin-left: .2rem; }
.version-picker ul {
  position: absolute; inset-inline-end: 0; min-width: 100%; max-height: 16rem; overflow-y: auto;
  margin: .35rem 0 0; padding: .25rem; list-style: none;
  border: 1px solid #675791; border-radius: .55rem; background: #24203a;
}
.version-picker a {
  display: block; padding: .4rem .55rem; color: #f7f3ff;
  text-decoration: none; border-radius: .35rem; white-space: nowrap;
}
.version-picker a:hover, .version-picker a[aria-current] { background: #423463; }
.version-picker a:focus-visible, .version-picker summary:focus-visible {
  outline: 2px solid #ded1ff; outline-offset: 2px;
}
</style>`;

function copyVersion(commit, destination, temporary) {
  const objects = git(['ls-tree', '-r', '-z', commit + ':dist'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  if (!objects.length || objects.some(object => !/^100(?:644|755) blob /.test(object))) {
    throw new Error('A release dist/ must contain regular static files.');
  }

  // Archive just the static tree. The repository, tag annotations and build scripts stay outside the package.
  const archive = join(temporary, 'release.tar');
  const out = openSync(archive, 'w');
  try {
    git(['archive', '--format=tar', commit + ':dist'], { stdio: ['ignore', out, 'pipe'] });
  } finally {
    closeSync(out);
  }
  mkdirSync(destination, { recursive: true });
  execFileSync('tar', ['-xf', archive, '-C', destination], capture);
}

export function assemble(outputPath, { githubPages = false } = {}) {
  const destination = resolve(outputPath);
  const { versions } = JSON.parse(readFileSync(join(repository, 'releases.json'), 'utf8'));
  if (!Array.isArray(versions) || !versions.length ||
      versions.some(version => !version || typeof version.name !== 'string' || version.name.length > 64 ||
        !versionName.test(version.name) || typeof version.commit !== 'string' || !commitHash.test(version.commit)) ||
      new Set(versions.map(version => version.name)).size !== versions.length) {
    throw new Error('releases.json needs unique version names and full commit hashes, newest first.');
  }

  if (existsSync(destination)) throw new Error('Choose a new output directory.');
  const temporary = mkdtempSync(join(dirname(destination), '.target-sum-build-'));
  const site = join(temporary, 'dist');
  try {
    for (const { name, commit } of versions) {
      const versionDir = join(site, 'versions', name);
      copyVersion(commit, versionDir, temporary);
      const index = join(versionDir, 'index.html');
      const html = readFileSync(index, 'utf8');
      if (!/<\/head>/i.test(html) || !/<\/header>/i.test(html)) {
        throw new Error('Release ' + name + ' needs a head and game header in index.html.');
      }
      writeFileSync(index, html
        .replace(/<\/head>/i, ending => menuStyle + '\n' + ending)
        .replace(/<\/header>/i, ending => ending + '\n' + versionMenu(versions, name)));
    }
    const latest = './versions/' + versions[0].name + '/';
    writeFileSync(join(site, 'index.html'), `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="0; url=${latest}">
  <title>TARGET SUM｜四則演算パズル</title>
</head>
<body>
  <a href="${latest}">TARGET SUM の最新版を開く</a>
</body>
</html>
`);
    if (githubPages) writeFileSync(join(site, '.nojekyll'), '');
    renameSync(site, destination);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [destination, ...rest] = process.argv.slice(2);
    if (!destination || rest.length) throw new Error('Usage: package-site.mjs <new-output-directory>');
    assemble(destination);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
