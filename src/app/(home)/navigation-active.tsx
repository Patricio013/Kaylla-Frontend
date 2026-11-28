// Navegación activa con detección de obstáculos
import React, { useCallback, useEffect, useState, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ActivityIndicator, AppState } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { Ionicons } from '@expo/vector-icons';
import * as ScreenOrientation from 'expo-screen-orientation';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import * as Speech from '@/services/speech';
import * as Haptics from 'expo-haptics';
import { AI_API_URL, API_BASE_URL } from '@/constants/api';
import { authService } from '@/services/auth';
import { appendUploadFile } from '@/services/multipart';

import { loadVisualSettings } from '@/services/visual-settings';
import * as FileSystem from 'expo-file-system/legacy';
import { useIsFocused } from 'expo-router/react-navigation';

type RouteCoordinate = {
  latitude: number;
  longitude: number;
};

type TransitDetails = {
  lineName: string;
  lineShortName: string;
  headsign: string;
  departureStop: string;
  arrivalStop: string;
  stopCount: number;
  departureTime: string;
  arrivalTime: string;
  vehicleType: string;
};

type NavigationStep = {
  index: number;
  travelMode: string;
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  start: RouteCoordinate;
  end: RouteCoordinate;
  transitDetails: TransitDetails | null;
};

type NavigationRoute = {
  travelMode: 'WALK' | 'TRANSIT';
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  steps: NavigationStep[];
};

type TransitPhase = 'approaching' | 'waiting' | 'on-board';

function transitLineLabel(details: TransitDetails | null) {
  return details?.lineShortName || details?.lineName || '';
}

const CLASS_NAMES_ES_MAP: { [key: string]: string } = {
  'persona': 'persona',
  'vehiculo': 'vehículo',
  'vereda': 'vereda',
  'poste': 'poste',
  'cono': 'cono',
  'bache': 'bache',
  'semaforo': 'semáforo',
  'senal de transito': 'señal de tránsito',
  'valla': 'valla',
  'silla': 'silla',
  'mesa': 'mesa',
  'sillon': 'sillón',
  'puerta': 'puerta',
  'cama': 'cama'
};

export default function NavigationActiveScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const leftRef = useRef(false);
  const goHome = useCallback(() => {
    if (leftRef.current) return;
    leftRef.current = true;
    router.dismissTo('/visual-home');
  }, [router]);
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [detectionStatus, setDetectionStatus] = useState('Iniciando detección…');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  
  const params = useLocalSearchParams();
  const mode = params.mode as 'explore' | 'travel';
  const destination = params.destination as string;
  const targetLatitude = params.targetLatitude ? parseFloat(params.targetLatitude as string) : null;
  const targetLongitude = params.targetLongitude ? parseFloat(params.targetLongitude as string) : null;
  const routeMode = params.routeMode === 'TRANSIT' ? 'TRANSIT' : 'WALK';
  const useVisual = params.useVisual === 'true';

  const [permission, requestPermission] = useCameraPermissions();
  const [cameraActive, setCameraActive] = useState(true);
  const [remainingDistance, setRemainingDistance] = useState<number | null>(null);
  const [route, setRoute] = useState<NavigationRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(mode === 'travel');
  const [routeError, setRouteError] = useState<string | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [transitPhase, setTransitPhase] = useState<TransitPhase>('approaching');
  const cameraRef = useRef<CameraView>(null);
  const currentStepIndexRef = useRef(0);
  const transitPhaseRef = useRef<TransitPhase>('approaching');

  const visualSettings = useRef({ distance: 3, vibration: true });

  const lastSpokenTime = useRef<number>(0);
  const lastSpokenObstacle = useRef<string>('');

  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
      .catch(e => console.warn('Could not lock orientation to portrait', e));

    if (useVisual && permission && !permission.granted) {
      requestPermission();
    }

    return () => {
      Speech.stop();
    };
  }, [permission, requestPermission, useVisual]);

  useEffect(() => {
    if (mode !== 'travel' || targetLatitude === null || targetLongitude === null) return;

    let isMounted = true;
    let positionWatcher: Location.LocationSubscription | null = null;
    let nextDistancePromptAt = 0;

    function getDistance(from: RouteCoordinate, to: RouteCoordinate) {
      const earthRadius = 6371e3;
      const phi1 = from.latitude * Math.PI / 180;
      const phi2 = to.latitude * Math.PI / 180;
      const deltaPhi = (to.latitude - from.latitude) * Math.PI / 180;
      const deltaLambda = (to.longitude - from.longitude) * Math.PI / 180;
      const a = Math.sin(deltaPhi / 2) ** 2
        + Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
      return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function speakStep(step: NavigationStep) {
      Speech.stop();
      if (step.transitDetails) {
        const line = transitLineLabel(step.transitDetails);
        const message = step.transitDetails.departureStop && line
          ? `Camina hasta la parada ${step.transitDetails.departureStop}. Luego toma el colectivo ${line}.`
          : step.instruction;
        Speech.speak(message || 'Continúa por la indicación de transporte.', {
          language: 'es-AR',
          });
        return;
      }
      Speech.speak(step.instruction || 'Continúa por el recorrido indicado.', {
        language: 'es-AR',
        });
    }

    function setStep(index: number, navigationRoute: NavigationRoute) {
      currentStepIndexRef.current = index;
      setCurrentStepIndex(index);
      transitPhaseRef.current = 'approaching';
      setTransitPhase('approaching');
      const step = navigationRoute.steps[index];
      if (step) speakStep(step);
    }

    function finishNavigation() {
      isMounted = false;
      positionWatcher?.remove();
      Speech.stop();
      Speech.speak(`Has llegado a tu destino, ${destination}.`, {
        language: 'es-AR',
        onDone: goHome,
      });
      setTimeout(goHome, 6000);
    }

    async function fetchRoute(origin: RouteCoordinate) {
      const session = await authService.getSession();
      const response = await fetch(`${API_BASE_URL}/navigation/routes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
        },
        body: JSON.stringify({
          origin,
          destination: { latitude: targetLatitude, longitude: targetLongitude },
          travelMode: routeMode,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'No se pudo calcular el recorrido.');
      }
      return data as NavigationRoute;
    }

    async function startRouteGuidance() {
      try {
        setRouteLoading(true);
        setRouteError(null);
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          throw new Error('Permiso de GPS denegado. Actívalo para comenzar el recorrido.');
        }

        const initialPosition = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        const origin = {
          latitude: initialPosition.coords.latitude,
          longitude: initialPosition.coords.longitude,
        };
        const navigationRoute = await fetchRoute(origin);
        if (!isMounted) return;

        setRoute(navigationRoute);
        setRouteLoading(false);
        setStep(0, navigationRoute);

        positionWatcher = await Location.watchPositionAsync({
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 3,
        }, (location) => {
          if (!isMounted) return;
          const index = currentStepIndexRef.current;
          const step = navigationRoute.steps[index];
          if (!step) return;

          const current = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
          };

          if (step.transitDetails) {
            const transitTarget = transitPhaseRef.current === 'on-board' ? step.end : step.start;
            const distanceToStop = getDistance(current, transitTarget);
            const roundedDistance = Math.max(0, Math.round(distanceToStop));
            setRemainingDistance(roundedDistance);

            if (transitPhaseRef.current === 'approaching' && distanceToStop <= 30) {
              transitPhaseRef.current = 'waiting';
              setTransitPhase('waiting');
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Speech.stop();
              const line = transitLineLabel(step.transitDetails);
              const message = step.transitDetails.departureStop && line
                ? `Llegaste a la parada ${step.transitDetails.departureStop}. Espera el colectivo ${line} y confirma cuando hayas subido.`
                : `${step.instruction} Confirma cuando hayas subido.`;
              Speech.speak(message, { language: 'es-AR' });
            }
            return;
          }

          const distanceToStep = getDistance(current, step.end);
          const roundedDistance = Math.max(0, Math.round(distanceToStep));
          setRemainingDistance(roundedDistance);
          const gpsTolerance = Math.max(12, Math.min(30, (location.coords.accuracy || 0) + 5));

          if (distanceToStep <= gpsTolerance) {
            const nextIndex = index + 1;
            if (nextIndex >= navigationRoute.steps.length) {
              finishNavigation();
            } else {
              setStep(nextIndex, navigationRoute);
              nextDistancePromptAt = Date.now() + 15000;
            }
            return;
          }

          const now = Date.now();
          if (now >= nextDistancePromptAt) {
            nextDistancePromptAt = now + 20000;
            Speech.speak(`Faltan ${roundedDistance} metros para la próxima indicación.`, {
              language: 'es-AR',
              });
          }
        });
      } catch (error) {
        if (!isMounted) return;
        const message = error instanceof Error ? error.message : 'No se pudo iniciar la navegación.';
        setRouteLoading(false);
        setRouteError(message);
        Speech.stop();
        Speech.speak(message, { language: 'es-AR' });
      }
    }

    startRouteGuidance();
    return () => {
      isMounted = false;
      positionWatcher?.remove();
    };
  }, [mode, targetLatitude, targetLongitude, destination, routeMode, router]);

  const triggerObstacleAlert = (obstacle: string) => {
    const spanishName = CLASS_NAMES_ES_MAP[obstacle] || obstacle;
    if (visualSettings.current.vibration) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);

    const message = `Cuidado, ${spanishName} cerca.`;
    Speech.speak(message, {
      language: 'es-AR',
      pitch: 1.0,
    });
  };

  useEffect(() => {
    if (!useVisual || !isFocused || !appActive) return;

    let isMounted = true;
    let timeoutId: ReturnType<typeof setTimeout>;
    let requestController: AbortController | null = null;
    let failureAnnounced = false;

    async function captureFrameAndDetect() {
      if (!isMounted || !cameraActive || !cameraRef.current) return;

      let photoUri: string | undefined;
      let requestTimeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const photo = await cameraRef.current.takePictureAsync({
          quality: 0.6,
          base64: false,
          skipProcessing: false,
          shutterSound: false,
        });

        photoUri = photo?.uri;
        if (photo && photo.uri && isMounted) {
          const formData = new FormData();
          await appendUploadFile(formData, 'image', photo.uri, 'frame.jpg', 'image/jpeg');

          formData.append('max_distance_meters', String(visualSettings.current.distance));
          requestController = new AbortController();
          requestTimeout = setTimeout(() => requestController?.abort(), 60000);
          const response = await fetch(`${AI_API_URL}/detect`, {
            method: 'POST',
            body: formData,
            signal: requestController.signal,
          });

          if (!response.ok) {
            throw new Error(`HTTP error: ${response.status}`);
          }

          const json = await response.json();
          if (json.distance_method !== 'monocular_metric_estimate') {
            throw new Error('El servicio de detección necesita actualizarse para estimar distancias.');
          }
          const obstacleDetected = json.closest_obstacle;
          if (isMounted) {
            setDetectionStatus(`Alertas hasta ${visualSettings.current.distance} m estimados`);
            failureAnnounced = false;
          }

          const estimatedDistance = json.distance_meters;
          if (obstacleDetected && isMounted &&
              json.distance_method === 'monocular_metric_estimate' &&
              typeof estimatedDistance === 'number' && Number.isFinite(estimatedDistance) &&
              estimatedDistance > 0 && estimatedDistance <= visualSettings.current.distance) {
            const now = Date.now();
            const timeElapsed = now - lastSpokenTime.current;

            if (obstacleDetected !== lastSpokenObstacle.current || timeElapsed > 3000) {
              lastSpokenTime.current = now;
              lastSpokenObstacle.current = obstacleDetected;
              triggerObstacleAlert(obstacleDetected);
            }
          }
        }
      } catch (err) {
        console.warn('Error en detección remota:', err);
        if (isMounted) {
          setDetectionStatus('Detección de obstáculos no disponible');
          if (!failureAnnounced) {
            failureAnnounced = true;
            Speech.speak('Detección de obstáculos no disponible.', { language: 'es-AR' });
          }
        }
      } finally {
        if (requestTimeout) clearTimeout(requestTimeout);
        if (photoUri) await FileSystem.deleteAsync(photoUri, { idempotent: true }).catch(() => {});
      }

      if (isMounted && cameraActive) {
        timeoutId = setTimeout(captureFrameAndDetect, 800);
      }
    }

    loadVisualSettings().then(value => {
      visualSettings.current = value;
      if (isMounted) timeoutId = setTimeout(captureFrameAndDetect, 1500);
    }).catch(err => {
      console.warn('No se pudieron cargar los ajustes:', err);
      if (isMounted) {
        setDetectionStatus('No se pudieron cargar los ajustes de detección');
        Speech.speak('No se pudo iniciar la detección de obstáculos.', { language: 'es-AR' });
      }
    });

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
      requestController?.abort();
    };
  }, [cameraActive, useVisual, isFocused, appActive]);

  const currentStep = route?.steps[currentStepIndex] || null;
  const currentTransit = currentStep?.transitDetails || null;
  const transitLine = transitLineLabel(currentTransit);

  const handleTransitConfirmation = () => {
    if (!route || !currentStep || !currentTransit) return;

    if (transitPhase !== 'on-board') {
      transitPhaseRef.current = 'on-board';
      setTransitPhase('on-board');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Speech.stop();
      const lineMessage = transitLine ? `en el colectivo ${transitLine}` : 'en el transporte indicado';
      const arrivalMessage = currentTransit.arrivalStop
        ? ` y baja en ${currentTransit.arrivalStop}`
        : '';
      Speech.speak(`Subida confirmada. Viaja ${lineMessage}${arrivalMessage}.`, {
        language: 'es-AR',
      });
      return;
    }

    const nextIndex = currentStepIndex + 1;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (nextIndex >= route.steps.length) {
      Speech.stop();
      Speech.speak(`Bajada confirmada. Has llegado a tu destino, ${destination}.`, {
        language: 'es-AR',
        onDone: goHome,
      });
      setTimeout(goHome, 6000);
      return;
    }

    currentStepIndexRef.current = nextIndex;
    setCurrentStepIndex(nextIndex);
    transitPhaseRef.current = 'approaching';
    setTransitPhase('approaching');
    setRemainingDistance(route.steps[nextIndex].distanceMeters);
    Speech.stop();
    Speech.speak(
      `Bajada confirmada. ${route.steps[nextIndex].instruction || 'Continúa caminando hacia el destino.'}`,
      { language: 'es-AR' }
    );
  };

  const handlePauseAndBack = () => {
    setCameraActive(false);
    Speech.stop();
    
    Speech.speak('Deteniendo Navegación. Regresando.', {
      language: 'es-AR',
      pitch: 1.0,
      onDone: goHome,
      onError: goHome,
    });

    setTimeout(goHome, 1200);
  };

  if (useVisual && !permission) {
    return (
      <SafeAreaView style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.success} />
        <Text style={[styles.loadingText, { color: theme.text }]}>
          Cargando cámara...
        </Text>
      </SafeAreaView>
    );
  }

  if (useVisual && permission && !permission.granted) {
    return (
      <SafeAreaView style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <Ionicons name="camera-outline" size={80} color={theme.danger} />
        <Text style={[styles.loadingText, { color: theme.text }]}>
          Se requiere permiso de cámara para la asistencia visual
        </Text>
        <TouchableOpacity style={styles.exitButton} onPress={() => requestPermission()}>
          <Text style={[styles.exitText, { color: theme.success }]}>Conceder Permiso</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.exitButton} onPress={() => router.back()}>
          <Text style={[styles.exitText, { color: theme.danger }]}>Volver</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={[]} style={[styles.container, { backgroundColor: theme.background }]}>
      {useVisual ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          flash="off"
          animateShutter={false}
          enableTorch={false}
          ref={cameraRef}
        />
      ) : null}

      <View style={[styles.controls, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        {currentTransit && (
          <TouchableOpacity
            style={[styles.controlButton, { backgroundColor: theme.success, borderColor: '#fff' }]}
            onPress={handleTransitConfirmation}
            accessibilityRole="button"
            accessibilityLabel={transitPhase === 'on-board' ? 'Ya bajé' : 'Ya subí'}
          >
            <Ionicons name={transitPhase === 'on-board' ? 'exit' : 'bus'} size={96} color="#fff" />
            <Text style={styles.controlButtonText}>
              {transitPhase === 'on-board' ? 'YA BAJÉ' : 'YA SUBÍ'}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.controlButton, { backgroundColor: 'rgba(10, 10, 30, 0.92)', borderColor: theme.danger }]}
          onPress={handlePauseAndBack}
          accessibilityRole="button"
          accessibilityLabel="Pausar y volver al inicio"
        >
          <Ionicons name="pause-circle" size={140} color={theme.danger} />
          <Text style={[styles.controlButtonText, { color: theme.danger }]}>PAUSAR Y VOLVER</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  controls: {
    flex: 1,
    paddingHorizontal: 16,
    gap: 16,
  },
  controlButton: {
    flex: 1,
    borderWidth: 6,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 16,
  },
  controlButtonText: {
    color: '#fff',
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '900',
    textAlign: 'center',
  },
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    padding: 24,
  },
  loadingText: {
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  exitButton: {
    marginTop: 12,
    padding: 12,
  },
  exitText: {
    fontSize: 20,
    fontWeight: 'bold',
  },
});
