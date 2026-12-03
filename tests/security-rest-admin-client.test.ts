import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ token: null as string | null, clear: vi.fn(), fetch: vi.fn() }));
vi.mock('../constants/oauth', () => ({ getApiBaseUrl: () => 'https://api.example.invalid' }));
vi.mock('../lib/raunaechte-admin-api', () => ({ getRauhAdminToken: () => state.token, clearRauhAdminSession: () => { state.token = null; state.clear(); } }));
import { verifySecureAdminSession, logoutSecureAdminSession } from '../lib/secure-admin-session';
beforeEach(() => { state.token = null; vi.clearAllMocks(); vi.stubGlobal('fetch', state.fetch); });
afterEach(() => { vi.unstubAllGlobals(); });
describe('root admin server session, not a local PIN', () => {
  it('does not make a request or trust any local flag without the server token', async () => {
    expect(await verifySecureAdminSession()).toBe(false); expect(state.fetch).not.toHaveBeenCalled();
  });
  it('accepts only an explicit server proof and sends the token only to the configured API', async () => {
    state.token = 'isolated-test-token'; state.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ admin: true }) });
    expect(await verifySecureAdminSession()).toBe(true);
    expect(state.fetch.mock.calls[0][0]).toBe('https://api.example.invalid/api/rauhnaechte/admin/me');
    expect(state.fetch.mock.calls[0][1]).toMatchObject({ credentials: 'omit', redirect: 'error', cache: 'no-store', headers: { Authorization: 'Bearer isolated-test-token' } });
  });
  it.each([401, 403, 503])('fails closed and clears local token at HTTP %s', async status => {
    state.token = 'isolated-test-token'; state.fetch.mockResolvedValueOnce({ ok: false, status });
    expect(await verifySecureAdminSession()).toBe(false); expect(state.token).toBeNull();
  });
  it('does not accept arbitrary success responses or a token replaced during the request', async () => {
    state.token = 'isolated-test-token'; state.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) });
    expect(await verifySecureAdminSession()).toBe(false);
    state.fetch.mockImplementationOnce(async () => { state.token = null; return { ok: true, json: async () => ({ admin: true }) }; });
    expect(await verifySecureAdminSession()).toBe(false);
  });
  it('clears a token on transport failure', async () => {
    state.token = 'isolated-test-token'; state.fetch.mockRejectedValueOnce(new Error('isolated-offline'));
    expect(await verifySecureAdminSession()).toBe(false); expect(state.token).toBeNull();
  });
  it('clears local access before attempting server revocation, even when offline', async () => {
    state.token = 'isolated-test-token'; state.fetch.mockImplementationOnce(async () => { expect(state.token).toBeNull(); throw new Error('isolated-offline'); });
    await logoutSecureAdminSession(); expect(state.token).toBeNull();
    expect(state.fetch.mock.calls[0][0]).toBe('https://api.example.invalid/api/rauhnaechte/admin/logout');
    expect(state.fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error', headers: { Authorization: 'Bearer isolated-test-token' } });
  });
});
