// Minimal browser runtime for the Open Agentic Web MVP profile:
// loads agent-manifest.json + network definition, runs the front agent,
// delegates to specialist agents in parallel, BYOK (key stays in localStorage).
import { fetch_repo_context } from '../site-actions.js';

export async function loadNetwork(manifestUrl = './agent-manifest.json') {
  const manifest = await (await fetch(manifestUrl)).json();
  const net = manifest.networks[0];
  const network = await (await fetch(net.hocon)).json();
  return { manifest, network, frontMan: net.front_man };
}

export function getSettings() {
  return {
    baseUrl: localStorage.getItem('repomedic.baseUrl') || 'https://api.otari.ai/api/v1',
    apiKey: localStorage.getItem('repomedic.apiKey') || '',
    model: localStorage.getItem('repomedic.model') || 'alibaba/qwen3.8-flash',
  };
}
export function saveSettings(s) {
  localStorage.setItem('repomedic.baseUrl', s.baseUrl);
  localStorage.setItem('repomedic.apiKey', s.apiKey);
  localStorage.setItem('repomedic.model', s.model);
}

async function chat(settings, system, user, onToken) {
  const r = await fetch(`${settings.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
    body: JSON.stringify({ model: settings.model, stream: !!onToken,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  });
  if (!r.ok) throw new Error(`LLM ${r.status}: ${(await r.text()).slice(0, 200)}`);
  if (!onToken) return (await r.json()).choices[0].message.content;
  const reader = r.body.getReader(); const dec = new TextDecoder(); let out = '', buf = '';
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      try { const t = JSON.parse(line.slice(5)).choices?.[0]?.delta?.content || ''; out += t; onToken(t); } catch {}
    }
  }
  return out;
}

// Run the agent network: front agent fetches context, specialists run in parallel.
export async function runTriage(network, repoUrl, settings, hooks = {}) {
  const agents = Object.fromEntries(network.tools.filter(t => t.instructions).map(t => [t.name, t]));
  const front = agents[network.tools[0].name];
  hooks.onStatus?.('Fetching repo context…');
  const ctx = await fetch_repo_context(repoUrl);
  if (!ctx.ok) throw new Error(ctx.reason);
  hooks.onContext?.(ctx);
  const specialists = front.tools.filter(n => agents[n]);
  const results = await Promise.all(specialists.map(async (name) => {
    hooks.onAgentStart?.(name);
    const text = await chat(settings, agents[name].instructions, ctx.context,
      t => hooks.onAgentToken?.(name, t));
    hooks.onAgentDone?.(name, text);
    return { name, text };
  }));
  const order = { RED: 0, YELLOW: 1, GREEN: 2 };
  const findings = results.flatMap(r => r.text.split('\n').filter(l => /^\[(RED|YELLOW|GREEN)\]/.test(l.trim()))
    .map(l => ({ agent: r.name, line: l.trim(), level: l.match(/\[(RED|YELLOW|GREEN)\]/)[1] })))
    .sort((a, b) => order[a.level] - order[b.level]);
  return { repo: ctx.repo, findings, results };
}
