import { useEffect, useRef, useState } from 'react';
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
  Spinner,
  Stack,
  StackItem,
  TextArea,
  TextInput,
} from '@patternfly/react-core';
import { TAB_CONTENT_HEIGHT, TERMINAL_FONT_SIZE } from '../../constants';
import { Terminal } from '@xterm/xterm';
import type { ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { getApiBasePath } from '../../api/client';
import { useTheme } from '../../app/theme';
import type { Theme } from '../../app/theme';
import FieldHelp from '../FieldHelp';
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
  // What the first session runs instead of the default shell, one argument
  // to an entry. It is shown in the options, where it can be changed.
  initialCommand?: string[];
  // What the sandbox was made to run, offered as a button: a click starts a
  // session on it. It is never started without one, since whoever opens the
  // tab may not be who chose it.
  suggested?: { name: string; command: string[] };
};

const SandboxTerminalTab: React.FC<SandboxTerminalTabProps> = ({
  workspace,
  sandboxName,
  initialCommand,
  suggested,
}) => {
  const termRef = useRef<HTMLDivElement>(null);
  // The terminal of the session that is open, so that a theme toggle can
  // recolour it where it stands instead of cutting the session to rebuild it.
  const terminalRef = useRef<Terminal | null>(null);
  const { theme } = useTheme();
  const colours = TERM_COLOURS[theme];
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  // The socket closed without saying how the session ended: a proxy that
  // timed out, a BFF that went away, a network that dropped.
  const [isCut, setCut] = useState(false);
  // Closes the socket and disposes the terminal of the session that is open.
  const sessionCleanupRef = useRef<(() => void) | null>(null);

  // The options form. They apply to the next session; the one that is open
  // keeps what it started with (startRef).
  const [options, setOptions] = useState<TerminalSessionOptions>(() =>
    initialCommand?.length
      ? {
          ...DEFAULT_TERMINAL_SESSION_OPTIONS,
          commandText: initialCommand.join('\n'),
        }
      : DEFAULT_TERMINAL_SESSION_OPTIONS,
  );
  const [optionsExpanded, setOptionsExpanded] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const startRef = useRef<TerminalStartMessage>(
    initialCommand?.length
      ? { type: 'start', command: initialCommand }
      : { type: 'start' },
  );

  const disconnect = () => {
    sessionCleanupRef.current?.();
    sessionCleanupRef.current = null;
  };

  const connect = () => {
    if (!termRef.current) {
      return;
    }
    disconnect();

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
      ws.send(JSON.stringify(startRef.current));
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
    connect();
    return disconnect;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace, sandboxName]);

  // Toggling the theme recolours the session that is open. Reconnecting for
  // it would throw away whatever is on the screen and whatever is running.
  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.options.theme = colours;
    }
  }, [colours]);

  const startSession = () => {
    const { message, error: startError } = terminalStartMessage(options);
    if (startError) {
      setOptionsError(startError);
      return;
    }
    setOptionsError(null);
    startRef.current = message;
    connect();
  };

  const startSuggested = () => {
    if (!suggested) return;
    setOptions({ ...options, commandText: suggested.command.join('\n') });
    setOptionsError(null);
    startRef.current = { type: 'start', command: suggested.command };
    connect();
  };

  const unsplit = isUnsplitCommand(parseCommand(options.commandText));

  return (
    <Stack hasGutter>
      {suggested && (
        <StackItem>
          <Button
            variant="secondary"
            onClick={startSuggested}
            data-testid="terminal-start-suggested"
          >
            Start {suggested.name}
          </Button>
        </StackItem>
      )}
      <StackItem>
        <ExpandableSection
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
            <FormGroup
              label="Command"
              labelHelp={
                <FieldHelp label="Command">
                  What the session runs, like the command of{' '}
                  <code>openshell sandbox exec</code>. It isn&apos;t parsed by a
                  shell. In an image without bash, use /bin/sh.
                </FieldHelp>
              }
              fieldId="terminal-command"
            >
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
                      This is one argument with spaces in it. Put each argument
                      on its own line.
                    </HelperTextItem>
                  ) : (
                    <HelperTextItem>
                      Optional. One argument per line; leave empty to run
                      /bin/bash.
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
                      'Optional. For this session only. For API keys and tokens, attach a provider instead.'}
                  </HelperTextItem>
                </HelperText>
              </FormHelperText>
            </FormGroup>
            <FormGroup fieldId="terminal-no-login-shell">
              <Checkbox
                id="terminal-no-login-shell"
                data-testid="terminal-no-login-shell"
                label="Skip shell startup files"
                description="Runs the command without sourcing the login and profile files, which make tool environments such as a Python virtualenv available."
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
                data-testid="terminal-start-session"
              >
                Start new session
              </Button>
            </ActionGroup>
          </Form>
        </ExpandableSection>
      </StackItem>
      {error && (
        <StackItem>
          <Alert
            variant="danger"
            isInline
            title="Terminal error"
            data-testid="terminal-error"
            actionLinks={
              <Button variant="link" onClick={connect}>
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
              <Button variant="link" onClick={connect}>
                Reconnect
              </Button>
            }
          >
            The connection closed before the session reported how it ended.
            Whatever was running in it may have stopped.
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
              <Button variant="link" onClick={connect}>
                Reconnect
              </Button>
            }
          />
        </StackItem>
      )}
      {!connected && !error && !isCut && exitCode === null && (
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
          style={{
            height: TAB_CONTENT_HEIGHT,
            backgroundColor: colours.background,
            borderRadius: 'var(--pf-t--global--border--radius--small)',
            padding: 'var(--pf-t--global--spacer--xs)',
          }}
        />
      </StackItem>
      <StackItem>
        <Content component="small">
          {connected ? 'Connected' : 'Disconnected'}
        </Content>
      </StackItem>
    </Stack>
  );
};

export default SandboxTerminalTab;
