// Upstream's example provider profiles for the starter agents, as OpenShell
// publishes them in providers/ at the release this branch pins (v0.1.9), with
// their comments left out. They are copies: a gateway loads no profile on its
// own (providers/README.md), so the console imports one when a starter agent
// is added to a workspace. Copy them again when the pinned release moves, and
// keep the text as upstream has it: what a profile allows is its own business.
//
// Generated from `git show v0.1.9:providers/<id>.yaml` in NVIDIA/OpenShell.

export const UPSTREAM_PROFILE_RELEASE = 'v0.1.9';

export const UPSTREAM_PROFILES: Record<string, string> = {
  'claude-code': `id: claude-code
display_name: Claude Code
description: Claude Code CLI
category: agent
inference_capable: true
credentials:
  - name: api_key
    description: Anthropic API key used by Claude Code
    env_vars: [ANTHROPIC_API_KEY, CLAUDE_API_KEY]
    required: true
    auth_style: header
    header_name: x-api-key
discovery:
  credentials: [api_key]
endpoints:
  - host: api.anthropic.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: statsig.anthropic.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: sentry.io
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
binaries: [/usr/bin/claude, /usr/local/bin/claude]
`,
  codex: `id: codex
display_name: Codex
description: OpenAI Codex CLI
category: agent
inference_capable: true
credentials:
  - name: access_token
    description: Codex OAuth access token
    env_vars: [CODEX_AUTH_ACCESS_TOKEN]
    required: true
    auth_style: bearer
    header_name: authorization
  - name: refresh_token
    description: Codex OAuth refresh token
    env_vars: [CODEX_AUTH_REFRESH_TOKEN]
    required: true
  - name: account_id
    description: Codex account identifier
    env_vars: [CODEX_AUTH_ACCOUNT_ID]
    required: true
    auth_style: header
    header_name: chatgpt-account-id
  - name: id_token
    description: Codex OAuth ID token
    env_vars: [CODEX_AUTH_ID_TOKEN]
discovery:
  credentials: [access_token, refresh_token, account_id, id_token]
endpoints:
  - host: api.openai.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: auth.openai.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: chatgpt.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: ab.chatgpt.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
binaries: [/usr/bin/codex, /usr/local/bin/codex, /usr/lib/node_modules/@openai/**]
`,
  copilot: `id: copilot
display_name: GitHub Copilot
description: GitHub Copilot CLI and Copilot service APIs
category: agent
credentials:
  - name: api_token
    description: GitHub token used by Copilot
    env_vars: [COPILOT_GITHUB_TOKEN, GH_TOKEN, GITHUB_TOKEN]
    required: true
    auth_style: bearer
    header_name: authorization
discovery:
  credentials: [api_token]
endpoints:
  - host: api.githubcopilot.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: api.individual.githubcopilot.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: api.business.githubcopilot.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: api.enterprise.githubcopilot.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: copilot-proxy.githubusercontent.com
    port: 443
    protocol: rest
    access: read-write
    enforcement: enforce
  - host: telemetry.enterprise.githubcopilot.com
    port: 443
    allow_uninspected_credentials: true
  - host: default.exp-tas.com
    port: 443
    allow_uninspected_credentials: true
binaries:
  - /usr/bin/copilot
  - /usr/lib/node_modules/@github/copilot/node_modules/@github/**/copilot
`,
};
