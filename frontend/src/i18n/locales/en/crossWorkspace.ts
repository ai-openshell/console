// The crossWorkspace namespace. See src/i18n/catalogs.ts.
//
// The pages that read across workspaces: every sandbox on the gateway, and
// the policy proposals waiting in the workspaces the signed-in user can read.
export default {
  sandboxes: {
    title: 'Sandboxes',
    description:
      'Secure execution environments, across every workspace on the gateway.',
  },
  proposals: {
    title: 'Proposals',
    description:
      'Policy rules your sandboxes have proposed, waiting for a decision. Select a sandbox to review, edit, approve or reject them.',
    tableTitle: 'Proposals',
    filterPlaceholder: 'Filter by workspace or sandbox',
    empty: 'No sandbox you can see has a policy rule waiting for a decision.',
    // Some workspaces could not be read, so "none you can see" would say too
    // much about them.
    emptyPartial:
      'No sandbox in the workspaces that loaded has a policy rule waiting for a decision.',
    columns: {
      pending: 'Pending',
      workspace: 'Workspace',
      sandbox: 'Sandbox',
      security: 'Security',
      latest: 'Latest',
    },
    unavailableLabel: "Couldn't load",
    flagged: 'Flagged',
    // A link's name starts with what it shows (WCAG 2.5.3), then says which
    // sandbox it leads to.
    pendingLinkAria_one:
      '{{count}} proposal waiting in {{workspace}}/{{sandbox}}',
    pendingLinkAria_other:
      '{{count}} proposals waiting in {{workspace}}/{{sandbox}}',
    unavailableLinkAria:
      "Couldn't load: the proposals of {{workspace}}/{{sandbox}}",
    disabled: {
      title: 'Policy proposals are off',
      body: "This dashboard was started with the draft-policy feature disabled, so it doesn't load proposals.",
    },
    partial: {
      title_one: "Couldn't load a workspace",
      title_other: "Couldn't load {{count}} workspaces",
      body: 'No proposals are shown for {{workspaces}}. Some may be waiting there.',
      retry: 'Retry',
    },
    // A sandbox whose inbox the summary could not read: listed after those
    // with a known count, and counted here once rather than one alert each.
    unavailable: {
      title_one: "Couldn't load the proposals of one sandbox",
      title_other: "Couldn't load the proposals of {{count}} sandboxes",
      body: `They're listed last as "Couldn't load", which doesn't mean none are waiting. The list reloads shortly; open a sandbox to see its proposals now.`,
    },
  },
} as const;
