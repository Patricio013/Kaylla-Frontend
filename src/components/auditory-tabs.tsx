import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';

type Tab = 'interpreter' | 'phrases' | 'profile';
const TABS = [
  { key: 'interpreter', label: 'Intérprete', icon: 'videocam', iconOutline: 'videocam-outline', route: '/auditory-home' },
  { key: 'phrases', label: 'Frases', icon: 'chatbubbles', iconOutline: 'chatbubbles-outline', route: '/auditory-phrases' },
  { key: 'profile', label: 'Perfil', icon: 'person', iconOutline: 'person-outline', route: '/auditory-profile' },
] as const;

export function AuditoryTabs({ active, disabled = false }: { active: Tab; disabled?: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist"
      style={[styles.bar, { borderColor: theme.border, backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map(tab => {
        const selected = tab.key === active;
        return (
          <TouchableOpacity key={tab.key} style={styles.tab} disabled={disabled || selected}
            onPress={() => router.replace(tab.route)}
            accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected }}>
            <View style={[styles.pill, selected && { backgroundColor: theme.backgroundSelected }]}>
              <Ionicons name={selected ? tab.icon : tab.iconOutline} size={24} color={selected ? theme.accent : theme.textSecondary} />
            </View>
            <Text style={[styles.label, { color: selected ? theme.text : theme.textSecondary, fontWeight: selected ? '700' : '500' }]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 56 },
  pill: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13 },
});
