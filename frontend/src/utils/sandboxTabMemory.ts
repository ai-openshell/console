// The tab of a sandbox's page that was open last, per sandbox, so that
// coming back to a sandbox lands where the work on it was left. It is kept
// in the browser alone: storage may be unavailable, and nothing depends on
// it but where the page opens.

const STORAGE_PREFIX = 'openshell.console.sandboxTab:';

const keyOf = (workspace: string, sandboxName: string): string =>
  `${STORAGE_PREFIX}${workspace}/${sandboxName}`;

export const rememberSandboxTab = (
  workspace: string,
  sandboxName: string,
  tab: string,
): void => {
  try {
    window.localStorage.setItem(keyOf(workspace, sandboxName), tab);
  } catch {
    // Nothing to do: the page opens on its default tab next time.
  }
};

export const recallSandboxTab = (
  workspace: string,
  sandboxName: string,
): string | undefined => {
  try {
    return (
      window.localStorage.getItem(keyOf(workspace, sandboxName)) ?? undefined
    );
  } catch {
    return undefined;
  }
};

// The tab a sandbox's page opens on when the address names none: the one
// used last, if the page still has it, else Logs for a sandbox that is
// running, which is what most people open it to see, else Details.
export const initialSandboxTab = (
  remembered: string | undefined,
  available: string[],
  phase: string | undefined,
): string => {
  if (remembered && available.includes(remembered)) return remembered;
  if (phase === 'READY' && available.includes('logs')) return 'logs';
  return 'details';
};
