import {
  Alert,
  Badge,
  Bullseye,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Content,
  Flex,
  FlexItem,
  Grid,
  GridItem,
  Label,
  LabelGroup,
  PageSection,
  ProgressStep,
  ProgressStepper,
  Spinner,
  Title,
} from '@patternfly/react-core';
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  ExclamationTriangleIcon,
  QuestionCircleIcon,
} from '@patternfly/react-icons';
import { Table, Tbody, Td, Th, Thead, Tr } from '@patternfly/react-table';
import { Link } from 'react-router-dom';

import { useAllProviders, useAllSandboxes } from '../api/allWorkspaces';
import { useGatewayCompatibility, useGatewayInfo } from '../api/gateway';
import { PLATFORM_PROFILE_SCOPE, useProviderProfiles } from '../api/providers';
import {
  BUILD_COMMIT,
  GATEWAY_PAGE_POLL_MS,
  GATEWAY_PAGE_PROVIDERS_POLL_MS,
} from '../constants';
import { useI18n } from '../i18n';
import type { GatewayCompatibility, ServiceStatus } from '../types';

type Translate = ReturnType<typeof useI18n>['t'];

// The BFF's verdict on the gateway, in a few words. The notice that explains
// what an unsupported gateway does to the rest of the dashboard is the one
// the app shell raises above every page; this only states where the gateway
// sits, beside the version it is a verdict on.
const compatibilityText = (
  t: Translate,
  compatibility?: GatewayCompatibility,
): string => {
  const line = compatibility?.supportedLine
    ? `${compatibility.supportedLine}.x`
    : '';
  switch (compatibility?.status) {
    case 'supported':
      return line
        ? t('compatibility.supportedLine', { line })
        : t('compatibility.supported');
    case 'unsupported':
      return line
        ? t('compatibility.unsupportedLine', { line })
        : t('compatibility.unsupported');
    default:
      return t('compatibility.notKnown');
  }
};

// The gateway's own status from GetGatewayInfo. The masthead's indicator is
// the health check, which is a yes or a no; DEGRADED is only said here.
const statusColor = (
  status: ServiceStatus,
): 'green' | 'orange' | 'red' | 'grey' => {
  switch (status) {
    case 'HEALTHY':
      return 'green';
    case 'DEGRADED':
      return 'orange';
    case 'UNHEALTHY':
      return 'red';
    default:
      return 'grey';
  }
};

const statusIcon = (status: ServiceStatus) => {
  switch (status) {
    case 'HEALTHY':
      return <CheckCircleIcon />;
    case 'DEGRADED':
      return <ExclamationTriangleIcon />;
    case 'UNHEALTHY':
      return <ExclamationCircleIcon />;
    default:
      return <QuestionCircleIcon />;
  }
};

const EXTENSION_KINDS = new Set([
  'COMPUTE_DRIVER',
  'CREDENTIAL_DRIVER',
  'GATEWAY_INTERCEPTOR',
  'SUPERVISOR_MIDDLEWARE',
  'UNSPECIFIED',
]);

// A kind this build has no name for is shown as the gateway spelled it.
const extensionKindLabel = (t: Translate, kind: string): string =>
  EXTENSION_KINDS.has(kind) ? t(`extensions.kinds.${kind}`) : kind;

const CapabilityList: React.FC<{ capabilities?: string[] }> = ({
  capabilities,
}) =>
  capabilities && capabilities.length > 0 ? (
    <LabelGroup numLabels={4}>
      {capabilities.map((capability) => (
        <Label key={capability} color="grey" isCompact>
          {capability}
        </Label>
      ))}
    </LabelGroup>
  ) : (
    <>-</>
  );

// How many of something there are, or undefined when that cannot be said.
// The lists across workspaces are answered for platform admins only and the
// gateway refuses everyone else (403), so a refusal, and a list that has not
// arrived, must not be treated as a zero.
const countOf = (query: {
  data?: unknown[];
  isError: boolean;
}): number | undefined =>
  query.isError || !query.data ? undefined : query.data.length;

// Gateway overview — the dashboard's landing page for a platform admin. It
// answers whether the gateway is well. The gateway's status, versions and compatibility sit as one small strip
// beside the title; the gateway's compute drivers and extensions stay in the
// two tables below. The API exposes no time series, no utilisation and no
// event feed, so there is nothing to chart.
const GatewayOverviewPage: React.FC = () => {
  const { t } = useI18n('gateway');
  const gateway = useGatewayInfo();
  const compatibility = useGatewayCompatibility();
  // This is the page a platform admin lands on and leaves open, so it reads
  // the lists across workspaces at its own, slower pace (constants.ts).
  const sandboxes = useAllSandboxes(undefined, {
    refetchInterval: GATEWAY_PAGE_POLL_MS,
  });
  const providers = useAllProviders({
    refetchInterval: GATEWAY_PAGE_PROVIDERS_POLL_MS,
  });
  const sandboxCount = countOf(sandboxes);
  const providerCount = countOf(providers);
  // Nothing has been made on this gateway yet. A workspace is not the test:
  // a gateway starts with `default`, so one that has only workspaces has
  // still not been used for anything.
  const isEmpty = sandboxCount === 0 && providerCount === 0;
  // Gateway 0.1.x compiles in no provider profiles, so on a new gateway no
  // provider can be created until one is imported. The platform's list is
  // what every workspace sees.
  const platformProfiles = useProviderProfiles(PLATFORM_PROFILE_SCOPE);
  const hasProfiles = (platformProfiles.data ?? []).length > 0;

  if (gateway.isLoading) {
    return (
      <PageSection>
        <Bullseye>
          <Spinner aria-label={t('loading')} />
        </Bullseye>
      </PageSection>
    );
  }

  if (gateway.isError) {
    return (
      <PageSection>
        <Alert
          variant="danger"
          title={t('loadFailed')}
          actionLinks={
            <Button variant="link" onClick={() => gateway.refetch()}>
              {t('retry')}
            </Button>
          }
        >
          {(gateway.error as Error).message}
        </Alert>
      </PageSection>
    );
  }

  const info = gateway.data;
  const status: ServiceStatus = info?.status ?? 'UNSPECIFIED';
  // The type marks it optional; a missing list is shown as none.
  const extensions = info?.extensions ?? [];
  const computeDrivers = info?.computeDrivers ?? [];

  const gatewayVersion = info?.gatewayVersion || '-';
  // A build has no version number, only the line it is for and, when the
  // build was told, the commit it is made from (see constants.ts).
  const builtForLine = compatibility.data?.compatibility?.supportedLine;
  const dashboardBuild =
    [
      builtForLine ? t('facts.dashboardFor', { line: builtForLine }) : '',
      BUILD_COMMIT,
    ]
      .filter(Boolean)
      .join(' · ') || t('facts.notKnown');
  const compatibilityLabel = compatibilityText(
    t,
    compatibility.data?.compatibility ?? info?.compatibility,
  );

  return (
    <>
      <PageSection>
        {/* Heading and description left; the gateway's status and versions
            right. The masthead's indicator is the health check only, so
            the status the gateway reports for itself is said here. */}
        <Flex
          gap={{ default: 'gapMd' }}
          flexWrap={{ default: 'wrap' }}
          justifyContent={{ default: 'justifyContentSpaceBetween' }}
          alignItems={{ default: 'alignItemsFlexStart' }}
        >
          <FlexItem>
            <Title headingLevel="h1" className="pf-v6-u-mb-sm">
              {t('title')}
            </Title>
            <Content component="p">{t('description')}</Content>
          </FlexItem>
          <FlexItem>
            <Flex
              direction={{ default: 'column' }}
              gap={{ default: 'gapXs' }}
              alignItems={{ default: 'alignItemsFlexEnd' }}
              data-testid="gateway-facts"
            >
              <FlexItem>
                <Label
                  color={statusColor(status)}
                  icon={statusIcon(status)}
                  data-testid="gateway-status"
                >
                  {status}
                </Label>
              </FlexItem>
              <FlexItem>
                <Content component="small" data-testid="gateway-version">
                  {t('facts.gatewayVersion', { version: gatewayVersion })}
                </Content>
              </FlexItem>
              <FlexItem>
                <Content component="small" data-testid="dashboard-version">
                  {t('facts.dashboard', { build: dashboardBuild })}
                </Content>
              </FlexItem>
              <FlexItem>
                <Content component="small" data-testid="gateway-compatibility">
                  {t('facts.compatibility', { verdict: compatibilityLabel })}
                </Content>
              </FlexItem>
            </Flex>
          </FlexItem>
        </Flex>
      </PageSection>
      <PageSection>
        {/* One grid for the whole page, so the blocks are separated by a
            gutter rather than by a page section's padding each. */}
        <Grid hasGutter>
          {isEmpty && (
            <GridItem span={12}>
              <Card data-testid="gateway-get-started">
                <CardTitle component="h2">{t('getStarted.title')}</CardTitle>
                <CardBody>
                  <Content component="p">{t('getStarted.intro')}</Content>
                  <ProgressStepper
                    isVertical
                    aria-label={t('getStarted.ariaLabel')}
                  >
                    {/* Done already: the gateway starts with `default`. */}
                    <ProgressStep
                      id="get-started-workspace"
                      titleId="get-started-workspace-title"
                      variant="success"
                      description={t('getStarted.workspaceDetail')}
                    >
                      <Link
                        to="/workspaces"
                        data-testid="get-started-workspace-link"
                      >
                        {t('getStarted.workspace')}
                      </Link>
                    </ProgressStep>
                    <ProgressStep
                      id="get-started-profile"
                      titleId="get-started-profile-title"
                      variant={hasProfiles ? 'success' : 'info'}
                      isCurrent={!hasProfiles}
                      description={t('getStarted.profileDetail')}
                    >
                      <Link
                        to="/provider-profiles"
                        data-testid="get-started-profile-link"
                      >
                        {t('getStarted.profile')}
                      </Link>
                    </ProgressStep>
                    {/* Providers are a tab of the workspace's own page. */}
                    <ProgressStep
                      id="get-started-provider"
                      titleId="get-started-provider-title"
                      variant={hasProfiles ? 'info' : 'pending'}
                      isCurrent={hasProfiles}
                      description={t('getStarted.providerDetail')}
                    >
                      <Link
                        to="/workspaces/default?tab=providers"
                        data-testid="get-started-provider-link"
                      >
                        {t('getStarted.provider')}
                      </Link>
                    </ProgressStep>
                    <ProgressStep
                      id="get-started-sandbox"
                      titleId="get-started-sandbox-title"
                      variant="pending"
                      description={t('getStarted.sandboxDetail')}
                    >
                      <Link
                        to="/workspaces/default"
                        data-testid="get-started-sandbox-link"
                      >
                        {t('getStarted.sandbox')}
                      </Link>
                    </ProgressStep>
                  </ProgressStepper>
                </CardBody>
              </Card>
            </GridItem>
          )}
          {/* What the gateway negotiated at start-up, each table under a
              heading of its own rather than behind a fold. There are a
              handful of rows in each on any real gateway, and a count in a
              toggle that has to be opened to see what it counts asks for a
              click to learn what the page could have said outright.

              Each is set off by the space the page puts between its
              heading and the first row of cards: a page section's bottom
              padding and the next one's top padding, both a medium spacer,
              which is the grid's own gutter over again. So one more of the
              same on top of the gutter, and a full-width card reads as the
              start of a band rather than as another card of the row. */}
          <GridItem span={12} className="pf-v6-u-mt-md">
            <Card data-testid="gateway-drivers-card">
              {/* The count badged rather than bracketed, the way a count
                  beside a heading is written everywhere else in the
                  dashboard, and a sentence under it saying what is being
                  counted — a table of names means nothing to a reader who
                  does not already know what a compute driver is. */}
              <CardHeader>
                <CardTitle component="h2" className="pf-v6-u-mb-sm">
                  {t('drivers.title')}{' '}
                  <Badge isRead data-testid="gateway-drivers-count">
                    {computeDrivers.length}
                  </Badge>
                </CardTitle>
                <Content component="p">{t('drivers.description')}</Content>
              </CardHeader>
              <CardBody>
                <Table aria-label={t('drivers.ariaLabel')} variant="compact">
                  <Thead>
                    <Tr>
                      <Th>{t('drivers.name')}</Th>
                      <Th>{t('drivers.driver')}</Th>
                      <Th>{t('drivers.version')}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {computeDrivers.map((driver) => (
                      <Tr key={driver.name}>
                        <Td dataLabel={t('drivers.name')}>{driver.name}</Td>
                        <Td dataLabel={t('drivers.driver')}>
                          {driver.driverName || '-'}
                        </Td>
                        <Td dataLabel={t('drivers.version')}>
                          {driver.driverVersion || '-'}
                        </Td>
                      </Tr>
                    ))}
                    {computeDrivers.length === 0 && (
                      <Tr>
                        <Td colSpan={3}>{t('drivers.empty')}</Td>
                      </Tr>
                    )}
                  </Tbody>
                </Table>
              </CardBody>
            </Card>
          </GridItem>
          <GridItem span={12} className="pf-v6-u-mt-md">
            <Card data-testid="gateway-extensions-card">
              <CardHeader>
                <CardTitle component="h2" className="pf-v6-u-mb-sm">
                  {t('extensions.title')}{' '}
                  <Badge isRead data-testid="gateway-extensions-count">
                    {extensions.length}
                  </Badge>
                </CardTitle>
                <Content component="p">{t('extensions.description')}</Content>
              </CardHeader>
              <CardBody>
                <Table aria-label={t('extensions.ariaLabel')} variant="compact">
                  <Thead>
                    <Tr>
                      <Th>{t('extensions.name')}</Th>
                      <Th>{t('extensions.kind')}</Th>
                      <Th>{t('extensions.implementation')}</Th>
                      <Th>{t('extensions.protocol')}</Th>
                      <Th>{t('extensions.capabilities')}</Th>
                      <Th>{t('extensions.requires')}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {extensions.map((extension) => (
                      <Tr key={`${extension.kind}/${extension.configuredName}`}>
                        <Td dataLabel={t('extensions.name')}>
                          {extension.configuredName || '-'}
                        </Td>
                        <Td dataLabel={t('extensions.kind')}>
                          {extensionKindLabel(t, extension.kind)}
                        </Td>
                        <Td dataLabel={t('extensions.implementation')}>
                          {[
                            extension.implementationName,
                            extension.implementationVersion,
                          ]
                            .filter(Boolean)
                            .join(' ') || '-'}
                        </Td>
                        <Td dataLabel={t('extensions.protocol')}>
                          {extension.protocolMajor}.{extension.protocolMinor}
                        </Td>
                        <Td dataLabel={t('extensions.capabilities')}>
                          <CapabilityList
                            capabilities={extension.supportedCapabilities}
                          />
                        </Td>
                        <Td dataLabel={t('extensions.requires')}>
                          <CapabilityList
                            capabilities={extension.requiredCapabilities}
                          />
                        </Td>
                      </Tr>
                    ))}
                    {extensions.length === 0 && (
                      <Tr>
                        <Td colSpan={6}>{t('extensions.empty')}</Td>
                      </Tr>
                    )}
                  </Tbody>
                </Table>
              </CardBody>
            </Card>
          </GridItem>
        </Grid>
      </PageSection>
    </>
  );
};

export default GatewayOverviewPage;
