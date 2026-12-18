import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import WorkspaceDetailPage from '../WorkspaceDetailPage';
import type { Workspace } from '../../types';

// The pages of the other resources are not what is under test here.
jest.mock('../SandboxListPage', () => ({
  __esModule: true,
  default: () => <div data-testid="sandbox-list" />,
}));
jest.mock('../ProviderListPage', () => ({
  __esModule: true,
  default: () => <div data-testid="provider-list" />,
}));
jest.mock('../MemberListPage', () => ({
  __esModule: true,
  default: () => <div data-testid="member-list" />,
}));
jest.mock('../../components/TemplatesTab', () => ({
  __esModule: true,
  default: () => <div data-testid="templates-tab" />,
}));
jest.mock('../../components/provider/ProfilesTab', () => ({
  __esModule: true,
  default: () => <div data-testid="profiles-tab" />,
}));

jest.mock('../../api/providers', () => ({
  useProviders: jest.fn(() => ({ data: [] })),
}));
jest.mock('../../api/sandboxes', () => ({
  useSandboxes: jest.fn(() => ({ data: [] })),
}));
jest.mock('../../api/templates', () => ({
  useTemplates: jest.fn(() => ({ data: [] })),
}));
jest.mock('../../api/workspaces', () => ({
  useWorkspace: jest.fn(),
  useMembers: jest.fn(() => ({ data: [] })),
}));
jest.mock('../../slots', () => ({
  useSlots: jest.fn(() => ({})),
}));

import { useWorkspace } from '../../api/workspaces';
const mockUseWorkspace = useWorkspace as jest.Mock;

const createdAtMs = Date.UTC(2026, 8, 30, 12, 0, 0);

const workspace: Workspace = {
  metadata: {
    id: '0b9d2f6e-6f0f-4b0b-9c40-3d1f8a9f6a11',
    name: 'team-a',
    labels: { env: 'staging', owner: 'ml' },
    createdAtMs,
    resourceVersion: 7,
  },
  phase: 'ACTIVE',
};

const Location: React.FC = () => {
  const location = useLocation();
  return (
    <div data-testid="location">{location.pathname + location.search}</div>
  );
};

type PageProps = React.ComponentProps<typeof WorkspaceDetailPage>;

// The page of one of a workspace's things, at the URL the navigation leads
// to it by.
const renderSection = (
  section: NonNullable<PageProps['section']>,
  props: Partial<PageProps> = {},
  search = '',
) =>
  render(
    <MemoryRouter
      initialEntries={[`/workspaces/team-a/${section}${search}`]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route
          path={`/workspaces/:workspace/${section}`}
          element={
            <WorkspaceDetailPage
              workspace="team-a"
              section={section}
              {...props}
            />
          }
        />
        <Route path="*" element={null} />
      </Routes>
      <Location />
    </MemoryRouter>,
  );

describe('WorkspaceDetailPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseWorkspace.mockReturnValue({
      isLoading: false,
      isError: false,
      data: workspace,
    });
  });

  // Each thing of a workspace is a page of its own: its name as the heading,
  // the workspace beside it, and that thing's list.
  it.each([
    ['sandboxes', 'Sandboxes', 'sandbox-list'],
    ['providers', 'Providers', 'provider-list'],
    ['templates', 'Templates', 'templates-tab'],
    ['members', 'Members', 'member-list'],
  ] as const)('shows the %s of the workspace', (section, title, testId) => {
    renderSection(section);

    expect(
      screen.getByRole('heading', { level: 1, name: title }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('workspace-name')).toHaveTextContent('team-a');
    expect(screen.getByTestId(testId)).toBeInTheDocument();
    // And nothing of the others.
    for (const other of ['sandbox-list', 'member-list', 'templates-tab']) {
      if (other !== testId) {
        expect(screen.queryByTestId(other)).not.toBeInTheDocument();
      }
    }
  });

  // A provider is made from a profile, so the two are managed on one page.
  // Which of the two is open is in the URL, so that a link can say.
  it('shows the providers alone, with no profiles tab', () => {
    renderSection('providers');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.queryByTestId('profiles-tab')).not.toBeInTheDocument();
  });

  it('gives the provider profiles a page of their own', () => {
    renderSection('profiles');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Provider profiles' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('profiles-tab')).toBeInTheDocument();
  });

  it('sends the old profiles tab to the profiles page', () => {
    renderSection('providers', {}, '?tab=profiles');
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/workspaces/team-a/profiles',
    );
  });

  // The ID, resource version and creation time are the gateway's
  // bookkeeping; the Workspaces list has the labels and the age.
  it('shows no workspace metadata on the members page', () => {
    renderSection('members');
    expect(screen.queryByTestId('workspace-details')).not.toBeInTheDocument();
  });

  it('does not repeat the workspace details on the other pages', () => {
    renderSection('sandboxes');
    expect(screen.queryByTestId('workspace-details')).not.toBeInTheDocument();
  });

  it('shows the error when the workspace cannot be loaded', () => {
    mockUseWorkspace.mockReturnValue({
      isLoading: false,
      isError: true,
      error: new Error("workspace 'team-a' not found"),
      refetch: jest.fn(),
    });
    renderSection('sandboxes');

    expect(
      screen.getByText("Couldn't load workspace team-a"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("workspace 'team-a' not found"),
    ).toBeInTheDocument();
  });

  it('tells someone who is not a member how to become one', () => {
    mockUseWorkspace.mockReturnValue({
      isLoading: false,
      isError: true,
      error: Object.assign(new Error('permission denied'), { status: 403 }),
      refetch: jest.fn(),
    });
    renderSection('sandboxes');

    expect(screen.getByTestId('workspace-not-member')).toHaveTextContent(
      "You're not a member of team-a",
    );
    expect(screen.queryByTestId('sandbox-list')).not.toBeInTheDocument();
  });
});
