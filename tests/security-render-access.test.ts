import { describe, expect, it } from 'vitest';

const serviceId = 'srv-d6gr0f0gjchc73cbpdg0';
const workspaceId = 'tea-d6gqr9k50q8c73a8o5o0';

async function readRender(path: string): Promise<unknown> {
  const key = process.env.RENDER_API_KEY?.trim();
  if (!key) throw new Error('Render-Schlüssel wurde nicht bereitgestellt.');
  const response = await fetch(`https://api.render.com/v1/${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Render-Leseprüfung: HTTP ${response.status}. Keine geheimen Antwortwerte ausgegeben.`);
  }
  return response.json();
}

describe('explizite lesende Render-Zugangsprüfung ohne Liveänderung', () => {
  it('erreicht exakt den vorhandenen Dienst im bestätigten Workspace', async () => {
    const result = await readRender(`services/${serviceId}`) as { id?: string; ownerId?: string };
    if (result.id !== serviceId || result.ownerId !== workspaceId) throw new Error('Render-Ziel stimmt nicht mit dem bestätigten Dienst überein.');
    expect(true).toBe(true);
  }, 20000);

  it('darf Service-Umgebungsvariablen lesen, gibt aber keine Werte aus', async () => {
    const result = await readRender(`services/${serviceId}/env-vars?limit=1`);
    if (!Array.isArray(result)) throw new Error('Render-Leseantwort hat ein unerwartetes Format.');
    expect(true).toBe(true);
  }, 20000);
});
