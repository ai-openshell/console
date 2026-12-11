// The workspace the navigation is in. Almost everything a person does is in
// one workspace (its sandboxes, providers, proposals), so the navigation
// holds one, shows that workspace's things as its entries, and offers a
// switcher above them.

export type NavSection =
  | 'sandboxes'
  | 'providers'
  | 'profiles'
  | 'proposals'
  | 'templates'
  | 'services'
  | 'members';

export const NAV_SECTIONS: NavSection[] = [
  'sandboxes',
  'providers',
  'profiles',
  'proposals',
  'templates',
  'services',
  'members',
];

// What a URL says about the scope: a workspace's name, or nothing (a
// platform page, or the list of workspaces, which belong to none).
export type LocationScope = {
  workspace?: string;
  section?: NavSection;
};

const isSection = (value: string | undefined): value is NavSection =>
  NAV_SECTIONS.includes(value as NavSection);

export const scopeOfLocation = (pathname: string): LocationScope => {
  const inWorkspace = /^\/workspaces\/([^/]+)(?:\/([^/]+))?/.exec(pathname);
  if (inWorkspace) {
    const [, workspace, segment] = inWorkspace;
    return {
      workspace: decodeURIComponent(workspace),
      // Creating a sandbox is part of Sandboxes; the bare workspace URL
      // leads there too.
      section: isSection(segment) ? segment : 'sandboxes',
    };
  }
  return {};
};

// Where a section of a workspace is.
export const sectionPath = (workspace: string, section: NavSection): string =>
  `/workspaces/${encodeURIComponent(workspace)}/${section}`;

// The section a `?tab=` of the old one-page workspace view leads to now.
export const sectionOfLegacyTab = (
  tab: string | null,
): { section: NavSection; search: string } => {
  return {
    section: isSection(tab ?? undefined) ? (tab as NavSection) : 'sandboxes',
    search: '',
  };
};

const STORAGE_KEY = 'openshell.console.workspace';

// The workspace last worked in, so that a platform page, or coming back
// tomorrow, does not lose it. Storage may be unavailable; nothing depends on
// it.
export const rememberWorkspace = (workspace: string): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, workspace);
  } catch {
    // Nothing to do: the workspace is in the URL while it matters.
  }
};

export const recallWorkspace = (): string | undefined => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
};

// The workspace the navigation is in when the URL names none: the one last
// worked in if it still exists, else the first there is.
export const defaultWorkspace = (
  names: string[],
  remembered: string | undefined,
): string | undefined =>
  remembered && names.includes(remembered) ? remembered : names[0];
