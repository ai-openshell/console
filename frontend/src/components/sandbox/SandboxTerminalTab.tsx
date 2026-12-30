import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActionGroup,
  Alert,
  Bullseye,
  Button,
  Checkbox,
  Content,
  ExpandableSection,
  Form,
  FormGroup,
  FormHelperText,
  HelperText,
  HelperTextItem,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Spinner,
  Stack,
  StackItem,
  TextArea,
  TextInput,
  Tooltip,
} from '@patternfly/react-core';
import { TERMINAL_FONT_SIZE } from '../../constants';
import { Terminal } from '@xterm/xterm';
import type { ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { getApiBasePath } from '../../api/client';
import { starterEnvironment } from '../../agents/agents';
import { takeAgentLaunch } from '../../agents/launchIntent';
import type { AgentChoice } from '../../agents/catalog';
import type { SandboxPhase } from '../../types';
import { useI18n } from '../../i18n';
import { useTheme } from '../../app/theme';
import type { Theme } from '../../app/theme';
import KeyValueEditor from '../KeyValueEditor';
import { isUnsplitCommand, parseCommand } from '../../utils/sandboxOptions';
import {
  DEFAULT_TERMINAL_SESSION_OPTIONS,
  terminalStartMessage,
} from '../../utils/terminalSession';
import type {
  TerminalSessionOptions,
  TerminalStartMessage,
} from '../../utils/terminalSession';
import '@xterm/xterm/css/xterm.css';

// xterm.js theme requires literal color values (rendered on canvas, not CSS),
// so the dashboard's two themes are two literal palettes rather than tokens.
// The dark one keeps xterm's own ANSI colours, which are made for a dark
// background. The light one needs all sixteen: xterm's defaults include a
// white and a bright white, which on a white background are no text at all,
// and pale yellows and cyans that barely read. Its cursor and selection are
// set for the same reason: xterm's defaults for both are white.
const TERM_COLOURS: Record<
  Theme,
  ITheme & { background: string; foreground: string }
> = {
  dark: { background: '#1e1e1e', foreground: '#d4d4d4', cursor: '#d4d4d4' },
  light: {
    background: '#ffffff',
    foreground: '#151515',
    cursor: '#151515',
    cursorAccent: '#ffffff',
    selectionBackground: '#b9d7f5',
    black: '#151515',
    red: '#a30000',
    green: '#2d6a24',
    yellow: '#795600',
    blue: '#004d99',
    magenta: '#7c2a8c',
    cyan: '#005f60',
    white: '#4d4d4d',
    brightBlack: '#6a6e73',
    brightRed: '#c9190b',
    brightGreen: '#3d7317',
    brightYellow: '#8a6200',
    brightBlue: '#0066cc',
    brightMagenta: '#8f3ba3',
    brightCyan: '#007078',
    brightWhite: '#383838',
  },
};

type SandboxTerminalTabProps = {
  workspace: string;
  sandboxName: string;
  phase: SandboxPhase;
  agentChoice?: AgentChoice;
  agentPending?: boolean;
  agentUnavailable?: boolean;
};

type SessionKind = 'shell' | 'custom' | 'agent';

const SandboxTerminalTab: React.FC<SandboxTerminalTabProps> = ({
  workspace,
  sandboxName,
  phase,
  agentChoice,
  agentPending,
  agentUnavailable,
}) => {
  const { t } = useI18n('agents');
  const termRef = useRef<HTMLDivElement>(null);
  // The terminal of the session that is open, so that a theme toggle can
  // recolour it where it stands instead of cutting the session to rebuild it.
  const terminalRef = useRef<Terminal | null>(null);
  const { theme } = useTheme();
  const colours = TERM_COLOURS[theme];
  const [connected, setConnected] = useState(false);
  const [sessionKind, setSessionKind] = useState<SessionKind>('shell');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  // The socket closed without saying how the session ended: a proxy that
  // timed out, a BFF that went away, a network that dropped.
  const [isCut, setCut] = useState(false);
  // Closes the socket and disposes the terminal of the session that is open.
  const sessionCleanupRef = useRef<(() => void) | null>(null);
  // A one-click launch is consumed from the page handoff once, but stays here
  // until its start frame is sent. A provider poll may interrupt socket setup.
  const pendingLaunchRef = useRef<TerminalStartMessage | null>(null);
  // The socket can open after a provider/profile poll has invalidated the
  // choice captured when connect() created it.
  const agentStatusRef = useRef({ allowed: false, pending: false });
  useLayoutEffect(() => {
    agentStatusRef.current = {
      allowed: Boolean(agentChoice && !agentPending && !agentUnavailable),
      pending: Boolean(agentPending),
    };
  }, [agentChoice, agentPending, agentUnavailable]);

  // The options form. They apply to the next session; the one that is open
  // keeps what it started with (startRef).
  const [options, setOptions] = useState<TerminalSessionOptions>(
    DEFAULT_TERMINAL_SESSION_OPTIONS,
  );
  const [optionsExpanded, setOptionsExpanded] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const startRef = useRef<TerminalStartMessage>({ type: 'start' });
  const isReady = phase === 'READY';

  const disconnect = () => {
    sessionCleanupRef.current?.();
    sessionCleanupRef.current = null;
  };

  // The session kind is an instruction we sent, not a guess from a command
  // string (which could also be entered manually in Session options).
  const connect = (kind: SessionKind = 'shell') => {
    if (!isReady || !termRef.current) {
      return;
    }
    disconnect();

    const start = startRef.current;
    // Even a connection that fails before opening must not repeat an agent
    // launch on a later reconnect.
    startRef.current = { type: 'start' };
    setSessionKind(kind);

    setError(null);
    setExitCode(null);
    setCut(false);
    setConnected(false);

    const terminal = new Terminal({
      cursorBlink: false,
      fontSize: TERMINAL_FONT_SIZE,
      lineHeight: 1.35,
      letterSpacing: 0,
      fontFamily: "'JetBrains Mono', var(--pf-t--global--font--family--mono)",
      theme: colours,
    });
    terminalRef.current = terminal;
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.loadAddon(new WebLinksAddon());
    terminal.open(termRef.current);
    fitAddon.fit();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const basePath = getApiBasePath();
    // start=message: the first frame says what to run (see onopen). The
    // options go in a frame, not in this URL, so that environment values
    // stay out of access logs.
    const wsUrl = `${protocol}//${window.location.host}${basePath}/api/v1/workspaces/${encodeURIComponent(workspace)}/sandboxes/${encodeURIComponent(sandboxName)}/terminal?cols=${terminal.cols}&rows=${terminal.rows}&start=message`;

    const ws = new WebSocket(wsUrl);
    // A session that was replaced must not report into the one that
    // replaced it.
    let current = true;

    ws.binaryType = 'arraybuffer';

    ws.onopen = () => {
      if (!current) {
        return;
      }
      if (kind === 'agent' && !agentStatusRef.current.allowed) {
        const retryWhenVerified =
          agentStatusRef.current.pending && pendingLaunchRef.current === start;
        disconnect();
        if (!retryWhenVerified) {
          pendingLaunchRef.current = null;
          setError(t('agentUnavailable'));
        }
        return;
      }
      ws.send(JSON.stringify(start));
      if (kind === 'agent' && pendingLaunchRef.current === start) {
        pendingLaunchRef.current = null;
      }
      setConnected(true);
    };

    ws.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        terminal.write(new Uint8Array(event.data));
      }
    };

    ws.onclose = (event) => {
      if (!current) {
        return;
      }
      if (kind === 'agent' && pendingLaunchRef.current === start) {
        pendingLaunchRef.current = null;
      }
      setConnected(false);
      if (!event.reason) {
        // Nothing more will arrive on this socket, so the tab must not go on
        // looking as if it were still connecting.
        setCut(true);
        return;
      }
      // A session that ran closes with its exit code as the reason; one that
      // was refused closes with why.
      if (/^-?\d+$/.test(event.reason)) {
        setExitCode(parseInt(event.reason, 10));
      } else {
        setError(event.reason);
      }
    };

    ws.onerror = () => {
      if (!current) {
        return;
      }
      if (kind === 'agent' && pendingLaunchRef.current === start) {
        pendingLaunchRef.current = null;
      }
      setError('Terminal connection failed');
      setConnected(false);
    };

    terminal.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(new TextEncoder().encode(data));
      }
    });

    terminal.onResize(({ cols, rows }) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols, rows }));
      }
    });

    const resizeObserver = new ResizeObserver(() => fitAddon.fit());
    resizeObserver.observe(termRef.current);

    sessionCleanupRef.current = () => {
      current = false;
      resizeObserver.disconnect();
      ws.close();
      terminal.dispose();
      if (terminalRef.current === terminal) {
        terminalRef.current = null;
      }
    };
  };

  useEffect(() => {
    // Only sandbox identity and readiness own the socket's lifetime. A
    // provider attachment change must not close a running shell or agent.
    if (!isReady) {
      setConnected(false);
      setConfirmReplace(false);
      setError(null);
      setExitCode(null);
      setCut(false);
    }
    return () => {
      disconnect();
      pendingLaunchRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, sandboxName, isReady]);

  useEffect(() => {
    // Do not consume the one-time launch or open a shell while the profile
    // and attached provider are still being verified.
    if (agentPending || !isReady || sessionCleanupRef.current) return;
    // A queued launch is not authority: a changed provider/profile must not
    // start an agent merely because the creation page queued a terminal frame.
    const launch =
      pendingLaunchRef.current ?? takeAgentLaunch(workspace, sandboxName);
    const verifiedLaunch =
      agentChoice && !agentUnavailable ? launch : undefined;
    pendingLaunchRef.current = verifiedLaunch ?? null;
    startRef.current = verifiedLaunch ?? {
      type: 'start',
    };
    connect(verifiedLaunch ? 'agent' : 'shell');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    workspace,
    sandboxName,
    isReady,
    agentPending,
    agentChoice,
    agentUnavailable,
  ]);

  // Toggling the theme recolours the session that is open. Reconnecting for
  // it would throw away whatever is on the screen and whatever is running.
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.options.theme = colours;
    }
  }, [colours]);

  const startSession = () => {
    if (!isReady) return;
    const { message, error: startError } = terminalStartMessage(options);
    if (startError) {
      setOptionsError(startError);
      return;
    }
    setOptionsError(null);
    pendingLaunchRef.current = null;
    startRef.current = message;
    connect(Object.keys(message).length > 1 ? 'custom' : 'shell');
  };

  const startAgent = () => {
    if (!isReady || !agentStatusRef.current.allowed || !agentChoice) return;
    pendingLaunchRef.current = null;
    startRef.current = {
      type: 'start',
      command: agentChoice.starter.command,
      environment: starterEnvironment(agentChoice),
    };
    connect('agent');
  };

  const unsplit = isUnsplitCommand(parseCommand(options.commandText));
  const agentActive = connected && sessionKind === 'agent';
  const agentStarting =
    sessionKind === 'agent' &&
    !connected &&
    !error &&
    !isCut &&
    exitCode === null;
  const replacingSession = connected;
  const agentName = agentChoice?.starter.displayName ?? '';
  const agentButton = agentChoice && (
    <Button
      variant="secondary"
      onClick={() => {
        if (replacingSession) {
          setConfirmReplace(true);
        } else {
          startAgent();
        }
      }}
      isAriaDisabled={!isReady || agentStarting || confirmReplace}
      data-testid="terminal-start-agent"
    >
      {agentActive
        ? t('newAgentSession', { agent: agentName })
        : agentStarting
          ? t('startingAgent', { agent: agentName })
          : t('startAgent', { agent: agentName })}
    </Button>
  );

  return (
    <Stack hasGutter>
      <StackItem>
        {!isReady && agentButton ? (
          <Tooltip content={t('sandboxMustRun', { agent: agentName })}>
            {agentButton}
          </Tooltip>
        ) : (
          agentButton
        )}
        <ExpandableSection
          className={agentChoice ? 'pf-v6-u-mt-xs' : undefined}
          toggleText="Session options"
          isExpanded={optionsExpanded}
          onToggle={(_event, expanded) => setOptionsExpanded(expanded)}
          data-testid="terminal-options"
        >
          <Form
            onSubmit={(event) => {
              event.preventDefault();
              startSession();
            }}
          >
            <FormGroup label="Command" fieldId="terminal-command">
              <TextArea
                id="terminal-command"
                data-testid="terminal-command-input"
                value={options.commandText}
                onChange={(_event, value) =>
                  setOptions({ ...options, commandText: value })
                }
                rows={2}
                resizeOrientation="vertical"
                className="pf-v6-u-font-family-monospace"
                placeholder="/bin/bash"
              />
              <FormHelperText>
                <HelperText>
                  {unsplit ? (
                    <HelperTextItem
                      variant="warning"
                      data-testid="terminal-command-unsplit"
                    >
                      This is sent as one argument. Put each argument on its own
                      line; no shell splits the command.
                    </HelperTextItem>
                  ) : (
                    <HelperTextItem>
                      What the session runs, one argument per line, like the
                      command of <code>openshell sandbox exec</code>. Leave
                      empty for /bin/bash; use /bin/sh in an image without bash.
                    </HelperTextItem>
                  )}
                </HelperText>
              </FormHelperText>
            </FormGroup>
            <FormGroup label="Working directory" fieldId="terminal-workdir">
              <TextInput
                id="terminal-workdir"
                data-testid="terminal-workdir-input"
                value={options.workdir}
                onChange={(_event, value) =>
                  setOptions({ ...options, workdir: value })
                }
              />
            </FormGroup>
            <FormGroup
              label="Environment variables"
              fieldId="terminal-env"
              role="group"
            >
              <KeyValueEditor
                rows={options.environmentRows}
                onChange={(rows) =>
                  setOptions({ ...options, environmentRows: rows })
                }
                keyPlaceholder="NAME"
                valuePlaceholder="value"
                testIdPrefix="terminal-env"
                itemLabel="Environment variable"
                addLabel="Add variable"
              />
              <FormHelperText>
                <HelperText>
                  <HelperTextItem
                    variant={optionsError ? 'error' : 'default'}
                    data-testid="terminal-env-help"
                  >
                    {optionsError ??
                      'For this session only. Not for API keys or tokens: attach a provider to the sandbox instead.'}
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            </FormGroup>
            <FormGroup fieldId="terminal-no-login-shell">
              <Checkbox
                id="terminal-no-login-shell"
                data-testid="terminal-no-login-shell"
                label="Skip shell startup files"
                description="Runs the command without sourcing the login and profile files. By default they are sourced, so tool environments such as a Python virtualenv are available."
                isChecked={options.noLoginShell}
                onChange={(_event, checked) =>
                  setOptions({ ...options, noLoginShell: checked })
                }
              />
            </FormGroup>
            <ActionGroup>
              <Button
                type="submit"
                variant="secondary"
                isDisabled={!isReady}
                data-testid="terminal-start-session"
              >
                Start new session
              </Button>
            </ActionGroup>
          </Form>
        </ExpandableSection>
        {agentUnavailable && (
          <Alert
            variant="warning"
            isInline
            title={t('agentUnavailable')}
            data-testid="agent-unavailable"
          />
        )}
      </StackItem>
      {!isReady && (
        <StackItem>
          <Alert variant="info" isInline title={t('terminalUnavailable')} />
        </StackItem>
      )}
      {error && (
        <StackItem>
          <Alert
            variant="danger"
            isInline
            title="Terminal error"
            data-testid="terminal-error"
            actionLinks={
              <Button
                variant="link"
                onClick={() => {
                  pendingLaunchRef.current = null;
                  connect();
                }}
                isDisabled={!isReady}
              >
                Reconnect
              </Button>
            }
          >
            {error}
          </Alert>
        </StackItem>
      )}
      {isCut && !error && exitCode === null && (
        <StackItem>
          <Alert
            variant="warning"
            isInline
            title="Terminal disconnected"
            data-testid="terminal-cut"
            actionLinks={
              <Button
                variant="link"
                onClick={() => connect()}
                isDisabled={!isReady}
              >
                Reconnect
              </Button>
            }
          >
            The connection closed without the session saying how it ended. What
            was running in it may have been stopped.
          </Alert>
        </StackItem>
      )}
      {exitCode !== null && (
        <StackItem>
          <Alert
            variant={exitCode === 0 ? 'success' : 'warning'}
            isInline
            title={`Session ended (exit code ${exitCode})`}
            data-testid="terminal-exit"
            actionLinks={
              <Button
                variant="link"
                onClick={() => connect()}
                isDisabled={!isReady}
              >
                Reconnect
              </Button>
            }
          />
        </StackItem>
      )}
      {isReady && !connected && !error && !isCut && exitCode === null && (
        <StackItem>
          <Bullseye>
            <Spinner aria-label="Connecting to sandbox" />
          </Bullseye>
        </StackItem>
      )}
      <StackItem isFilled>
        <div
          ref={termRef}
          data-testid="terminal-container"
          className="pf-v6-u-h-50vh pf-v6-u-p-xs"
        />
      </StackItem>
      <StackItem>
        <Content component="small">
          {connected ? 'Connected' : 'Disconnected'}
        </Content>
      </StackItem>
      <Modal
        variant="small"
        isOpen={confirmReplace}
        onClose={() => setConfirmReplace(false)}
        aria-label={t('replaceSessionTitle')}
      >
        <ModalHeader
          title={t('replaceSessionTitle')}
          titleIconVariant="warning"
        />
        <ModalBody>{t('replaceSessionBody')}</ModalBody>
        <ModalFooter>
          <Button
            variant="primary"
            onClick={() => {
              setConfirmReplace(false);
              startAgent();
            }}
            isDisabled={!isReady}
            data-testid="terminal-confirm-replace"
          >
            {t('confirmNewSession')}
          </Button>
          <Button variant="link" onClick={() => setConfirmReplace(false)}>
            {t('cancelReplace')}
          </Button>
        </ModalFooter>
      </Modal>
    </Stack>
  );
};

export default SandboxTerminalTab;
