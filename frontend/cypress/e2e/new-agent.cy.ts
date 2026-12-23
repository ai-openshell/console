import { interceptAll } from '../support/intercepts';
import binding from '../../src/agents/bindings/opencode-openai.json';

const image = 'ghcr.io/nvidia/openshell-community/sandboxes/base:latest';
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
      .type('secret-for-test');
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
    cy.intercept('GET', '/api/v1/workspaces/default/provider-profiles', [
      profile,
    ]);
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
      expect(JSON.stringify(starts[0])).not.to.include('secret-for-test');
    });
  });
});
