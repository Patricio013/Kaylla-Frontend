import { profileService, readCachedPreferences } from '@/services/profile';

export type VisualSettings = { distance: number; vibration: boolean };
export async function loadVisualSettings(): Promise<VisualSettings> {
  const value = await readCachedPreferences();
  return { distance: value.distanciaAlertaMetros, vibration: value.vibracionActivada };
}
export async function saveVisualSettings(value: VisualSettings) {
  await profileService.preferences({ distanciaAlertaMetros: value.distance, vibracionActivada: value.vibration });
}
