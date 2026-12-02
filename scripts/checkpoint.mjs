import { execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, realpathSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

const prefix = 'checkpoint/';
const checkpointName = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const capture = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] };
const repository = execFileSync('git', ['rev-parse', '--show-toplevel'], capture).trim();

function git(args, options = {}) {
  return execFileSync('git', args, { cwd: repository, ...capture, ...options });
}

function tags() {
  return git(['tag', '--list', prefix + '*', '--sort=-taggerdate']).trim().split('\n').filter(Boolean);
}

function validateContext(context) {
  if (!context || !Array.isArray(context.messages) || !context.messages.every(message => typeof message === 'string') ||
      typeof context.summary !== 'string' || !context.summary.trim() ||
      (context.omitted !== undefined && typeof context.omitted !== 'string')) {
    throw new Error('Context needs messages (strings), a nonempty summary, and optional omitted text.');
  }
}

function requestedPaths(args) {
  const includes = new Set();
  const excludes = new Set();
  for (let i = 0; i < args.length; i += 2) {
    const option = args[i];
    if (!args[i + 1] || (option !== '--include' && option !== '--exclude')) {
      throw new Error('Use --include <path> or --exclude <path> for each file.');
    }
    const path = resolve(repository, args[i + 1]);
    const inRepository = relative(repository, path);
    if (!inRepository || inRepository === '..' || inRepository.startsWith('../') || isAbsolute(inRepository)) {
      throw new Error('Paths must be inside the repository.');
    }
    if (option === '--exclude') {
      excludes.add(inRepository);
      continue;
    }
    if (!lstatSync(path).isFile() || realpathSync(path) !== path) {
      throw new Error('Include only regular files without symbolic links.');
    }
    includes.add(inRepository);
  }
  if ([...includes].some(path => excludes.has(path))) throw new Error('A file cannot be both included and excluded.');
  return { includes, excludes };
}

function save(name, tag, args) {
  if (tags().includes(tag)) throw new Error('That checkpoint already exists.');
  const context = JSON.parse(readFileSync(0, 'utf8'));
  validateContext(context);
  const { includes, excludes } = requestedPaths(args);
  const base = git(['rev-parse', 'HEAD']).trim();
  const temporary = mkdtempSync(join(tmpdir(), 'target-sum-index-'));
  const options = { env: { ...process.env, GIT_INDEX_FILE: join(temporary, 'index'), GIT_LITERAL_PATHSPECS: '1' } };
  try {
    git(['read-tree', base], options);
    const changed = git(['diff', '--name-only', '--no-renames', '-z', '--'], options)
      .split('\0').filter(path => path && !excludes.has(path));
    if (changed.length) git(['add', '-u', '--', ...changed], options);
    for (const path of includes) {
      if (git(['ls-files', '--others', '--exclude-standard', '-z', '--', path], options) !== path + '\0') {
        throw new Error('Include paths must be new, non-ignored files: ' + path);
      }
    }
    if (includes.size) git(['add', '--', ...includes], options);
    const tree = git(['write-tree'], options).trim();
    const baseTree = git(['rev-parse', base + '^{tree}']).trim();
    const commit = tree === baseTree ? base : git(['commit-tree', tree, '-p', base, '-m', 'Checkpoint ' + name]).trim();
    const annotation = {
      schema: 1,
      savedAt: new Date().toISOString(),
      messages: context.messages,
      summary: context.summary,
      ...(context.omitted ? { omitted: context.omitted } : {}),
    };
    const annotationPath = join(temporary, 'annotation.json');
    writeFileSync(annotationPath, JSON.stringify(annotation, null, 2) + '\n', { mode: 0o600 });
    git(['tag', '--annotate', '--cleanup=verbatim', '--file', annotationPath, tag, commit]);
    console.log(JSON.stringify({ tag, commit }));
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function restore(name, tag) {
  const ref = 'refs/tags/' + tag;
  if (git(['for-each-ref', '--format=%(objecttype)', ref]).trim() !== 'tag') {
    throw new Error('Annotated checkpoint not found.');
  }
  const context = JSON.parse(git(['for-each-ref', '--format=%(contents)', ref], { maxBuffer: 16 * 1024 * 1024 }));
  if (context.schema !== 1) throw new Error('Unsupported checkpoint format.');
  validateContext(context);
  const commit = git(['rev-parse', '--verify', ref + '^{commit}']).trim();
  const checkout = mkdtempSync(join(dirname(repository), 'target-sum-' + name + '-'));
  try {
    execFileSync('git', ['worktree', 'add', '--detach', checkout, commit], { cwd: repository, stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (error) {
    try { rmdirSync(checkout); } catch { /* A nonempty worktree needs inspection. */ }
    throw error;
  }
  console.log(JSON.stringify({ tag, commit, checkout, context }, null, 2));
}

try {
  const [command, name, ...args] = process.argv.slice(2);
  if (command === 'list' && !name) {
    for (const tag of tags()) console.log(tag.slice(prefix.length));
  } else if ((command === 'save' || (command === 'restore' && !args.length)) &&
             name && name.length <= 64 && checkpointName.test(name)) {
    const tag = prefix + name;
    if (command === 'save') save(name, tag, args);
    else restore(name, tag);
  } else {
    throw new Error('Usage: checkpoint.mjs list | save <name> [--include <path> | --exclude <path>] ... | restore <name>');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
