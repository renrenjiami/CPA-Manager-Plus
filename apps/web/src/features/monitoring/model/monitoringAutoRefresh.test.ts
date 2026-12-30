import { describe, it, expect } from 'vitest';
import { resolveMonitoringAutoRefreshDelay } from './monitoringAutoRefresh';
describe('MonitoringCenterPage auto refresh', () => {
  const base = {
    isCurrentLayer: true,
    documentVisible: true,
    connectionStatus: 'connected',
    autoRefreshMs: '5000',
    monitoringLoading: false,
    monitoringScopeTransitioning: false,
  };

  it('waits for the current analytics response before scheduling another refresh', () => {
    expect(resolveMonitoringAutoRefreshDelay(base)).toBe(5000);
    expect(
      resolveMonitoringAutoRefreshDelay({
        ...base,
        monitoringLoading: true,
      })
    ).toBeNull();
    expect(
      resolveMonitoringAutoRefreshDelay({
        ...base,
        monitoringScopeTransitioning: true,
      })
    ).toBeNull();
  });

  it('does not schedule refreshes while disconnected, hidden, inactive, or disabled', () => {
    expect(
      resolveMonitoringAutoRefreshDelay({ ...base, connectionStatus: 'disconnected' })
    ).toBeNull();
    expect(resolveMonitoringAutoRefreshDelay({ ...base, documentVisible: false })).toBeNull();
    expect(resolveMonitoringAutoRefreshDelay({ ...base, isCurrentLayer: false })).toBeNull();
    expect(resolveMonitoringAutoRefreshDelay({ ...base, autoRefreshMs: '0' })).toBeNull();
  });
});
