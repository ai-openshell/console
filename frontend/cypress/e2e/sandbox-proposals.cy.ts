import { interceptAll } from '../support/intercepts';

// A blocked request, said as what happened, allowed from the sandbox's
// Proposals tab without reading policy JSON; and the shell, the logs and
// the proposals one click from the sandbox list.

const sandboxPath = '/api/v1/workspaces/default/sandboxes/my-agent';

const pypiChunk = {
  id: 'chunk-pypi',
  status: 'pending',
  ruleName: 'allow_pypi_org_443',
  binary: '/usr/bin/curl',
  confidence: 0.65,
  hitCount: 4,
  createdAtMs: 1722700000000,
  lastSeenMs: 1722700100000,
  reviewToken: 'tok-pypi',
  proposedRule: {
    name: 'allow_pypi_org_443',
    endpoints: [{ host: 'pypi.org', port: 443, ports: [443] }],
    binaries: [{ path: '/usr/bin/curl' }],
  },
};

// The sandbox's policy revisions: 1 loaded, and 2 once the approval wrote it.
const policyView = (second?: 'PENDING' | 'LOADED') => {
  const revisions = [
    { version: 1, status: 'LOADED', createdAtMs: 1722700000000 },
    ...(second
      ? [{ version: 2, status: second, createdAtMs: Date.now() }]
      : []),
  ];
  return {
    activeVersion: second === 'LOADED' ? 2 : 1,
    latest: revisions[revisions.length - 1],
    revisions,
  };
};

describe('Sandbox proposals', () => {
  beforeEach(() => {
    interceptAll();
    cy.login();
    cy.intercept('GET', `${sandboxPath}/drafts`, {
      statusCode: 200,
      body: { draftVersion: 3, chunks: [pypiChunk] },
    }).as('drafts');
    cy.intercept('GET', `${sandboxPath}/policy/effective`, {
      statusCode: 200,
      body: { version: 1, policySource: 'SANDBOX' },
    }).as('effectivePolicy');
  });

  it('says what was blocked, counts it on the tab and in the summary, and allows it', () => {
    let revision: 'PENDING' | 'LOADED' | undefined;
    cy.intercept('GET', `${sandboxPath}/policy`, (req) =>
      req.reply({ statusCode: 200, body: policyView(revision) }),
    ).as('sandboxPolicy');
    cy.intercept('POST', `${sandboxPath}/drafts/chunk-pypi/approve`, (req) => {
      revision = 'PENDING';
      req.reply({ statusCode: 200, body: { version: 2 } });
    }).as('approve');

    cy.visit('/workspaces/default/sandboxes/my-agent?tab=proposals');
    cy.get('[data-testid="tab-proposals-count"]').should(
      'have.text',
      '1waiting for a decision',
    );
    cy.get('[data-testid="sandbox-summary-proposals"]').should(
      'contain.text',
      '1 pending',
    );
    cy.get('[data-testid="sandbox-summary-providers"]').should(
      'contain.text',
      'anthropic',
    );
    cy.get('[data-testid="sandbox-summary-policy"]').should(
      'contain.text',
      'Its own, revision 1',
    );
    cy.get('[data-testid="chunk-headline-chunk-pypi"]').should(
      'contain.text',
      'curl was blocked from pypi.org:443',
    );
    cy.get('[data-testid="chunk-headline-chunk-pypi"]').should(
      'contain.text',
      '4 times',
    );

    cy.get('[data-testid="approve-chunk-chunk-pypi"]').click();
    cy.wait('@approve')
      .its('request.body')
      .should('deep.equal', { reviewToken: 'tok-pypi' });
    cy.get('[data-testid="allow-tracker-pending"]').should(
      'contain.text',
      'revision 2',
    );

    cy.then(() => {
      revision = 'LOADED';
    });
    cy.get('[data-testid="allow-tracker-loaded"]', { timeout: 10000 }).should(
      'contain.text',
      'Run the command again now',
    );
  });

  it('changes a proposal in the host form the create wizard uses', () => {
    cy.intercept('PUT', `${sandboxPath}/drafts/chunk-pypi`, {
      statusCode: 200,
      body: { edited: true },
    }).as('editChunk');

    cy.visit('/workspaces/default/sandboxes/my-agent?tab=proposals');
    cy.get('[data-testid="change-chunk-chunk-pypi"]').click();
    cy.get('[data-testid="change-chunk-modal"]').should('be.visible');
    cy.get('[data-testid="add-host-host"]').should('have.value', 'pypi.org');
    cy.get('[data-testid="add-host-host"]')
      .clear()
      .type('files.pythonhosted.org');
    cy.get('[data-testid="add-host-submit"]').click();
    cy.wait('@editChunk').then(({ request }) => {
      expect(request.body.proposedRule.name).to.eq('allow_pypi_org_443');
      expect(request.body.proposedRule.binaries).to.deep.eq([
        { path: '/usr/bin/curl' },
      ]);
      expect(request.body.proposedRule.endpoints[0]).to.include({
        host: 'files.pythonhosted.org',
        port: 443,
      });
    });
    cy.get('[data-testid="change-chunk-modal"]').should('not.exist');
  });

  it('opens a sandbox on the tab used last', () => {
    cy.visit('/workspaces/default/sandboxes/my-agent');
    // The first time, a running sandbox opens on its logs.
    cy.get('[data-testid="tab-logs"]').should(
      'have.attr',
      'aria-selected',
      'true',
    );
    cy.get('[data-testid="tab-policy"]').click();
    cy.visit('/workspaces/default/sandboxes/my-agent');
    cy.get('[data-testid="tab-policy"]').should(
      'have.attr',
      'aria-selected',
      'true',
    );
  });
});

describe('Sandbox list shortcuts', () => {
  beforeEach(() => {
    interceptAll();
    cy.login();
    cy.visit('/workspaces/default');
    cy.wait('@listSandboxes');
    cy.get('[data-testid="view-toggle-list"]').click();
  });

  it('opens the terminal of a running sandbox from its row', () => {
    cy.get('[data-testid="sandbox-terminal-my-agent"]')
      .scrollIntoView()
      .click();
    cy.url().should('include', '/workspaces/default/sandboxes/my-agent');
    cy.url().should('include', 'tab=terminal');
  });

  it('opens the logs from the row', () => {
    cy.get('[data-testid="sandbox-logs-my-agent"]').scrollIntoView().click();
    cy.url().should('include', 'tab=logs');
  });

  it('offers no terminal for a sandbox that is not running', () => {
    cy.get('[data-testid="sandbox-logs-broken-sandbox"]').should('exist');
    cy.get('[data-testid="sandbox-terminal-broken-sandbox"]').should(
      'not.exist',
    );
  });
});
