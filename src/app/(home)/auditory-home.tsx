// Intérprete de señas y voz
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, Linking, Modal, Platform, ScrollView,
  StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AudioRecorder, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from '@/services/speech';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';
import { AuditoryTabs } from '@/components/auditory-tabs';
import { getSignVocabulary, recognizeSign, SignResult, transcribeVoice, VocabularySign } from '@/services/sign-recognition';

type Phase = 'idle' | 'recording_sign' | 'processing_sign' | 'preparing_voice' | 'recording_voice' | 'processing_voice';

async function removeTemporaryFile(uri: string | undefined) {
  if (uri?.startsWith('file://')) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  }
}

export default function AuditoryHomeScreen() {
  const theme = useTheme();
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [cameraReady, setCameraReady] = useState(false);
  const [facing, setFacing] = useState<'front' | 'back'>('front');
  const [phase, setPhase] = useState<Phase>('idle');
  const phaseRef = useRef<Phase>('idle');
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const recording = useRef<AudioRecorder | null>(null);
  const voiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickerActive = useRef(false);
  const [result, setResult] = useState<SignResult | null>(null);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const [errorDetails, setErrorDetails] = useState('');
  const [showErrorDetails, setShowErrorDetails] = useState(false);
  const reportError = (stage: string, cause: unknown) => {
    const message = cause instanceof Error ? cause.message : String(cause);
    const details = `Diagnóstico señas v2\nPaso: ${stage}\n${cause instanceof Error ? cause.stack || message : message}`;
    setErrorDetails(details);
    setShowErrorDetails(true);
    console.warn(details);
  };
  const [cameraError, setCameraError] = useState('');
  const [vocabulary, setVocabulary] = useState<VocabularySign[]>([]);
  const [showInfo, setShowInfo] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const changePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const cancelWork = useCallback(() => {
    generation.current += 1;
    pending.current?.abort();
    pending.current = null;
    if (phaseRef.current === 'recording_sign') camera.current?.stopRecording();
    if (voiceTimer.current) clearTimeout(voiceTimer.current);
    const audio = recording.current;
    recording.current = null;
    if (audio) {
      void audio.stop().catch(() => undefined).finally(() => {
        void removeTemporaryFile(audio.uri || undefined);
        void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      });
    }
    void Speech.stop();
    changePhase('idle');
    setCameraReady(false);
  }, [changePhase]);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    setCameraError('');
    return () => { setFocused(false); cancelWork(); };
  }, [cancelWork]));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      setActive(state === 'active');
      if (state !== 'active') {
        if (!pickerActive.current) cancelWork();
        else setCameraReady(false);
      }
    });
    return () => subscription.remove();
  }, [cancelWork]);

  useEffect(() => {
    if (!focused || !active) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    getSignVocabulary(controller.signal).then(setVocabulary).catch(() => undefined);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [focused, active]);

  const uploadSign = async (uri: string, name: string, token: number) => {
    if (generation.current !== token) return;
    changePhase('processing_sign');
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 60000);
    try {
      const recognized = await recognizeSign(uri, name, controller.signal);
      if (generation.current === token) {
        setResult(recognized);
        if (recognized.status === 'recognized' && recognized.label) {
          void Speech.stop();
          Speech.speak(recognized.label, { language: 'es-AR' });
        }
      }
    } catch (cause) {
      console.warn('Error enviando seña al servicio:', cause);
      reportError('Envío y reconocimiento', cause);
      if (generation.current === token) {
        setError(controller.signal.aborted ? 'La respuesta tardó demasiado. Intentá nuevamente.'
          : cause instanceof Error && !/network|failed to fetch/i.test(cause.message) ? cause.message
          : 'No se pudo conectar con el servicio de señas. Revisá tu conexión e intentá nuevamente.');
      }
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) pending.current = null;
      if (generation.current === token) changePhase('idle');
    }
  };

  const recordSign = async () => {
    if (phaseRef.current === 'recording_sign') {
      try { camera.current?.stopRecording(); }
      catch (cause) { reportError('Detener cámara', cause); setError('No se pudo detener la grabación.'); changePhase('idle'); }
      return;
    }
    if (phaseRef.current !== 'idle' || !cameraReady || !camera.current) return;
    const token = generation.current;
    setError(''); setErrorDetails(''); setShowErrorDetails(false); setResult(null);
    changePhase('recording_sign');
    let uri: string | undefined;
    let stage = 'Detener reproducción de voz';
    try {
      await Speech.stop();
      stage = 'Grabar video con la cámara';
      const video = await camera.current.recordAsync({ maxDuration: 4, maxFileSize: 24 * 1024 * 1024 });
      uri = video?.uri;
      if (!uri) throw new Error('No se pudo guardar la grabación. Intentá nuevamente.');
      stage = 'Enviar video grabado';
      await uploadSign(uri, 'sign.mp4', token);
    } catch (cause) {
      console.warn('Error grabando seña:', cause);
      reportError(stage, cause);
      if (generation.current === token) {
        setError(cause instanceof Error ? cause.message : 'No se pudo grabar la seña.');
        changePhase('idle');
      }
    } finally { await removeTemporaryFile(uri); }
  };

  const pickSign = async () => {
    if (phaseRef.current !== 'idle') return;
    const token = generation.current;
    setError(''); setResult(null);
    let uri: string | undefined;
    changePhase('processing_sign');
    pickerActive.current = true;
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: Platform.OS !== 'android' });
      if (!picked.canceled) {
        const file = picked.assets[0];
        uri = file.uri;
        if ((file.size || 0) > 24 * 1024 * 1024) throw new Error('El video es demasiado grande. Elegí uno corto de hasta cuatro segundos.');
        await uploadSign(file.uri, file.name, token);
      }
    } catch (cause) {
      console.warn('Error seleccionando video de seña:', cause);
      reportError('Seleccionar video', cause);
      if (generation.current === token) setError(cause instanceof Error ? cause.message : 'No se pudo abrir el video.');
    } finally {
      pickerActive.current = false;
      await removeTemporaryFile(uri);
      if (generation.current === token) changePhase('idle');
    }
  };

  const stopVoice = async () => {
    if (phaseRef.current !== 'recording_voice' || !recording.current) return;
    const token = generation.current;
    const audio = recording.current;
    recording.current = null;
    if (voiceTimer.current) clearTimeout(voiceTimer.current);
    changePhase('processing_voice');
    const controller = new AbortController();
    pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 60000);
    let uri: string | undefined;
    try {
      await audio.stop();
      uri = audio.uri || undefined;
      await setAudioModeAsync({ allowsRecording: false });
      if (generation.current !== token) return;
      if (!uri) throw new Error('No se pudo guardar el audio.');
      const text = await transcribeVoice(uri, controller.signal);
      if (generation.current === token) setTranscript(text);
    } catch (cause) {
      if (generation.current === token) setError(controller.signal.aborted ? 'La transcripción tardó demasiado.'
        : cause instanceof Error ? cause.message : 'No se pudo transcribir la voz.');
    } finally {
      clearTimeout(timeout); await removeTemporaryFile(uri);
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      if (pending.current === controller) pending.current = null;
      if (generation.current === token) changePhase('idle');
    }
  };

  const startVoice = async () => {
    if (phaseRef.current !== 'idle') return;
    const token = generation.current;
    changePhase('preparing_voice'); setError(''); setTranscript('');
    void Speech.stop();
    try {
      const granted = await requestRecordingPermissionsAsync();
      if (generation.current !== token) return;
      if (!granted.granted) throw new Error('Permití el acceso al micrófono para transcribir la voz.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      if (generation.current !== token) {
        await audioRecorder.stop();
        await removeTemporaryFile(audioRecorder.uri || undefined);
        await setAudioModeAsync({ allowsRecording: false }); return;
      }
      recording.current = audioRecorder; changePhase('recording_voice');
      voiceTimer.current = setTimeout(() => { void stopVoice(); }, 30000);
    } catch (cause) {
      if (generation.current === token) {
        setError(cause instanceof Error ? cause.message : 'No se pudo iniciar el micrófono.');
        changePhase('idle');
      }
    }
  };

  const busy = phase !== 'idle';
  const signRecording = phase === 'recording_sign';
  const voiceRecording = phase === 'recording_voice';
  const recognizingSign = phase === 'processing_sign';
  const transcribing = phase === 'processing_voice' || phase === 'preparing_voice';
  const canUseCamera = Platform.OS !== 'web' && focused && active && permission?.granted && !cameraError;
  const recordDisabled = !signRecording && (!cameraReady || busy);
  const clearError = () => { setError(''); setErrorDetails(''); setShowErrorDetails(false); };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">Intérprete</Text>
        <TouchableOpacity style={styles.iconButton} onPress={() => setShowInfo(true)}
          accessibilityRole="button" accessibilityLabel="Ayuda y señas admitidas">
          <Ionicons name="help-circle-outline" size={30} color={theme.accent} />
        </TouchableOpacity>
      </View>

      {!!error && (
        <View style={[styles.errorBanner, { backgroundColor: theme.backgroundElement, borderColor: theme.danger }]} accessibilityRole="alert">
          <Ionicons name="alert-circle" size={22} color={theme.danger} />
          <View style={styles.flex}>
            <Text style={[styles.errorText, { color: theme.text }]}>{error}</Text>
            {!!errorDetails && (
              <TouchableOpacity onPress={() => setShowErrorDetails(value => !value)} accessibilityRole="button">
                <Text style={[styles.smallLink, { color: theme.accent }]}>{showErrorDetails ? 'Ocultar detalle' : 'Ver detalle'}</Text>
              </TouchableOpacity>
            )}
            {showErrorDetails && <Text selectable style={[styles.details, { color: theme.textSecondary }]}>{errorDetails}</Text>}
          </View>
          <TouchableOpacity onPress={clearError} style={styles.closeSmall} accessibilityRole="button" accessibilityLabel="Cerrar aviso">
            <Ionicons name="close" size={22} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      <View style={[styles.zone, styles.signZone]}>
        <View style={styles.zoneHeader}>
          <Ionicons name="hand-left" size={18} color={theme.accent} />
          <Text style={[styles.zoneTitle, { color: theme.textSecondary }]}>TUS SEÑAS</Text>
        </View>

        <View style={[styles.preview, { backgroundColor: theme.backgroundElement }]}>
          {canUseCamera ? (
            <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} mode="video" mute mirror={false}
              videoQuality="480p" videoBitrate={1500000} onCameraReady={() => setCameraReady(true)}
              onMountError={() => { setCameraReady(false); setCameraError('No se pudo abrir la cámara.'); }} />
          ) : (
            <View style={styles.placeholder}>
              <Ionicons name="videocam-off-outline" size={40} color={theme.textSecondary} />
              <Text style={[styles.placeholderText, { color: theme.text }]}>
                {cameraError || (Platform.OS === 'web' ? 'Cargá un video corto' : 'Cámara desactivada')}
              </Text>
              {Platform.OS !== 'web' && !permission?.granted && (
                <TouchableOpacity accessibilityRole="button" style={[styles.pillButton, { backgroundColor: theme.accent }]}
                  onPress={() => { void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission()); }}>
                  <Text style={[styles.pillButtonText, { color: '#FFFFFF' }]}>Habilitar cámara</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {signRecording && (
            <View style={styles.recordingBadge} accessibilityLiveRegion="polite">
              <View style={styles.recordingDot} />
              <Text style={styles.recordingText}>Grabando</Text>
            </View>
          )}
          {permission?.granted && Platform.OS !== 'web' && (
            <TouchableOpacity style={[styles.overlayButton, styles.flip]} disabled={busy} accessibilityRole="button" accessibilityLabel="Cambiar cámara"
              onPress={() => { setCameraReady(false); setFacing(facing === 'front' ? 'back' : 'front'); }}>
              <Ionicons name="camera-reverse" size={24} color="#FFFFFF" />
            </TouchableOpacity>
          )}
          {recognizingSign && (
            <View style={styles.processingOverlay} accessibilityLiveRegion="polite">
              <ActivityIndicator size="large" color="#FFFFFF" />
              <Text style={styles.processingText}>Reconociendo…</Text>
            </View>
          )}

          <View style={styles.cameraControls}>
            <TouchableOpacity style={[styles.overlayButton, { opacity: busy ? .45 : 1 }]} disabled={busy}
              onPress={() => { void pickSign(); }} accessibilityRole="button" accessibilityLabel="Cargar video de una seña">
              <Ionicons name="folder-open" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            {Platform.OS !== 'web' ? (
              <TouchableOpacity style={[styles.shutter, { opacity: recordDisabled ? .45 : 1 }]} disabled={recordDisabled}
                onPress={() => { void recordSign(); }} accessibilityRole="button"
                accessibilityLabel={signRecording ? 'Detener y reconocer' : 'Grabar seña'}>
                <View style={[styles.shutterInner, signRecording && styles.shutterInnerRecording]} />
              </TouchableOpacity>
            ) : <View style={styles.shutterSpacer} />}
            <View style={styles.overlayButtonSpacer} />
          </View>
        </View>

        <View style={[styles.resultStrip, { backgroundColor: theme.backgroundElement, borderColor: result?.status === 'recognized' ? theme.accent : theme.border }]}
          accessibilityLiveRegion="polite">
          <View style={styles.flex}>
            {result ? (
              <>
                <Text style={[styles.resultLabel, { color: theme.textSecondary }]}>
                  {result.status === 'recognized' ? 'Seña reconocida' : 'No se reconoció la seña'}
                </Text>
                {result.label
                  ? <Text style={[styles.word, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>{result.label}</Text>
                  : <Text style={[styles.resultMessage, { color: theme.text }]} numberOfLines={2}>{result.message}</Text>}
              </>
            ) : (
              <Text style={[styles.resultPlaceholder, { color: theme.textSecondary }]}>La palabra aparece acá</Text>
            )}
          </View>
          {result?.status === 'recognized' && result.label && (
            <TouchableOpacity style={[styles.roundButton, { backgroundColor: theme.accent, opacity: busy ? .45 : 1 }]} disabled={busy}
              accessibilityRole="button" accessibilityLabel={`Repetir en voz alta: ${result.label}`}
              onPress={() => { void Speech.stop(); Speech.speak(result.label!, { language: 'es-AR' }); }}>
              <Ionicons name="volume-high" size={26} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={[styles.zone, styles.voiceZone]}>
        <View style={styles.zoneHeader}>
          <Ionicons name="ear" size={18} color={theme.primary} />
          <Text style={[styles.zoneTitle, styles.flex, { color: theme.textSecondary }]}>LA OTRA PERSONA DICE</Text>
          {!!transcript && !busy && (
            <>
              <TouchableOpacity style={styles.zoneAction} onPress={() => setExpanded(true)} accessibilityRole="button" accessibilityLabel="Ver texto en grande">
                <Ionicons name="expand" size={22} color={theme.accent} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.zoneAction} onPress={() => setTranscript('')} accessibilityRole="button" accessibilityLabel="Borrar texto">
                <Ionicons name="trash-outline" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </>
          )}
        </View>

        <View style={[styles.transcriptCard, { backgroundColor: theme.backgroundElement, borderColor: voiceRecording ? theme.danger : theme.border }]}>
          <ScrollView style={styles.flex} contentContainerStyle={styles.transcriptContent}>
            {transcribing ? (
              <View style={styles.inline} accessibilityLiveRegion="polite">
                <ActivityIndicator color={theme.accent} />
                <Text style={[styles.transcriptHint, { color: theme.text }]}>
                  {phase === 'preparing_voice' ? 'Preparando micrófono…' : 'Transcribiendo…'}
                </Text>
              </View>
            ) : voiceRecording ? (
              <View style={styles.inline} accessibilityLiveRegion="polite">
                <View style={styles.recordingDot} />
                <Text style={[styles.transcriptHint, { color: theme.text }]}>Escuchando… tocá para terminar</Text>
              </View>
            ) : transcript ? (
              <Text selectable accessibilityLiveRegion="polite" style={[styles.transcript, { color: theme.text }]}>{transcript}</Text>
            ) : (
              <Text style={[styles.transcriptHint, { color: theme.textSecondary }]}>Tocá el micrófono y pedile que hable</Text>
            )}
          </ScrollView>
          <TouchableOpacity style={[styles.micButton, { backgroundColor: voiceRecording ? theme.danger : theme.primary,
            opacity: busy && !voiceRecording ? .45 : 1 }]} disabled={busy && !voiceRecording}
            accessibilityRole="button" accessibilityLabel={voiceRecording ? 'Detener y transcribir' : 'Escuchar a la otra persona'}
            onPress={() => { void (voiceRecording ? stopVoice() : startVoice()); }}>
            <Ionicons name={voiceRecording ? 'stop' : 'mic'} size={32} color={voiceRecording ? '#FFFFFF' : theme.primaryText} />
          </TouchableOpacity>
        </View>
      </View>

      <AuditoryTabs active="interpreter" />

      <Modal visible={expanded} animationType="fade" onRequestClose={() => setExpanded(false)} statusBarTranslucent navigationBarTranslucent>
        <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
          <View style={styles.header}>
            <Text style={[styles.zoneTitle, styles.flex, { color: theme.textSecondary }]}>LA OTRA PERSONA DICE</Text>
            <TouchableOpacity style={styles.iconButton} onPress={() => setExpanded(false)} accessibilityRole="button" accessibilityLabel="Cerrar">
              <Ionicons name="close" size={32} color={theme.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.expandedContent}>
            <Text selectable style={[styles.expandedText, { color: theme.text }]}>{transcript}</Text>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal visible={showInfo} transparent animationType="slide" onRequestClose={() => setShowInfo(false)} statusBarTranslucent navigationBarTranslucent>
        <View style={styles.sheetBackdrop}>
          <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: theme.background }]}>
            <View style={styles.header}>
              <Text style={[styles.sheetTitle, { color: theme.text }]} accessibilityRole="header">Cómo usar el intérprete</Text>
              <TouchableOpacity style={styles.iconButton} onPress={() => setShowInfo(false)} accessibilityRole="button" accessibilityLabel="Cerrar ayuda">
                <Ionicons name="close" size={28} color={theme.text} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.sheetContent}>
              {([
                ['hand-left', 'Una seña por grabación, de hasta 4 segundos.'],
                ['sunny', 'Mostrá las dos manos completas y usá buena luz.'],
                ['mic', 'Para leer a la otra persona, tocá el micrófono. Graba hasta 30 segundos.'],
                ['lock-closed', 'Los videos y audios se envían para procesarlos y luego se eliminan.'],
              ] as const).map(([icon, tip]) => (
                <View key={tip} style={styles.tip}>
                  <Ionicons name={icon} size={22} color={theme.accent} />
                  <Text style={[styles.tipText, { color: theme.text }]}>{tip}</Text>
                </View>
              ))}
              <Text style={[styles.sheetSubtitle, { color: theme.text }]} accessibilityRole="header">
                Señas admitidas{vocabulary.length ? ` (${vocabulary.length})` : ''}
              </Text>
              <Text style={[styles.tipText, { color: theme.textSecondary }]}>Reconocimiento experimental del vocabulario LSA64.</Text>
              {vocabulary.length ? (
                <View style={styles.chips}>
                  {vocabulary.map(sign => (
                    <View key={sign.label} style={[styles.chip, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                      <Text style={{ color: theme.text, fontSize: 15 }}>{sign.label}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={[styles.tipText, { color: theme.danger }]}>No se pudo cargar el vocabulario. Revisá la conexión.</Text>
              )}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 },
  title: { fontSize: 28, fontWeight: 'bold' },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },

  errorBanner: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginBottom: 6, padding: 12, borderRadius: 14, borderWidth: 1.5, alignItems: 'flex-start' },
  errorText: { fontSize: 15, lineHeight: 21 },
  smallLink: { fontSize: 14, fontWeight: 'bold', paddingTop: 6 },
  details: { fontSize: 12, lineHeight: 17, paddingTop: 6 },
  closeSmall: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },

  zone: { paddingHorizontal: 16, gap: 8, paddingBottom: 10 },
  signZone: { flex: 1.25 },
  voiceZone: { flex: 1 },
  zoneHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  zoneTitle: { fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  zoneAction: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },

  preview: { flex: 1, minHeight: 160, borderRadius: 20, overflow: 'hidden', justifyContent: 'center' },
  placeholder: { alignItems: 'center', gap: 10, padding: 16, paddingBottom: 80 },
  placeholderText: { fontSize: 16, textAlign: 'center' },
  pillButton: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, minHeight: 44, justifyContent: 'center' },
  pillButtonText: { fontSize: 15, fontWeight: 'bold' },
  recordingBadge: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(0,0,0,.6)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  recordingDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#EF4444' },
  recordingText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 14 },
  overlayButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(0,0,0,.55)', alignItems: 'center', justifyContent: 'center' },
  overlayButtonSpacer: { width: 48 },
  flip: { position: 'absolute', top: 10, right: 10 },
  processingOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,.55)', alignItems: 'center', justifyContent: 'center', gap: 10 },
  processingText: { color: '#FFFFFF', fontSize: 18, fontWeight: 'bold' },
  cameraControls: { position: 'absolute', bottom: 12, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutter: { width: 72, height: 72, borderRadius: 36, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,.25)' },
  shutterInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#EF4444' },
  shutterInnerRecording: { width: 28, height: 28, borderRadius: 6 },
  shutterSpacer: { width: 72 },

  resultStrip: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, borderWidth: 1.5 },
  resultLabel: { fontSize: 12, fontWeight: '700', letterSpacing: .5 },
  word: { fontSize: 30, fontWeight: 'bold' },
  resultMessage: { fontSize: 15, lineHeight: 20 },
  resultPlaceholder: { fontSize: 17 },
  roundButton: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },

  transcriptCard: { flex: 1, minHeight: 120, borderRadius: 20, borderWidth: 1.5, overflow: 'hidden' },
  transcriptContent: { padding: 16, paddingBottom: 88, flexGrow: 1 },
  transcript: { fontSize: 26, lineHeight: 36, fontWeight: '600' },
  transcriptHint: { fontSize: 18, lineHeight: 25 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  micButton: { position: 'absolute', right: 14, bottom: 14, width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center',
    elevation: 4, shadowColor: '#000', shadowOpacity: .25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },

  expandedContent: { padding: 24, flexGrow: 1 },
  expandedText: { fontSize: 40, lineHeight: 54, fontWeight: '700' },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.55)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '85%', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 8 },
  sheetTitle: { fontSize: 22, fontWeight: 'bold', flex: 1 },
  sheetSubtitle: { fontSize: 18, fontWeight: 'bold', marginTop: 12 },
  sheetContent: { paddingHorizontal: 20, paddingBottom: 24, gap: 12 },
  tip: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  tipText: { flex: 1, fontSize: 16, lineHeight: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
});
