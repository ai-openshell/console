import { interceptAll } from '../support/intercepts';

describe('Gateway Overview', () => {
  beforeEach(() => {
    interceptAll();
    cy.login();
    cy.visit('/gateway');
    cy.wait('@authConfig');
    cy.wait('@whoami');
    cy.wait('@gateway');
  });

  it('displays gateway page heading', () => {
    cy.contains('h1', 'Gateway').should('be.visible');
  });

  // The masthead says nothing about the gateway; the page does.
  it('shows no gateway status in the masthead', () => {
    cy.get('header').within(() => {
      cy.contains('Gateway status').should('not.exist');
      cy.contains('Platform admin').should('not.exist');
    });
    cy.get('[data-testid="gateway-health-alert"]').should('not.exist');
  });

  // Every signed-in user learns that the gateway is down, above the page.
  it('raises an alert above the page when the gateway is unreachable', () => {
    cy.intercept('GET', '/api/v1/gateway/compatibility', {
      statusCode: 502,
      body: {
        code: 'gateway_unavailable',
        message: 'OpenShell gateway is unreachable',
      },
    }).as('compatibilityError');
    cy.visit('/workspaces/default/sandboxes');
    cy.wait('@compatibilityError');
    cy.get('[data-testid="gateway-health-alert"]')
      .should('be.visible')
      .and('contain.text', "Can't reach the OpenShell gateway");
  });

  // On a gateway where nothing runs yet, the page leads to the first sandbox,
  // starting with a provider profile, which a new gateway has none of.
  it('walks a new gateway from importing a profile to a sandbox', () => {
    cy.intercept(
      { method: 'GET', pathname: '/api/v1/sandboxes' },
      {
        statusCode: 200,
        body: [],
      },
    ).as('noSandboxes');
    cy.intercept('GET', '/api/v1/providers', {
      statusCode: 200,
      body: [],
    }).as('noProviders');
    cy.visit('/gateway');
    cy.wait('@noSandboxes');
    cy.wait('@noProviders');
    cy.wait('@listPlatformProviderProfiles');

    cy.get('[data-testid="gateway-get-started"]').within(() => {
      cy.contains('h2', 'Get started').should('be.visible');
      cy.get('[data-testid="get-started-provider-link"]').should(
        'have.attr',
        'href',
        '/workspaces/default/providers',
      );
      cy.get('[data-testid="get-started-sandbox-link"]').should(
        'have.attr',
        'href',
        '/workspaces/default/create-sandbox',
      );
      cy.get('[data-testid="get-started-profile-link"]').click();
    });
    cy.url().should('match', /\/provider-profiles$/);
    cy.get('[data-testid="import-profiles-empty"]').should('be.visible');
  });

  // Needs attention stays on the page for platform admins.
  it('keeps Needs attention', () => {
    cy.get(
      '[data-testid="gateway-all-clear"], [data-testid="gateway-attention"]',
    )
      .should('be.visible')
      .and('contain.text', 'Needs attention');
  });

  // The status the gateway reports for itself sits with its version.
  it('shows the status the gateway reports', () => {
    cy.get('[data-testid="gateway-facts"]').within(() => {
      cy.get('[data-testid="gateway-status"]').should(
        'contain.text',
        'HEALTHY',
      );
    });
  });

  it('shows gateway version', () => {
    cy.get('[data-testid="gateway-version"]')
      .should('be.visible')
      .and('contain.text', 'Gateway version: 0.0.92');
  });

  it('shows compute drivers table', () => {
    cy.get('[data-testid="gateway-drivers-card"]').within(() => {
      cy.contains('Compute drivers').should('be.visible');
      cy.get('table').should('be.visible');
      cy.contains('podman').should('be.visible');
      cy.contains('5.4.2').should('be.visible');
    });
  });

  it('shows error state when gateway is unreachable', () => {
    cy.intercept('GET', '/api/v1/gateway', {
      statusCode: 502,
      body: { code: 'UNAVAILABLE', message: 'Gateway unreachable' },
    }).as('gatewayError');

    cy.visit('/gateway');
    cy.wait('@gatewayError');
    cy.contains('Cannot reach the OpenShell gateway').should('be.visible');
    cy.contains('Retry').should('be.visible');
  });
});
