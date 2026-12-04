export function isDailyImpulseNotification(data: unknown): boolean {
  const type = data && typeof data === 'object' ? (data as Record<string, unknown>).type : null;
  return type === 'tagesimpuls' || type === 'morgenimpuls';
}

type Pending = { id: string; consumed: () => void };
let navigator: ((id: string) => void) | null = null;
let pending: Pending | null = null;
const handled = new Set<string>();
function flush() {
  if (!navigator || !pending) return;
  const current = pending;
  navigator(current.id);
  pending = null;
  handled.add(current.id);
  if (handled.size > 128) handled.delete(handled.values().next().value!);
  current.consumed();
}
export function queueDailyImpulseNavigation(id: string, consumed: () => void = () => {}) {
  if (handled.has(id) || pending?.id === id) return;
  pending = { id, consumed };
  flush();
}
export function setDailyImpulseNavigator(next: ((id: string) => void) | null) {
  navigator = next;
  flush();
}
