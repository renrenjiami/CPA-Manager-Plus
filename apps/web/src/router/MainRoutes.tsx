import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Navigate,
  useLocation,
  useRoutes,
  type Location,
  type RouteObject,
} from 'react-router-dom';
import { SplashScreen } from '@/components/common/SplashScreen';
import { pluginsApi } from '@/services/api';
import { usePanelFeatureAvailability } from '@/hooks/usePanelFeatureAvailability';
import { ensureRouteBasePathname } from '@/router/routeBase';
import { useAuthStore, useConfigStore } from '@/stores';
import { isConfigRequestSupersededError } from '@/stores/useConfigStore';

import { lazy, Suspense } from 'react';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
const AccountsPage = lazy(async () => ({ default: (await import('@/pages/AccountsPage')).AccountsPage }));
const DashboardPage = lazy(async () => ({ default: (await import('@/pages/DashboardPage')).DashboardPage }));
const AiProvidersPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersPage')).AiProvidersPage }));
const AiProvidersClaudeEditLayout = lazy(async () => ({ default: (await import('@/pages/AiProvidersClaudeEditLayout')).AiProvidersClaudeEditLayout }));
const AiProvidersClaudeEditPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersClaudeEditPage')).AiProvidersClaudeEditPage }));
const AiProvidersClaudeModelsPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersClaudeModelsPage')).AiProvidersClaudeModelsPage }));
const AiProvidersCodexEditPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersCodexEditPage')).AiProvidersCodexEditPage }));
const AiProvidersGeminiEditPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersGeminiEditPage')).AiProvidersGeminiEditPage }));
const AiProvidersOpenAIEditLayout = lazy(async () => ({ default: (await import('@/pages/AiProvidersOpenAIEditLayout')).AiProvidersOpenAIEditLayout }));
const AiProvidersOpenAIEditPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersOpenAIEditPage')).AiProvidersOpenAIEditPage }));
const AiProvidersOpenAIModelsPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersOpenAIModelsPage')).AiProvidersOpenAIModelsPage }));
const AiProvidersVertexEditPage = lazy(async () => ({ default: (await import('@/pages/AiProvidersVertexEditPage')).AiProvidersVertexEditPage }));
const OAuthPage = lazy(async () => ({ default: (await import('@/pages/OAuthPage')).OAuthPage }));
const UsageAnalyticsPage = lazy(async () => ({ default: (await import('@/pages/UsageAnalyticsPage')).UsageAnalyticsPage }));
const AnnualReviewPage = lazy(async () => ({ default: (await import('@/pages/AnnualReviewPage')).AnnualReviewPage }));
const AnnualStoryPage = lazy(async () => ({ default: (await import('@/pages/AnnualStoryPage')).AnnualStoryPage }));
const UsageMaintenancePage = lazy(async () => ({ default: (await import('@/pages/UsageMaintenancePage')).UsageMaintenancePage }));
const MonitoringCenterPage = lazy(async () => ({ default: (await import('@/pages/MonitoringCenterPage')).MonitoringCenterPage }));
const AccountActionCandidatesPage = lazy(async () => ({ default: (await import('@/pages/AccountActionCandidatesPage')).AccountActionCandidatesPage }));
const ModelPricesPage = lazy(async () => ({ default: (await import('@/pages/ModelPricesPage')).ModelPricesPage }));
const ConfigPage = lazy(async () => ({ default: (await import('@/pages/ConfigPage')).ConfigPage }));
const LogsPage = lazy(async () => ({ default: (await import('@/pages/LogsPage')).LogsPage }));
const PluginResourcePage = lazy(async () => ({ default: (await import('@/pages/PluginResourcePage')).PluginResourcePage }));
const PluginsPage = lazy(async () => ({ default: (await import('@/pages/PluginsPage')).PluginsPage }));
const SystemPage = lazy(async () => ({ default: (await import('@/pages/SystemPage')).SystemPage }));
const RuntimeStatusPage = lazy(async () => ({ default: (await import('@/pages/RuntimeStatusPage')).RuntimeStatusPage }));
const ManagerUpdatePage = lazy(async () => ({ default: (await import('@/pages/ManagerUpdatePage')).ManagerUpdatePage }));

type FeatureKey = 'requestMonitoring' | 'modelPrices';

function LegacyAccountsRedirect({ healthMode }: { healthMode: 'local' | 'server' }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set('view', 'health');
  params.set('healthMode', healthMode);
  const search = params.toString();
  return <Navigate to={{ pathname: '/accounts', search: search ? `?${search}` : '' }} replace />;
}

type PluginProbeStatus = 'unknown' | 'supported' | 'unsupported' | 'error';

interface PluginProbeTarget {
  apiBase: string;
  managementKey: string;
}

interface PluginProbe extends PluginProbeTarget {
  status: PluginProbeStatus;
}

function samePluginProbeTarget(
  left: PluginProbeTarget | null,
  apiBase: string,
  managementKey: string
): boolean {
  return left !== null && left.apiBase === apiBase && left.managementKey === managementKey;
}

/**
 * Only a refusal that names the plugin namespace itself proves the CPA has no
 * plugins. Every other failure — missing auth, reload, timeout, proxy error —
 * is evidence about that one request, not about the connection, so it must
 * never be remembered as "unsupported": that verdict redirects a page that a
 * supporting CPA would have served.
 */
function pluginNamespaceMissing(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return status === 404 || status === 405;
}

export function PluginGate({ children }: { children: ReactElement }) {
  const { t } = useTranslation();
  const supportsPlugin = useAuthStore((state) => state.supportsPlugin);
  const apiBase = useAuthStore((state) => state.apiBase);
  const managementKey = useAuthStore((state) => state.managementKey) ?? '';
  const updateServerPluginSupport = useAuthStore((state) => state.updateServerPluginSupport);
  const [probe, setProbe] = useState<PluginProbe>({
    apiBase: '',
    managementKey: '',
    status: 'unknown',
  });
  // The probe reads and writes this mirror rather than the render state, so a
  // re-render caused by the probe itself cannot invalidate its own result.
  const probeRef = useRef<PluginProbe>(probe);
  // The connection and credential a probe is already being asked of, so a
  // re-render for an unrelated reason does not ask it twice.
  const askedRef = useRef<PluginProbeTarget | null>(null);
  const [attempt, setAttempt] = useState(0);

  const record = (next: PluginProbe) => {
    probeRef.current = next;
    setProbe(next);
  };

  // The plugin capability travels on a CPA management response header, so a
  // cold load into `/console/plugins` has not seen it yet. One probe settles
  // the answer, keyed by the connection and credential it was asked of:
  // pointing the Console at another CPA or re-authenticating after a 401
  // probes again instead of inheriting the previous verdict.
  useEffect(() => {
    if (supportsPlugin || !apiBase) return;
    if (
      samePluginProbeTarget(probeRef.current, apiBase, managementKey) &&
      probeRef.current.status !== 'unknown'
    ) {
      return;
    }
    if (samePluginProbeTarget(askedRef.current, apiBase, managementKey)) return;
    askedRef.current = { apiBase, managementKey };
    let cancelled = false;
    void pluginsApi.list().then(
      () => {
        // A namespace that answered is itself the evidence: this CPA serves
        // plugins even when the async capability header has not arrived yet, so
        // sync the shared store before child plugin pages read `supportsPlugin`.
        if (!cancelled) {
          record({ apiBase, managementKey, status: 'supported' });
          updateServerPluginSupport?.(true);
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          record({
            apiBase,
            managementKey,
            status: pluginNamespaceMissing(error) ? 'unsupported' : 'error',
          });
        }
      }
    );
    return () => {
      cancelled = true;
      if (samePluginProbeTarget(askedRef.current, apiBase, managementKey)) {
        askedRef.current = null;
      }
    };
    // The probe result stays out of the dependencies: settling the probe would
    // otherwise re-run this effect and cancel its own result.
  }, [apiBase, attempt, managementKey, supportsPlugin, updateServerPluginSupport]);

  if (supportsPlugin) {
    return children;
  }
  if (!apiBase) {
    return <SplashScreen variant="content" />;
  }
  const status = samePluginProbeTarget(probe, apiBase, managementKey) ? probe.status : 'unknown';
  if (status === 'supported') {
    return children;
  }
  if (status === 'unsupported') {
    return <Navigate to="/" replace />;
  }
  if (status === 'error') {
    return (
      <div className="card">
        <p role="alert" className="card-body" data-testid="plugin-probe-error">
          {t('fullweb.pluginsProbeFailed')}
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const reset: PluginProbe = { apiBase: '', managementKey: '', status: 'unknown' };
            probeRef.current = reset;
            askedRef.current = null;
            setProbe(reset);
            setAttempt((current) => current + 1);
          }}
        >
          {t('fullweb.pluginsProbeRetry')}
        </button>
      </div>
    );
  }
  return <SplashScreen variant="content" />;
}

function FeatureGate({
  feature,
  children,
  fallback,
}: {
  feature: FeatureKey;
  children: ReactElement;
  fallback?: ReactElement | null;
}) {
  const availability = usePanelFeatureAvailability();
  const enabled =
    feature === 'requestMonitoring'
      ? availability.requestMonitoringAvailable
      : availability.modelPricesAvailable;

  if (availability.checking) {
    return fallback ?? <SplashScreen variant="content" />;
  }

  if (!enabled) {
    return <Navigate to="/config" replace />;
  }

  return children;
}

/**
 * Request monitoring is a switch, not a missing feature: when only the
 * collector is off, the monitoring page itself owns the "not started" state and
 * its enable action. Redirecting away from it here made the Gateway workspace's
 * ownership link bounce back and left the user with no way to turn it on.
 *
 * Data sub-pages cannot render without the collector, so they pass
 * `unavailablePath` and land on the monitoring page that explains the switch.
 */
export function MonitoringGate({
  children,
  unavailablePath,
  allowStoredData = false,
  fallback,
}: {
  children: ReactElement;
  unavailablePath?: string;
  allowStoredData?: boolean;
  fallback?: ReactElement | null;
}) {
  const availability = usePanelFeatureAvailability();

  if (availability.checking) {
    return fallback ?? <SplashScreen variant="content" />;
  }

  if (availability.requestMonitoringAvailable || (allowStoredData && availability.managerServiceAvailable)) {
    return children;
  }

  if (!unavailablePath && availability.reason === 'monitoring_disabled') {
    return children;
  }

  return <Navigate to={unavailablePath ?? '/config'} replace />;
}

export function LogsGate({ children }: { children: ReactElement }) {
  const config = useConfigStore((state) => state.config);
  const fetchConfig = useConfigStore((state) => state.fetchConfig);
  const [retryToken, setRetryToken] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (config || failed) return;
    let active = true;
    fetchConfig().catch((err) => {
      if (!active) return;
      if (isConfigRequestSupersededError(err)) {
        if (!useConfigStore.getState().config) {
          setRetryToken((n) => n + 1);
        }
        return;
      }
      setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [config, failed, fetchConfig, retryToken]);
  if (!config && !failed) {
    return <SplashScreen variant="content" />;
  }

  return children;
}

const mainRoutes: RouteObject[] = [
  { path: '/', element: <DashboardPage /> },
  { path: '/dashboard', element: <DashboardPage /> },
  { path: '/settings', element: <Navigate to="/config" replace /> },
  { path: '/api-keys', element: <Navigate to="/config" replace /> },
  { path: '/ai-providers/gemini/new', element: <AiProvidersGeminiEditPage /> },
  { path: '/ai-providers/gemini/:index', element: <AiProvidersGeminiEditPage /> },
  { path: '/ai-providers/codex/new', element: <AiProvidersCodexEditPage /> },
  { path: '/ai-providers/codex/:index', element: <AiProvidersCodexEditPage /> },
  {
    path: '/ai-providers/claude/new',
    element: <AiProvidersClaudeEditLayout />,
    children: [
      { index: true, element: <AiProvidersClaudeEditPage /> },
      { path: 'models', element: <AiProvidersClaudeModelsPage /> },
    ],
  },
  {
    path: '/ai-providers/claude/:index',
    element: <AiProvidersClaudeEditLayout />,
    children: [
      { index: true, element: <AiProvidersClaudeEditPage /> },
      { path: 'models', element: <AiProvidersClaudeModelsPage /> },
    ],
  },
  { path: '/ai-providers/vertex/new', element: <AiProvidersVertexEditPage /> },
  { path: '/ai-providers/vertex/:index', element: <AiProvidersVertexEditPage /> },
  {
    path: '/ai-providers/openai/new',
    element: <AiProvidersOpenAIEditLayout />,
    children: [
      { index: true, element: <AiProvidersOpenAIEditPage /> },
      { path: 'models', element: <AiProvidersOpenAIModelsPage /> },
    ],
  },
  {
    path: '/ai-providers/openai/:index',
    element: <AiProvidersOpenAIEditLayout />,
    children: [
      { index: true, element: <AiProvidersOpenAIEditPage /> },
      { path: 'models', element: <AiProvidersOpenAIModelsPage /> },
    ],
  },
  { path: '/ai-providers', element: <AiProvidersPage /> },
  { path: '/ai-providers/*', element: <AiProvidersPage /> },
  { path: '/accounts', element: <AccountsPage /> },
  { path: '/oauth', element: <OAuthPage /> },
  {
    path: '/usage-analytics',
    element: (
      <MonitoringGate>
        <UsageAnalyticsPage />
      </MonitoringGate>
    ),
  },
  ...(__PANEL_LITE__
    ? []
    : [
        {
          path: '/annual-review',
          element: (
            <MonitoringGate allowStoredData fallback={<SplashScreen />}>
              <AnnualReviewPage />
            </MonitoringGate>
          ),
        },
        {
          path: '/annual-story',
          element: (
            <MonitoringGate allowStoredData fallback={<SplashScreen />}>
              <AnnualStoryPage />
            </MonitoringGate>
          ),
        },
      ]),
  {
    path: '/codex-inspection',
    element: <LegacyAccountsRedirect healthMode="local" />,
  },
  {
    path: '/codex-inspection/server',
    element: <LegacyAccountsRedirect healthMode="server" />,
  },
  {
    path: '/model-prices',
    element: (
      <FeatureGate feature="modelPrices">
        <ModelPricesPage />
      </FeatureGate>
    ),
  },
  {
    path: '/monitoring',
    element: (
      <MonitoringGate>
        <MonitoringCenterPage />
      </MonitoringGate>
    ),
  },
  {
    path: '/monitoring/account-actions',
    element: (
      <MonitoringGate unavailablePath="/monitoring">
        <AccountActionCandidatesPage />
      </MonitoringGate>
    ),
  },
  {
    path: '/monitoring/model-prices',
    element: (
      <FeatureGate feature="modelPrices">
        <Navigate to="/model-prices" replace />
      </FeatureGate>
    ),
  },
  {
    path: '/monitoring/codex-inspection',
    element: <LegacyAccountsRedirect healthMode="local" />,
  },
  {
    path: '/monitoring/codex-inspection/server',
    element: <LegacyAccountsRedirect healthMode="server" />,
  },
  {
    path: '/plugins',
    element: (
      <PluginGate>
        <PluginsPage />
      </PluginGate>
    ),
  },
  {
    path: '/plugin-store',
    element: (
      <PluginGate>
        <Navigate to="/plugins?tab=store" replace />
      </PluginGate>
    ),
  },
  {
    path: '/plugin-pages/:pluginId/:menuIndex',
    element: (
      <PluginGate>
        <PluginResourcePage />
      </PluginGate>
    ),
  },
  { path: '/plugins/*', element: <Navigate to="/plugins" replace /> },
  { path: '/plugin-store/*', element: <Navigate to="/plugins?tab=store" replace /> },
  { path: '/plugin-pages/*', element: <Navigate to="/" replace /> },
  { path: '/config', element: <ConfigPage /> },
  { path: '/gateway', element: <ConfigPage /> },
  {
    path: '/logs',
    element: (
      <LogsGate>
        <LogsPage />
      </LogsGate>
    ),
  },
  { path: '/system', element: <SystemPage /> },
  { path: '/system/runtime', element: <RuntimeStatusPage /> },
  { path: '/usage-maintenance', element: <UsageMaintenancePage /> },
  { path: '/system/updates', element: <ManagerUpdatePage /> },
  { path: '*', element: <Navigate to="/" replace /> },
];

const ensureRouteLocationBase = (
  location: Location | undefined,
  routeBase: string | undefined
): Location | undefined => {
  if (!location || !routeBase) return location;

  const pathname = ensureRouteBasePathname(location.pathname, routeBase);
  if (pathname === location.pathname) return location;

  return {
    ...location,
    pathname,
  };
};

export function MainRoutes({ location, routeBase }: { location?: Location; routeBase?: string }) {
  const routeLocation = useMemo(
    () => ensureRouteLocationBase(location, routeBase),
    [location, routeBase]
  );

  const element = useRoutes(mainRoutes, routeLocation);
  return <Suspense fallback={<LoadingSpinner />}>{element}</Suspense>;
}
