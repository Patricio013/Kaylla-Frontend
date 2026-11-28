// Servicio de frases
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '@/constants/api';
import { authService, UserSession } from '@/services/auth';

export type Phrase = { idFrase: number; textoEspanol: string; categoria: string; favorita: boolean };
export type PhraseInput = Pick<Phrase, 'textoEspanol' | 'categoria'>;
export type CatalogPhrase = Pick<Phrase, 'idFrase' | 'textoEspanol' | 'categoria'> & { frecuenciaUso: number };
class PhraseRequestError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}
const cacheKey = (user: UserSession) => `@kaylla_phrases_${user.idUsuario}`;
const catalogCacheKey = (user: UserSession) => `@kaylla_phrase_catalog_${user.idUsuario}`;

function isCatalogPhrase(value: unknown): value is CatalogPhrase {
  const p = value as CatalogPhrase;
  return !!p && Number.isSafeInteger(p.idFrase) && p.idFrase > 0 && typeof p.textoEspanol === 'string' &&
    typeof p.categoria === 'string' && Number.isSafeInteger(p.frecuenciaUso) && p.frecuenciaUso >= 0;
}

async function session() {
  const user = await authService.getSession();
  if (!user?.token || !user.idUsuario) throw new Error('Iniciá sesión para acceder a tus frases.');
  return user;
}
function isPhrase(value: unknown): value is Phrase {
  const p = value as Phrase;
  return !!p && Number.isSafeInteger(p.idFrase) && p.idFrase > 0 &&
    typeof p.textoEspanol === 'string' && typeof p.categoria === 'string' && typeof p.favorita === 'boolean';
}
async function readCache(user: UserSession): Promise<Phrase[] | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(user));
    if (!raw) return null;
    const value = JSON.parse(raw);
    return Array.isArray(value) && value.every(isPhrase) ? value : null;
  } catch { return null; }
}
async function cache(user: UserSession, phrases: Phrase[]) {
  await AsyncStorage.setItem(cacheKey(user), JSON.stringify(phrases)).catch(() => {});
}
async function request(user: UserSession, path: string, method: string, body?: unknown, signal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 15000);
  try {
    const response = await fetch(`${API_BASE_URL}/phrases${path}`, {
      method, signal: controller.signal,
      headers: { Authorization: `Bearer ${user.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const fallback = response.status === 401 || response.status === 403 ? 'Iniciá sesión nuevamente.'
        : response.status === 400 ? 'Revisá el texto y la categoría.'
        : 'No se pudo completar la operación. Intentá nuevamente.';
      throw new PhraseRequestError(error.message || fallback, response.status);
    }
    if (response.status === 204) return null;
    return await response.json();
  } catch (error) {
    if (error instanceof PhraseRequestError) throw error;
    throw new PhraseRequestError('No se pudo conectar. Revisá tu conexión e intentá nuevamente.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
async function mutate(path: string, method: string, body?: unknown): Promise<Phrase | null> {
  const user = await session();
  const result = await request(user, path, method, body);
  if (method !== 'DELETE' && !isPhrase(result)) throw new Error('El servidor devolvió una frase inválida.');
  const previous = await readCache(user);
  if (previous) {
    const id = method === 'DELETE' ? Number(path.slice(1)) : result.idFrase;
    const next = previous.filter(p => p.idFrase !== id);
    if (result) next.push(result);
    await cache(user, next.sort((a, b) => a.idFrase - b.idFrase));
  }
  return result;
}

export const phraseService = {
  async catalog(signal?: AbortSignal): Promise<{ phrases: CatalogPhrase[]; offline: boolean }> {
    const user = await session();
    try {
      const result = await request(user, '/catalog', 'GET', undefined, signal);
      if (!Array.isArray(result) || !result.every(isCatalogPhrase)) throw new PhraseRequestError('El catálogo de frases es inválido.', 422);
      if (!signal?.aborted) await AsyncStorage.setItem(catalogCacheKey(user), JSON.stringify(result)).catch(() => {});
      return { phrases: result, offline: false };
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof PhraseRequestError && (error.status === 0 || error.status >= 500)) {
        try {
          const raw = await AsyncStorage.getItem(catalogCacheKey(user));
          const saved = raw ? JSON.parse(raw) : null;
          if (Array.isArray(saved) && saved.every(isCatalogPhrase)) return { phrases: saved, offline: true };
        } catch { /* An invalid cache must not replace the original error. */ }
      }
      throw error;
    }
  },
  async list(signal?: AbortSignal): Promise<{ phrases: Phrase[]; offline: boolean }> {
    const user = await session();
    try {
      const result = await request(user, '', 'GET', undefined, signal);
      if (!Array.isArray(result) || !result.every(isPhrase)) throw new PhraseRequestError('El servidor devolvió frases inválidas.', 422);
      if (!signal?.aborted) await cache(user, result);
      return { phrases: result, offline: false };
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof PhraseRequestError && (error.status === 0 || error.status >= 500)) {
        const saved = await readCache(user);
        if (saved) return { phrases: saved, offline: true };
      }
      throw error;
    }
  },
  create: (value: PhraseInput) => mutate('', 'POST', value) as Promise<Phrase>,
  update: (id: number, value: PhraseInput) => mutate(`/${id}`, 'PUT', value) as Promise<Phrase>,
  favorite: (id: number, favorita: boolean) => mutate(`/${id}/favorite`, 'PATCH', { favorita }) as Promise<Phrase>,
  remove: (id: number) => mutate(`/${id}`, 'DELETE'),
};
