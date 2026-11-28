// Perfil visual
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';
import { useAccountProfile } from '@/hooks/use-account-profile';
import { authService } from '@/services/auth';
import * as Speech from '@/services/speech';
import { VisualTile } from '@/components/visual-tile';
import { AccountEditModal } from '@/components/account-edit-modal';

export default function VisualProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile, setProfile, offline, loading, error, reload, generation } = useAccountProfile();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useFocusEffect(React.useCallback(() => { setEditing(false); return () => { void Speech.stop(); }; }, []));

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/visual-home'));
  const logout = async () => {
    if (leaving) return;
    setLeaving(true);
    try { await Speech.stop(); await authService.clearSession(); router.replace('/login'); }
    finally { setLeaving(false); }
  };
  const disconnected = !!error || offline;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header"
        accessibilityLabel={profile ? `Perfil de ${profile.nombre}` : 'Perfil'}>
        Perfil
      </Text>

      {disconnected && (
        <TouchableOpacity onPress={() => void reload()} disabled={loading} accessibilityRole="button"
          accessibilityLabel="Sin conexión. Reintentar" accessibilityLiveRegion="polite"
          style={[styles.banner, { borderColor: theme.danger }]}>
          <Ionicons name="cloud-offline" size={28} color={theme.danger} />
          <Text style={[styles.bannerText, { color: theme.text }]}>Sin conexión · Reintentar</Text>
        </TouchableOpacity>
      )}

      <View style={styles.tiles}>
        <VisualTile icon="person-circle" label="Mis datos" onPress={() => setEditing(true)}
          disabled={!profile || disconnected} loading={loading && !profile}
          accessibilityLabel={profile ? `Mis datos. ${profile.nombre}` : 'Mis datos'} />
        <VisualTile icon="options" label="Ajustes" onPress={() => router.push('/visual-settings')}
          accessibilityLabel="Ajustes de voz y alertas" />
        <VisualTile icon="people" label="Contactos" onPress={() => router.push('/visual-contacts')}
          accessibilityLabel="Contactos de emergencia" />
        <VisualTile icon="swap-horizontal" label="Cambiar asistencia" onPress={() => router.push('/choose-assistance')} />
      </View>

      <View style={styles.footer}>
        <VisualTile size="compact" icon="arrow-back" label="Volver" iconColor={theme.text} onPress={goBack} />
        <VisualTile size="compact" icon="log-out" label="Salir" tone="danger" onPress={() => void logout()}
          loading={leaving} accessibilityLabel="Cerrar sesión" />
      </View>

      <AccountEditModal large visible={editing} profile={profile} generation={generation} onClose={() => setEditing(false)}
        onSaved={value => setProfile(previous => previous ? { ...previous, ...value } : previous)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 16 },
  title: { fontSize: 32, fontWeight: 'bold', textAlign: 'center', paddingVertical: 8 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderWidth: 2, borderRadius: 14, paddingHorizontal: 16 },
  bannerText: { fontSize: 20, fontWeight: 'bold', flexShrink: 1 },
  tiles: { flex: 1, gap: 16 },
  footer: { flexDirection: 'row', gap: 16 },
});
