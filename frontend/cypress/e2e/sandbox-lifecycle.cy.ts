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
