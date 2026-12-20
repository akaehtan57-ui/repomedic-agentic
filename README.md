# RepoMedic (Open Agentic Web edition)

Paste a GitHub repo; four specialist agents (security, performance, test gaps,
doc drift) audit it in parallel in your browser and merge a red/yellow/green
triage report.

Open Agentic Web (MVP Profile 0.3) pieces:
- `agent-manifest.json` — agent network manifest (front agent: repomedic_triage)
- `repomedic.network.json` — declarative agent network definition
- `runtime/runtime.js` — browser runtime (BYOK: your key stays in localStorage)
- `site-actions.js` — website tool: fetch_repo_context (browser-side GitHub API)
- `bridge/action-bridge.html` — cross-site action bridge

Run locally: `python3 -m http.server 8080` then open http://localhost:8080
Add your own OpenAI-compatible API key in Model settings. No key is bundled.
