// Configuración de la navegación
import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, TextInput, ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import { AudioRecorder, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as Location from 'expo-location';
import * as Speech from '@/services/speech';
import { appendUploadFile } from '@/services/multipart';
import * as Haptics from 'expo-haptics';

const BACKEND_IP = '192.168.100.11';

type SetupStep = 'mode' | 'destination' | 'address-confirm' | 'transport' | 'visual' | 'confirm';
type RouteMode = 'WALK' | 'TRANSIT';

const CAMERA_SOURCE = 'phone' as const;
const GEOREF_DIRECTIONS_URL = 'https://apis.datos.gob.ar/georef/api/v2.0/direcciones';

type AddressContext = {
  locality?: string;
  region?: string;
};

type GeorefDirection = {
  nomenclatura?: string;
};

type GeorefDirectionsResponse = {
  direcciones?: GeorefDirection[];
};

function getRequestedStreetNumber(address: string) {
  const streetSegment = address.split(',')[0];
  return streetSegment.match(/(?:^|\s)(\d{1,6})(?=\s|$)/)?.[1] || null;
}

function formatResolvedAddress(
  address: Location.LocationGeocodedAddress,
  fallback: string,
  requestedStreetNumber: string | null
) {
  const street = address.street || address.name;
  const streetLine = [street, requestedStreetNumber || address.streetNumber].filter(Boolean).join(' ').trim();
  const candidates = [
    streetLine,
    address.district,
    address.city,
    address.subregion,
    address.region,
    address.country,
  ];
  const seen = new Set<string>();
  const parts = candidates.filter((part): part is string => {
    if (!part?.trim()) return false;
    const normalized = part.trim().toLocaleLowerCase('es-AR');
    if (seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });

  if (parts.length >= 2) return parts.join(', ');
  return address.formattedAddress?.trim() || parts[0] || fallback.trim();
}

async function normalizeArgentineAddress(input: string, context: AddressContext) {
  const inputParts = input.split(',').map((part) => part.trim()).filter(Boolean);
  const streetAddress = inputParts[0];
  const locality = inputParts[1] || context.locality;
  const region = inputParts[2] || context.region;
  const queryParts = [
    `direccion=${encodeURIComponent(streetAddress)}`,
    locality ? `localidad=${encodeURIComponent(locality)}` : null,
    region ? `provincia=${encodeURIComponent(region)}` : null,
    'desplazar=true',
    'max=1',
  ].filter(Boolean);

  try {
    const response = await fetch(`${GEOREF_DIRECTIONS_URL}?${queryParts.join('&')}`);
    if (!response.ok) return null;
    const data = await response.json() as GeorefDirectionsResponse;
    return data.direcciones?.[0]?.nomenclatura?.trim() || null;
  } catch (error) {
    console.warn('Georef normalization failed:', error);
    return null;
  }
}

async function getCurrentAddressContext(): Promise<AddressContext> {
  try {
    let currentLocation = await Location.getLastKnownPositionAsync({
      maxAge: 5 * 60 * 1000,
      requiredAccuracy: 5000,
    });
    if (!currentLocation) {
      currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
    }

    const currentAddresses = await Location.reverseGeocodeAsync({
      latitude: currentLocation.coords.latitude,
      longitude: currentLocation.coords.longitude,
    });
    const currentAddress = currentAddresses[0];
    if (!currentAddress) return {};

    return {
      locality: currentAddress.district || currentAddress.city || currentAddress.subregion || undefined,
      region: currentAddress.region || undefined,
    };
  } catch (error) {
    console.warn('Could not use current location as address context:', error);
    return {};
  }
}

export default function NavigationSetupScreen() {
  const router = useRouter();
  const theme = useTheme();
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [mode, setMode] = useState<'explore' | 'travel'>('explore');
  const [destination, setDestination] = useState('');
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(null);
  const [addressWarning, setAddressWarning] = useState<string | null>(null);
  const [targetCoords, setTargetCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [useVisual, setUseVisual] = useState<boolean>(true);
  const [routeMode, setRouteMode] = useState<RouteMode>('WALK');

  const [currentStep, setCurrentStep] = useState<SetupStep>('mode');
  const confirmedDestination = resolvedAddress || destination.trim();

  const [recording, setRecording] = useState<AudioRecorder | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  useEffect(() => {
    Speech.stop();
    Speech.speak("Configuración de navegación. Selecciona si deseas viajar a un destino o solo explorar tu entorno.", {
      language: 'es-AR',
      pitch: 1.0,
    });

    async function requestGpsPermissions() {
      try {
        await Location.requestForegroundPermissionsAsync();
      } catch (e) {
        console.warn("Could not request GPS permissions", e);
      }
    }
    requestGpsPermissions();

    return () => {
      Speech.stop();
    };
  }, []);

  const startRecording = async () => {
    try {
      Speech.stop();
      const permission = await requestRecordingPermissionsAsync();
      if (permission.status !== 'granted') {
        Speech.speak("Permiso de grabación de audio denegado. Actívalo en ajustes.", { language: 'es-AR' });
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      console.log('Iniciando grabación de voz...');
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      
      setRecording(audioRecorder);
      setIsRecording(true);
      
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    } catch (err) {
      console.error('Error al iniciar grabación:', err);
      Speech.speak("Error al iniciar la grabación de voz.", { language: 'es-AR' });
    }
  };

  const stopRecording = async () => {
    if (!recording) return;

    try {
      console.log('Deteniendo grabación de voz...');
      setIsRecording(false);
      await recording.stop();
      const uri = recording.uri;
      setRecording(null);

      await setAudioModeAsync({
        allowsRecording: false,
      });

      if (uri) {
        await uploadAudio(uri);
      }
    } catch (err) {
      console.error('Error al detener grabación:', err);
      Speech.speak("Error al detener la grabación.", { language: 'es-AR' });
    }
  };

  const uploadAudio = async (uri: string) => {
    setTranscribing(true);
    Speech.speak("Procesando voz hablada, espera por favor.", { language: 'es-AR'});

    try {
      const formData = new FormData();
      await appendUploadFile(formData, 'audio', uri, 'recording.m4a', 'audio/mp4');

      const response = await fetch(`http://${BACKEND_IP}:5000/transcribe`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`HTTP error: ${response.status}`);
      }

      const json = await response.json();
      if (json && json.status === 'success') {
        const text = json.text;
        setDestination(text);
        setResolvedAddress(null);
        setAddressWarning(null);
        setTargetCoords(null);
        Speech.speak(`Destino reconocido: ${text}`, { language: 'es-AR'});
      } else {
        throw new Error(json.error || 'Error de transcripción');
      }

    } catch (err) {
      console.error("Error transcribiendo voz:", err);
      Speech.speak("No pude entender la voz. Intenta de nuevo o escríbelo en el teclado.", {
        language: 'es-AR',
        });
    } finally {
      setTranscribing(false);
    }
  };

  const validateAndGeocodeDestination = async () => {
    const requestedDestination = destination.trim();
    if (!requestedDestination) {
      Speech.speak("Por favor, ingresa o dicta un destino antes de avanzar.", { language: 'es-AR' });
      return;
    }

    setLoading(true);
    setResolvedAddress(null);
    setAddressWarning(null);
    setTargetCoords(null);
    Speech.speak("Validando dirección del destino en el mapa, espera por favor.", { language: 'es-AR' });

    try {
      const currentPermission = await Location.getForegroundPermissionsAsync();
      const permission = currentPermission.status === 'granted'
        ? currentPermission
        : await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        throw new Error('Permiso de ubicacion denegado');
      }

      const inputParts = requestedDestination.split(',').map((part) => part.trim()).filter(Boolean);
      const context = inputParts.length < 3 ? await getCurrentAddressContext() : {};
      const missingRequiredContext = inputParts.length === 1
        ? !context.locality || !context.region
        : inputParts.length === 2 && !context.region;
      if (missingRequiredContext) {
        throw new Error('ADDRESS_NEEDS_CONTEXT');
      }

      const normalizedAddress = await normalizeArgentineAddress(requestedDestination, context);
      const searchParts = [normalizedAddress || requestedDestination];
      if (!normalizedAddress && inputParts.length === 1) {
        if (context.locality) searchParts.push(context.locality);
        if (context.region) searchParts.push(context.region);
      }
      searchParts.push('Argentina');
      const searchAddress = searchParts.join(', ');
      const results = await Location.geocodeAsync(searchAddress);

      if (!results.length) {
        throw new Error('ADDRESS_NOT_FOUND');
      }

      const coords = {
        latitude: results[0].latitude,
        longitude: results[0].longitude,
      };
      const addresses = await Location.reverseGeocodeAsync(coords);
      const reverseAddress = addresses[0];
      if (!reverseAddress) {
        throw new Error('ADDRESS_NOT_FOUND');
      }

      const countryCode = reverseAddress.isoCountryCode?.toUpperCase();
      const countryName = reverseAddress.country?.toLocaleLowerCase('es-AR');
      const isInArgentina = countryCode
        ? countryCode === 'AR'
        : Boolean(countryName?.includes('argentina'));
      if (!isInArgentina) {
        throw new Error('ADDRESS_OUTSIDE_ARGENTINA');
      }

      const requestedStreetNumber = getRequestedStreetNumber(requestedDestination);
      const resolvedStreetNumber = reverseAddress.streetNumber?.trim() || null;
      let warning: string | null = null;
      if (requestedStreetNumber && resolvedStreetNumber !== requestedStreetNumber) {
        warning = resolvedStreetNumber
          ? `El mapa ubicó las coordenadas cerca de la altura ${resolvedStreetNumber}, no exactamente en ${requestedStreetNumber}. La ubicación es aproximada.`
          : `El mapa no pudo verificar la altura ${requestedStreetNumber}. La ubicación es aproximada.`;
      }

      const completeAddress = normalizedAddress
        ? `${normalizedAddress}, Argentina`
        : formatResolvedAddress(reverseAddress, searchAddress, requestedStreetNumber);

      setTargetCoords(coords);
      setResolvedAddress(completeAddress);
      setAddressWarning(warning);

      nextStep(
        'address-confirm',
        `Dirección encontrada: ${completeAddress}. ${warning || ''} Si es correcta, pulsa confirmar. Si no, pulsa corregir.`
      );
    } catch (err) {
      console.warn("Geocoding failed for:", requestedDestination, err);
      const errorCode = err instanceof Error ? err.message : '';
      const message = errorCode === 'ADDRESS_OUTSIDE_ARGENTINA'
        ? "La dirección encontrada está fuera de Argentina. Agrega localidad y provincia para evitar confusiones."
        : errorCode === 'ADDRESS_NEEDS_CONTEXT'
          ? "No pude usar tu ubicación para completar el destino. Escribe también la localidad y la provincia."
          : "Dirección no reconocida. Especifica calle, altura, localidad y provincia.";
      Speech.speak(message, {
        language: 'es-AR',
        });
    } finally {
      setLoading(false);
    }
  };

  const nextStep = (next: SetupStep, speechPrompt: string) => {
    Speech.stop();
    Speech.speak(speechPrompt, { language: 'es-AR'});
    setCurrentStep(next);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const prevStep = (prev: SetupStep, speechPrompt: string) => {
    Speech.stop();
    Speech.speak(speechPrompt, { language: 'es-AR'});
    setCurrentStep(prev);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const handleStartNavigation = () => {
    Speech.stop();
    Speech.speak("Iniciando asistencia de navegación.", { language: 'es-AR' });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    router.push({
      pathname: '/navigation-active',
      params: {
        mode: mode,
        destination: confirmedDestination,
        targetLatitude: targetCoords ? targetCoords.latitude.toString() : '',
        targetLongitude: targetCoords ? targetCoords.longitude.toString() : '',
        routeMode,
        useVisual: useVisual ? 'true' : 'false',
        cameraSource: CAMERA_SOURCE,
      }
    });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text
          style={[styles.title, { color: theme.text }]}
          accessibilityRole="header"
        >
          Configurar asistencia
        </Text>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <View style={styles.loadingWrapper}>
            <ActivityIndicator size="large" color={theme.success} />
            <Text style={[styles.loadingText, { color: theme.text }]}>
              Buscando dirección…
            </Text>
          </View>
        ) : (
          <>
            {currentStep === 'mode' && (
              <View style={styles.stepContainer}>
                <TouchableOpacity
                  style={[styles.optionCard, { backgroundColor: theme.backgroundElement, borderColor: theme.accent }]}
                  onPress={() => {
                    setMode('travel');
                    nextStep('destination', "Seleccionado viajar a un destino. Di por voz o escribe tu lugar de destino.");
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Ir a un destino"
                  accessibilityHint="Guía por voz con GPS"
                >
                  <Ionicons name="navigate-circle" size={64} color={theme.accent} />
                  <Text style={[styles.optionTitle, { color: theme.text }]}>Ir a un destino</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.optionCard, { backgroundColor: theme.backgroundElement, borderColor: theme.primary }]}
                  onPress={() => {
                    setMode('explore');
                    setDestination('');
                    setTargetCoords(null);
                    nextStep(
                      'confirm',
                      "Seleccionado solo asistencia visual de obstáculos con la cámara del celular. Presiona iniciar asistencia."
                    );
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Solo obstáculos"
                  accessibilityHint="La cámara avisa obstáculos, sin ruta"
                >
                  <Ionicons name="eye" size={64} color={theme.primary} />
                  <Text style={[styles.optionTitle, { color: theme.text }]}>Solo obstáculos</Text>
                </TouchableOpacity>
              </View>
            )}

            {currentStep === 'destination' && (
              <View style={styles.stepContainer}>
                <TextInput
                  style={[styles.textInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundElement }]}
                  placeholder="Ej.: UADE o Corrientes 1234"
                  placeholderTextColor={theme.textSecondary}
                  value={destination}
                  onChangeText={(text) => {
                    setDestination(text);
                    setResolvedAddress(null);
                    setAddressWarning(null);
                    setTargetCoords(null);
                  }}
                  returnKeyType="done"
                  onSubmitEditing={validateAndGeocodeDestination}
                  accessible={true}
                  accessibilityLabel="Destino del viaje"
                  accessibilityHint="Escribe una dirección o un lugar conocido"
                />

                <TouchableOpacity
                  style={[
                    styles.micButton, 
                    { 
                      backgroundColor: isRecording ? theme.danger : theme.backgroundSelected,
                      borderColor: isRecording ? theme.text : theme.border
                    }
                  ]}
                  onPressIn={startRecording}
                  onPressOut={stopRecording}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={isRecording ? "Grabando" : "Dictar destino"}
                  accessibilityHint="Mantené presionado, decí el destino y soltá"
                >
                  {transcribing ? (
                    <ActivityIndicator size="large" color={theme.text} />
                  ) : (
                    <Ionicons name={isRecording ? "mic-off" : "mic"} size={64} color={isRecording ? '#fff' : theme.accent} />
                  )}
                  <Text style={[styles.micText, { color: isRecording ? '#fff' : theme.text }]}>
                    {isRecording ? "Soltá al terminar" : transcribing ? "Procesando…" : "Mantené para hablar"}
                  </Text>
                </TouchableOpacity>

                <View style={styles.navigationRow}>
                  <TouchableOpacity
                    style={[styles.navButton, { borderColor: theme.border }]}
                    onPress={() => prevStep('mode', "Volviendo a selección de asistencia.")}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Volver a elegir asistencia"
                  >
                    <Text style={[styles.navButtonText, { color: theme.text }]}>Atrás</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.navButton, { borderColor: theme.success, backgroundColor: theme.success }]}
                    onPress={validateAndGeocodeDestination}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Validar destino y continuar"
                  >
                    <Text style={[styles.navButtonText, { color: '#fff', fontWeight: 'bold' }]}>Seguir</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {currentStep === 'address-confirm' && resolvedAddress && (
              <View style={styles.stepContainer}>
                <TouchableOpacity
                  style={[styles.bigChoice, { backgroundColor: theme.success, borderColor: theme.success }]}
                  onPress={() => nextStep(
                    'transport',
                    "Dirección confirmada. Selecciona si deseas ir caminando o en colectivo."
                  )}
                  accessibilityRole="button"
                  accessibilityLabel={addressWarning ? 'Usar esta ubicación' : 'Confirmar dirección'}
                  accessibilityHint={resolvedAddress}
                >
                  <Ionicons name="checkmark-circle" size={72} color="#fff" />
                  <Text style={[styles.bigChoiceText, { color: '#fff' }]}>Confirmar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.bigChoice, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
                  onPress={() => prevStep('destination', "Corrige la dirección y vuelve a validarla.")}
                  accessibilityRole="button"
                  accessibilityLabel="Corregir dirección"
                >
                  <Ionicons name="create" size={72} color={theme.primary} />
                  <Text style={[styles.bigChoiceText, { color: theme.text }]}>Corregir</Text>
                </TouchableOpacity>
              </View>
            )}

            {currentStep === 'transport' && (
              <View style={styles.stepContainer}>
                <TouchableOpacity
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: routeMode === 'WALK' ? theme.success : theme.border,
                    },
                  ]}
                  onPress={() => {
                    setRouteMode('WALK');
                    Speech.speak('Seleccionado recorrido a pie.', { language: 'es-AR' });
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityState={{ selected: routeMode === 'WALK' }}
                  accessibilityLabel="Caminando"
                >
                  <View style={styles.row}>
                    <Ionicons
                      name={routeMode === 'WALK' ? "checkbox" : "square-outline"}
                      size={44}
                      color={routeMode === 'WALK' ? theme.success : theme.textSecondary}
                    />
                    <Ionicons
                      name="walk"
                      size={40}
                      color={routeMode === 'WALK' ? theme.success : theme.textSecondary}
                    />
                    <Text style={[styles.selectionTitle, { color: theme.text }]}>Caminando</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: routeMode === 'TRANSIT' ? theme.success : theme.border,
                    },
                  ]}
                  onPress={() => {
                    setRouteMode('TRANSIT');
                    Speech.speak('Seleccionado recorrido en colectivo.', { language: 'es-AR' });
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityState={{ selected: routeMode === 'TRANSIT' }}
                  accessibilityLabel="En colectivo"
                >
                  <View style={styles.row}>
                    <Ionicons
                      name={routeMode === 'TRANSIT' ? "checkbox" : "square-outline"}
                      size={44}
                      color={routeMode === 'TRANSIT' ? theme.success : theme.textSecondary}
                    />
                    <Ionicons
                      name="bus"
                      size={40}
                      color={routeMode === 'TRANSIT' ? theme.success : theme.textSecondary}
                    />
                    <Text style={[styles.selectionTitle, { color: theme.text }]}>En colectivo</Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.navigationRow}>
                  <TouchableOpacity
                    style={[styles.navButton, { borderColor: theme.border }]}
                    onPress={() => prevStep('address-confirm', 'Volviendo a confirmar la dirección.')}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Volver a confirmar la dirección"
                  >
                    <Text style={[styles.navButtonText, { color: theme.text }]}>Atrás</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.navButton, { borderColor: theme.success, backgroundColor: theme.success }]}
                    onPress={() => nextStep(
                      'visual',
                      'Selecciona si deseas activar la detección de obstáculos.'
                    )}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Confirmar tipo de recorrido y continuar"
                  >
                    <Text style={[styles.navButtonText, { color: '#fff', fontWeight: 'bold' }]}>Siguiente</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {currentStep === 'visual' && (
              <View style={styles.stepContainer}>
                <TouchableOpacity
                  style={[styles.optionCard, { backgroundColor: theme.backgroundElement, borderColor: useVisual ? theme.success : theme.border }]}
                  onPress={() => {
                    setUseVisual(true);
                    Speech.speak("Activada detección visual de obstáculos.", { language: 'es-AR' });
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityState={{ selected: useVisual }}
                  accessibilityLabel="Con cámara"
                  accessibilityHint="Avisa obstáculos cercanos"
                >
                  <View style={styles.row}>
                    <Ionicons name="checkbox" size={44} color={useVisual ? theme.success : theme.textSecondary} />
                    <Text style={[styles.selectionTitle, { color: theme.text }]}>Con cámara</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.optionCard, { backgroundColor: theme.backgroundElement, borderColor: !useVisual ? theme.danger : theme.border }]}
                  onPress={() => {
                    setUseVisual(false);
                    Speech.speak("Desactivada detección de obstáculos. Solo se mantendrá la guía GPS.", { language: 'es-AR' });
                  }}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !useVisual }}
                  accessibilityLabel="Sin cámara"
                  accessibilityHint="Solo indicaciones GPS"
                >
                  <View style={styles.row}>
                    <Ionicons name="close-circle" size={44} color={!useVisual ? theme.danger : theme.textSecondary} />
                    <Text style={[styles.selectionTitle, { color: theme.text }]}>Sin cámara</Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.navigationRow}>
                  <TouchableOpacity
                    style={[styles.navButton, { borderColor: theme.border }]}
                    onPress={() => prevStep('transport', "Volviendo a elegir el tipo de recorrido.")}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Volver a elegir entre caminar o colectivo"
                  >
                    <Text style={[styles.navButtonText, { color: theme.text }]}>Atrás</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.navButton, { borderColor: theme.success, backgroundColor: theme.success }]}
                    onPress={() => {
                      const summaryText = useVisual
                        ? `Listo. Recorrido hacia ${confirmedDestination} configurado con la cámara del celular y avisos de obstáculos. Presiona iniciar navegación.`
                        : `Listo. Recorrido hacia ${confirmedDestination} configurado sin avisos de obstáculos de cámara. Presiona iniciar navegación.`;
                      nextStep('confirm', summaryText);
                    }}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Continuar al resumen"
                  >
                    <Text style={[styles.navButtonText, { color: '#fff', fontWeight: 'bold' }]}>Siguiente</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {currentStep === 'confirm' && (
              <View style={styles.stepContainer}>
                <TouchableOpacity
                  style={[styles.bigChoice, { backgroundColor: theme.success, borderColor: theme.success }]}
                  onPress={handleStartNavigation}
                  accessibilityRole="button"
                  accessibilityLabel="Iniciar"
                  accessibilityHint={mode === 'travel' ? `Hacia ${confirmedDestination}` : 'Solo aviso de obstáculos'}
                >
                  <Ionicons name="play-circle" size={96} color="#fff" />
                  <Text style={[styles.bigChoiceText, { color: '#fff' }]}>INICIAR</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.navButton, styles.confirmBackButton, { borderColor: theme.border }]}
                  onPress={() => {
                    if (mode === 'explore') {
                      prevStep('mode', "Volviendo a selección de asistencia.");
                    } else {
                      prevStep('visual', "Volviendo a asistencia visual.");
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Atrás"
                >
                  <Text style={[styles.navButtonText, styles.bigBackText, { color: theme.text }]}>Atrás</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bigChoice: {
    flex: 1,
    minHeight: 160,
    borderWidth: 4,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 16,
  },
  bigChoiceText: {
    fontSize: 32,
    fontWeight: '900',
    textAlign: 'center',
  },
  bigBackText: {
    fontSize: 26,
    fontWeight: 'bold',
  },
  container: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
  },
  stepContainer: {
    flex: 1,
    gap: 16,
  },
  optionCard: {
    flex: 1,
    minHeight: 150,
    borderWidth: 4,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
  optionTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    flexShrink: 1,
  },
  selectionTitle: {
    flex: 1,
    flexShrink: 1,
    fontSize: 23,
    lineHeight: 29,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  textInput: {
    minHeight: 68,
    borderWidth: 3,
    borderRadius: 16,
    paddingHorizontal: 16,
    fontSize: 20,
    fontWeight: 'bold',
  },
  micButton: {
    flex: 1,
    minHeight: 150,
    maxHeight: 220,
    borderWidth: 4,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
  micText: {
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  navigationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 'auto',
    gap: 12,
  },
  navButton: {
    flex: 1,
    minHeight: 72,
    borderWidth: 3,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  navButtonText: {
    fontSize: 20,
    lineHeight: 26,
    textAlign: 'center',
    flexShrink: 1,
  },
  confirmBackButton: {
    flex: 0,
    alignSelf: 'center',
    width: '100%',
    minHeight: 96,
    borderRadius: 20,
  },
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  loadingWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 24,
    padding: 24,
  },
  loadingText: {
    fontSize: 26,
    fontWeight: 'bold',
    textAlign: 'center',
    lineHeight: 34,
  },
});
