// Elección del tipo de asistencia
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { profileService } from '@/services/profile';
import { Ionicons } from '@expo/vector-icons';

export default function ChooseAssistanceScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const active = useRef(false);
  useFocusEffect(React.useCallback(() => { active.current = true; return () => { active.current = false; }; }, []));
  const select = async (type: 'VISUAL' | 'AUDITIVA') => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      await profileService.preferences({ tipoDiscapacidad: type });
      if (active.current) router.replace(type === 'VISUAL' ? '/visual-home' : '/auditory-home');
    } catch (error) { if (active.current) Alert.alert('Asistencia', error instanceof Error ? error.message : 'No se pudo guardar la asistencia.'); }
    finally { busyRef.current = false; setBusy(false); }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={[styles.backButton, { borderColor: theme.text }]}
          disabled={busy} onPress={() => router.back()}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <Ionicons name="arrow-back" size={32} color={theme.text} />
        </TouchableOpacity>
        <Text
          style={[styles.title, { color: theme.text }]}
          accessibilityRole="header"
          accessibilityLabel="Elegí tu asistencia"
        >
          Elegí tu asistencia
        </Text>
      </View>

      {busy && <ActivityIndicator color={theme.accent} accessibilityLabel="Guardando asistencia" />}
      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={[
            styles.cardButton,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}
          disabled={busy} onPress={() => void select('VISUAL')}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Asistencia visual"
          accessibilityHint="Para personas ciegas o con baja visión"
        >
          <Ionicons name="eye" size={80} color={theme.accent} />
          <Text style={[styles.cardText, { color: theme.text }]}>Asistencia visual</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.cardButton,
            { backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}
          disabled={busy} onPress={() => void select('AUDITIVA')}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Asistencia auditiva"
          accessibilityHint="Para personas sordas o hipoacúsicas"
        >
          <Ionicons name="hand-right" size={80} color={theme.primary} />
          <Text style={[styles.cardText, { color: theme.text }]}>Asistencia auditiva</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
    gap: 16,
  },
  backButton: {
    width: 56,
    height: 56,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  buttonContainer: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    gap: 32,
    paddingBottom: 40,
  },
  cardButton: {
    flex: 0.4,
    borderWidth: 3,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  cardText: {
    fontSize: 26,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});
