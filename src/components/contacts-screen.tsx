// Contactos de emergencia
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { Contact, profileService } from '@/services/profile';

export default function ContactsScreen({ visual = false }: { visual?: boolean }) {
  const theme = useTheme(); const router = useRouter(); const text = { color: theme.text };
  const [contacts, setContacts] = useState<Contact[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [busy, setBusy] = useState(false); const busyRef = useRef(false); const generation = useRef(0); const pending = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<Contact | null>(null);
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [relationship, setRelationship] = useState(''); const [formError, setFormError] = useState('');
  const reload = useCallback(async () => {
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller; const token = generation.current;
    setLoading(true); setError('');
    try { const value = await profileService.contacts(controller.signal); if (token === generation.current && !controller.signal.aborted) setContacts(value); }
    catch (e) { if (token === generation.current && !controller.signal.aborted) { setContacts([]); setError(e instanceof Error ? e.message : 'No se pudieron cargar los contactos.'); } }
    finally { if (token === generation.current && !controller.signal.aborted) setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => {
    generation.current++; setContacts([]); setOpen(false); void reload();
    return () => { generation.current++; pending.current?.abort(); };
  }, [reload]));
  const act = async (operation: () => Promise<void>, inForm = false) => {
    if (busyRef.current) return; busyRef.current = true; setBusy(true); const token = generation.current;
    try { await operation(); } catch (e) { if (token === generation.current) {
      const value = e instanceof Error ? e.message : 'No se pudo guardar.';
      if (inForm) setFormError(value); else Alert.alert('Contactos', value);
    } } finally { busyRef.current = false; setBusy(false); }
  };
  const edit = (contact?: Contact) => { setEditing(contact || null); setName(contact?.nombreContacto || ''); setPhone(contact?.telefono || ''); setRelationship(contact?.relacionParentesco || ''); setFormError(''); setOpen(true); };
  const save = () => {
    if (!name.trim() || !relationship.trim() || !/^[+0-9][0-9 ()-]{4,19}$/.test(phone.trim())) { setFormError('Completá el nombre, un teléfono válido y el vínculo.'); return; }
    const token = generation.current;
    void act(async () => {
      const value = await profileService.saveContact({ nombreContacto: name.trim(), telefono: phone.trim(), relacionParentesco: relationship.trim() }, editing?.idContacto);
      if (token === generation.current) { setContacts(previous => editing ? previous.map(c => c.idContacto === value.idContacto ? value : c) : [...previous, value]); setOpen(false); }
    }, true);
  };
  const primary = (id: number) => { const token = generation.current; void act(async () => {
    await profileService.primary(id); if (token === generation.current) setContacts(previous => previous.map(c => ({ ...c, esPrincipal: c.idContacto === id })));
  }); };
  const remove = (contact: Contact) => { const token = generation.current;
    Alert.alert('Eliminar contacto', `¿Querés eliminar a ${contact.nombreContacto}?`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Eliminar', style: 'destructive', onPress: () => {
      if (token !== generation.current) return;
      void act(async () => { await profileService.removeContact(contact.idContacto); if (token === generation.current) await reload(); });
    } }]);
  };
  const button = (label: string, onPress: () => void, disabled = false, a11y?: string, grow = false) => <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y ?? label}
    style={[styles.button, visual && styles.buttonLarge, grow && styles.grow, { borderColor: theme.border, backgroundColor: theme.backgroundElement, opacity: disabled ? .5 : 1 }]}><Text style={[styles.buttonText, text, visual && styles.large]}>{label}</Text></TouchableOpacity>;
  return <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={[styles.title, text]} accessibilityRole="header">Contactos de emergencia</Text>
      {loading && <ActivityIndicator color={theme.accent} accessibilityLabel="Cargando contactos" />}
      {!!error && <><Text style={{ color: theme.danger }} accessibilityLiveRegion="polite">{error}</Text>{button('Reintentar', () => void reload(), busy || loading)}</>}
      {!loading && !error && contacts.length === 0 && <Text style={text}>Todavía no tenés contactos guardados.</Text>}
      {contacts.map(contact => <View key={contact.idContacto} style={[styles.card, { borderColor: theme.border }]}>
        <Text style={[styles.name, text]}>{contact.nombreContacto}{contact.esPrincipal ? ' · Principal' : ''}</Text>
        <Text style={[styles.info, text]}>{contact.telefono}</Text><Text style={[styles.info, text]}>{contact.relacionParentesco}</Text>
        <View style={styles.row}>{button('Editar', () => edit(contact), busy || loading || !!error, `Editar a ${contact.nombreContacto}`, true)}
          {!contact.esPrincipal && button('Hacer principal', () => primary(contact.idContacto), busy || loading || !!error, `Hacer principal a ${contact.nombreContacto}`, true)}
          {button('Eliminar', () => remove(contact), busy || loading || !!error, `Eliminar a ${contact.nombreContacto}`, true)}</View>
      </View>)}
      {button('Agregar contacto', () => edit(), busy || loading || !!error)}
      {busy && <ActivityIndicator color={theme.accent} accessibilityLabel="Guardando cambios" />}
    </ScrollView>
    <View style={styles.footer}>{button('Volver', () => router.back(), busy, 'Volver al perfil')}</View>
    <Modal visible={open} transparent onRequestClose={() => { if (!busy) setOpen(false); }} animationType="fade">
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={[styles.form, { backgroundColor: theme.background }]} accessibilityViewIsModal>
        <ScrollView keyboardShouldPersistTaps="handled"><Text style={[styles.name, text]} accessibilityRole="header">{editing ? 'Editar contacto' : 'Agregar contacto'}</Text>
          {[{ label: 'Nombre del contacto', value: name, change: setName, max: 100 }, { label: 'Teléfono', value: phone, change: setPhone, max: 20 }, { label: 'Vínculo (por ejemplo: familiar o amistad)', value: relationship, change: setRelationship, max: 50 }].map(field => <View key={field.label}>
            <Text style={[styles.label, text]}>{field.label}</Text><TextInput value={field.value} onChangeText={field.change} maxLength={field.max} editable={!busy} keyboardType={field.label === 'Teléfono' ? 'phone-pad' : 'default'}
              accessibilityLabel={field.label} style={[styles.input, text, { borderColor: theme.border }]} /></View>)}
          {!!formError && <Text style={{ color: theme.danger }} accessibilityLiveRegion="polite">{formError}</Text>}
          <View style={styles.row}>{button('Cancelar', () => setOpen(false), busy)}{button(busy ? 'Guardando…' : 'Guardar', save, busy)}</View>
        </ScrollView></View></KeyboardAvoidingView>
    </Modal>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  container: { flex: 1 }, content: { padding: 20, gap: 16, paddingBottom: 32 }, title: { fontSize: 28, fontWeight: 'bold' },
  card: { padding: 16, borderWidth: 1, borderRadius: 12, gap: 8 }, name: { fontSize: 23, fontWeight: 'bold' }, info: { fontSize: 20 },
  button: { minHeight: 56, padding: 12, borderWidth: 1, borderRadius: 12, justifyContent: 'center', alignItems: 'center' }, buttonText: { fontSize: 18, fontWeight: '600' }, large: { fontSize: 24, fontWeight: 'bold' },
  buttonLarge: { minHeight: 76, borderWidth: 2, borderRadius: 16 }, grow: { flexGrow: 1 }, footer: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }, label: { fontSize: 17, marginTop: 12, marginBottom: 6 }, input: { minHeight: 48, borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 18 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.65)', padding: 20, justifyContent: 'center' }, form: { padding: 20, borderRadius: 16, maxHeight: '90%', maxWidth: 560, width: '100%', alignSelf: 'center' },
});
