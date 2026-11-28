// Frases rápidas
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from '@/services/speech';
import { useTheme } from '@/hooks/use-theme';
import { AuditoryTabs } from '@/components/auditory-tabs';
import { CatalogPhrase, Phrase, phraseService } from '@/services/phrases';

type DisplayPhrase = Phrase & { origin: 'catalog' | 'personal' };
const message = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación.';

export default function AuditoryPhrasesScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const cardWidth = (Math.min(width, 800) - 40 - 12) / 2;
  const [phrases, setPhrases] = useState<Phrase[]>([]);
  const [catalog, setCatalog] = useState<CatalogPhrase[]>([]);
  const [catalogOffline, setCatalogOffline] = useState(false);
  const [personalReady, setPersonalReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [category, setCategory] = useState('Todas');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Phrase | null>(null);
  const [text, setText] = useState('');
  const [formCategory, setFormCategory] = useState('General');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [showLarge, setShowLarge] = useState(false);
  const [actionsFor, setActionsFor] = useState<DisplayPhrase | null>(null);
  const generation = useRef(0);
  const loadController = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const current = generation.current;
    setLoading(true);
    setError('');
    try {
      const [personal, predefined] = await Promise.allSettled([
        phraseService.list(controller.signal), phraseService.catalog(controller.signal),
      ]);
      if (!controller.signal.aborted && current === generation.current) {
        const errors: string[] = [];
        if (personal.status === 'fulfilled') {
          setPhrases(personal.value.phrases);
          setOffline(personal.value.offline);
          setPersonalReady(true);
        } else {
          setPhrases([]);
          setPersonalReady(false);
          errors.push(`Tus frases: ${message(personal.reason)}`);
        }
        if (predefined.status === 'fulfilled') {
          setCatalog(predefined.value.phrases);
          setCatalogOffline(predefined.value.offline);
        } else {
          setCatalog([]);
          setCatalogOffline(false);
          errors.push(`Frases predeterminadas: ${message(predefined.reason)}`);
        }
        setError(errors.join('\n'));
      }
    } catch (failure) {
      if (!controller.signal.aborted && current === generation.current) setError(message(failure));
    } finally {
      if (!controller.signal.aborted && current === generation.current) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    generation.current++;
    setPhrases([]);
    setCatalog([]);
    setCatalogOffline(false);
    setPersonalReady(false);
    setCategory('Todas');
    setFavoritesOnly(false);
    setSearch('');
    setFormOpen(false);
    setOffline(false);
    setSpeakingKey(null);
    setShowLarge(false);
    setActionsFor(null);
    void load();
    return () => {
      generation.current++;
      loadController.current?.abort();
      void Speech.stop();
    };
  }, [load]));

  const speak = async (phrase: DisplayPhrase) => {
    const key = `${phrase.origin}:${phrase.idFrase}`;
    const done = () => setSpeakingKey(current => current === key ? null : current);
    try {
      await Speech.stop();
      setSpeakingKey(key);
      Speech.speak(phrase.textoEspanol, { language: 'es-AR', onDone: done, onStopped: done, onError: () => {
        done(); Alert.alert('Voz no disponible', 'No se pudo reproducir la frase. Revisá el motor de voz del celular.');
      } });
    } catch { done(); Alert.alert('Voz no disponible', 'No se pudo reproducir la frase.'); }
  };

  const openForm = (phrase?: Phrase) => {
    setEditing(phrase || null);
    setText(phrase?.textoEspanol || '');
    setFormCategory(phrase?.categoria || 'General');
    setFormError('');
    setFormOpen(true);
  };

  const mutate = async (operation: () => Promise<void>, inForm = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const current = generation.current;
    try { await operation(); }
    catch (failure) {
      if (current === generation.current) {
        if (inForm) setFormError(message(failure));
        else Alert.alert('Frases', message(failure));
      }
    } finally { busyRef.current = false; setBusy(false); }
  };

  const save = () => {
    const value = { textoEspanol: text.trim(), categoria: formCategory.trim() };
    if (!value.textoEspanol || !value.categoria) {
      setFormError('Completá la frase y su categoría.'); return;
    }
    const current = generation.current;
    void mutate(async () => {
      const result = editing ? await phraseService.update(editing.idFrase, value) : await phraseService.create(value);
      if (current !== generation.current) return;
      setPhrases(previous => editing ? previous.map(p => p.idFrase === result.idFrase ? result : p) : [...previous, result]);
      setFormOpen(false);
      setCategory('Todas');
      setSearch('');
      if (!editing) setFavoritesOnly(false);
    }, true);
  };

  const favorite = (phrase: Phrase) => {
    const current = generation.current;
    void mutate(async () => {
      const updated = await phraseService.favorite(phrase.idFrase, !phrase.favorita);
      if (current === generation.current) setPhrases(previous => previous.map(p => p.idFrase === updated.idFrase ? updated : p));
    });
  };

  const remove = (phrase: Phrase) => {
    const current = generation.current;
    Alert.alert('Eliminar frase', `¿Querés eliminar “${phrase.textoEspanol}”?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => {
        if (current !== generation.current) return;
        void mutate(async () => {
          await phraseService.remove(phrase.idFrase);
          if (current === generation.current) setPhrases(previous => previous.filter(p => p.idFrase !== phrase.idFrase));
        });
      } },
    ]);
  };

  const all: DisplayPhrase[] = [
    ...catalog.map(p => ({ ...p, favorita: false, origin: 'catalog' as const })),
    ...phrases.map(p => ({ ...p, origin: 'personal' as const })),
  ];
  const categories = ['Todas', ...new Set(all.map(p => p.categoria))];
  const activeCategory = categories.includes(category) ? category : 'Todas';
  const filtered = all.filter(p => (!favoritesOnly || p.favorita) &&
    (activeCategory === 'Todas' || p.categoria === activeCategory) &&
    p.textoEspanol.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')));
  const keyOf = (p: DisplayPhrase) => `${p.origin}:${p.idFrase}`;
  const speakingPhrase = all.find(p => keyOf(p) === speakingKey) ?? null;
  const canEdit = !busy && !offline && !loading && personalReady;
  const textStyle = { color: theme.text };
  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundElement }];
  const formCategories = [...new Set(['General', ...all.map(p => p.categoria)])];

  const chip = (key: string, label: string, selected: boolean, onPress: () => void, icon?: keyof typeof Ionicons.glyphMap) => (
    <TouchableOpacity key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
      accessibilityLabel={icon === 'star' ? 'Solo favoritas' : `Categoría ${label}`}
      style={[styles.chip, { backgroundColor: selected ? theme.text : theme.backgroundElement, borderColor: selected ? theme.text : theme.border }]}>
      {icon && <Ionicons name={selected ? icon : `${icon}-outline` as keyof typeof Ionicons.glyphMap} size={16} color={selected ? theme.background : theme.primary} />}
      <Text style={[styles.chipText, { color: selected ? theme.background : theme.text }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, textStyle]} accessibilityRole="header">Frases</Text>
        <TouchableOpacity style={[styles.addButton, { backgroundColor: theme.primary, opacity: canEdit ? 1 : .5 }]}
          disabled={!canEdit} onPress={() => openForm()} accessibilityRole="button" accessibilityLabel="Crear frase">
          <Ionicons name="add" size={22} color={theme.primaryText} />
          <Text style={[styles.addText, { color: theme.primaryText }]}>Nueva</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.filters}>
        <View style={[styles.search, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
          <Ionicons name="search" size={20} color={theme.textSecondary} />
          <TextInput value={search} onChangeText={setSearch} placeholder="Buscar frase" placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, textStyle]} accessibilityLabel="Buscar frase" returnKeyType="search" />
          {!!search && (
            <TouchableOpacity onPress={() => setSearch('')} style={styles.clear} accessibilityRole="button" accessibilityLabel="Borrar búsqueda">
              <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chip('fav', 'Favoritas', favoritesOnly, () => setFavoritesOnly(value => !value), 'star')}
          {categories.map(value => chip(value, value, activeCategory === value, () => setCategory(value)))}
        </ScrollView>
        {(offline || catalogOffline || !!error) && (
          <TouchableOpacity disabled={loading || busy} onPress={() => void load()} accessibilityRole="button" accessibilityLiveRegion="polite"
            style={[styles.banner, { backgroundColor: theme.backgroundElement, borderColor: error ? theme.danger : theme.border }]}>
            <Ionicons name={error ? 'alert-circle' : 'cloud-offline-outline'} size={20} color={error ? theme.danger : theme.textSecondary} />
            <Text style={[styles.bannerText, textStyle]} numberOfLines={3}>
              {error || (offline ? 'Sin conexión. Podés reproducir, pero no editar.' : 'Sin conexión. Mostrando frases guardadas.')}
            </Text>
            <Text style={[styles.bannerAction, { color: theme.accent }]}>Reintentar</Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={keyOf}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={loading
          ? <ActivityIndicator style={styles.empty} color={theme.accent} accessibilityLabel="Cargando frases" />
          : <View style={styles.empty}>
              <Ionicons name={favoritesOnly ? 'star-outline' : 'chatbubbles-outline'} size={40} color={theme.textSecondary} />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {favoritesOnly ? 'Todavía no tenés favoritas' : 'No hay frases con estos filtros'}
              </Text>
            </View>}
        renderItem={({ item: phrase }) => {
          const speaking = keyOf(phrase) === speakingKey;
          return (
            <TouchableOpacity onPress={() => void speak(phrase)} activeOpacity={0.7}
              onLongPress={phrase.origin === 'personal' && canEdit ? () => setActionsFor(phrase) : undefined}
              accessibilityRole="button" accessibilityLabel={`Decir: ${phrase.textoEspanol}`}
              accessibilityActions={phrase.origin === 'personal' ? [{ name: 'longpress', label: 'Opciones' }] : undefined}
              onAccessibilityAction={() => canEdit && setActionsFor(phrase)}
              style={[styles.card, { width: cardWidth, backgroundColor: speaking ? theme.backgroundSelected : theme.backgroundElement,
                borderColor: speaking ? theme.accent : theme.border }]}>
              <View style={styles.cardTop}>
                <Text style={[styles.phrase, textStyle]} numberOfLines={4}>{phrase.textoEspanol}</Text>
                {phrase.origin === 'personal' && (
                  <TouchableOpacity disabled={!canEdit} onPress={() => setActionsFor(phrase)} style={styles.more}
                    accessibilityRole="button" accessibilityLabel={`Opciones de ${phrase.textoEspanol}`}>
                    <Ionicons name="ellipsis-vertical" size={20} color={canEdit ? theme.textSecondary : theme.border} />
                  </TouchableOpacity>
                )}
              </View>
              <View style={styles.cardBottom}>
                <View style={styles.meta}>
                  {phrase.favorita && <Ionicons name="star" size={14} color={theme.primary} />}
                  {phrase.origin === 'personal' && (
                    <Text style={[styles.badge, { color: theme.accent, borderColor: theme.accent }]}>Mía</Text>
                  )}
                  {activeCategory === 'Todas' && (
                    <Text style={[styles.category, { color: theme.textSecondary }]} numberOfLines={1}>{phrase.categoria}</Text>
                  )}
                </View>
                <Ionicons name={speaking ? 'volume-high' : 'play-circle'} size={30} color={theme.accent} />
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {speakingPhrase && (
        <View style={[styles.nowPlaying, { backgroundColor: theme.text }]} accessibilityLiveRegion="polite">
          <Ionicons name="volume-high" size={22} color={theme.background} />
          <Text style={[styles.nowPlayingText, { color: theme.background }]} numberOfLines={2}>{speakingPhrase.textoEspanol}</Text>
          <TouchableOpacity style={styles.nowPlayingButton} onPress={() => setShowLarge(true)}
            accessibilityRole="button" accessibilityLabel="Mostrar frase en grande">
            <Ionicons name="expand" size={22} color={theme.background} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.nowPlayingButton} onPress={() => { void Speech.stop(); setSpeakingKey(null); }}
            accessibilityRole="button" accessibilityLabel="Detener voz">
            <Ionicons name="stop-circle" size={30} color={theme.background} />
          </TouchableOpacity>
        </View>
      )}

      <AuditoryTabs active="phrases" disabled={busy} />

      <Modal visible={showLarge && !!speakingPhrase} animationType="fade" onRequestClose={() => setShowLarge(false)} statusBarTranslucent navigationBarTranslucent>
        <SafeAreaView style={[styles.container, styles.largeView, { backgroundColor: theme.background }]}>
          <TouchableOpacity style={styles.largeClose} onPress={() => setShowLarge(false)} accessibilityRole="button" accessibilityLabel="Cerrar">
            <Ionicons name="close" size={32} color={theme.text} />
          </TouchableOpacity>
          <Text style={[styles.largeText, textStyle]} adjustsFontSizeToFit minimumFontScale={0.4}>{speakingPhrase?.textoEspanol}</Text>
          <TouchableOpacity style={[styles.largeReplay, { backgroundColor: theme.accent }]} onPress={() => speakingPhrase && void speak(speakingPhrase)}
            accessibilityRole="button" accessibilityLabel="Repetir en voz alta">
            <Ionicons name="refresh" size={22} color="#FFFFFF" />
            <Text style={styles.largeReplayText}>Repetir</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </Modal>

      <Modal visible={!!actionsFor} transparent animationType="slide" onRequestClose={() => setActionsFor(null)} statusBarTranslucent navigationBarTranslucent>
        <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => setActionsFor(null)} accessibilityLabel="Cerrar opciones">
          <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: theme.background }]}>
            <Text style={[styles.sheetTitle, textStyle]} numberOfLines={2}>{actionsFor?.textoEspanol}</Text>
            {actionsFor && ([
              { icon: actionsFor.favorita ? 'star' : 'star-outline', label: actionsFor.favorita ? 'Quitar de favoritas' : 'Agregar a favoritas',
                color: theme.primary, run: () => favorite(actionsFor) },
              { icon: 'create-outline', label: 'Editar', color: theme.accent, run: () => openForm(actionsFor) },
              { icon: 'trash-outline', label: 'Eliminar', color: theme.danger, run: () => remove(actionsFor) },
            ] as const).map(action => (
              <TouchableOpacity key={action.label} style={styles.sheetRow} accessibilityRole="button"
                onPress={() => { setActionsFor(null); action.run(); }}>
                <Ionicons name={action.icon} size={24} color={action.color} />
                <Text style={[styles.sheetRowText, { color: action.label === 'Eliminar' ? theme.danger : theme.text }]}>{action.label}</Text>
              </TouchableOpacity>
            ))}
          </SafeAreaView>
        </TouchableOpacity>
      </Modal>

      <Modal visible={formOpen} transparent animationType="fade" onRequestClose={() => { if (!busy) setFormOpen(false); }} statusBarTranslucent navigationBarTranslucent>
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={[styles.form, { backgroundColor: theme.background }]} accessibilityViewIsModal>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formContent}>
              <Text style={[styles.formTitle, textStyle]} accessibilityRole="header">{editing ? 'Editar frase' : 'Nueva frase'}</Text>
              <TextInput style={[...inputStyle, styles.multiline]} multiline maxLength={255} value={text} onChangeText={setText} autoFocus
                editable={!busy} placeholder="¿Qué querés decir?" placeholderTextColor={theme.textSecondary} accessibilityLabel="Texto de la frase" />
              <Text style={[styles.counter, { color: theme.textSecondary }]}>{text.length}/255</Text>
              <Text style={[styles.label, textStyle]}>Categoría</Text>
              <View style={styles.wrap}>
                {formCategories.map(value => chip(`form-${value}`, value, formCategory.trim() === value, () => setFormCategory(value)))}
              </View>
              <TextInput style={inputStyle} maxLength={50} value={formCategory} onChangeText={setFormCategory} editable={!busy}
                placeholder="O escribí una nueva" placeholderTextColor={theme.textSecondary} accessibilityLabel="Categoría de la frase" />
              {!!formError && <Text style={[styles.bannerText, { color: theme.danger }]} accessibilityLiveRegion="polite">{formError}</Text>}
              <View style={styles.formButtons}>
                <TouchableOpacity disabled={busy} onPress={() => setFormOpen(false)} style={[styles.formButton, { borderColor: theme.border }]} accessibilityRole="button">
                  <Text style={[styles.addText, textStyle]}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={busy} onPress={save} style={[styles.formButton, { backgroundColor: theme.primary, borderColor: theme.primary }]} accessibilityRole="button">
                  {busy ? <ActivityIndicator color={theme.primaryText} /> : <Text style={[styles.addText, { color: theme.primaryText }]}>Guardar</Text>}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  title: { fontSize: 30, fontWeight: 'bold' },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingLeft: 12, paddingRight: 16, borderRadius: 999 },
  addText: { fontSize: 16, fontWeight: 'bold' },

  filters: { gap: 10, paddingBottom: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, borderWidth: 1, borderRadius: 14, paddingLeft: 14, minHeight: 48 },
  searchInput: { flex: 1, fontSize: 17, paddingVertical: 10 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: 8, paddingHorizontal: 20 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 40, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 15, fontWeight: '600' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 20, padding: 10, borderRadius: 12, borderWidth: 1 },
  bannerText: { flex: 1, fontSize: 14, lineHeight: 19 },
  bannerAction: { fontSize: 14, fontWeight: 'bold' },

  list: { paddingHorizontal: 20, paddingBottom: 20, gap: 12, flexGrow: 1 },
  column: { gap: 12 },
  card: { minHeight: 128, borderWidth: 1.5, borderRadius: 18, padding: 14, justifyContent: 'space-between', gap: 10 },
  cardTop: { flexDirection: 'row', gap: 4 },
  phrase: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: 'bold' },
  more: { width: 36, height: 36, marginTop: -8, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  meta: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: { fontSize: 11, fontWeight: 'bold', borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  category: { flexShrink: 1, fontSize: 13 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 48 },
  emptyText: { fontSize: 16, textAlign: 'center' },

  nowPlaying: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, marginBottom: 8, paddingLeft: 16, paddingRight: 6, minHeight: 60, borderRadius: 18 },
  nowPlayingText: { flex: 1, fontSize: 16, fontWeight: 'bold' },
  nowPlayingButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },

  largeView: { padding: 24, justifyContent: 'center', gap: 32 },
  largeClose: { position: 'absolute', top: 48, right: 16, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  largeText: { fontSize: 52, lineHeight: 64, fontWeight: 'bold', textAlign: 'center', maxHeight: '70%' },
  largeReplay: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 22, minHeight: 52, borderRadius: 999 },
  largeReplayText: { color: '#FFFFFF', fontSize: 17, fontWeight: 'bold' },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.55)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
  sheetTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56 },
  sheetRowText: { fontSize: 17, fontWeight: '600' },

  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 20 },
  form: { borderRadius: 20, maxHeight: '90%', width: '100%', maxWidth: 560, alignSelf: 'center' },
  formContent: { padding: 20, gap: 10 },
  formTitle: { fontSize: 24, fontWeight: 'bold', marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 18, minHeight: 48 },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  counter: { fontSize: 13, textAlign: 'right' },
  label: { fontSize: 16, fontWeight: 'bold', marginTop: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  formButtons: { flexDirection: 'row', gap: 12, marginTop: 12 },
  formButton: { flex: 1, minHeight: 50, borderWidth: 1.5, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
