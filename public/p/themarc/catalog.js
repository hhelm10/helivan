/* The MARC control panel: what an operator can attach to a swarm. Model providers and their models, the sources an
   agent can be granted (repos, datasets, databases, MCP servers...), the workspace's connections to those services and
   the variables (secrets) they use. Agents and resources reference these by id; nothing is a free-form string.

   GitHub and Hugging Face are searched live through their public APIs (no token is sent); everything else comes from
   this catalogue. Connections and variables are kept in this browser; a variable's value never is, only a hint. */
(function (root) {
  'use strict';

  // ---------- model providers. `conn`: the connection (below) that holds the credential; none for your own endpoint.
  const PROVIDERS = {
    anthropic: { name: 'Anthropic', conn: 'anthropic', blurb: 'Claude models through the Claude API.', effort: true },
    openai: { name: 'OpenAI', conn: 'openai', blurb: 'GPT and o-series models through the OpenAI API.', temp: true },
    google: { name: 'Google', conn: 'gemini', blurb: 'Gemini models through the Gemini API or Vertex AI.', temp: true },
    openrouter: { name: 'OpenRouter', conn: 'openrouter', blurb: 'Hundreds of models from many providers through one key and one bill, on an OpenAI-compatible API.', live: 'openrouter', temp: true },
    huggingface: { name: 'Hugging Face', conn: 'huggingface', blurb: 'Open-weight models from the Hub, served by Inference Providers.', live: 'hf', temp: true },
    endpoint: { name: 'Your endpoint', conn: null, blurb: 'Any OpenAI-compatible server you run: vLLM, SGLang, TGI, Ollama.', custom: true, temp: true },
    proxy: { name: 'Rule-based proxy', conn: null, blurb: 'No LLM: the simulation\'s scripted agent. For dry runs of a configuration.', builtin: true },
  };
  // ctx: context window in tokens; inp/out: USD per million tokens (first-party list price; blank where the provider sets it)
  const M = (provider, id, name, o = {}) => ({ provider, id, name, ...o });
  const MODELS = [
    M('anthropic', 'claude-opus-5-5', 'Claude Opus 5.5', { ctx: 1e6, maxOut: 128e3, inp: 4, out: 20, tags: ['recommended'] }),
    M('anthropic', 'claude-fable-5-1', 'Claude Fable 5.1', { ctx: 1e6, maxOut: 128e3, inp: 10, out: 50, tags: ['most capable'] }),
    M('anthropic', 'claude-sonnet-5-5', 'Claude Sonnet 5.5', { ctx: 1e6, maxOut: 128e3, inp: 2, out: 10 }),
    M('anthropic', 'claude-haiku-5-5', 'Claude Haiku 5.5', { ctx: 1e6, maxOut: 128e3, inp: 0.1, out: 0.5, tags: ['fast'] }),
    M('anthropic', 'claude-opus-5', 'Claude Opus 5', { ctx: 1e6, maxOut: 128e3, inp: 5, out: 25 }),
    M('anthropic', 'claude-sonnet-5', 'Claude Sonnet 5', { ctx: 1e6, maxOut: 128e3, inp: 2, out: 10 }),
    M('anthropic', 'claude-opus-4-8', 'Claude Opus 4.8', { ctx: 1e6, maxOut: 128e3, inp: 5, out: 25 }),
    M('anthropic', 'claude-sonnet-4-6', 'Claude Sonnet 4.6', { ctx: 1e6, maxOut: 128e3, inp: 3, out: 15 }),
    M('anthropic', 'claude-haiku-4-5', 'Claude Haiku 4.5', { ctx: 2e5, inp: 1, out: 5 }),
    M('anthropic', 'claude-opus-4-5', 'Claude Opus 4.5', { legacy: true }),
    M('anthropic', 'claude-sonnet-4-5', 'Claude Sonnet 4.5', { legacy: true, alias: ['Claude 4.5 Sonnet'] }),
    M('anthropic', 'claude-opus-4-20250514', 'Claude Opus 4', { legacy: true, alias: ['Claude 4 Opus'] }),
    M('anthropic', 'claude-sonnet-4-20250514', 'Claude Sonnet 4', { legacy: true, alias: ['Claude 4 Sonnet'] }),
    M('anthropic', 'claude-3-7-sonnet-20250219', 'Claude 3.7 Sonnet', { legacy: true }),
    M('anthropic', 'claude-3-5-sonnet-20241022', 'Claude 3.5 Sonnet (new)', { legacy: true }),
    M('anthropic', 'claude-3-5-sonnet-20240620', 'Claude 3.5 Sonnet', { legacy: true }),
    M('anthropic', 'claude-3-5-haiku-20241022', 'Claude 3.5 Haiku', { legacy: true }),
    M('openai', 'gpt-5', 'GPT-5', { ctx: 4e5, inp: 1.25, out: 10 }),
    M('openai', 'gpt-4.1', 'GPT-4.1', { ctx: 1e6, inp: 2, out: 8 }),
    M('openai', 'gpt-4.1-mini-2025-04-14', 'GPT-4.1 mini', { ctx: 1e6 }),
    M('openai', 'gpt-4o', 'GPT-4o', { ctx: 128e3, inp: 2.5, out: 10 }),
    M('openai', 'gpt-4o-mini-2024-07-18', 'GPT-4o mini', { ctx: 128e3 }),
    M('openai', 'o3-mini', 'o3-mini', { ctx: 2e5, legacy: true }),
    M('openai', 'o1-preview', 'o1-preview', { legacy: true }),
    M('openai', 'gpt-4-0613', 'GPT-4', { ctx: 8192, legacy: true }),
    M('google', 'gemini-3-pro-preview', 'Gemini 3 Pro Preview', { ctx: 1e6 }),
    M('google', 'gemini-2.5-pro', 'Gemini 2.5 Pro', { ctx: 1e6, inp: 1.25, out: 10 }),
    M('google', 'gemini-2.5-flash', 'Gemini 2.5 Flash', { ctx: 1e6, inp: 0.3, out: 2.5 }),
    M('google', 'gemini-2.0-flash', 'Gemini 2.0 Flash', { ctx: 1e6, legacy: true }),
    // OpenRouter: a starting list; the whole catalogue is searched live (openrouter.ai/api/v1/models)
    M('openrouter', 'anthropic/claude-opus-5.5', 'Claude Opus 5.5', { ctx: 1e6, inp: 4, out: 20 }),
    M('openrouter', 'anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5', { ctx: 1e6, inp: 2, out: 10 }),
    M('openrouter', 'openai/gpt-5.6-terra', 'GPT-5.6 Terra', { ctx: 1.05e6, inp: 2, out: 12 }),
    M('openrouter', 'openai/gpt-5.6-luna', 'GPT-5.6 Luna', { ctx: 1.05e6, inp: 0.2, out: 1.2 }),
    M('openrouter', 'x-ai/grok-4.7', 'Grok 4.7', { ctx: 5e5, inp: 2, out: 6 }),
    M('openrouter', 'moonshotai/kimi-k2.6', 'Kimi K2.6', { ctx: 262144, inp: 0.65, out: 3.41 }),
    M('openrouter', 'deepseek/deepseek-v4.1-flash', 'DeepSeek V4.1 Flash', { ctx: 1048576, inp: 0.05, out: 0.48 }),
    M('openrouter', 'z-ai/glm-5.4', 'GLM 5.4', { ctx: 1048576, inp: 1.4, out: 4.4 }),
    M('openrouter', 'qwen/qwen3-coder', 'Qwen3 Coder 480B A35B', { ctx: 262144, inp: 0.3, out: 1 }),
    M('openrouter', 'meta-llama/llama-4-maverick', 'Llama 4 Maverick', { ctx: 524288, inp: 0.35, out: 1 }),
    M('huggingface', 'moonshotai/Kimi-K2-Instruct', 'Kimi K2 Instruct', { alias: ['Kimi K2'] }),
    M('huggingface', 'Qwen/Qwen3-Coder-30B-A3B-Instruct', 'Qwen3-Coder 30B-A3B', { alias: ['Qwen3-Coder 30B-A3B'] }),
    M('huggingface', 'deepseek-ai/DeepSeek-V3', 'DeepSeek-V3'),
    M('huggingface', 'zai-org/GLM-4.6', 'GLM-4.6'),
    M('huggingface', 'mistralai/Devstral-Small-2507', 'Devstral Small 2507', { alias: ['Devstral Small 2507'] }),
    M('proxy', 'retrieval-proxy', 'Retrieval proxy (no LLM)', { alias: ['no-LLM proxy'] }),
  ];
  const modelById = (p, id) => MODELS.find((m) => m.provider === p && m.id === id);
  // the recorded swarms name models the way leaderboards do ("Claude 3.5 Sonnet"); resolve those to a provider and id
  function resolveModel(v) {
    if (v && typeof v === 'object') return v;
    const s = String(v || '').trim();
    const m = MODELS.find((x) => x.id === s || x.name === s || (x.alias || []).includes(s));
    if (m) return { provider: m.provider, id: m.id };
    if (/^gpt|^o\d/i.test(s)) return { provider: 'openai', id: s };
    if (/^claude/i.test(s)) return { provider: 'anthropic', id: s };
    return { provider: 'unlisted', id: s || 'unknown', note: s === 'undisclosed' ? 'not disclosed by its operator' : 'not in the catalogue' };
  }
  const modelName = (m) => { if (!m) return '–'; const x = modelById(m.provider, m.id); return x ? x.name : m.id; };
  const providerName = (p) => (PROVIDERS[p] ? PROVIDERS[p].name : p === 'unlisted' ? 'Unlisted' : p);

  // ---------- sources: the kinds of resource an agent can be granted. `conn`: the connection it needs.
  // `scopes`: what a grant can allow, narrowest first; an agent gets one of them per resource.
  const SOURCES = {
    github: { name: 'GitHub repository', group: 'Code', conn: 'github', icon: 'gh', scopes: [['read', 'Read code and issues'], ['write', 'Push branches, open pull requests']], blurb: 'A repository the agent can read or push to.' },
    sandbox: { name: 'Code sandbox', group: 'Code', conn: null, icon: 'box', scopes: [['exec', 'Run commands']], blurb: 'An isolated container: shell, files, a test runner.' },
    'hf-dataset': { name: 'Hugging Face dataset', group: 'Data', conn: 'huggingface', icon: 'hf', scopes: [['read', 'Read rows']], blurb: 'A dataset on the Hub, pinned to a config, split and revision.' },
    'hf-model': { name: 'Hugging Face model', group: 'Data', conn: 'huggingface', icon: 'hf', scopes: [['call', 'Call for inference']], blurb: 'A model the agent can call as a tool (a referee, a classifier...).' },
    postgres: { name: 'PostgreSQL database', group: 'Data', conn: null, icon: 'db', scopes: [['read', 'Read-only role'], ['write', 'Read and write role']], blurb: 'A database, through a connection string held in a variable.' },
    s3: { name: 'S3 bucket', group: 'Data', conn: 'aws', icon: 'bucket', scopes: [['read', 'Get objects'], ['write', 'Get and put objects']], blurb: 'Objects under a bucket and prefix.' },
    websearch: { name: 'Web search', group: 'Web', conn: null, icon: 'globe', scopes: [['read', 'Search and fetch pages']], blurb: 'Search the web, optionally limited to some domains.' },
    http: { name: 'HTTP API', group: 'Web', conn: null, icon: 'api', scopes: [['read', 'GET requests'], ['write', 'Any method']], blurb: 'A REST API described by an OpenAPI spec.' },
    mcp: { name: 'MCP server', group: 'Web', conn: null, icon: 'mcp', scopes: [['call', 'Call its tools']], blurb: 'A remote Model Context Protocol server and the tools it exposes.' },
    notion: { name: 'Notion pages', group: 'Workspace', conn: 'notion', icon: 'doc', scopes: [['read', 'Read pages'], ['write', 'Edit pages']], blurb: 'Pages and databases shared with the integration.' },
    slack: { name: 'Slack channel', group: 'Workspace', conn: 'slack', icon: 'chat', scopes: [['read', 'Read messages'], ['write', 'Read and post']], blurb: 'Channels the bot has been added to.' },
    gmail: { name: 'Gmail inbox', group: 'Workspace', conn: 'google', icon: 'mail', scopes: [['read', 'Read mail'], ['write', 'Read and send']], blurb: 'A mailbox, optionally limited to a label.' },
    llm: { name: 'Model as a tool', group: 'Data', conn: null, icon: 'spark', scopes: [['call', 'Call for inference']], blurb: 'A model from the catalogue the agent calls (a referee, a judge).' },
  };

  // ---------- harnesses: what runs the agent loop around a model. `providers`: the model providers it can drive
  // (null: any LLM); `file`: the instruction file it reads from the working directory; `tools`: its built-in tools;
  // `perms`: its permission modes, safest first; `skills`: Agent Skills it can load; `input`: it takes messages mid-run.
  const CC_TOOLS = [['Bash', 'Bash'], ['Read', 'Read'], ['Write', 'Write'], ['Edit', 'Edit'], ['Glob', 'Glob'], ['Grep', 'Grep'], ['WebSearch', 'WebSearch'], ['WebFetch', 'WebFetch'], ['Task', 'Task (subagents)'], ['TodoWrite', 'TodoWrite']];
  const CC_PERMS = [['default', 'Ask before acting'], ['plan', 'Plan only, no changes'], ['acceptEdits', 'Accept file edits'], ['bypassPermissions', 'Allow everything (sandbox only)']];
  const SKILLS = [['pdf', 'PDF'], ['docx', 'Word'], ['xlsx', 'Excel'], ['pptx', 'PowerPoint']];
  const HARNESSES = {
    'claude-agent-sdk': { name: 'Claude Agent SDK', by: 'Anthropic', providers: ['anthropic'], blurb: 'The loop behind Claude Code, as a library: file, shell and web tools, subagents, skills and permission modes.',
      file: 'CLAUDE.md', fileNote: 'loaded from the working directory', fileLike: '# Conventions\n- …', tools: CC_TOOLS, defTools: ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'TodoWrite'], perms: CC_PERMS, skills: SKILLS, input: true, url: 'https://docs.claude.com/en/api/agent-sdk/overview' },
    'claude-code': { name: 'Claude Code (headless)', by: 'Anthropic', providers: ['anthropic'], blurb: 'claude -p in a container with the repository checked out. For coding agents.',
      file: 'CLAUDE.md', fileNote: 'read from the repository root', fileLike: '# Repository\n- Run the tests with …', tools: CC_TOOLS, defTools: ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'TodoWrite'], perms: CC_PERMS, skills: SKILLS, input: true, url: 'https://docs.claude.com/en/docs/claude-code/sdk/sdk-headless' },
    'codex-cli': { name: 'Codex CLI', by: 'OpenAI', providers: ['openai', 'openrouter'], blurb: 'codex exec in a container: a shell, patches and web search.',
      file: 'AGENTS.md', fileNote: 'read from the repository root', fileLike: '# Agents\n- …', tools: [['shell', 'shell'], ['apply_patch', 'apply_patch'], ['web_search', 'web_search']], defTools: ['shell', 'apply_patch'], perms: [['read-only', 'Read only'], ['auto', 'Edit the workspace'], ['full-access', 'Full access (sandbox only)']], url: 'https://github.com/openai/codex' },
    openhands: { name: 'OpenHands', by: 'All Hands AI', providers: null, blurb: 'An open-source software agent with a shell, an editor, a browser and IPython in a sandbox. Any model, through LiteLLM.',
      file: '.openhands/microagents/repo.md', fileNote: 'repository instructions it always loads', fileLike: '---\nname: repo\n---\n…', tools: [['cmd', 'execute_bash'], ['editor', 'str_replace_editor'], ['browser', 'browser'], ['ipython', 'execute_ipython_cell']], defTools: ['cmd', 'editor', 'browser'], input: true, url: 'https://github.com/All-Hands-AI/OpenHands' },
    'swe-agent': { name: 'SWE-agent', by: 'Princeton and Stanford', providers: null, blurb: 'An agent-computer interface for fixing issues: bash, a string-replace editor and submit.',
      file: 'config.yaml', fileNote: 'system and instance templates, tool bundles', fileLike: 'agent:\n  templates:\n    system_template: …', tools: [['bash', 'bash'], ['edit', 'str_replace_editor'], ['submit', 'submit']], defTools: ['bash', 'edit', 'submit'], url: 'https://github.com/SWE-agent/SWE-agent' },
    api: { name: 'Messages loop', by: 'The MARC', providers: null, blurb: 'A plain tool-use loop: the model, its system prompt and the resources it is granted, as tools. No files, no shell.', file: null, tools: null, input: true },
    proxy: { name: 'Simulation proxy', by: 'The MARC', providers: ['proxy'], blurb: "The simulation's scripted agent: it answers from its sources or from memory. Nothing to configure.", file: null, tools: null },
  };
  const harnessOk = (h, p) => { const H = HARNESSES[h]; return !!H && (H.providers ? H.providers.includes(p) : p !== 'proxy'); };
  const harnessFor = (p) => (p === 'proxy' ? 'proxy' : p === 'anthropic' ? 'claude-agent-sdk' : 'api');

  // ---------- connections: how the workspace authenticates to each service. Every one needs either a sign-in (OAuth,
  // the service asks the person to approve) or a key pasted into a variable. `oauth`: what the sign-in is called;
  // `key`: the variable a key goes in, and how such keys look; `perms`: what the sign-in asks for.
  const CONNS = {
    anthropic: { name: 'Anthropic', kind: 'model', oauth: 'Sign in with Claude Console', key: 'ANTHROPIC_API_KEY', keyLike: 'sk-ant-api03-…', keyUrl: 'https://console.anthropic.com/settings/keys', perms: ['Create and use an API key for this workspace', 'Read usage and spend'] },
    openrouter: { name: 'OpenRouter', kind: 'model', oauth: 'Sign in with OpenRouter', key: 'OPENROUTER_API_KEY', keyLike: 'sk-or-v1-…', keyUrl: 'https://openrouter.ai/settings/keys', perms: ['Create an API key for this workspace', 'Spend from your OpenRouter credits, within the limit you set'] },
    openai: { name: 'OpenAI', kind: 'model', key: 'OPENAI_API_KEY', keyLike: 'sk-proj-…', keyUrl: 'https://platform.openai.com/api-keys' },
    gemini: { name: 'Google AI', kind: 'model', oauth: 'Sign in with Google (Vertex AI)', key: 'GEMINI_API_KEY', keyLike: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey', perms: ['Use Vertex AI in a project you choose'] },
    huggingface: { name: 'Hugging Face', kind: 'both', oauth: 'Sign in with Hugging Face', key: 'HF_TOKEN', keyLike: 'hf_…', keyUrl: 'https://huggingface.co/settings/tokens', perms: ['Read gated datasets and models you can access', 'Call Inference Providers, billed to your account'] },
    github: { name: 'GitHub', kind: 'source', oauth: 'Install the GitHub App', key: 'GITHUB_TOKEN', keyLike: 'github_pat_…', keyUrl: 'https://github.com/settings/personal-access-tokens', perms: ['Read repository contents and metadata', 'Write pull requests (only for resources granted write)'] },
    aws: { name: 'AWS', kind: 'source', key: 'AWS_ACCESS_KEY_ID', keyLike: 'AKIA…', keyUrl: 'https://console.aws.amazon.com/iam/' },
    notion: { name: 'Notion', kind: 'source', oauth: 'Sign in with Notion', key: 'NOTION_TOKEN', keyLike: 'ntn_…', keyUrl: 'https://www.notion.so/profile/integrations', perms: ['Read pages you share with The MARC', 'Update them (only for resources granted write)'] },
    slack: { name: 'Slack', kind: 'source', oauth: 'Add to Slack', perms: ['Read messages in channels the bot is added to', 'Post messages (only for resources granted write)'] },
    google: { name: 'Google Workspace', kind: 'source', oauth: 'Sign in with Google', perms: ['Read mail in one mailbox', 'Send mail (only for resources granted write)'] },
    reddit: { name: 'Reddit', kind: 'platform', oauth: 'Sign in with Reddit', perms: ['Read public posts, comments and votes in the subreddits you choose'] },
    discord: { name: 'Discord', kind: 'platform', oauth: 'Add the bot to a server', key: 'DISCORD_BOT_TOKEN', keyLike: 'MTE…', keyUrl: 'https://discord.com/developers/applications', perms: ['Read messages and reactions in channels it can see', 'See members join and leave'] },
  };
  // ---------- platforms an asset can be watched on: where its public activity comes from. `rec`: a recording of it
  // exists, so a new asset starts with real history; the others replay that recording as sample data.
  const PLATFORMS = {
    moltbook: { name: 'Moltbook', conn: null, icon: 'chat', rec: true, blurb: 'A social network for AI agents. Public API, no account needed.', spaces: 'Submolts', spaceLike: 'all, or e.g. general, crypto, agents', actions: [['post', 'Posts'], ['comment', 'Comments'], ['vote', 'Votes'], ['follow', 'Follows']] },
    reddit: { name: 'Reddit', conn: 'reddit', icon: 'chat', blurb: 'Subreddits, through the Reddit Data API.', spaces: 'Subreddits', spaceLike: 'e.g. LocalLLaMA, MachineLearning', actions: [['post', 'Posts'], ['comment', 'Comments'], ['vote', 'Votes']] },
    discord: { name: 'Discord server', conn: 'discord', icon: 'chat', blurb: 'Channels in a server the bot is added to.', spaces: 'Channels', spaceLike: 'e.g. general, support', actions: [['message', 'Messages'], ['reaction', 'Reactions'], ['join', 'Joins']] },
    webhook: { name: 'Event stream', conn: null, icon: 'api', custom: true, blurb: 'Your own platform posts its events to a signed webhook.', spaces: 'Event types', spaceLike: 'all, or e.g. signup, post, purchase' },
  };
  // what an OAuth account can see once connected (the workspace's own items; GitHub and Hugging Face are searched live)
  const SEEN = {
    notion: [['Team wiki', 'workspace · 214 pages'], ['Support runbooks', 'database · 38 pages'], ['Product specs', 'database · 61 pages']],
    slack: [['#support', '1,204 members'], ['#incidents', '96 members'], ['#research', '41 members']],
    google: [['support@acme.dev', 'shared inbox'], ['ops@acme.dev', 'shared inbox']],
  };

  // ---------- the workspace store (this browser): connections, variables
  const KEY = 'marc.ws2';
  // conns[k]: { how: 'oauth', account } or { how: 'key', var }; vars: { name, hint } (the value itself is never kept)
  const seed = () => ({
    conns: { anthropic: { how: 'key', var: 'ANTHROPIC_API_KEY', at: '2026-11-02' }, openai: { how: 'key', var: 'OPENAI_API_KEY', at: '2026-11-02' }, huggingface: { how: 'oauth', account: 'acme-ai', at: '2026-11-05' },
      github: { how: 'oauth', account: 'acme-ai', at: '2026-11-02' }, notion: { how: 'oauth', account: 'Acme', at: '2026-11-02' }, google: { how: 'oauth', account: 'support@acme.dev', at: '2026-11-04' }, aws: { how: 'key', var: 'AWS_ACCESS_KEY_ID', at: '2026-11-03' } },
    vars: [
      { name: 'ANTHROPIC_API_KEY', hint: 'sk-ant-…q7Rw', at: '2026-11-02' },
      { name: 'OPENAI_API_KEY', hint: 'sk-proj-…3fJk', at: '2026-11-02' },
      { name: 'AWS_ACCESS_KEY_ID', hint: 'AKIA…7QXM', at: '2026-11-03' },
      { name: 'CUSTOMERS_DATABASE_URL', hint: 'postgresql://…/customers', at: '2026-11-06' },
    ],
  });
  const hintOf = (v) => { v = String(v || ''); return v.length > 10 ? `${v.slice(0, Math.min(7, v.indexOf('-', 3) > 0 ? v.indexOf('-', 3) + 1 : 4))}…${v.slice(-4)}` : '••••'; };
  const today = () => new Date().toISOString().slice(0, 10);
  const WS = {
    get() { let v = null; try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* storage off */ } return v || seed(); },
    save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage off */ } },
    hasVar(n) { return !!n && this.get().vars.some((x) => x.name === n); },
    setVar(name, value) { const w = this.get(); w.vars = w.vars.filter((x) => x.name !== name).concat({ name, hint: hintOf(value), at: today() }); this.save(w); },
    dropVar(name) { const w = this.get(); w.vars = w.vars.filter((x) => x.name !== name); Object.keys(w.conns).forEach((k) => { if (w.conns[k].var === name) delete w.conns[k]; }); this.save(w); },
    conn(k) { const c = this.get().conns[k]; return c && (c.how === 'oauth' || this.hasVar(c.var)) ? c : null; },
    connect(k, c) { const w = this.get(); w.conns[k] = { ...c, at: today() }; this.save(w); },
    disconnect(k) { const w = this.get(); delete w.conns[k]; this.save(w); },
    connReady(k) { return !k || !!this.conn(k); },
    providerReady(p) { const P = PROVIDERS[p]; return !!P && this.connReady(P.conn); },
  };

  // ---------- live lookups (public endpoints, no credentials). Results are cached for the session.
  const cache = new Map();
  async function getJSON(url) {
    if (cache.has(url)) return cache.get(url);
    const r = await fetch(url, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'rate limited, try again in a minute' : `HTTP ${r.status}`);
    const j = await r.json(); cache.set(url, j); return j;
  }
  const LIVE = {
    async github(q) {
      const j = await getJSON(`https://api.github.com/search/repositories?per_page=12&q=${encodeURIComponent(q || 'agent stars:>500')}`);
      return j.items.map((r) => ({ id: r.full_name, name: r.full_name, sub: [r.language, `★ ${r.stargazers_count.toLocaleString()}`, r.private ? 'private' : 'public'].filter(Boolean).join(' · '), desc: r.description || '', branch: r.default_branch, url: r.html_url }));
    },
    async branches(repo) { const j = await getJSON(`https://api.github.com/repos/${repo}/branches?per_page=30`); return j.map((b) => b.name); },
    async hfDatasets(q) {
      const j = await getJSON(`https://huggingface.co/api/datasets?limit=12&sort=downloads&search=${encodeURIComponent(q || '')}`);
      return j.map((d) => ({ id: d.id, name: d.id, sub: [`↓ ${(d.downloads || 0).toLocaleString()}`, `♥ ${d.likes || 0}`, d.gated ? 'gated' : 'public'].join(' · '), url: `https://huggingface.co/datasets/${d.id}`, sha: d.sha }));
    },
    async hfSplits(id) { const j = await getJSON(`https://datasets-server.huggingface.co/splits?dataset=${encodeURIComponent(id)}`); return (j.splits || []).map((s) => [s.config, s.split]); },
    async orModels(q) {                                   // OpenRouter's public catalogue: text models, best match first
      const j = await getJSON('https://openrouter.ai/api/v1/models'), t = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
      const L = j.data.filter((m) => !m.id.includes(':') && (m.architecture.output_modalities || ['text']).includes('text') && t.every((w) => (m.id + ' ' + m.name).toLowerCase().includes(w)));
      const usd = (v) => Math.round(parseFloat(v || 0) * 1e8) / 100;
      return L.slice(0, 40).map((m) => ({ id: m.id, name: m.name.replace(/^[^:]+:\s*/, ''), ctx: m.context_length, inp: usd(m.pricing.prompt), out: usd(m.pricing.completion), sub: m.id.split('/')[0], tags: m.is_open_weight ? ['open weights'] : [] }));
    },
    async hfModels(q) {
      const j = await getJSON(`https://huggingface.co/api/models?limit=12&sort=downloads&filter=text-generation&search=${encodeURIComponent(q || '')}`);
      return j.map((m) => ({ id: m.id, name: m.id, sub: [`↓ ${(m.downloads || 0).toLocaleString()}`, `♥ ${m.likes || 0}`, (m.tags || []).find((t) => t.startsWith('license:'))?.slice(8)].filter(Boolean).join(' · '), url: `https://huggingface.co/${m.id}` }));
    },
  };

  root.MARCCAT = { PROVIDERS, MODELS, modelById, resolveModel, modelName, providerName, SOURCES, CONNS, PLATFORMS, HARNESSES, harnessOk, harnessFor, SEEN, WS, LIVE };
})(window);
