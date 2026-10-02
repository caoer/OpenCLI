import { afterEach, describe, expect, it, vi } from 'vitest';

const { spawnMock, shutdownMock, healthMock } = vi.hoisted(() => ({
  spawnMock: vi.fn(),
  shutdownMock: vi.fn(),
  healthMock: vi.fn(),
}));

vi.mock('node:child_process', () => ({ spawn: spawnMock }));
vi.mock('./daemon-client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./daemon-client.js')>()),
  getDaemonHealth: healthMock,
  requestDaemonShutdown: shutdownMock,
}));

import { BrowserBridge } from './bridge.js';

describe('BrowserBridge with OPENCLI_DAEMON_HOST', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('never stops or spawns a daemon on another machine', async () => {
    vi.stubEnv('OPENCLI_DAEMON_HOST', '172.22.0.120');
    healthMock.mockResolvedValueOnce({ state: 'stopped', status: null });
    await expect(new BrowserBridge().connect({ timeout: 1 })).rejects.toThrow('No opencli daemon answers at 172.22.0.120:19825');

    healthMock.mockResolvedValue({ state: 'no-extension', status: { daemonVersion: '0.0.1', extensionConnected: false } });
    await expect(new BrowserBridge().connect({ timeout: 1 })).rejects.toThrow('not connected to the daemon at 172.22.0.120:19825');

    expect(shutdownMock).not.toHaveBeenCalled();
    expect(spawnMock).not.toHaveBeenCalled();
  });
});
