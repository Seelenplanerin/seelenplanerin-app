import { getApiBaseUrl } from '../constants/oauth';
import { getRauhAdminToken, clearRauhAdminSession } from './raunaechte-admin-api';
import { withRequestTimeout } from './request-timeout';
export async function verifySecureAdminSession(): Promise<boolean> {
  const token = getRauhAdminToken();
  if (!token) return false;
  try {
    return await withRequestTimeout(async signal => {
      const response = await fetch(`${getApiBaseUrl()}/api/rauhnaechte/admin/me`, { signal, cache: 'no-store', credentials: 'omit', redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'X-Rauh-Admin-Token': token } });
      if (!response.ok) { clearRauhAdminSession(); return false; }
      const result = await response.json();
      return result.admin === true && getRauhAdminToken() === token;
    });
  } catch { clearRauhAdminSession(); return false; }
}
export async function logoutSecureAdminSession(): Promise<void> {
  const token = getRauhAdminToken();
  clearRauhAdminSession();
  if (!token) return;
  try {
    await withRequestTimeout(signal => fetch(`${getApiBaseUrl()}/api/rauhnaechte/admin/logout`, { method: 'POST', signal, credentials: 'omit', redirect: 'error', headers: { Authorization: `Bearer ${token}`, 'X-Rauh-Admin-Token': token } }));
  } catch { /* No local session survives; server session expires and is checked independently. */ }
}
