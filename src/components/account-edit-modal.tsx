import React, { MutableRefObject, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/hooks/use-theme';
import { Profile, profileService } from '@/services/profile';

type Props = {
  visible: boolean;
  profile: Profile | null;
  generation: MutableRefObject<number>;
  onClose: () => void;
  onSaved: (value: { nombre: string; email: string }) => void;
  large?: boolean;
};

export function AccountEditModal({ visible, profile, generation, onClose, onSaved, large = false }: Props) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(profile?.nombre ?? ''); setEmail(profile?.email ?? '');
    setPassword(''); setNewPassword(''); setFormError('');
  }, [visible, profile]);

  const close = () => { if (!busy) onClose(); };
  const save = async () => {
    if (busy || !profile) return;
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) { setFormError('Ingresá tu nombre y un correo válido.'); return; }
    if ((email.trim().toLowerCase() !== profile.email.toLowerCase() || newPassword) && !password) {
      setFormError('Ingresá tu contraseña actual para cambiar el correo o la contraseña.'); return;
    }
    if (newPassword && newPassword.length < 6) { setFormError('La contraseña nueva debe tener al menos 6 caracteres.'); return; }
    const token = generation.current;
    setBusy(true); setFormError('');
    try {
      const value = await profileService.account({
        nombre: name.trim(), email: email.trim(),
        ...(password ? { passwordActual: password } : {}), ...(newPassword ? { passwordNueva: newPassword } : {}),
      });
      if (token !== generation.current) return;
      onSaved({ nombre: value.nombre, email: value.email });
      onClose();
      Alert.alert('Perfil', 'Tus datos se guardaron.');
    } catch (e) {
      if (token === generation.current) setFormError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally { setBusy(false); }
  };

  const fields = [
    { label: 'Nombre', value: name, change: setName, max: 100, capitalize: 'words' as const },
    { label: 'Correo electrónico', value: email, change: setEmail, max: 150, keyboard: 'email-address' as const },
    { label: 'Contraseña actual', value: password, change: setPassword, max: 72, secure: true },
    { label: 'Nueva contraseña (opcional)', value: newPassword, change: setNewPassword, max: 72, secure: true },
  ];
  const text = { color: theme.text };
  return (
    <Modal visible={visible} transparent onRequestClose={close} animationType="fade" statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.form, { backgroundColor: theme.background }]} accessibilityViewIsModal>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={[styles.title, text, large && styles.titleLarge]} accessibilityRole="header">Mis datos</Text>
            {fields.map(field => (
              <View key={field.label} style={styles.field}>
                <Text style={[styles.label, text, large && styles.labelLarge]}>{field.label}</Text>
                <TextInput value={field.value} onChangeText={field.change} editable={!busy} maxLength={field.max}
                  secureTextEntry={field.secure} autoCapitalize={field.capitalize ?? 'none'} keyboardType={field.keyboard ?? 'default'}
                  accessibilityLabel={field.label}
                  style={[styles.input, large && styles.inputLarge, text, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]} />
              </View>
            ))}
            {!large && <Text style={[styles.hint, { color: theme.textSecondary }]}>Para cambiar el correo o la contraseña, ingresá la contraseña actual.</Text>}
            {!!formError && <Text style={[styles.hint, { color: theme.danger }]} accessibilityLiveRegion="assertive" accessibilityRole="alert">{formError}</Text>}
            <View style={styles.row}>
              <TouchableOpacity disabled={busy} onPress={close} accessibilityRole="button"
                style={[styles.button, large && styles.buttonLarge, { borderColor: theme.border }]}>
                <Text style={[styles.buttonText, large && styles.buttonTextLarge, text]}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={busy} onPress={() => void save()} accessibilityRole="button" accessibilityLabel="Guardar"
                accessibilityState={{ busy }}
                style={[styles.button, large && styles.buttonLarge, { backgroundColor: theme.primary, borderColor: theme.primary }]}>
                {busy ? <ActivityIndicator color={theme.primaryText} />
                  : <Text style={[styles.buttonText, large && styles.buttonTextLarge, { color: theme.primaryText }]}>Guardar</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.65)', padding: 20, justifyContent: 'center' },
  form: { borderRadius: 20, maxHeight: '90%', maxWidth: 560, width: '100%', alignSelf: 'center' },
  content: { padding: 24, gap: 14 },
  title: { fontSize: 24, fontWeight: 'bold' }, titleLarge: { fontSize: 30 },
  field: { gap: 6 },
  label: { fontSize: 16, fontWeight: '600' }, labelLarge: { fontSize: 20 },
  input: { minHeight: 52, fontSize: 18, paddingHorizontal: 14, borderWidth: 1, borderRadius: 12 },
  inputLarge: { minHeight: 64, fontSize: 22, borderWidth: 2 },
  hint: { fontSize: 15, lineHeight: 21 },
  row: { flexDirection: 'row', gap: 12, marginTop: 8 },
  button: { flex: 1, minHeight: 52, borderWidth: 2, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  buttonLarge: { minHeight: 68 },
  buttonText: { fontSize: 17, fontWeight: 'bold' }, buttonTextLarge: { fontSize: 22 },
});
