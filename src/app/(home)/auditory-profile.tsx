// Perfil auditivo
import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';
import { useAccountProfile } from '@/hooks/use-account-profile';
import { authService } from '@/services/auth';
import { profileService } from '@/services/profile';
import * as Speech from '@/services/speech';
import { AccountEditModal } from '@/components/account-edit-modal';
import { AuditoryTabs } from '@/components/auditory-tabs';

const SPEEDS = [
  { value: 0.8, label: 'Lenta' },
  { value: 1, label: 'Normal' },
  { value: 1.2, label: 'Rápida' },
  { value: 1.5, label: 'Muy rápida' },
];

export default function AuditoryProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile, setProfile, offline, loading, error, reload, generation } = useAccountProfile();
  const [editing, setEditing] = useState(false);
  const [savingSpeed, setSavingSpeed] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);

  useFocusEffect(React.useCallback(() => { setEditing(false); return () => { void Speech.stop(); }; }, []));

  const disconnected = !!error || offline;
  const locked = loading || disconnected || !profile || savingSpeed !== null;

  const changeSpeed = async (value: number) => {
    if (locked || profile?.preferencias.velocidadTts === value) return;
    const token = generation.current;
    setSavingSpeed(value);
    try {
      const result = await profileService.preferences({ velocidadTts: value });
      if (token !== generation.current) return;
      setProfile(result);
      void Speech.stop();
      Speech.speak('Hola, así sueno con esta velocidad.', { rate: value, language: 'es-AR' });
    } catch (e) {
      if (token === generation.current) Alert.alert('Velocidad de voz', e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally { setSavingSpeed(null); }
  };

  const logout = () => {
    Alert.alert('Cerrar sesión', '¿Querés salir de tu cuenta?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: () => {
        setLeaving(true);
        void Speech.stop().then(() => authService.clearSession()).then(() => router.replace('/login')).finally(() => setLeaving(false));
      } },
    ]);
  };

  const row = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, options: { danger?: boolean; last?: boolean } = {}) => (
    <TouchableOpacity onPress={onPress} disabled={leaving} accessibilityRole="button" accessibilityLabel={label}
      style={[styles.row, !options.last && { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border }]}>
      <View style={[styles.rowIcon, { backgroundColor: options.danger ? 'rgba(220,38,38,.12)' : theme.backgroundSelected }]}>
        <Ionicons name={icon} size={20} color={options.danger ? theme.danger : theme.accent} />
      </View>
      <Text style={[styles.rowText, { color: options.danger ? theme.danger : theme.text }]}>{label}</Text>
      {!options.danger && <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />}
    </TouchableOpacity>
  );

  const current = profile?.preferencias.velocidadTts;
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">Perfil</Text>

        {disconnected && (
          <TouchableOpacity onPress={() => void reload()} disabled={loading} accessibilityRole="button"
            style={[styles.banner, { backgroundColor: theme.backgroundElement, borderColor: theme.danger }]}>
            <Ionicons name="cloud-offline-outline" size={22} color={theme.danger} />
            <Text style={[styles.bannerText, { color: theme.text }]}>
              {offline ? 'Sin conexión. Mostrando datos guardados.' : error}
            </Text>
            <Text style={[styles.bannerAction, { color: theme.accent }]}>Reintentar</Text>
          </TouchableOpacity>
        )}

        <View style={[styles.card, styles.account, { backgroundColor: theme.backgroundElement }]}>
          {loading && !profile ? <ActivityIndicator color={theme.accent} accessibilityLabel="Cargando perfil" /> : (
            <>
              <View style={styles.accountText} accessible accessibilityLabel={profile ? `${profile.nombre}, ${profile.email}` : 'Perfil'}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>{profile?.nombre ?? '—'}</Text>
                <Text style={[styles.email, { color: theme.textSecondary }]} numberOfLines={1}>{profile?.email ?? ''}</Text>
              </View>
              <TouchableOpacity onPress={() => setEditing(true)} disabled={!profile || disconnected}
                accessibilityRole="button" accessibilityLabel="Editar mis datos"
                style={[styles.editButton, { borderColor: theme.border, opacity: !profile || disconnected ? .5 : 1 }]}>
                <Ionicons name="create-outline" size={18} color={theme.accent} />
                <Text style={[styles.editText, { color: theme.text }]}>Editar</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        <Text style={[styles.section, { color: theme.textSecondary }]} accessibilityRole="header">VOZ DEL TELÉFONO</Text>
        <View style={[styles.card, { backgroundColor: theme.backgroundElement, padding: 6 }]} accessibilityRole="radiogroup" accessibilityLabel="Velocidad de voz">
          <View style={styles.segmented}>
            {SPEEDS.map(option => {
              const selected = current === option.value;
              return (
                <TouchableOpacity key={option.value} disabled={locked} onPress={() => void changeSpeed(option.value)}
                  accessibilityRole="radio" accessibilityLabel={`Velocidad ${option.label}`} accessibilityState={{ checked: selected, disabled: locked }}
                  style={[styles.segment, selected && { backgroundColor: theme.background, borderColor: theme.accent }]}>
                  {savingSpeed === option.value ? <ActivityIndicator color={theme.accent} /> : (
                    <>
                      <Text style={[styles.segmentValue, { color: selected ? theme.text : theme.textSecondary }]}>{option.value}x</Text>
                      <Text style={[styles.segmentLabel, { color: selected ? theme.text : theme.textSecondary }]} numberOfLines={1}>{option.label}</Text>
                    </>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <Text style={[styles.footnote, { color: theme.textSecondary }]}>Se usa al reproducir frases y palabras reconocidas.</Text>

        <Text style={[styles.section, { color: theme.textSecondary }]} accessibilityRole="header">CUENTA</Text>
        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          {row('people', 'Contactos de emergencia', () => router.push('/auditory-contacts'))}
          {row('swap-horizontal', 'Cambiar asistencia', () => router.push('/choose-assistance'), { last: true })}
        </View>
        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          {row('log-out-outline', leaving ? 'Cerrando sesión…' : 'Cerrar sesión', logout, { danger: true, last: true })}
        </View>
      </ScrollView>

      <AuditoryTabs active="profile" disabled={leaving} />

      <AccountEditModal visible={editing} profile={profile} generation={generation} onClose={() => setEditing(false)}
        onSaved={value => setProfile(previous => previous ? { ...previous, ...value } : previous)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 32, gap: 12 },
  title: { fontSize: 30, fontWeight: 'bold', marginBottom: 4 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1.5 },
  bannerText: { flex: 1, fontSize: 15, lineHeight: 20 },
  bannerAction: { fontSize: 15, fontWeight: 'bold' },
  card: { borderRadius: 18, overflow: 'hidden' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, minHeight: 88 },
  accountText: { flex: 1, gap: 2 },
  name: { fontSize: 22, fontWeight: 'bold' },
  email: { fontSize: 15 },
  editButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: 44 },
  editText: { fontSize: 15, fontWeight: '600' },
  section: { fontSize: 13, fontWeight: '800', letterSpacing: 1, marginTop: 12, marginLeft: 4 },
  segmented: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, minHeight: 60, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  segmentValue: { fontSize: 17, fontWeight: 'bold' },
  segmentLabel: { fontSize: 12 },
  footnote: { fontSize: 13, marginLeft: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 60 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, fontSize: 17, fontWeight: '600' },
});
