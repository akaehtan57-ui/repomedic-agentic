// Site actions: browser-side GitHub fetch (api.github.com supports CORS).
const KEY_FILES = /(^|\/)(readme\.md|package\.json|requirements\.txt|pyproject\.toml|go\.mod|cargo\.toml|dockerfile|docker-compose\.ya?ml|\.env\.example|tsconfig\.json)$/i;
const SRC_EXT = /\.(js|ts|jsx|tsx|py|go|rs|java|rb|php|c|cpp|cs)$/i;
const SKIP = /(^|\/)(node_modules|vendor|dist|build|\.git|test|tests|__tests__|fixtures|examples?|docs?)\//i;

export function parseRepoUrl(url) {
  const m = String(url).trim().match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/)
    || String(url).trim().match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

export async function fetch_repo_context(input) {
  const url = typeof input === 'string' ? input : input?.url || input?.request || '';
  const parsed = parseRepoUrl(url);
  if (!parsed) return { ok: false, reason: 'Not a GitHub repo URL or owner/repo.' };
  const { owner, repo } = parsed;
  const gh = async (p) => {
    const r = await fetch(`https://api.github.com${p}`, { headers: { Accept: 'application/vnd.github+json' } });
    if (r.status === 403) throw new Error('GitHub API rate limit (60/hr unauthenticated). Wait or add a token in settings.');
    if (!r.ok) throw new Error(`GitHub API ${r.status} on ${p}`);
    return r.json();
  };
  const meta = await gh(`/repos/${owner}/${repo}`);
  const branch = meta.default_branch;
  const tree = await gh(`/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`);
  const blobs = (tree.tree || []).filter(t => t.type === 'blob');
  const key = blobs.filter(b => KEY_FILES.test(b.path));
  const src = blobs.filter(b => SRC_EXT.test(b.path) && !SKIP.test(b.path) && b.size < 30000)
    .sort((a, b) => b.size - a.size);
  const picked = [...key, ...src].filter((v, i, a) => a.findIndex(x => x.path === v.path) === i).slice(0, 12);
  const files = [];
  for (const f of picked) {
    try {
      const r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${f.path}`);
      if (r.ok) files.push({ path: f.path, text: (await r.text()).slice(0, 4000) });
    } catch { /* skip */ }
  }
  const context = [
    `Repo: ${meta.full_name} — ${meta.description || 'no description'}`,
    `Language: ${meta.language || 'mixed'} · Stars: ${meta.stargazers_count} · Files: ${blobs.length}`,
    `File tree (first 120):\n${blobs.slice(0, 120).map(b => b.path).join('\n')}`,
    ...files.map(f => `\n--- ${f.path} ---\n${f.text}`),
  ].join('\n').slice(0, 42000);
  return { ok: true, repo: meta.full_name, fileCount: blobs.length, sampled: files.map(f => f.path), context };
}

export const actions = { fetch_repo_context };
