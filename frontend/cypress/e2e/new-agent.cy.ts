import { interceptAll } from '../support/intercepts';
import binding from '../../src/agents/bindings/opencode-openai.json';

const image = 'ghcr.io/nvidia/openshell-community/sandboxes/base:latest';
const navigateToAgentWorkspace = (workspace: string) => {
  cy.window().then((win) => {
    // Change the route without reloading the app, so the same route component
    // receives a new workspace parameter.
    win.history.pushState(
      win.history.state,
      '',
      `/workspaces/${workspace}/new-agent`,
    );
    win.dispatchEvent(new win.PopStateEvent('popstate'));
  });
};

const prepareOtherWorkspace = () => {
  cy.intercept('GET', '/api/v1/workspaces/dev-team/templates', []).as(
    'teamTemplates',
  );
  cy.intercept('GET', '/api/v1/workspaces/dev-team/providers', []);
  cy.intercept('GET', '/api/v1/workspaces/dev-team/provider-profiles', []);
};

const metadata = (
  name: string,
  annotations: Record<string, string>,
  labels: Record<string, string> = {},
) => ({
  id: name,
  name,
  workspace: 'default',
  createdAtMs: 0,
  resourceVersion: 1,
  annotations,
  labels,
});

const prepareExistingAgent = (
  failProfileRefresh = false,
  delayedReady = false,
) => {
  const profile = {
    ...binding.profile,
    scope: 'workspace',
    resourceVersion: 1,
  };
  let profileReads = 0;
  cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', (req) => {
    profileReads += 1;
    req.reply(
      failProfileRefresh && profileReads > 2
        ? { statusCode: 503, body: { message: 'Profile refresh failed' } }
        : [profile],
    );
  });
  cy.intercept('GET', '/api/v1/workspaces/default/providers', [
    {
      metadata: metadata('team-openai', {}),
      type: binding.profile.id,
      profileWorkspace: 'default',
      credentialNames: ['OPENAI_API_KEY'],
    },
  ]);
  cy.intercept('GET', '/api/v1/workspaces/default/providers/team-openai', {
    metadata: metadata('team-openai', {}),
    type: binding.profile.id,
    profileWorkspace: 'default',
    credentialNames: ['OPENAI_API_KEY'],
  });
  cy.intercept('GET', '/api/v1/workspaces/default/templates/team-opencode', {
    metadata: metadata(
      'team-opencode',
      {
        'console.openshell.ai/starter': 'opencode',
        'console.openshell.ai/command': '["opencode"]',
      },
      { 'console.openshell.ai/kind': 'agent' },
    ),
    spec: { workload: { image } },
  });
  let created: Record<string, any> | undefined;
  cy.intercept(
    'GET',
    /\/api\/v1\/workspaces\/default\/sandboxes\/[^/]+$/,
    (req) => {
      req.reply(
        created
          ? {
              delay: delayedReady ? 1000 : 0,
              body: {
                metadata: metadata(created.name, created.annotations),
                spec: { image, providers: created.providers },
                status: { phase: 'READY', currentPolicyVersion: 1 },
              },
            }
          : { statusCode: 404, body: { error: 'not found' } },
      );
    },
  );
  cy.intercept(
    'POST',
    '/api/v1/workspaces/default/sandboxes/from-template',
    (req) => {
      created = req.body;
      req.reply({
        metadata: metadata(req.body.name, req.body.annotations),
        spec: { image, providers: req.body.providers },
        status: { phase: 'PROVISIONING', currentPolicyVersion: 1 },
      });
    },
  ).as('createdAgentSandbox');
};

describe('New agent', () => {
  beforeEach(() => {
    interceptAll();
    cy.intercept('GET', '/api/v1/workspaces/default/templates', {
      statusCode: 200,
      body: [
        {
          metadata: metadata(
            'team-opencode',
            {
              'console.openshell.ai/starter': 'opencode',
              'console.openshell.ai/command': '["opencode"]',
              'console.openshell.ai/profiles': 'opencode-openai',
              'console.openshell.ai/display-name': 'Team OpenCode',
            },
            { 'console.openshell.ai/kind': 'agent' },
          ),
          spec: { workload: { image } },
        },
        {
          metadata: metadata(
            'changed-opencode',
            {
              'console.openshell.ai/starter': 'opencode',
              'console.openshell.ai/command': '["opencode"]',
              'console.openshell.ai/profiles': 'opencode-openai',
            },
            { 'console.openshell.ai/kind': 'agent' },
          ),
          spec: { workload: { image, environment: { OVERRIDE: 'true' } } },
        },
      ],
    }).as('agentTemplates');
    cy.login();
  });

  it('offers the verified starter and matching workspace template, not changed templates or generic providers', () => {
    cy.visit('/workspaces/default/new-agent');
    cy.wait('@agentTemplates');
    cy.contains('h1', 'New agent').should('be.visible');
    cy.get('[data-testid="agent-choice"]')
      .find('option')
      .should('have.length', 3);
    cy.get('[data-testid="agent-choice"]').contains('Team OpenCode');
    cy.get('[data-testid="agent-choice"]').should(
      'not.contain',
      'changed-opencode',
    );
    cy.get('[data-testid="agent-provider"]')
      .should('be.enabled')
      .find('option')
      .should('have.length', 1)
      .and('have.text', 'Select an agent first');
    cy.get('#agent-provider-help').should(
      'have.text',
      'Choose an agent to see compatible model providers.',
    );
    cy.get('[data-testid="agent-key"]').should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
    cy.get('[data-testid="agent-choice"]').select('opencode');
    cy.get('[data-testid="agent-provider"]')
      .should('be.enabled')
      .find('option')
      .should('have.length', 2);
    cy.get('[data-testid="agent-default-model"]')
      .should('contain', 'Default model: GPT-4o mini')
      .and('contain', 'gpt-4o-mini');
    cy.get('[data-testid="agent-default-model"]').then(($model) => {
      const providerSelect = $model[0].ownerDocument.querySelector(
        '[data-testid="agent-provider"]',
      );
      expect(providerSelect).not.to.be.null;
      expect(
        $model[0].compareDocumentPosition(providerSelect!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.to.equal(0);
    });
    cy.get('[data-testid="agent-provider"] option:first').should('be.selected');
    cy.get('[data-testid="agent-provider"] option:first').and(
      'have.text',
      'Choose a model provider',
    );
    cy.get('#agent-provider-help').should(
      'have.text',
      'Choose an existing provider or add a new API key.',
    );
    cy.get('[data-testid="agent-key"]').should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
    cy.get('[data-testid="agent-provider"]').select('new');
    cy.get('[data-testid="agent-key"]')
      .should('be.visible')
      .and('have.attr', 'required');
    cy.get('[data-testid="agent-key"]').should(
      'have.attr',
      'aria-describedby',
      'agent-key-help',
    );
    cy.get('#agent-key-help').should(
      'contain',
      'Required to create an agent or save its provider for Advanced settings.',
    );
    cy.get('[data-testid="agent-save-provider"]').should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
    cy.get('[data-testid="agent-key"]').type('secret-for-test');
    cy.get('[data-testid="agent-save-provider"]').should('be.enabled');
    cy.get('[data-testid="create-agent"]').should('be.enabled');
    cy.get('[data-testid="agent-choice"]').select('team-opencode');
    cy.get('[data-testid="agent-provider"] option:first').should('be.selected');
    cy.get('[data-testid="agent-key"]').should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
  });

  it('clears an entered key when switching to a compatible existing provider', () => {
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      { ...binding.profile, scope: 'workspace', resourceVersion: 1 },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/providers', [
      {
        metadata: metadata('team-openai', {}),
        type: 'opencode-openai',
        profileWorkspace: 'default',
        credentialNames: ['OPENAI_API_KEY'],
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('opencode');
    cy.get('[data-testid="agent-provider"]')
      .find('option')
      .should('have.length', 3);
    cy.get('[data-testid="agent-provider"]').select('new');
    cy.get('[data-testid="agent-key"]').type('secret-for-test');
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="agent-key"]').should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.enabled');
    cy.get('[data-testid="agent-provider"]').select('new');
    cy.get('[data-testid="agent-key"]').should('have.value', '');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
  });

  it('clears the key and selection when switching between cached workspaces', () => {
    prepareOtherWorkspace();
    cy.visit('/workspaces/default/new-agent');
    navigateToAgentWorkspace('dev-team');
    cy.wait('@teamTemplates');
    cy.get('[data-testid="agent-choice"]').should('have.value', '');
    navigateToAgentWorkspace('default');
    cy.get('[data-testid="agent-choice"] option[value="team-opencode"]').should(
      'exist',
    );
    cy.get('[data-testid="agent-choice"]').select('opencode');
    cy.get('[data-testid="agent-provider"]').select('new');
    cy.get('[data-testid="agent-key"]').type('secret-for-test');
    cy.get('[data-testid="create-agent"]').should('be.enabled');

    navigateToAgentWorkspace('dev-team');
    cy.url().should('include', '/workspaces/dev-team/new-agent');
    cy.get('[data-testid="agent-choice"]').should('have.value', '');
    cy.get('[data-testid="agent-provider"]').should('have.value', '');
    cy.get('[data-testid="agent-key"]').should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
    navigateToAgentWorkspace('default');
    cy.get('[data-testid="agent-choice"]').should('have.value', '');
    cy.get('[data-testid="agent-key"]').should('not.exist');
  });

  it('lets a workspace user choose an existing provider without offering a new key', () => {
    cy.intercept('GET', '/api/v1/auth/whoami', {
      subject: 'test-user-id',
      roles: ['user'],
    });
    cy.intercept('GET', '/api/v1/workspaces/default/members', [
      { principalSubject: 'test-user-id', role: 'USER' },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      { ...binding.profile, scope: 'workspace', resourceVersion: 1 },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/providers', [
      {
        metadata: metadata('team-openai', {}),
        type: binding.profile.id,
        profileWorkspace: 'default',
        credentialNames: ['OPENAI_API_KEY'],
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('team-opencode');
    cy.get('[data-testid="agent-provider"]')
      .find('option')
      .should('have.length', 2);
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="agent-key"]').should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.enabled');
  });

  it('tells a workspace user to ask an admin when the starter is not installed', () => {
    cy.intercept('GET', '/api/v1/auth/whoami', {
      subject: 'test-user-id',
      roles: ['user'],
    });
    cy.intercept('GET', '/api/v1/workspaces/default/members', [
      { principalSubject: 'test-user-id', role: 'USER' },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/templates', []);
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      { ...binding.profile, scope: 'workspace', resourceVersion: 1 },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/providers', [
      {
        metadata: metadata('team-openai', {}),
        type: binding.profile.id,
        profileWorkspace: 'default',
        credentialNames: ['OPENAI_API_KEY'],
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"] option[value="opencode"]').should(
      'not.exist',
    );
    cy.contains('Ask a workspace admin to finish setup').should('be.visible');
    cy.get('[data-testid="agent-provider"] option[value="new"]').should(
      'not.exist',
    );
    cy.get('[data-testid="create-agent"]').should('be.disabled');
  });

  it('hides workspace starter and template choices without a compatible provider', () => {
    cy.intercept('GET', '/api/v1/auth/whoami', {
      subject: 'test-user-id',
      roles: ['user'],
    });
    cy.intercept('GET', '/api/v1/workspaces/default/members', [
      { principalSubject: 'test-user-id', role: 'USER' },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      { ...binding.profile, scope: 'workspace', resourceVersion: 1 },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/providers', []);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"] option').should('have.length', 1);
    cy.contains('Ask a workspace admin to finish setup').should('be.visible');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
  });

  it('explains a conflicting profile instead of leaving an empty agent picker', () => {
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      {
        ...binding.profile,
        scope: 'workspace',
        resourceVersion: 1,
        networkEndpoints: [
          { ...binding.profile.networkEndpoints[0], ports: [8443] },
        ],
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.contains('The workspace has a changed OpenCode profile').should(
      'be.visible',
    );
    cy.contains('.pf-v6-c-alert', 'Existing resource conflict')
      .find('a[href="/workspaces/default/profiles"]')
      .should('be.visible');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
  });

  it('directs non-admin users to an admin when a starter profile conflicts', () => {
    cy.intercept('GET', '/api/v1/auth/whoami', {
      subject: 'test-user-id',
      roles: ['user'],
    });
    cy.intercept('GET', '/api/v1/workspaces/default/members', [
      { principalSubject: 'test-user-id', role: 'USER' },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      {
        ...binding.profile,
        scope: 'workspace',
        resourceVersion: 1,
        networkEndpoints: [
          { ...binding.profile.networkEndpoints[0], ports: [8443] },
        ],
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.contains('Ask a workspace admin to finish setup').should('be.visible');
    cy.contains('.pf-v6-c-alert', 'Existing resource conflict')
      .find('a')
      .should('not.exist');
    cy.get('[data-testid="create-agent"]').should('be.disabled');
  });

  it('explains when a changed template reserves the built-in starter name', () => {
    cy.intercept('GET', '/api/v1/workspaces/default/templates', [
      {
        metadata: metadata(
          'opencode',
          {
            'console.openshell.ai/starter': 'opencode',
            'console.openshell.ai/command': '["opencode"]',
          },
          { 'console.openshell.ai/kind': 'agent' },
        ),
        spec: { workload: { image, environment: { OVERRIDE: 'true' } } },
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.contains('The workspace has a different template named opencode').should(
      'be.visible',
    );
    cy.get('[data-testid="create-agent"]').should('be.disabled');
  });

  it('does not launch from cached profiles after a failed refresh', () => {
    prepareExistingAgent(true);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('team-opencode');
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="create-agent"]').click();
    cy.wait('@createdAgentSandbox');
    cy.get('[data-testid="agent-retry-opening"]')
      .scrollIntoView()
      .should('be.visible');
    cy.url().should('include', '/new-agent');
  });

  it('discards a failed opening attempt when switching workspaces', () => {
    prepareOtherWorkspace();
    prepareExistingAgent(true);
    cy.visit('/workspaces/dev-team/new-agent');
    cy.wait('@teamTemplates');
    navigateToAgentWorkspace('default');
    cy.get('[data-testid="agent-choice"]').select('team-opencode');
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="create-agent"]').click();
    cy.wait('@createdAgentSandbox');
    cy.get('[data-testid="agent-retry-opening"]')
      .scrollIntoView()
      .should('be.visible');

    navigateToAgentWorkspace('dev-team');
    cy.get('[data-testid="agent-choice"]').should('have.value', '');
    cy.get('[data-testid="agent-retry-opening"]').should('not.exist');
    navigateToAgentWorkspace('default');
    cy.get('[data-testid="agent-choice"]').should('have.value', '');
    cy.get('[data-testid="agent-retry-opening"]').should('not.exist');
  });

  it('does not redirect or launch after leaving during readiness polling', () => {
    prepareExistingAgent(false, true);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('team-opencode');
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="create-agent"]').click();
    cy.wait('@createdAgentSandbox');
    cy.contains('a', 'Cancel').click();
    cy.url().should('not.include', '/new-agent');
    cy.wait(1100);
    cy.url().should('not.include', '?tab=terminal');
  });

  it('does not redirect after leaving during retry of an existing sandbox', () => {
    prepareExistingAgent(true, true);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('team-opencode');
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="create-agent"]').click();
    cy.wait('@createdAgentSandbox');
    cy.get('[data-testid="agent-retry-opening"]').scrollIntoView().click();
    cy.contains('a', 'Cancel').click();
    cy.url().should('not.include', '/new-agent');
    cy.wait(1100);
    cy.url().should('not.include', '?tab=terminal');
  });

  it('can retry after provisioning a provider without retaining its key', () => {
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      { ...binding.profile, scope: 'workspace', resourceVersion: 1 },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/providers', []);
    let providerCreated = false;
    cy.intercept(
      'GET',
      /\/api\/v1\/workspaces\/default\/providers\/[^/]+$/,
      (req) => {
        req.reply(
          providerCreated
            ? {
                metadata: metadata(req.url.split('/').pop() ?? 'provider', {}),
                type: 'opencode-openai',
                profileWorkspace: 'default',
                credentialNames: ['OPENAI_API_KEY'],
              }
            : { statusCode: 404, body: { error: 'not found' } },
        );
      },
    );
    cy.intercept('POST', '/api/v1/workspaces/default/providers', (req) => {
      providerCreated = true;
      req.reply({ statusCode: 201, body: {} });
    }).as('createProviderForRetry');
    cy.intercept('GET', '/api/v1/workspaces/default/templates/opencode', {
      statusCode: 404,
      body: { error: 'not found' },
    });
    cy.intercept('POST', '/api/v1/workspaces/default/templates', {
      statusCode: 500,
      body: { error: 'template unavailable' },
    }).as('failedTemplate');

    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('opencode');
    cy.get('[data-testid="agent-provider"]').select('new');
    cy.get('[data-testid="agent-key"]').type('secret-for-test');
    cy.get('[data-testid="create-agent"]').click();
    cy.wait('@failedTemplate');
    cy.get('[data-testid="agent-key"]').should('not.exist');
    cy.get('[data-testid="agent-provider"]')
      .invoke('val')
      .should('match', /^existing:openai-[a-z0-9]{6}$/);
    cy.get('[data-testid="create-agent"]').should('be.enabled').click();
    cy.wait('@failedTemplate');
    cy.get('@createProviderForRetry.all').should('have.length', 1);
  });

  it('requires an existing provider before Advanced settings and makes no writes', () => {
    cy.intercept('POST', '/api/v1/workspaces/default/providers', {
      statusCode: 500,
      body: { error: 'unexpected write' },
    }).as('unexpectedProvider');
    cy.visit('/workspaces/default/new-agent');
    cy.url().should('include', '/new-agent');
    cy.get('[data-testid="agent-choice"]').select('opencode');
    cy.get('[data-testid="agent-advanced"]').click();
    cy.contains('Save the provider explicitly').should('be.visible');
    cy.get('@unexpectedProvider.all').should('have.length', 0);
  });

  it('hands an existing provider and starter image to the sandbox wizard', () => {
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      { ...binding.profile, scope: 'workspace', resourceVersion: 1 },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/providers', [
      {
        metadata: metadata('team-openai', {}),
        type: 'opencode-openai',
        profileWorkspace: 'default',
        credentialNames: ['OPENAI_API_KEY'],
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('opencode');
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="agent-advanced"]').click();
    cy.url().should('include', '/create-sandbox');
    cy.get('[data-testid="sandbox-image-input"]').should('have.value', image);
    cy.get('[data-testid="sandbox-start-from-toggle"]').should('be.visible');
    cy.window().its('location.href').should('not.include', 'OPENAI_API_KEY');
  });

  it('hands a workspace agent template to the sandbox wizard', () => {
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      { ...binding.profile, scope: 'workspace', resourceVersion: 1 },
    ]);
    cy.intercept('GET', '/api/v1/workspaces/default/providers', [
      {
        metadata: metadata('team-openai', {}),
        type: 'opencode-openai',
        profileWorkspace: 'default',
        credentialNames: ['OPENAI_API_KEY'],
      },
    ]);
    cy.visit('/workspaces/default/new-agent');
    cy.get('[data-testid="agent-choice"]').select('team-opencode');
    cy.get('[data-testid="agent-provider"]').select('existing:team-openai');
    cy.get('[data-testid="agent-advanced"]').click();
    cy.url().should('include', '/create-sandbox');
    cy.get('[data-testid="sandbox-start-from-toggle"]').should(
      'contain',
      'team-opencode',
    );
    cy.get('[data-testid="sandbox-image-input"]').should('not.exist');
  });

  it('creates missing resources with the key only in the provider request and opens the sandbox', () => {
    const terminalFrames: string[] = [];
    cy.intercept('GET', /\/sandboxes\/[^/]+\/policy\/effective$/, {
      statusCode: 200,
      body: { policy: {}, version: 1, policySource: 'UNSPECIFIED' },
    });
    const profile = {
      ...binding.profile,
      scope: 'workspace',
      resourceVersion: 1,
    };
    let profileImported = false;
    cy.intercept(
      'GET',
      '/api/v1/workspaces/default/provider-profiles',
      (req) => {
        req.reply(profileImported ? [profile] : []);
      },
    );
    cy.intercept(
      'GET',
      '/api/v1/workspaces/default/provider-profiles/opencode-openai',
      profile,
    );
    cy.intercept(
      'POST',
      '/api/v1/workspaces/default/provider-profiles',
      (req) => {
        profileImported = true;
        req.reply({ imported: true, profiles: [profile] });
      },
    ).as('importAgentProfile');
    let providerCreated = false;
    let templateCreated = false;
    let createdSandbox: Record<string, any> | undefined;
    cy.intercept(
      'GET',
      /\/api\/v1\/workspaces\/default\/providers\/[^/]+$/,
      (req) => {
        req.reply(
          providerCreated
            ? {
                metadata: metadata(req.url.split('/').pop() ?? 'provider', {}),
                type: 'opencode-openai',
                profileWorkspace: 'default',
                credentialNames: ['OPENAI_API_KEY'],
              }
            : { statusCode: 404, body: { error: 'not found' } },
        );
      },
    );
    cy.intercept('POST', '/api/v1/workspaces/default/providers', (req) => {
      providerCreated = true;
      req.reply({
        metadata: metadata(req.body.name, {}),
        type: req.body.type,
        profileWorkspace: 'default',
        credentialNames: ['OPENAI_API_KEY'],
      });
    }).as('createAgentProvider');
    cy.intercept(
      'GET',
      '/api/v1/workspaces/default/templates/opencode',
      (req) => {
        req.reply(
          templateCreated
            ? {
                metadata: metadata(
                  'opencode',
                  {
                    'console.openshell.ai/starter': 'opencode',
                    'console.openshell.ai/command': '["opencode"]',
                    'console.openshell.ai/profiles': 'opencode-openai',
                  },
                  { 'console.openshell.ai/kind': 'agent' },
                ),
                spec: { workload: { image } },
              }
            : { statusCode: 404, body: { error: 'not found' } },
        );
      },
    );
    cy.intercept('POST', '/api/v1/workspaces/default/templates', (req) => {
      templateCreated = true;
      req.reply({
        metadata: metadata(
          req.body.name,
          req.body.annotations,
          req.body.labels,
        ),
        spec: req.body.spec,
      });
    }).as('createAgentTemplate');
    cy.intercept(
      'GET',
      /\/api\/v1\/workspaces\/default\/sandboxes\/[^/]+$/,
      (req) => {
        req.reply(
          createdSandbox
            ? {
                metadata: metadata(
                  req.url.split('/').pop() ?? 'sandbox',
                  createdSandbox.annotations,
                  { 'console.openshell.ai/agent': 'opencode' },
                ),
                spec: { image, providers: createdSandbox.providers },
                status: { phase: 'READY', currentPolicyVersion: 1 },
              }
            : { statusCode: 404, body: { error: 'not found' } },
        );
      },
    );
    cy.intercept(
      'POST',
      '/api/v1/workspaces/default/sandboxes/from-template',
      (req) => {
        createdSandbox = req.body;
        req.reply({
          metadata: metadata(
            req.body.name,
            req.body.annotations,
            req.body.labels,
          ),
          spec: { image, providers: req.body.providers },
          status: { phase: 'PROVISIONING', currentPolicyVersion: 1 },
        });
      },
    ).as('createAgentSandbox');

    cy.visit('/workspaces/default/new-agent', {
      onBeforeLoad(win) {
        win.WebSocket = new Proxy(win.WebSocket, {
          construct(target, args) {
            if (!String(args[0]).includes('/terminal'))
              return Reflect.construct(target, args);
            const socket = {
              readyState: 0,
              binaryType: 'arraybuffer',
              onopen: null as (() => void) | null,
              send(frame: string) {
                terminalFrames.push(frame);
              },
              close() {
                this.readyState = 3;
              },
            };
            win.setTimeout(() => {
              socket.readyState = 1;
              socket.onopen?.();
            }, 0);
            return socket as unknown as WebSocket;
          },
        });
      },
    });
    cy.get('[data-testid="agent-choice"]').select('opencode');
    cy.get('[data-testid="agent-default-model"]').should(
      'contain',
      'gpt-4o-mini',
    );
    cy.get('[data-testid="agent-provider"]').select('new');
    cy.get('[data-testid="agent-key"]').type('secret-for-test');
    cy.get('[data-testid="create-agent"]').click();
    cy.wait('@importAgentProfile')
      .its('request.body')
      .then((body) => {
        expect(body.profiles[0].id).to.equal('opencode-openai');
        expect(JSON.stringify(body)).not.to.include('secret-for-test');
      });
    cy.wait('@createAgentProvider')
      .its('request.body')
      .then((body) => {
        expect(body.name).to.match(/^openai-[a-z0-9]{6}$/);
        expect(body.credentials).to.deep.equal({
          OPENAI_API_KEY: 'secret-for-test',
        });
      });
    cy.wait('@createAgentTemplate')
      .its('request.body')
      .then((body) => {
        expect(JSON.stringify(body)).not.to.include('secret-for-test');
      });
    cy.wait('@createAgentSandbox')
      .its('request.body')
      .then((body) => {
        expect(body.providers[0]).to.match(/^openai-[a-z0-9]{6}$/);
        expect(body.annotations['console.openshell.ai/agent-id']).to.equal(
          'opencode',
        );
        expect(body.annotations['console.openshell.ai/binding-id']).to.equal(
          'opencode-openai',
        );
        expect(body.annotations['console.openshell.ai/model-id']).to.equal(
          'gpt-4o-mini',
        );
        expect(JSON.stringify(body)).not.to.include('secret-for-test');
      });
    cy.url().should('include', '?tab=terminal');
    cy.get('[data-testid="terminal-start-agent"]').should('exist');
    cy.get('[data-testid="agent-unavailable"]').should('not.exist');
    cy.wrap(null).should(() => {
      const starts = terminalFrames
        .filter((frame) => typeof frame === 'string')
        .map((frame) => JSON.parse(frame))
        .filter((frame) => frame.type === 'start');
      expect(starts).to.have.length(1);
      expect(starts[0].command).to.deep.equal(['opencode']);
      const config = JSON.parse(starts[0].environment.OPENCODE_CONFIG_CONTENT);
      expect(config.model).to.equal('openshell/gpt-4o-mini');
      expect(config.provider.openshell.options.baseURL).to.equal(
        binding.baseUrl,
      );
      expect(config.provider.openshell.options.apiKey).to.equal(
        '{env:OPENAI_API_KEY}',
      );
      expect(
        config.provider.openshell.models['gpt-4o-mini'].limit.output,
      ).to.equal(binding.models[0].outputLimit);
      expect(JSON.stringify(starts[0])).not.to.include('secret-for-test');
    });
  });
});
