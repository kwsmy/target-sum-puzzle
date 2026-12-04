import { assemble } from './package-site.mjs';

try {
  const [destination, ...rest] = process.argv.slice(2);
  if (!destination || rest.length) throw new Error('Usage: build-pages.mjs <new-output-directory>');
  assemble(destination, { githubPages: true });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
