import { interceptAll } from '../support/intercepts';

describe('Sandbox Lifecycle', () => {
  beforeEach(() => {
    interceptAll();
    cy.login();
    cy.visit('/workspaces/default');
    cy.wait('@authConfig');
    cy.wait('@whoami');
    cy.wait('@listSandboxes').its('request.query.pageSize').should('eq', '10');
    // Switch to table/list view for consistent selectors
    cy.get('[data-testid="view-toggle-list"]').click();
  });

  // The list sits in the page's scrolling content area. With the filters and
  // the pager above it, a row can start below the fold at the CI viewport,
  // and Cypress counts a row its scroll container clips as not visible. Each
  // row is scrolled to before it is checked.
  it('displays sandbox list with different phases', () => {
    ['my-agent', 'data-processor', 'broken-sandbox'].forEach((name) => {
      cy.contains(name).scrollIntoView().should('be.visible');
    });
  });

  it('shows each sandbox status in table view', () => {
    cy.get('[data-testid="sandbox-status-my-agent"]').should('not.be.empty');
  });

  it('opens Create sandbox as a page', () => {
    cy.get('[data-testid="create-sandbox"]').click();
    cy.url().should('include', '/workspaces/default/create-sandbox');
    cy.contains('h1', 'Create sandbox').should('be.visible');
  });

  it('fills and submits create sandbox form', () => {
    cy.get('[data-testid="create-sandbox"]').click();
    cy.get('[data-testid="sandbox-name-input"]').type('new-sandbox');
    cy.get('[data-testid="sandbox-start-from-toggle"]').click();
    cy.contains('.pf-v6-c-menu__item', 'A custom image').click();
    cy.get('[data-testid="sandbox-image-input"]').type(
      'ghcr.io/nvidia/openshell-community/sandboxes/base:latest',
    );

    cy.get('[data-testid="create-sandbox-review"]').click();
    cy.get('[data-testid="create-sandbox-submit"]').click();
    cy.wait('@createSandbox')
      .its('request.body')
      .should('include', { name: 'new-sandbox' });
  });

  // The whole wizard, a step at a time with Next: what each step sets is
  // shown on Review and sent with the create, and the approval mode chosen on
  // Run is written to the sandbox once it exists.
  it('walks every step of the create wizard into Review and the request', () => {
    cy.intercept(
      'PUT',
      '/api/v1/workspaces/default/sandboxes/new-sandbox/settings',
      { statusCode: 200, body: { updated: true, settingsRevision: 1 } },
    ).as('setApprovalMode');

    cy.get('[data-testid="create-sandbox"]').click();

    // Basics
    cy.get('[data-testid="sandbox-name-input"]').type('new-sandbox');
    cy.get('[data-testid="create-sandbox-next"]').filter(':visible').click();

    // Network access: one host, for one program.
    cy.get('[data-testid="sandbox-network-intro"]').should('be.visible');
    cy.get('[data-testid="sandbox-add-host"]').click();
    cy.get('[data-testid="add-host-host"]').type('pypi.org');
    cy.get('[data-testid="add-host-programs-input"]').type(
      '/usr/bin/pip{enter}',
    );
    cy.get('[data-testid="add-host-submit"]').click();
    cy.get('[data-testid="sandbox-allowed-table"]').should(
      'contain.text',
      'pypi.org:443, read-only',
    );
    cy.get('[data-testid="create-sandbox-next"]').filter(':visible').click();

    // Files: a path the sandbox may read.
    cy.get('[data-testid="sandbox-fs-ro-input"]').type('/opt/models{enter}');
    cy.get('[data-testid="create-sandbox-next"]').filter(':visible').click();

    // Run: a command, a variable and the approval mode.
    cy.get('[data-testid="sandbox-command-input"]').type(
      'sleep{enter}infinity',
    );
    cy.get('[data-testid="sandbox-env-add"]').click();
    cy.get('[data-testid="sandbox-env-key-0"]').type('MODE');
    cy.get('[data-testid="sandbox-env-value-0"]').type('test');
    cy.get('[data-testid="sandbox-approval-mode"]').select('auto');
    cy.get('[data-testid="create-sandbox-next"]').filter(':visible').click();

    // Resources
    cy.get('[data-testid="sandbox-cpu-input"]').type('2');
    cy.get('[data-testid="sandbox-memory-input"]').type('4Gi');
    cy.get('[data-testid="create-sandbox-next"]').filter(':visible').click();

    // Review says what each step set.
    cy.get('[data-testid="review-network"]').should(
      'contain.text',
      'pypi.org:443, read-only',
    );
    // The defaults come first; the path added on Files is among them.
    cy.get('[data-testid="review-files"]')
      .contains('div', 'Read-only:')
      .should('contain.text', '/opt/models');
    cy.get('[data-testid="sandbox-review"]')
      .should('contain.text', 'sleep infinity')
      .and('contain.text', 'CPU 2, memory 4Gi');

    cy.get('[data-testid="create-sandbox-submit"]').click();
    cy.wait('@createSandbox')
      .its('request.body')
      .should((body) => {
        expect(body).to.include({
          name: 'new-sandbox',
          cpu: '2',
          memory: '4Gi',
        });
        expect(body.command).to.deep.equal(['sleep', 'infinity']);
        expect(body.environment).to.deep.equal({ MODE: 'test' });
        expect(body.policy.filesystem.readOnly).to.include('/opt/models');
        const endpoints = Object.values(
          body.policy.networkPolicies as Record<
            string,
            { endpoints: { host: string }[] }
          >,
        ).flatMap((rule) => rule.endpoints);
        expect(endpoints.map((endpoint) => endpoint.host)).to.include(
          'pypi.org',
        );
        expect(body).not.to.have.property('approvalMode');
      });
    cy.wait('@setApprovalMode')
      .its('request.body')
      .should('deep.equal', { key: 'proposal_approval_mode', value: 'auto' });
    cy.url().should('include', '/workspaces/default/sandboxes/new-sandbox');
  });

  it('navigates to sandbox detail on click', () => {
    cy.get('[data-testid="sandbox-link-my-agent"]').click();
    cy.url().should('include', '/workspaces/default/sandboxes/my-agent');
  });

  it('deletes a sandbox via row action', () => {
    // Open the per-row actions kebab on the first sandbox row
    cy.get('table tbody tr').first().find('.pf-v6-c-menu-toggle').click();
    cy.contains('.pf-v6-c-menu__item', 'Delete').click();

    cy.get('.pf-v6-c-modal-box').should('be.visible');
    cy.get('[data-testid="confirm-delete-name-input"]').type('my-agent');
    cy.get('[data-testid="confirm-delete"]').click();
    cy.wait('@deleteSandbox');
  });
});
