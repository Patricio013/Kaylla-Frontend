// Lectura de documentos e imágenes
import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ActivityIndicator, Platform, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import { VisualTile } from '@/components/visual-tile';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from '@/services/speech';
import { appendUploadFile } from '@/services/multipart';

const BACKEND_IP = '192.168.100.11';

export default function ReadingOptionsScreen() {
  const router = useRouter();
  const theme = useTheme();
  
  const [loading, setLoading] = useState(false);
  const [reading, setReading] = useState(false);

  const sentencesRef = useRef<string[]>([]);
  const currentSentenceIndex = useRef<number>(0);
  const isReadingActive = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      isReadingActive.current = false;
      Speech.stop();
    };
  }, []);

  const speakNextSentence = () => {
    if (!isReadingActive.current) return;

    if (currentSentenceIndex.current >= sentencesRef.current.length) {
      isReadingActive.current = false;
      setReading(false);
      Speech.speak("Lectura finalizada.", { language: 'es-AR', pitch: 1.0 });
      return;
    }

    const nextText = sentencesRef.current[currentSentenceIndex.current].trim();
    currentSentenceIndex.current += 1;

    if (nextText.length === 0) {
      speakNextSentence();
      return;
    }

    Speech.speak(nextText, {
      language: 'es-AR',
      pitch: 1.0,
      onDone: () => {
        speakNextSentence();
      },
      onError: (err) => {
        console.warn("Error de TTS en oración:", err);
        speakNextSentence();
      }
    });
  };

  const startReadingText = (text: string) => {
    const cleanText = text.replace(/\s+/g, ' ').trim();
    
    const splitSentences = cleanText.split(/(?<=[.!?])\s+/);
    
    const filtered = splitSentences.filter(s => s.trim().length > 0);

    if (filtered.length === 0) {
      filtered.push("El documento no contiene texto legible.");
    }

    sentencesRef.current = filtered;
    currentSentenceIndex.current = 0;
    isReadingActive.current = true;
    setReading(true);

    speakNextSentence();
  };

  const handleStopReading = () => {
    isReadingActive.current = false;
    Speech.stop();
    setReading(false);
    Speech.speak("Lectura detenida.", { language: 'es-AR', pitch: 1.0 });
  };

  const processFile = async (uri: string, name: string, mimeType: string) => {
    setLoading(true);
    Speech.stop();

    Speech.speak("Procesando archivo, por favor espera.", {
      language: 'es-AR',
      pitch: 1.0,
    });

    try {
      const formData = new FormData();
      await appendUploadFile(formData, 'file', uri, name || 'archivo.jpg', mimeType || 'image/jpeg');

      const response = await fetch(`http://${BACKEND_IP}:5000/analyze`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        throw new Error(failure?.error || `No se pudo analizar el archivo (${response.status}).`);
      }

      const json = await response.json();
      setLoading(false);

      if (json && json.status === 'success') {
        startReadingText(json.text);
      } else {
        throw new Error(json.error || 'Error desconocido del servidor');
      }

    } catch (err) {
      console.warn("Error analizando archivo:", err);
      setLoading(false);
      Speech.stop();
      
      const message = err instanceof Error ? err.message : 'No se pudo procesar el archivo. Volvé a intentar.';
      Alert.alert('No se pudo analizar el archivo', message);
      Speech.speak(message, {
        language: 'es-AR',
        pitch: 1.0,
      });
    }
  };

  const handleUploadFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf', 
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 
          'text/plain', 
          'image/*'
        ],
        copyToCacheDirectory: Platform.OS !== 'android',
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        await processFile(asset.uri, asset.name, asset.mimeType || 'application/octet-stream');
      }
    } catch (err) {
      console.warn("Error al abrir selector de archivos:", err);
    }
  };

  const handleTakePhoto = async () => {
    try {
      const cameraPermission = await ImagePicker.requestCameraPermissionsAsync();
      if (!cameraPermission.granted) {
        Speech.speak("Permiso de cámara denegado. Habilita los accesos en ajustes.", {
          language: 'es-AR',
          pitch: 1.0,
        });
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        await processFile(asset.uri, 'captura.jpg', 'image/jpeg');
      }
    } catch (err) {
      console.warn("Error al abrir cámara:", err);
    }
  };

  const handleBack = () => {
    Speech.stop();
    Speech.speak("Regresando al menú principal.", {
      language: 'es-AR',
      pitch: 1.0,
    });
    router.back();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      {!reading && (
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          Leer o describir
        </Text>
      )}

      {loading ? (
        <View style={styles.center} accessibilityLiveRegion="polite">
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.text }]}>Analizando…</Text>
        </View>
      ) : reading ? (
        <TouchableOpacity
          style={[styles.stopButton, { borderColor: theme.danger, backgroundColor: theme.backgroundElement }]}
          onPress={handleStopReading}
          accessibilityRole="button"
          accessibilityLabel="Detener lectura"
        >
          <Ionicons name="stop-circle" size={150} color={theme.danger} />
          <Text style={[styles.stopText, { color: theme.danger }]}>Detener</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.tiles}>
          <VisualTile icon="camera" label="Sacar foto" onPress={handleTakePhoto}
            accessibilityHint="Cartel, documento o lugar" />
          <VisualTile icon="cloud-upload" label="Subir archivo" iconColor={theme.accent} onPress={handleUploadFile}
            accessibilityHint="PDF, Word, texto o imagen" />
        </View>
      )}

      {!reading && !loading && (
        <View style={styles.footer}>
          <VisualTile size="compact" icon="arrow-back" label="Volver" iconColor={theme.text} onPress={handleBack} />
          <VisualTile size="compact" icon="person" label="Perfil" iconColor={theme.text}
            onPress={() => router.push('/visual-profile')} accessibilityLabel="Perfil y ajustes" />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 16 },
  title: { fontSize: 32, fontWeight: 'bold', textAlign: 'center', paddingVertical: 8 },
  tiles: { flex: 1, gap: 16 },
  footer: { flexDirection: 'row', gap: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 24 },
  loadingText: { fontSize: 28, fontWeight: 'bold', textAlign: 'center' },
  stopButton: { flex: 1, borderWidth: 8, borderRadius: 30, justifyContent: 'center', alignItems: 'center', gap: 24, padding: 24 },
  stopText: { fontSize: 40, fontWeight: '900', textAlign: 'center' },
});
