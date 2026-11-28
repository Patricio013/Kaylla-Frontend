import React from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, Text, TouchableOpacity, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  iconColor?: string;
  disabled?: boolean;
  loading?: boolean;
  size?: 'large' | 'compact';
  tone?: 'default' | 'danger';
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function VisualTile({ icon, label, onPress, accessibilityLabel, accessibilityHint, iconColor, disabled,
  loading, size = 'large', tone = 'default', selected, style }: Props) {
  const theme = useTheme();
  const color = tone === 'danger' ? theme.danger : iconColor ?? theme.primary;
  const compact = size === 'compact';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading, ...(selected !== undefined ? { selected } : {}) }}
      style={[
        compact ? styles.compact : styles.large,
        {
          backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
          borderColor: tone === 'danger' ? theme.danger : selected ? theme.primary : theme.border,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}>
      {loading
        ? <ActivityIndicator size="large" color={color} />
        : <Ionicons name={icon} size={compact ? 32 : 48} color={color} />}
      <Text style={[compact ? styles.compactText : styles.largeText, { color: tone === 'danger' ? theme.danger : theme.text }]}
        numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  large: {
    flex: 1,
    minHeight: 96,
    borderWidth: 3,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 20,
  },
  largeText: { flex: 1, fontSize: 26, fontWeight: 'bold' },
  compact: {
    flex: 1,
    minHeight: 72,
    borderWidth: 2,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 10,
  },
  compactText: { flexShrink: 1, fontSize: 22, fontWeight: 'bold' },
});
