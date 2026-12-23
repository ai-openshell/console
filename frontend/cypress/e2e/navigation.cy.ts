import { interceptAll } from '../support/intercepts';

describe('Navigation', () => {
  beforeEach(() => {
    interceptAll();
    cy.login();
  });

  it('shows sidebar navigation items', () => {
    cy.visit('/workspaces/default/sandboxes');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('nav[aria-label="Primary navigation"]').within(() => {
      // The workspace's own pages, then the platform's.
      cy.contains('Sandboxes').should('be.visible');
      cy.contains('Providers').should('be.visible');
      cy.contains('Platform').should('be.visible');
      cy.contains('Gateway').should('be.visible');
      cy.contains('Platform provider profiles').should('be.visible');
      cy.contains('Global policy').should('be.visible');
      cy.contains('Settings').should('be.visible');
    });
  });

  it('navigates to Gateway page via sidebar', () => {
    cy.visit('/workspaces');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('nav[aria-label="Primary navigation"]').contains('Gateway').click();
    cy.wait('@gateway');
    cy.url().should('include', '/gateway');
    cy.contains('h1', 'Gateway').should('be.visible');
  });

  it('goes to the list of workspaces from the workspace switcher', () => {
    cy.visit('/gateway');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('[data-testid="workspace-switcher"]').click();
    cy.contains('All workspaces').click();
    cy.wait('@listWorkspaces');
    cy.url().should('match', /\/workspaces$/);
    cy.contains('h1', 'Workspaces').should('be.visible');
  });

  it('opens a workspace on its sandboxes, and names it in the switcher', () => {
    cy.visit('/workspaces/default');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.url().should('include', '/workspaces/default/sandboxes');
    cy.get('[data-testid="workspace-switcher"]').should('contain', 'default');
  });

  it('breadcrumb leads back from a page within a section', () => {
    cy.visit('/workspaces/default/create-sandbox');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('nav[aria-label="Breadcrumb"]').contains('Sandboxes').click();
    cy.url().should('match', /\/workspaces\/default\/sandboxes$/);
  });

  it('shows user menu in masthead', () => {
    cy.visit('/workspaces');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('[data-testid="current-user"]').should('contain', 'Test User');
  });

  // The masthead holds the navigation toggle, the logo, the theme and the
  // user menu, and nothing else. About is in the user menu.
  it('keeps the masthead to the theme and the user menu', () => {
    cy.visit('/workspaces');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('header').within(() => {
      cy.get('[data-testid="theme-toggle"]').should('be.visible');
      cy.get('button').should('have.length', 3);
      cy.get('a').first().should('have.attr', 'href', '/');
      cy.get('[data-testid="current-user"]').click();
    });
    cy.get('[data-testid="about-menu-item"]').click();
    cy.get('[role="dialog"]').should('contain.text', 'Built for gateway');
  });

  it('redirects unknown routes to /workspaces', () => {
    cy.visit('/nonexistent-page');
    cy.wait('@authConfig');
    cy.url().should('include', '/workspaces');
  });
});
