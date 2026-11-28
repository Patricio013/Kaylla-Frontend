// Servicio de perfil
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '@/constants/api';
import { authService, UserSession } from '@/services/auth';

export type Preferences = { tipoDiscapacidad: 'VISUAL' | 'AUDITIVA'; distanciaAlertaMetros: number; vibracionActivada: boolean; velocidadTts: number };
export type Profile = { idUsuario: number; nombre: string; email: string; preferencias: Preferences };
export type Contact = { idContacto: number; nombreContacto: string; telefono: string; relacionParentesco: string; esPrincipal: boolean };
export type ContactInput = Pick<Contact, 'nombreContacto' | 'telefono' | 'relacionParentesco'>;
export type AccountInput = { nombre: string; email: string; passwordActual?: string; passwordNueva?: string };
export class ProfileError extends Error { constructor(message: string, public status = 0) { super(message); } }
const key = (id: number) => `@kaylla_profile_${id}`;
const defaults = (): Preferences => ({ tipoDiscapacidad: 'VISUAL', distanciaAlertaMetros: 3, vibracionActivada: true, velocidadTts: 1 });
const validPreferences = (p: Preferences) => p && ['VISUAL', 'AUDITIVA'].includes(p.tipoDiscapacidad) &&
  [1, 2, 3].includes(p.distanciaAlertaMetros) && typeof p.vibracionActivada === 'boolean' &&
  Number.isFinite(p.velocidadTts) && p.velocidadTts >= .5 && p.velocidadTts <= 2;
const validProfile = (p: Profile) => p && Number.isSafeInteger(p.idUsuario) && p.idUsuario > 0 &&
  typeof p.nombre === 'string' && typeof p.email === 'string' && validPreferences(p.preferencias);
const validContact = (p: Contact) => p && Number.isSafeInteger(p.idContacto) && p.idContacto > 0 &&
  typeof p.nombreContacto === 'string' && typeof p.telefono === 'string' &&
  (p.relacionParentesco === null || typeof p.relacionParentesco === 'string') && typeof p.esPrincipal === 'boolean';
async function session() {
  const user = await authService.getSession();
  if (!user?.token) throw new ProfileError('Iniciá sesión nuevamente.', 401);
  return user;
}
async function cached(user: UserSession): Promise<Profile | null> {
  try { const raw = await AsyncStorage.getItem(key(user.idUsuario)); const value = raw ? JSON.parse(raw) : null;
    return validProfile(value) && value.idUsuario === user.idUsuario ? value : null;
  } catch { return null; }
}
async function cache(profile: Profile) { await AsyncStorage.setItem(key(profile.idUsuario), JSON.stringify(profile)).catch(() => {}); }
async function request(user: UserSession, path: string, method = 'GET', body?: unknown, signal?: AbortSignal) {
  const controller = new AbortController(); const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort); const timer = setTimeout(abort, 15000);
  try {
    const response = await fetch(`${API_BASE_URL}/profile${path}`, { method, signal: controller.signal,
      headers: { Authorization: `Bearer ${user.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!response.ok) { const data = await response.json().catch(() => ({}));
      throw new ProfileError(data.message || (response.status === 401 || response.status === 403
        ? 'Iniciá sesión nuevamente.' : 'No se pudo guardar. Revisá los datos e intentá nuevamente.'), response.status); }
    return response.status === 204 ? null : await response.json();
  } catch (error) { if (error instanceof ProfileError) throw error;
    throw new ProfileError('No se pudo conectar con el servidor. Intentá nuevamente.');
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}
async function remember(user: UserSession, profile: Profile) {
  if (!validProfile(profile) || profile.idUsuario !== user.idUsuario) throw new ProfileError('El servidor devolvió un perfil inválido.', 422);
  await cache(profile);
  const active = await authService.getSession();
  if (active?.idUsuario !== user.idUsuario || active.token !== user.token) throw new ProfileError('La sesión cambió. Iniciá sesión nuevamente.', 401);
  await authService.saveSession({ ...active, nombre: profile.nombre, email: profile.email, tipoDiscapacidad: profile.preferencias.tipoDiscapacidad });
  return profile;
}
export async function readCachedPreferences(): Promise<Preferences> {
  const user = await authService.getSession();
  return user ? (await cached(user))?.preferencias || { ...defaults(), tipoDiscapacidad: user.tipoDiscapacidad === 'AUDITIVA' ? 'AUDITIVA' : 'VISUAL' } : defaults();
}
export const profileService = {
  async load(signal?: AbortSignal): Promise<{ profile: Profile; offline: boolean }> {
    const user = await session();
    try { const value = await request(user, '', 'GET', undefined, signal);
      if (signal?.aborted) throw new ProfileError('Solicitud cancelada.');
      return { profile: await remember(user, value), offline: false };
    } catch (error) {
      if (!signal?.aborted && error instanceof ProfileError && (error.status === 0 || error.status >= 500)) {
        const value = await cached(user); if (value) return { profile: value, offline: true };
      }
      throw error;
    }
  },
  async preferences(value: Partial<Preferences>): Promise<Profile> {
    const user = await session(); return remember(user, await request(user, '/preferences', 'PATCH', value));
  },
  async account(value: AccountInput): Promise<UserSession> {
    const user = await session(); const updated = await request(user, '/account', 'PUT', value) as UserSession;
    if (typeof updated?.token !== 'string' || !updated.token || updated.idUsuario !== user.idUsuario || typeof updated.email !== 'string' ||
        typeof updated.nombre !== 'string' || !['VISUAL', 'AUDITIVA'].includes(updated.tipoDiscapacidad)) throw new ProfileError('Respuesta de cuenta inválida.', 422);
    const previous = await cached(user);
    const active = await authService.getSession();
    if (active?.idUsuario !== user.idUsuario || active.token !== user.token) throw new ProfileError('La sesión cambió. Iniciá sesión nuevamente.', 401);
    await authService.saveSession(updated);
    if (previous) await cache({ ...previous, nombre: updated.nombre, email: updated.email });
    return updated;
  },
  async contacts(signal?: AbortSignal): Promise<Contact[]> {
    const result = await request(await session(), '/contacts', 'GET', undefined, signal);
    if (!Array.isArray(result) || !result.every(validContact)) throw new ProfileError('El servidor devolvió contactos inválidos.', 422);
    return result;
  },
  async saveContact(value: ContactInput, id?: number): Promise<Contact> {
    const result = await request(await session(), id ? `/contacts/${id}` : '/contacts', id ? 'PUT' : 'POST', value);
    if (!validContact(result)) throw new ProfileError('El servidor devolvió un contacto inválido.', 422);
    return result;
  },
  async primary(id: number) { await request(await session(), `/contacts/${id}/primary`, 'PATCH'); },
  async removeContact(id: number) { await request(await session(), `/contacts/${id}`, 'DELETE'); },
};
