// Ajustes del perfil visual
import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';
import { useAccountProfile } from '@/hooks/use-account-profile';
import { profileService } from '@/services/profile';
import * as Speech from '@/services/speech';
import { VisualTile } from '@/components/visual-tile';

const DISTANCES = [1, 2, 3];
const SPEEDS = [0.8, 1, 1.2, 1.5];

export default function VisualSettingsScreen() {
  const router = useRouter(); const theme = useTheme();
  const { profile, setProfile, loading, offline, error, reload, generation } = useAccountProfile();
  const [distance, setDistance] = useState(3); const [vibration, setVibration] = useState(true); const [speed, setSpeed] = useState(1);
  const [busy, setBusy] = useState(false); const busyRef = useRef(false);
  useEffect(() => () => { void Speech.stop(); }, []);
  useEffect(() => { if (profile) { setDistance(profile.preferencias.distanciaAlertaMetros); setVibration(profile.preferencias.vibracionActivada); setSpeed(profile.preferencias.velocidadTts); } }, [profile]);
  const disabled = loading || busy || offline || !profile;
  const text = { color: theme.text };

  const save = async () => {
    if (busyRef.current || disabled) return; busyRef.current = true; setBusy(true); const token = generation.current;
    try {
      const result = await profileService.preferences({ distanciaAlertaMetros: distance, vibracionActivada: vibration, velocidadTts: speed });
      if (token === generation.current) { setProfile(result); Speech.speak('Ajustes guardados.', { rate: speed, language: 'es-AR' }); router.back(); }
    } catch (e) { if (token === generation.current) Alert.alert('Ajustes', e instanceof Error ? e.message : 'No se pudo guardar.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const chooseSpeed = (value: number) => {
    setSpeed(value); void Speech.stop();
    Speech.speak('Así suena esta velocidad.', { rate: value, language: 'es-AR' });
  };

  const option = (label: string, a11y: string, selected: boolean, onPress: () => void) => (
    <TouchableOpacity key={label} disabled={disabled} onPress={onPress}
      accessibilityRole="radio" accessibilityLabel={a11y} accessibilityState={{ checked: selected, disabled }}
      style={[styles.option, { borderColor: selected ? theme.primary : theme.border,
        backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement, opacity: disabled ? .5 : 1 }]}>
      <Text style={[styles.optionText, text]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, text]} accessibilityRole="header">Ajustes</Text>
      {(!!error || offline) && (
        <TouchableOpacity onPress={() => void reload()} disabled={loading} accessibilityRole="button" accessibilityLabel="Sin conexión. Reintentar"
          style={[styles.banner, { borderColor: theme.danger }]}>
          <Ionicons name="cloud-offline" size={28} color={theme.danger} />
          <Text style={[styles.bannerText, text]}>Sin conexión · Reintentar</Text>
        </TouchableOpacity>
      )}

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.section} accessibilityRole="radiogroup" accessibilityLabel="Distancia de alerta">
          <Text style={[styles.heading, text]} accessibilityRole="header">Distancia de alerta</Text>
          <View style={styles.row}>{DISTANCES.map(value =>
            option(`${value} m`, `${value} ${value === 1 ? 'metro' : 'metros'}`, distance === value, () => setDistance(value)))}</View>
        </View>

        <View style={styles.section} accessibilityRole="radiogroup" accessibilityLabel="Velocidad de voz">
          <Text style={[styles.heading, text]} accessibilityRole="header">Velocidad de voz</Text>
          <View style={styles.row}>{SPEEDS.map(value =>
            option(`${value}x`, `Velocidad ${value}`, speed === value, () => chooseSpeed(value)))}</View>
        </View>

        <TouchableOpacity disabled={disabled} onPress={() => setVibration(v => !v)}
          accessibilityRole="switch" accessibilityLabel="Vibración" accessibilityState={{ checked: vibration, disabled }}
          style={[styles.toggle, { borderColor: vibration ? theme.primary : theme.border, backgroundColor: theme.backgroundElement, opacity: disabled ? .5 : 1 }]}>
          <Ionicons name={vibration ? 'phone-portrait' : 'phone-portrait-outline'} size={44} color={vibration ? theme.primary : theme.textSecondary} />
          <Text style={[styles.toggleText, text]}>Vibración</Text>
          <Text style={[styles.toggleState, { color: vibration ? theme.success : theme.textSecondary }]}>{vibration ? 'Sí' : 'No'}</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.footer}>
        <VisualTile size="compact" icon="arrow-back" label="Volver" iconColor={theme.text} disabled={busy}
          onPress={() => { void Speech.stop(); router.back(); }} />
        <VisualTile size="compact" icon="checkmark-circle" label="Guardar" iconColor={theme.success}
          onPress={() => void save()} disabled={disabled && !busy} loading={busy} accessibilityLabel="Guardar ajustes" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 16 },
  title: { fontSize: 32, fontWeight: 'bold', textAlign: 'center', paddingVertical: 8 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderWidth: 2, borderRadius: 14, paddingHorizontal: 16 },
  bannerText: { fontSize: 20, fontWeight: 'bold', flexShrink: 1 },
  content: { gap: 28, paddingBottom: 8 },
  section: { gap: 12 },
  heading: { fontSize: 24, fontWeight: 'bold' },
  row: { flexDirection: 'row', gap: 12 },
  option: { flex: 1, minHeight: 72, borderWidth: 3, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  optionText: { fontSize: 24, fontWeight: 'bold' },
  toggle: { minHeight: 96, borderWidth: 3, borderRadius: 20, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, gap: 20 },
  toggleText: { flex: 1, fontSize: 26, fontWeight: 'bold' },
  toggleState: { fontSize: 26, fontWeight: '900' },
  footer: { flexDirection: 'row', gap: 16 },
});
