const rawBase = (import.meta.env.VITE_API_BASE || '').trim();
export const API_BASE = (rawBase || 'http://localhost:3000').replace(/\/+$/, '');
const API_KEY = (import.meta.env.VITE_API_KEY || '').trim();

export function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (API_KEY) {
    headers['x-api-key'] = API_KEY;
  }
  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
}