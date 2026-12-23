import { act, fireEvent, render, screen } from '@testing-library/react';
import SandboxTerminalTab from '../sandbox/SandboxTerminalTab';
import { queueAgentLaunch } from '../../agents/launchIntent';
import { STARTERS } from '../../agents/starters';
import { BINDINGS, resolveChoice } from '../../agents/catalog';

const disposed: number[] = [];
let terminals = 0;

jest.mock('@xterm/xterm/css/xterm.css', () => ({}), { virtual: true });
jest.mock('@xterm/xterm', () => ({
  Terminal: jest.fn().mockImplementation(() => {
    const id = ++terminals;
    return {
      cols: 80,
      rows: 24,
      // The real terminal's live settings, which the tab writes the theme
      // into when the theme is toggled.
      options: {},
      loadAddon: jest.fn(),
      open: jest.fn(),
      write: jest.fn(),
      onData: jest.fn(),
      onResize: jest.fn(),
      dispose: () => disposed.push(id),
    };
  }),
}));
jest.mock('@xterm/addon-fit', () => ({
  FitAddon: jest.fn().mockImplementation(() => ({ fit: jest.fn() })),
}));
jest.mock('@xterm/addon-web-links', () => ({
  WebLinksAddon: jest.fn().mockImplementation(() => ({})),
}));

// The socket the tab opens, driven by hand.
class FakeSocket {
  static OPEN = 1;
  static sockets: FakeSocket[] = [];
  readyState = 0;
  binaryType = '';
  sent: unknown[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.sockets.push(this);
  }
  send(data: unknown) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
}

const lastSocket = () => FakeSocket.sockets[FakeSocket.sockets.length - 1];

beforeEach(() => {
  FakeSocket.sockets = [];
  disposed.length = 0;
  terminals = 0;
  Object.defineProperty(window, 'WebSocket', {
    writable: true,
    value: FakeSocket,
  });
  Object.defineProperty(window, 'ResizeObserver', {
    writable: true,
    value: class {
      observe() {}
      disconnect() {}
    },
  });
});

const renderTab = () =>
  render(
    <SandboxTerminalTab
      workspace="team a"
      sandboxName="agent-1"
      phase="READY"
    />,
  );

const renderAgentTab = (phase: 'READY' | 'STOPPED' | 'STARTING' = 'READY') =>
  render(
    <SandboxTerminalTab
      workspace="team a"
      sandboxName="agent-1"
      phase={phase}
      agentChoice={resolveChoice(
        STARTERS[0].id,
        BINDINGS[0].id,
        BINDINGS[0].defaultModelId,
      )}
    />,
  );

describe('SandboxTerminalTab', () => {
  it('waits for provider verification before consuming the one-click launch', () => {
    const environment = { OPENCODE_CONFIG_CONTENT: '{"model":"test"}' };
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
      environment,
    });
    const { rerender } = render(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentPending
      />,
    );
    expect(FakeSocket.sockets).toHaveLength(0);
    rerender(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentChoice={resolveChoice(
          STARTERS[0].id,
          BINDINGS[0].id,
          BINDINGS[0].defaultModelId,
        )}
      />,
    );
    expect(FakeSocket.sockets).toHaveLength(1);
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([
      JSON.stringify({ type: 'start', command: ['opencode'], environment }),
    ]);
  });

  it('discards queued agent launches when the attached provider is unverified', () => {
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
      environment: { OPENCODE_CONFIG_CONTENT: '{"model":"test"}' },
    });
    render(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentUnavailable
      />,
    );
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([JSON.stringify({ type: 'start' })]);
    expect(screen.getByTestId('agent-unavailable')).toBeInTheDocument();
    expect(
      screen.queryByTestId('terminal-start-agent'),
    ).not.toBeInTheDocument();
  });

  it('does not send an agent start if verification is lost before the socket opens', () => {
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
    });
    const { rerender } = renderAgentTab();
    const pending = lastSocket();
    rerender(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentUnavailable
      />,
    );
    act(() => pending.open());
    expect(pending.sent).toEqual([]);
    expect(pending.closed).toBe(true);
    expect(screen.getByTestId('terminal-error')).toHaveTextContent('agent');
  });

  it('sends a queued launch once after a poll interrupts socket setup', () => {
    const launch = { type: 'start' as const, command: ['opencode'] };
    queueAgentLaunch('team a', 'agent-1', launch);
    const choice = resolveChoice(
      STARTERS[0].id,
      BINDINGS[0].id,
      BINDINGS[0].defaultModelId,
    );
    const props = {
      workspace: 'team a',
      sandboxName: 'agent-1',
      phase: 'READY' as const,
    };
    const { rerender } = render(
      <SandboxTerminalTab {...props} agentChoice={choice} />,
    );
    const interrupted = lastSocket();
    rerender(<SandboxTerminalTab {...props} agentPending />);
    act(() => interrupted.open());
    expect(interrupted.closed).toBe(true);
    expect(interrupted.sent).toEqual([]);

    rerender(<SandboxTerminalTab {...props} agentChoice={choice} />);
    expect(FakeSocket.sockets).toHaveLength(2);
    const retried = lastSocket();
    act(() => retried.open());
    expect(retried.sent).toEqual([JSON.stringify(launch)]);
    act(() => interrupted.open());
    expect(interrupted.sent).toEqual([]);
    rerender(<SandboxTerminalTab {...props} agentPending />);
    rerender(<SandboxTerminalTab {...props} agentChoice={choice} />);
    expect(FakeSocket.sockets).toHaveLength(2);
  });

  it('discards an interrupted launch when verification rejects the provider', () => {
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
    });
    const choice = resolveChoice(
      STARTERS[0].id,
      BINDINGS[0].id,
      BINDINGS[0].defaultModelId,
    );
    const props = {
      workspace: 'team a',
      sandboxName: 'agent-1',
      phase: 'READY' as const,
    };
    const { rerender } = render(
      <SandboxTerminalTab {...props} agentChoice={choice} />,
    );
    const interrupted = lastSocket();
    rerender(<SandboxTerminalTab {...props} agentPending />);
    act(() => interrupted.open());
    rerender(<SandboxTerminalTab {...props} agentUnavailable />);
    expect(FakeSocket.sockets).toHaveLength(2);
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([JSON.stringify({ type: 'start' })]);
    rerender(<SandboxTerminalTab {...props} agentChoice={choice} />);
    expect(FakeSocket.sockets).toHaveLength(2);
  });

  it('does not retry a queued launch after a socket error before sending', () => {
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
    });
    const { rerender } = renderAgentTab();
    act(() => lastSocket().onerror?.());
    expect(screen.getByTestId('terminal-error')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([JSON.stringify({ type: 'start' })]);
    rerender(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentPending
      />,
    );
    rerender(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentChoice={resolveChoice(
          STARTERS[0].id,
          BINDINGS[0].id,
          BINDINGS[0].defaultModelId,
        )}
      />,
    );
    expect(FakeSocket.sockets).toHaveLength(2);
  });

  it('does not replace an open shell when attached-provider verification restarts', () => {
    const choice = resolveChoice(
      STARTERS[0].id,
      BINDINGS[0].id,
      BINDINGS[0].defaultModelId,
    );
    const props = {
      workspace: 'team a',
      sandboxName: 'agent-1',
      phase: 'READY' as const,
    };
    const { rerender } = render(
      <SandboxTerminalTab {...props} agentChoice={choice} />,
    );
    const shell = lastSocket();
    act(() => shell.open());
    rerender(<SandboxTerminalTab {...props} agentPending />);
    expect(shell.closed).toBe(false);
    expect(FakeSocket.sockets).toHaveLength(1);
    rerender(<SandboxTerminalTab {...props} agentChoice={choice} />);
    expect(shell.closed).toBe(false);
    expect(FakeSocket.sockets).toHaveLength(1);
  });

  it('does not replace an open agent when its provider becomes unavailable', () => {
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
    });
    const { rerender } = renderAgentTab();
    const agent = lastSocket();
    act(() => agent.open());
    rerender(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentPending
      />,
    );
    rerender(
      <SandboxTerminalTab
        workspace="team a"
        sandboxName="agent-1"
        phase="READY"
        agentUnavailable
      />,
    );
    expect(agent.closed).toBe(false);
    expect(FakeSocket.sockets).toHaveLength(1);
    expect(screen.getByTestId('agent-unavailable')).toBeInTheDocument();
  });

  it('starts an agent once and leaves reconnect as a shell unless explicitly requested', () => {
    const environment = { OPENCODE_CONFIG_CONTENT: '{"model":"test"}' };
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
      environment,
    });
    renderAgentTab();
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([
      JSON.stringify({ type: 'start', command: ['opencode'], environment }),
    ]);
    act(() => lastSocket().onclose?.({ reason: '' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([JSON.stringify({ type: 'start' })]);
    fireEvent.click(screen.getByTestId('terminal-start-agent'));
    fireEvent.click(screen.getByTestId('terminal-confirm-replace'));
    act(() => lastSocket().open());
    expect(JSON.parse(lastSocket().sent[0] as string).command).toEqual([
      'opencode',
    ]);
  });

  it('confirms before replacing an active shell or OpenCode session, but cancellation leaves it alone', () => {
    renderAgentTab();
    const first = lastSocket();
    act(() => first.open());
    const button = screen.getByRole('button', { name: 'Start OpenCode' });
    expect(screen.getByTestId('terminal-options')).toHaveClass('pf-v6-u-mt-xs');
    fireEvent.click(button);
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Unsaved work in the current session may be lost',
    );
    expect(first.closed).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(first.closed).toBe(false);
    fireEvent.click(button);
    fireEvent.click(screen.getByTestId('terminal-confirm-replace'));
    const pending = lastSocket();
    expect(first.closed).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Starting OpenCode…' }),
    ).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByTestId('terminal-start-agent'));
    expect(FakeSocket.sockets).toHaveLength(2);
    act(() => pending.open());

    const newSession = screen.getByRole('button', {
      name: 'New OpenCode session',
    });
    expect(
      screen.queryByText(/Unsaved work in it may be lost/),
    ).not.toBeInTheDocument();
    fireEvent.click(newSession);
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Unsaved work in the current session may be lost',
    );
    expect(pending.closed).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(pending.closed).toBe(false);
    expect(FakeSocket.sockets).toHaveLength(2);

    fireEvent.click(newSession);
    fireEvent.click(screen.getByTestId('terminal-confirm-replace'));
    expect(pending.closed).toBe(true);
    expect(FakeSocket.sockets).toHaveLength(3);
    const replacement = lastSocket();
    act(() => pending.onclose?.({ reason: '0' }));
    expect(screen.queryByTestId('terminal-exit')).not.toBeInTheDocument();
    act(() => replacement.open());
    expect(JSON.parse(replacement.sent[0] as string).command).toEqual([
      'opencode',
    ]);
    expect(
      screen.getByRole('button', { name: 'New OpenCode session' }),
    ).toBeEnabled();
    act(() => replacement.onclose?.({ reason: '0' }));
    expect(
      screen.getByRole('button', { name: 'Start OpenCode' }),
    ).toBeEnabled();
  });

  it('confirms before replacing a custom command with OpenCode', () => {
    renderAgentTab();
    act(() => lastSocket().open());
    fireEvent.click(screen.getByRole('button', { name: 'Session options' }));
    fireEvent.change(screen.getByTestId('terminal-command-input'), {
      target: { value: '/bin/sh' },
    });
    fireEvent.click(screen.getByTestId('terminal-start-session'));
    const custom = lastSocket();
    act(() => custom.open());
    fireEvent.click(screen.getByRole('button', { name: 'Start OpenCode' }));
    expect(custom.closed).toBe(false);
    fireEvent.click(screen.getByTestId('terminal-confirm-replace'));
    expect(custom.closed).toBe(true);
  });

  it('waits for READY before consuming a queued launch or opening a terminal', async () => {
    queueAgentLaunch('team a', 'agent-1', {
      type: 'start',
      command: ['opencode'],
    });
    const { rerender } = renderAgentTab('STOPPED');
    const button = screen.getByRole('button', { name: 'Start OpenCode' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('terminal-options')).toHaveClass('pf-v6-u-mt-xs');
    expect(
      screen.getByText('Start the sandbox to open a terminal.'),
    ).toBeInTheDocument();
    fireEvent.focus(button);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'The sandbox must be running before you can start OpenCode.',
    );
    fireEvent.blur(button);
    fireEvent.mouseEnter(button);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'The sandbox must be running before you can start OpenCode.',
    );
    fireEvent.click(button);
    expect(FakeSocket.sockets).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Session options' }));
    expect(screen.getByTestId('terminal-start-session')).toBeDisabled();

    const atPhase = (phase: 'READY' | 'STOPPED' | 'STARTING') =>
      rerender(
        <SandboxTerminalTab
          workspace="team a"
          sandboxName="agent-1"
          phase={phase}
          agentChoice={resolveChoice(
            STARTERS[0].id,
            BINDINGS[0].id,
            BINDINGS[0].defaultModelId,
          )}
        />,
      );
    atPhase('STARTING');
    expect(FakeSocket.sockets).toHaveLength(0);
    atPhase('READY');
    expect(FakeSocket.sockets).toHaveLength(1);
    const first = lastSocket();
    act(() => first.open());
    expect(JSON.parse(first.sent[0] as string).command).toEqual(['opencode']);
    atPhase('STOPPED');
    expect(first.closed).toBe(true);
    expect(
      screen.queryByRole('button', { name: 'New OpenCode session' }),
    ).not.toBeInTheDocument();
    atPhase('READY');
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([JSON.stringify({ type: 'start' })]);
  });

  it('reconnects to a shell after an agent socket fails before opening', () => {
    renderAgentTab();
    act(() => lastSocket().open());
    fireEvent.click(screen.getByRole('button', { name: 'Start OpenCode' }));
    fireEvent.click(screen.getByTestId('terminal-confirm-replace'));
    act(() => lastSocket().onclose?.({ reason: '' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    act(() => lastSocket().open());
    expect(lastSocket().sent).toEqual([JSON.stringify({ type: 'start' })]);
  });
  // xterm's default ANSI white and bright white are white: on the light
  // theme's white background they would be no text at all. The light theme
  // brings all sixteen colours, each dark enough to read on white.
  it('gives the light theme a full ANSI palette that reads on white', () => {
    const { Terminal } = jest.requireMock('@xterm/xterm') as {
      Terminal: jest.Mock;
    };
    renderTab();
    const theme = Terminal.mock.calls[Terminal.mock.calls.length - 1][0]
      .theme as Record<string, string>;
    expect(theme.background).toBe('#ffffff');
    const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta'];
    const palette = [...names, 'cyan', 'white'].flatMap((name) => [
      name,
      `bright${name[0].toUpperCase()}${name.slice(1)}`,
    ]);
    // Relative luminance, as WCAG defines it.
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const name of palette) {
      expect(theme[name]).toMatch(/^#[0-9a-f]{6}$/);
      // At least 4.5:1 against white.
      expect(1.05 / (luminance(theme[name]) + 0.05)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it('opens the default shell with a start message and nothing else in the URL', () => {
    renderTab();
    const socket = lastSocket();
    expect(socket.url).toContain(
      '/api/v1/workspaces/team%20a/sandboxes/agent-1/terminal?cols=80&rows=24&start=message',
    );

    act(() => socket.open());
    expect(socket.sent).toEqual([JSON.stringify({ type: 'start' })]);
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('starts a new session with the chosen command, directory, environment and login-shell option', () => {
    renderTab();
    const first = lastSocket();
    act(() => first.open());

    fireEvent.click(screen.getByRole('button', { name: 'Session options' }));
    fireEvent.change(screen.getByTestId('terminal-command-input'), {
      target: { value: '/bin/sh\n-l' },
    });
    fireEvent.change(screen.getByTestId('terminal-workdir-input'), {
      target: { value: '/sandbox' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
    fireEvent.change(screen.getByTestId('terminal-env-key-0'), {
      target: { value: 'MODE' },
    });
    fireEvent.change(screen.getByTestId('terminal-env-value-0'), {
      target: { value: 'ci' },
    });
    fireEvent.click(screen.getByTestId('terminal-no-login-shell'));
    fireEvent.click(screen.getByTestId('terminal-start-session'));

    // The session that was open is closed and its terminal disposed.
    expect(first.closed).toBe(true);
    expect(disposed).toEqual([1]);

    const second = lastSocket();
    expect(second).not.toBe(first);
    // The options are not in the URL.
    expect(second.url).not.toContain('MODE');
    expect(second.url).not.toContain('sandbox%2F');
    act(() => second.open());
    expect(second.sent).toEqual([
      JSON.stringify({
        type: 'start',
        command: ['/bin/sh', '-l'],
        workdir: '/sandbox',
        environment: { MODE: 'ci' },
        noLoginShell: true,
      }),
    ]);
  });

  it('does not start a session while a variable has a value and no name', () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: 'Session options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
    fireEvent.change(screen.getByTestId('terminal-env-value-0'), {
      target: { value: 'orphan' },
    });
    fireEvent.click(screen.getByTestId('terminal-start-session'));

    expect(FakeSocket.sockets).toHaveLength(1);
    expect(screen.getByTestId('terminal-env-help')).toHaveTextContent(
      'Every value needs a name',
    );
  });

  it('warns when a whole command line was typed on one line', () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: 'Session options' }));
    fireEvent.change(screen.getByTestId('terminal-command-input'), {
      target: { value: 'ls -la /tmp' },
    });
    expect(screen.getByTestId('terminal-command-unsplit')).toBeInTheDocument();
  });

  it('reports the exit code of a session that ran', () => {
    renderTab();
    const socket = lastSocket();
    act(() => socket.open());
    act(() => socket.onclose?.({ reason: '127' }));

    expect(screen.getByTestId('terminal-exit')).toHaveTextContent(
      'Session ended (exit code 127)',
    );
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
  });

  it('shows why a session was refused', () => {
    renderTab();
    const socket = lastSocket();
    act(() => socket.open());
    act(() => socket.onclose?.({ reason: 'failed to open exec stream' }));

    expect(screen.getByTestId('terminal-error')).toHaveTextContent(
      'failed to open exec stream',
    );
    expect(screen.queryByTestId('terminal-exit')).not.toBeInTheDocument();
  });

  it('ignores a replaced session that closes late', () => {
    renderTab();
    const first = lastSocket();
    act(() => first.open());
    fireEvent.click(screen.getByRole('button', { name: 'Session options' }));
    fireEvent.click(screen.getByTestId('terminal-start-session'));
    const second = lastSocket();
    act(() => second.open());

    act(() => first.onclose?.({ reason: '0' }));
    expect(screen.queryByTestId('terminal-exit')).not.toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  // A proxy that timed out, a BFF that went away or a network that dropped
  // closes the socket without a reason. Nothing more arrives on it.
  describe('when the connection closes without saying why', () => {
    const connecting = () => screen.queryByLabelText('Connecting to sandbox');

    it('stops looking as if it were connecting, and says the session was cut', () => {
      renderTab();
      const socket = lastSocket();
      expect(connecting()).toBeInTheDocument();
      act(() => socket.open());

      act(() => socket.onclose?.({ reason: '' }));

      expect(connecting()).not.toBeInTheDocument();
      expect(screen.getByTestId('terminal-cut')).toHaveTextContent(
        'Terminal disconnected',
      );
      expect(screen.getByText('Disconnected')).toBeInTheDocument();
      expect(screen.queryByTestId('terminal-exit')).not.toBeInTheDocument();
      expect(screen.queryByTestId('terminal-error')).not.toBeInTheDocument();
    });

    it('says the same for a socket that never opened', () => {
      renderTab();
      act(() => lastSocket().onclose?.({ reason: '' }));

      expect(connecting()).not.toBeInTheDocument();
      expect(screen.getByTestId('terminal-cut')).toBeInTheDocument();
    });

    it('offers to reconnect, which starts a session like the one that was cut', () => {
      renderTab();
      const first = lastSocket();
      act(() => first.open());
      act(() => first.onclose?.({ reason: '' }));

      fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));

      const second = lastSocket();
      expect(second).not.toBe(first);
      expect(screen.queryByTestId('terminal-cut')).not.toBeInTheDocument();
      expect(connecting()).toBeInTheDocument();
      act(() => second.open());
      expect(second.sent[0]).toBe(first.sent[0]);
      expect(screen.getByText('Connected')).toBeInTheDocument();
    });

    it('leaves the reason on screen when the connection failed before it closed', () => {
      renderTab();
      const socket = lastSocket();
      act(() => socket.onerror?.());
      act(() => socket.onclose?.({ reason: '' }));

      expect(screen.getByTestId('terminal-error')).toHaveTextContent(
        'Terminal connection failed',
      );
      expect(screen.queryByTestId('terminal-cut')).not.toBeInTheDocument();
    });
  });

  it('offers to reconnect after a session that was refused', () => {
    renderTab();
    const first = lastSocket();
    act(() => first.open());
    act(() => first.onclose?.({ reason: 'failed to open exec stream' }));

    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));

    expect(lastSocket()).not.toBe(first);
    expect(screen.queryByTestId('terminal-error')).not.toBeInTheDocument();
  });
});
