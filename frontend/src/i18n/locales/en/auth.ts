export default {
  title: 'OpenShell Dashboard',
  description: 'Admin UI for the OpenShell agent sandboxing gateway.',
  devDisabledTitle: 'Authentication is disabled (dev mode)',
  continueAsDeveloper: 'Continue as developer',
  proxySignInTitle: "This deployment's auth proxy handles sign-in",
  proxySignInBody: 'Reload the page to go to sign-in.',
  sessionLoading: 'Loading session',
  sessionVerifyFailed: "Couldn't verify your session",
  sessionRejectedTitle: 'Session rejected',
  sessionRejectedBody:
    "Sign out, then come back and sign in again. If it's rejected again, contact your administrator.",
  sessionUnknownUnauthorizedBody: "Your session couldn't be verified.",
  sessionSignOut: 'Sign out',
  sessionGatewayUnavailableHelp:
    'Retry in a moment. If it keeps failing, contact your administrator.',
  sessionPermissionDeniedHelp:
    "Ask your administrator to check your access. Once it's granted, sign out and sign in again.",
  sessionBffUnreachable:
    'Check your network connection and retry. If it keeps failing, contact your administrator.',
  requiredTitle: 'Authentication required',
  requiredLead:
    'This deployment needs a signed-in session. For local development, run',
  requiredDevDefault: '(defaults to',
  requiredAuthOn: '). To test with auth on, use',
  requiredDevServerNote:
    "— the Vite dev server isn't behind an auth proxy, so you can't sign in from the browser without",
  requiredProxyNote: 'and a fronting proxy.',
  entitlementTitle: 'Your account has no OpenShell role',
  entitlementBody:
    "You're signed in, but the gateway hasn't granted you an OpenShell role. Ask a platform admin for access, then sign out and sign back in.",
  entitlementSignOut: 'Sign out',
} as const;
