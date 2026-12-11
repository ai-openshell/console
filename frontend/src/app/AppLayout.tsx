import { useEffect, useState } from 'react';
import { BUILD_COMMIT, NAV_COUNT_POLL_MS } from '../constants';
import {
  AboutModal,
  Button,
  Content,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  Divider,
  Dropdown,
  DropdownItem,
  DropdownList,
  Masthead,
  MastheadBrand,
  MastheadContent,
  MastheadLogo,
  MastheadMain,
  MastheadToggle,
  MenuToggle,
  Nav,
  NavGroup,
  NavItem,
  NavList,
  Page,
  PageSection,
  PageSidebar,
  PageSidebarBody,
  PageToggleButton,
  Toolbar,
  ToolbarContent,
  ToolbarItem,
} from '@patternfly/react-core';
import {
  BarsIcon,
  MoonIcon,
  QuestionCircleIcon,
  SunIcon,
} from '@patternfly/react-icons';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import openshellLogo from '~/assets/openshell-logo.svg';
import openshellLogoDark from '~/assets/openshell-logo-dark.svg';
import { useGatewayCompatibility } from '../api/gateway';
import { useCurrentUser, useFeatureFlags } from '../api/auth';
import { useUserRole } from '../api/rbac';
import { useWorkspaces } from '../api/workspaces';
import CurrentUserModal from '../components/CurrentUserModal';
import GatewayCompatibilityAlert from '../components/GatewayCompatibilityAlert';
import GatewayStatusIndicator from '../components/GatewayStatusIndicator';
import RoleBadge from '../components/RoleBadge';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import { useI18n } from '../i18n';
import { logout } from './logout';
import { useTheme } from './theme';
import {
  defaultWorkspace,
  recallWorkspace,
  rememberWorkspace,
  scopeOfLocation,
  sectionPath,
  type NavSection,
} from './workspaceScope';

type AppLayoutProps = {
  children: React.ReactNode;
  sessionAlert?: React.ReactNode;
};

// One entry of the sidebar.
type NavEntry = {
  id: string;
  label: string;
  to: string;
  isActive: boolean;
};

// The things of a workspace, in the order they are used. Proposals and
// services belong to one sandbox each, so they are on its page and not here.
const SECTION_ENTRIES: {
  section: NavSection;
  labelKey:
    | 'nav.sandboxes'
    | 'nav.providers'
    | 'nav.profiles'
    | 'nav.templates'
    | 'nav.members';
}[] = [
  { section: 'sandboxes', labelKey: 'nav.sandboxes' },
  { section: 'providers', labelKey: 'nav.providers' },
  { section: 'profiles', labelKey: 'nav.profiles' },
  { section: 'templates', labelKey: 'nav.templates' },
  { section: 'members', labelKey: 'nav.members' },
];

// The platform's own pages, for platform admins: they belong to no
// workspace.
const PLATFORM_ENTRIES: {
  path: string;
  labelKey:
    | 'nav.gateway'
    | 'nav.providerProfiles'
    | 'nav.globalPolicy'
    | 'nav.settings';
  featureKey?: keyof import('../types').FeatureFlags;
}[] = [
  { path: '/gateway', labelKey: 'nav.gateway' },
  { path: '/provider-profiles', labelKey: 'nav.providerProfiles' },
  {
    path: '/global-policy',
    labelKey: 'nav.globalPolicy',
    featureKey: 'globalPolicy',
  },
  { path: '/settings', labelKey: 'nav.settings', featureKey: 'settings' },
];

const AppLayout: React.FC<AppLayoutProps> = ({ children, sessionAlert }) => {
  const { t } = useI18n('common');
  const location = useLocation();
  const navigate = useNavigate();
  const user = useCurrentUser({ notifySessionExpired: false });
  const {
    isPlatformAdmin,
    isUser,
    isUnentitled,
    isLoading: isRoleLoading,
  } = useUserRole();
  const features = useFeatureFlags();
  // The release line this build is for comes from the BFF, which has it
  // compiled in, so it is known in every image whatever built it. Read from
  // the route every signed-in user may call; the notice and the masthead keep
  // the same query fresh. Gateway info is not read here: a gateway with roles
  // refuses it to anyone who is not a platform admin, and the shell is
  // mounted for everyone.
  const compatibility = useGatewayCompatibility().data;
  const builtForLine = compatibility?.compatibility?.supportedLine;
  const [isAboutOpen, setAboutOpen] = useState(false);
  const [isHelpOpen, setHelpOpen] = useState(false);
  const [isUserOpen, setUserOpen] = useState(false);
  const [isIdentityOpen, setIdentityOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const logoSrc = theme === 'dark' ? openshellLogoDark : openshellLogo;

  // The workspaces the signed-in user can see, for the switcher. The same
  // unfiltered list the Workspaces page reads, so looking at that list is
  // not a second poll. The gateway answers each user with the workspaces
  // they are in. A user with no role is shown the entitlement page and no navigation,
  // so nothing is asked for them.
  const { data: workspaces } = useWorkspaces(undefined, {
    enabled: !isRoleLoading && !isUnentitled,
    refetchInterval: NAV_COUNT_POLL_MS,
  });

  // The workspace the navigation is in: the one the URL names, else, on a
  // platform page, the one last worked in. On the list of workspaces none is
  // chosen, and the navigation holds the platform's pages only.
  const here = scopeOfLocation(location.pathname);
  const workspaceNames = (workspaces ?? []).map((w) => w.metadata.name);
  const isWorkspaceList = location.pathname === '/workspaces';
  const currentWorkspace = isWorkspaceList
    ? undefined
    : (here.workspace ?? defaultWorkspace(workspaceNames, recallWorkspace()));
  useEffect(() => {
    if (here.workspace) rememberWorkspace(here.workspace);
  }, [here.workspace]);
  const masthead = (
    <Masthead
      display={{ default: 'inline' }}
      className="pf-v6-u-align-items-center"
    >
      <MastheadMain>
        {!isUnentitled && (
          <MastheadToggle>
            <PageToggleButton variant="plain" aria-label={t('nav.global')}>
              <BarsIcon />
            </PageToggleButton>
          </MastheadToggle>
        )}
        <MastheadBrand>
          <MastheadLogo
            component={(props) => (
              <Link
                {...props}
                // Home: the sandboxes of the workspace last worked in.
                to="/"
                className="pf-v6-u-text-decoration-none"
              />
            )}
          >
            <img
              src={logoSrc}
              alt={t('about.brandAlt')}
              style={{ height: 'var(--pf-t--global--spacer--2xl)' }}
            />
          </MastheadLogo>
        </MastheadBrand>
      </MastheadMain>
      <MastheadContent>
        <Toolbar isFullHeight isStatic aria-label={t('header.actions')}>
          <ToolbarContent>
            {!isUnentitled && (
              <ToolbarItem align={{ default: 'alignEnd' }} alignSelf="center">
                <GatewayStatusIndicator />
              </ToolbarItem>
            )}
            <ToolbarItem
              align={isUnentitled ? { default: 'alignEnd' } : undefined}
            >
              <Button
                variant="plain"
                onClick={toggleTheme}
                aria-label={
                  theme === 'dark'
                    ? t('header.themeToLight')
                    : t('header.themeToDark')
                }
                data-testid="theme-toggle"
              >
                {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              </Button>
            </ToolbarItem>
            <ToolbarItem>
              <Dropdown
                isOpen={isHelpOpen}
                onSelect={() => setHelpOpen(false)}
                onOpenChange={setHelpOpen}
                toggle={(toggleRef) => (
                  <MenuToggle
                    ref={toggleRef}
                    variant="plain"
                    onClick={() => setHelpOpen(!isHelpOpen)}
                    isExpanded={isHelpOpen}
                    aria-label={t('header.help')}
                    data-testid="help-menu"
                  >
                    <QuestionCircleIcon />
                  </MenuToggle>
                )}
                popperProps={{ position: 'end' }}
              >
                <DropdownList>
                  <DropdownItem
                    key="about"
                    onClick={() => setAboutOpen(true)}
                    data-testid="about-menu-item"
                  >
                    {t('header.about')}
                  </DropdownItem>
                </DropdownList>
              </Dropdown>
            </ToolbarItem>
            {!isRoleLoading && (isPlatformAdmin || isUser) && (
              <ToolbarItem alignSelf="center">
                <RoleBadge
                  isPlatformAdmin={isPlatformAdmin}
                  isUser={isUser}
                  isLoading={isRoleLoading}
                />
              </ToolbarItem>
            )}
            <ToolbarItem>
              <Dropdown
                isOpen={isUserOpen}
                onSelect={() => setUserOpen(false)}
                onOpenChange={setUserOpen}
                toggle={(toggleRef) => (
                  <MenuToggle
                    ref={toggleRef}
                    // Without a variant PatternFly gives this a bordered
                    // button, beside a status indicator and a theme toggle
                    // that are both plain. plainText keeps the caret and
                    // drops the border.
                    variant="plainText"
                    onClick={() => setUserOpen(!isUserOpen)}
                    isExpanded={isUserOpen}
                    data-testid="current-user"
                  >
                    {user.data?.displayName ||
                      user.data?.subject ||
                      t('header.userFallback')}
                  </MenuToggle>
                )}
                popperProps={{ position: 'end' }}
              >
                <DropdownList>
                  {user.data?.subject && (
                    <DropdownItem
                      key="copy-subject"
                      onClick={() => {
                        navigator.clipboard.writeText(user.data!.subject);
                      }}
                      data-testid="copy-subject"
                    >
                      {t('header.copySubject')}
                    </DropdownItem>
                  )}
                  <DropdownItem
                    key="identity"
                    onClick={() => setIdentityOpen(true)}
                    data-testid="view-identity"
                  >
                    {t('header.identity')}
                  </DropdownItem>
                  <Divider key="divider" />
                  <DropdownItem
                    key="logout"
                    onClick={() => logout()}
                    data-testid="logout"
                  >
                    {t('header.logOut')}
                  </DropdownItem>
                </DropdownList>
              </Dropdown>
            </ToolbarItem>
          </ToolbarContent>
        </Toolbar>
      </MastheadContent>
    </Masthead>
  );

  // An entry is the current one only while the URL is in the workspace: on a
  // platform page none of the workspace's entries is.
  const sectionEntries: NavEntry[] = currentWorkspace
    ? SECTION_ENTRIES.map((entry) => ({
        id: `section-${entry.section}`,
        label: t(entry.labelKey),
        to: sectionPath(currentWorkspace, entry.section),
        isActive: !!here.workspace && here.section === entry.section,
      }))
    : [];
  const platformEntries: NavEntry[] = isPlatformAdmin
    ? PLATFORM_ENTRIES.filter(
        (entry) => !entry.featureKey || features[entry.featureKey],
      ).map((entry) => ({
        id: `platform-${entry.path}`,
        label: t(entry.labelKey),
        to: entry.path,
        isActive: location.pathname.startsWith(entry.path),
      }))
    : [];

  const navItem = (entry: NavEntry) => (
    <NavItem
      key={entry.id}
      itemId={entry.id}
      to={entry.to}
      isActive={entry.isActive}
      component={(props) => <Link {...props} to={entry.to} />}
      data-testid={`nav-${entry.id}`}
    >
      {entry.label}
    </NavItem>
  );

  // Changing the workspace keeps the place: Providers of one becomes
  // Providers of the other.
  const switchTo = (workspace: string) =>
    navigate(sectionPath(workspace, here.section ?? 'sandboxes'));

  const switcher = (workspaceNames.length > 0 || isPlatformAdmin) && (
    <PageSidebarBody isFilled={false}>
      <Content
        component="small"
        className="pf-v6-u-display-block pf-v6-u-mb-xs"
      >
        {t('nav.workspace')}
      </Content>
      <WorkspaceSwitcher
        workspaceNames={workspaceNames}
        selected={currentWorkspace}
        onSelect={switchTo}
        onShowAll={() => navigate('/workspaces')}
      />
    </PageSidebarBody>
  );

  const sidebar = (
    <PageSidebar>
      {switcher}
      <PageSidebarBody>
        <Nav aria-label={t('nav.primary')}>
          <NavList>{sectionEntries.map(navItem)}</NavList>
          {/* The platform's pages under their own heading, so that its
              Provider profiles read as the platform's, not the workspace's. */}
          {platformEntries.length > 0 && (
            <NavGroup
              title={t('nav.platform')}
              data-testid="nav-platform-group"
            >
              {platformEntries.map(navItem)}
            </NavGroup>
          )}
        </Nav>
      </PageSidebarBody>
    </PageSidebar>
  );

  return (
    <Page
      masthead={masthead}
      sidebar={isUnentitled ? undefined : sidebar}
      isManagedSidebar={!isUnentitled}
    >
      {sessionAlert && <PageSection>{sessionAlert}</PageSection>}
      {/* Above every route, so an unsupported gateway is explained on the
          same screen as the errors it causes, for every signed-in user. It
          lives here rather than in a page so that it stays mounted across
          navigation and is announced once, when it appears. The title is not
          a heading: it sits above each page's h1, where a heading would break
          the outline. Wrapped in a section only when shown. */}
      <GatewayCompatibilityAlert
        component="div"
        wrapper={(alert) => <PageSection>{alert}</PageSection>}
      />
      {children}
      <CurrentUserModal
        user={user.data}
        isOpen={isIdentityOpen}
        onClose={() => setIdentityOpen(false)}
      />
      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setAboutOpen(false)}
        productName={t('about.productName')}
        trademark={t('about.trademark')}
        brandImageSrc={logoSrc}
        brandImageAlt={t('about.brandAlt')}
      >
        <Content>
          <DescriptionList
            isCompact
            isAutoFit
            autoFitMinModifier={{ default: '200px' }}
          >
            {/* A build has no version number to show: the image is built
                before a release is cut and only given more tags afterwards.
                What is true of it is the gateway release line it is for, and
                the commit it is made from when the build was told. */}
            <DescriptionListGroup>
              <DescriptionListTerm>
                {t('about.builtForGateway')}
              </DescriptionListTerm>
              <DescriptionListDescription data-testid="about-gateway-line">
                {builtForLine
                  ? t('about.gatewayLine', { line: builtForLine })
                  : t('about.unknown')}
              </DescriptionListDescription>
            </DescriptionListGroup>
            {BUILD_COMMIT && (
              <DescriptionListGroup>
                <DescriptionListTerm>
                  {t('about.dashboardCommit')}
                </DescriptionListTerm>
                <DescriptionListDescription data-testid="about-dashboard-commit">
                  {BUILD_COMMIT}
                </DescriptionListDescription>
              </DescriptionListGroup>
            )}
            <DescriptionListGroup>
              <DescriptionListTerm>
                {t('about.gatewayVersion')}
              </DescriptionListTerm>
              <DescriptionListDescription>
                {compatibility?.gatewayVersion || t('about.unknown')}
              </DescriptionListDescription>
            </DescriptionListGroup>
          </DescriptionList>
        </Content>
      </AboutModal>
    </Page>
  );
};

export default AppLayout;
