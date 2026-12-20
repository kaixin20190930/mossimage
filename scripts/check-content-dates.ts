import { execFileSync } from 'node:child_process';
import { contentLastModified, contentSourceFiles } from '../lib/content-dates';

function git(args: string[]) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

let commitCount = 0;
try {
  commitCount = Number(git(['rev-list', '--count', 'HEAD']));
} catch {
  // A newly initialized repository has no HEAD yet.
}

if (commitCount < 2) {
  console.log('content-date check skipped: at least two Git commits are required for a source diff.');
  process.exit(0);
}

const changed = new Set(git(['diff', '--name-only', 'HEAD^', 'HEAD']).split('\n').filter(Boolean));
const commitDate = git(['show', '-s', '--format=%cs', 'HEAD']);
const stale: string[] = [];
// Privacy and Terms share a route file. Compare their own content blocks.
function policyBlock(rev: string, route: string) {
  const page = git(['show', rev + ':app/[...slug]/page.tsx']);
  return page.split('\n  ' + route + ': {')[1]?.split('\n  },')[0];
}

for (const [route, sources] of Object.entries(contentSourceFiles)) {
  if ((route === 'terms' || route === 'privacy') && changed.has('app/[...slug]/page.tsx')) {
    const current = policyBlock('HEAD', route);
    if (current && current === policyBlock('HEAD^', route)) continue;
  }
  if (sources.some(source => changed.has(source)) && contentLastModified[route] !== commitDate) {
    stale.push(`/${route}: expected ${commitDate}, found ${contentLastModified[route] || 'no explicit date'}`);
  }
}

if (stale.length) {
  console.error(`Content dates are stale:\n${stale.join('\n')}`);
  process.exit(1);
}

console.log(`content-date check passed for commit ${commitDate}.`);
