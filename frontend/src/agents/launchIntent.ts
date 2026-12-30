import type { TerminalStartMessage } from '../utils/terminalSession';

// Nonsecret, tab-local one-time handoff. Nothing goes in the URL or browser
// storage; refresh intentionally loses the auto-start instruction.
const pending = new Map<string, TerminalStartMessage>();
const keyOf = (workspace: string, sandbox: string) =>
  `${workspace}\0${sandbox}`;

export const queueAgentLaunch = (
  workspace: string,
  sandbox: string,
  message: TerminalStartMessage,
): void => {
  pending.set(keyOf(workspace, sandbox), message);
};

export const takeAgentLaunch = (
  workspace: string,
  sandbox: string,
): TerminalStartMessage | undefined => {
  const key = keyOf(workspace, sandbox);
  const message = pending.get(key);
  pending.delete(key);
  return message;
};
