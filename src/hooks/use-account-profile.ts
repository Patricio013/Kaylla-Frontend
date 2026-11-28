import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Profile, profileService } from '@/services/profile';

export function useAccountProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    const token = generation.current; setLoading(true); setError('');
    try { const value = await profileService.load(controller.signal);
      if (!controller.signal.aborted && token === generation.current) { setProfile(value.profile); setOffline(value.offline); }
    } catch (e) {
      if (!controller.signal.aborted && token === generation.current) { setProfile(null); setError(e instanceof Error ? e.message : 'No se pudo cargar el perfil.'); }
    } finally { if (!controller.signal.aborted && token === generation.current) setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => {
    generation.current++; setProfile(null); setOffline(false); void reload();
    return () => { generation.current++; pending.current?.abort(); };
  }, [reload]));
  return { profile, setProfile, offline, loading, error, reload, generation };
}
