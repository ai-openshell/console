import {
  defaultWorkspace,
  scopeOfLocation,
  sectionOfLegacyTab,
  sectionPath,
} from '../workspaceScope';

describe('scopeOfLocation', () => {
  it.each([
    ['/workspaces/team-a/sandboxes', 'team-a', 'sandboxes'],
    ['/workspaces/team-a/sandboxes/agent-1', 'team-a', 'sandboxes'],
    ['/workspaces/team-a/providers/claude', 'team-a', 'providers'],
    ['/workspaces/team-a/proposals', 'team-a', 'proposals'],
    ['/workspaces/team-a/members', 'team-a', 'members'],
    // Creating a sandbox is part of Sandboxes, and the bare URL leads there.
    ['/workspaces/team-a/create-sandbox', 'team-a', 'sandboxes'],
    ['/workspaces/team-a', 'team-a', 'sandboxes'],
    ['/workspaces/team%20b/services', 'team b', 'services'],
    // A workspace may be named like a section, or like a platform page.
    ['/workspaces/sandboxes/templates', 'sandboxes', 'templates'],
    ['/workspaces/all-workspaces/sandboxes', 'all-workspaces', 'sandboxes'],
  ])('reads %s as a workspace and a section', (path, workspace, section) => {
    expect(scopeOfLocation(path)).toEqual({ workspace, section });
  });

  it.each([
    ['/gateway'],
    ['/workspaces'],
    ['/provider-profiles'],
    ['/'],
    ['/sandboxes'],
  ])('reads %s as belonging to no workspace', (path) => {
    expect(scopeOfLocation(path)).toEqual({});
  });
});

describe('sectionPath', () => {
  it('is under the workspace, with its name encoded', () => {
    expect(sectionPath('team b', 'providers')).toBe(
      '/workspaces/team%20b/providers',
    );
  });
});

describe('the old one-page workspace view', () => {
  it.each([
    [null, 'sandboxes', ''],
    ['providers', 'providers', ''],
    ['profiles', 'profiles', ''],
    ['members', 'members', ''],
    ['nonsense', 'sandboxes', ''],
  ])('leads ?tab=%s to its page', (tab, section, search) => {
    expect(sectionOfLegacyTab(tab)).toEqual({ section, search });
  });
});

describe('defaultWorkspace', () => {
  it('is the one last worked in while it exists, else the first', () => {
    expect(defaultWorkspace(['a', 'b'], 'b')).toBe('b');
    expect(defaultWorkspace(['a', 'b'], 'gone')).toBe('a');
    expect(defaultWorkspace(['a', 'b'], undefined)).toBe('a');
    expect(defaultWorkspace([], 'b')).toBeUndefined();
  });
});
