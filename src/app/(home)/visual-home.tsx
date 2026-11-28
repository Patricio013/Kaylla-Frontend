// Inicio del perfil visual
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import { VisualTile } from '@/components/visual-tile';
import * as Location from 'expo-location';
import * as Speech from '@/services/speech';

export default function VisualHomeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [loadingLocation, setLoadingLocation] = useState(false);

  const handleGetLocation = async () => {
    if (loadingLocation) return;
    setLoadingLocation(true);
    Speech.stop();

    Speech.speak("Obteniendo tu ubicación actual. Por favor espera.", {
      language: 'es-AR',
      pitch: 1.0,
    });

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Speech.speak("Permiso de GPS denegado. Activa los permisos de ubicación en los ajustes del dispositivo.", {
          language: 'es-AR',
          pitch: 1.0,
        });
        setLoadingLocation(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const geocode = await Location.reverseGeocodeAsync({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
      });

      let addressMsg = "";
      if (geocode && geocode.length > 0) {
        const address = geocode[0];
        const calle = address.street || address.name || "calle no identificada";
        const altura = address.streetNumber || "";
        const ciudad = address.city || address.subregion || "";

        if (altura) {
          addressMsg = `Te encuentras en calle ${calle} al ${altura}, en ${ciudad}.`;
        } else {
          addressMsg = `Te encuentras en calle ${calle}, en ${ciudad}.`;
        }
      } else {
        addressMsg = `No pudimos identificar el nombre de la calle, pero tus coordenadas GPS son latitud ${loc.coords.latitude.toFixed(4)} y longitud ${loc.coords.longitude.toFixed(4)}.`;
      }

      Speech.speak(addressMsg, {
        language: 'es-AR',
        pitch: 1.0,
      });

    } catch (err) {
      console.warn("Error obteniendo ubicación:", err);
      Speech.speak("Hubo un error al conectar con el servicio de ubicación. Intenta nuevamente.", {
        language: 'es-AR',
        pitch: 1.0,
      });
    } finally {
      setLoadingLocation(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
        Asistencia visual
      </Text>

      <View style={styles.tiles}>
        <VisualTile icon="navigate" label="Navegación" onPress={() => router.push('/navigation-setup')}
          accessibilityLabel="Navegación" accessibilityHint="Ruta guiada y aviso de obstáculos" />
        <VisualTile icon="document-text" label="Leer o describir" onPress={() => router.push('/reading-options')}
          accessibilityLabel="Leer o describir" accessibilityHint="Documentos, carteles o imágenes" />
        <VisualTile icon="location" label={loadingLocation ? 'Buscando…' : 'Dónde estoy'} iconColor={theme.success}
          onPress={handleGetLocation} loading={loadingLocation}
          accessibilityLabel="Dónde estoy" accessibilityHint="Dice la calle en la que estás" />
      </View>

      <View style={styles.footer}>
        <VisualTile size="compact" icon="person" label="Perfil" iconColor={theme.text}
          onPress={() => router.push('/visual-profile')} accessibilityLabel="Perfil y ajustes" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 16 },
  title: { fontSize: 32, fontWeight: 'bold', textAlign: 'center', paddingVertical: 8 },
  tiles: { flex: 1, gap: 16 },
  footer: { flexDirection: 'row' },
});
