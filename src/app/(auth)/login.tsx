// Pantalla de inicio de sesión
import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Text,
  View,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/use-theme';
import * as Speech from '@/services/speech';
import { API_BASE_URL } from '@/constants/api';
import { profileService, ProfileError } from '@/services/profile';
import { authService } from '@/services/auth';

export default function LoginScreen() {
  const router = useRouter();
  const theme = useTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const showError = (message: string) => {
    setErrorMessage(message);
    Alert.alert('No se pudo iniciar sesión', message);
    Speech.stop();
    Speech.speak(message, { language: 'es-AR' });
  };

  useEffect(() => {
    let isMounted = true;
    const checkActiveSession = async () => {
      let session = await authService.getSession();
      if (!isMounted) return;
      if (session && session.token) {
        try { const refreshed = await profileService.load();
          session = { ...session, tipoDiscapacidad: refreshed.profile.preferencias.tipoDiscapacidad };
        } catch (error) {
          if (error instanceof ProfileError && [401, 403].includes(error.status)) {
            await authService.clearSession();
            if (isMounted) setErrorMessage('Tu sesión venció. Ingresá nuevamente.');
            return;
          }
        }
        if (!isMounted) return;
        if (session.tipoDiscapacidad === 'VISUAL') {
          router.replace('/visual-home');
        } else if (session.tipoDiscapacidad === 'AUDITIVA') {
          router.replace('/auditory-home');
        } else {
          router.replace('/choose-assistance');
        }
      } else {
        Speech.stop();
        Speech.speak(
          'Pantalla de inicio de sesión. Ingresa tu correo electrónico y contraseña.',
          { language: 'es-AR'}
        );
      }
    };
    checkActiveSession();
    return () => {
      isMounted = false;
      Speech.stop();
    };
  }, [router]);

  const handleLogin = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    setErrorMessage(null);

    if (!normalizedEmail || !password) {
      showError('Por favor completa el correo electrónico y la contraseña.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      showError('Ingresa un correo electrónico válido.');
      return;
    }

    setLoading(true);
    let serverResponded = false;
    try {
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: normalizedEmail,
          password: password,
        }),
      });
      serverResponded = true;

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 401 || data.code === 'INVALID_CREDENTIALS') {
          throw new Error('El correo electrónico o la contraseña son incorrectos.');
        }
        if (response.status === 400) {
          throw new Error(data.message || 'Revisa el correo electrónico y la contraseña.');
        }
        throw new Error('No se pudo iniciar sesión en este momento. Intenta nuevamente.');
      }
      if (!data.token) {
        throw new Error('El servidor no devolvió una sesión válida. Intenta nuevamente.');
      }

      await authService.saveSession({
        token: data.token,
        idUsuario: data.idUsuario,
        nombre: data.nombre,
        email: data.email,
        tipoDiscapacidad: data.tipoDiscapacidad,
      });

      await profileService.load().catch(() => undefined);

      if (data.tipoDiscapacidad === 'VISUAL') {
        router.replace('/visual-home');
      } else if (data.tipoDiscapacidad === 'AUDITIVA') {
        router.replace('/auditory-home');
      } else {
        router.replace('/choose-assistance');
      }
    } catch (error) {
      const message = serverResponded && error instanceof Error
        ? error.message
        : 'No se pudo conectar con el servidor. Verifica tu conexión e intenta nuevamente.';
      showError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.header}>
            <Text
              style={[styles.title, { color: theme.text }]}
              accessibilityRole="header"
              accessibilityLabel="Bienvenido a Kaylla"
            >
              Bienvenido a Kaylla
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Iniciar Sesión
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.inputContainer}>
              <Text style={[styles.label, { color: theme.text }]} nativeID="emailLabel">
                Correo electrónico
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
                placeholder="ejemplo@email.com"
                placeholderTextColor={theme.textSecondary}
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setErrorMessage(null);
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
                accessibilityLabel="Correo electrónico"
                accessibilityHint="Introduce tu dirección de correo electrónico"
                accessibilityLabelledBy="emailLabel"
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={[styles.label, { color: theme.text }]} nativeID="passwordLabel">
                Contraseña
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  },
                ]}
                placeholder="Tu contraseña"
                placeholderTextColor={theme.textSecondary}
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  setErrorMessage(null);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
                accessibilityLabel="Contraseña"
                accessibilityHint="Introduce tu contraseña de acceso"
                accessibilityLabelledBy="passwordLabel"
              />
            </View>

            {errorMessage ? (
              <View
                style={[styles.errorContainer, { borderColor: theme.danger }]}
                accessible={true}
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
              >
                <Text style={[styles.errorText, { color: theme.danger }]}>{errorMessage}</Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.loginButton, { backgroundColor: theme.primary }]}
              onPress={handleLogin}
              disabled={loading}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Iniciar Sesión"
              accessibilityHint="Presiona para entrar a la aplicación Kaylla con tus credenciales"
            >
              {loading ? (
                <ActivityIndicator color={theme.primaryText} />
              ) : (
                <Text style={[styles.loginButtonText, { color: theme.primaryText }]}>
                  Iniciar Sesión
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.registerLink}
              onPress={() => router.push('/register')}
              disabled={loading}
              accessible={true}
              accessibilityRole="link"
              accessibilityLabel="¿Sin cuenta? Registrarme"
              accessibilityHint="Te redirigirá a la pantalla para crear una cuenta nueva"
            >
              <Text style={[styles.registerText, { color: theme.accent }]}>
                ¿Sin cuenta? <Text style={styles.registerTextUnderline}>registrarme</Text>
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingVertical: 32,
    justifyContent: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 20,
    fontWeight: '600',
  },
  form: {
    gap: 24,
  },
  inputContainer: {
    gap: 8,
  },
  label: {
    fontSize: 18,
    fontWeight: '700',
  },
  input: {
    height: 58,
    borderRadius: 10,
    borderWidth: 2,
    paddingHorizontal: 16,
    fontSize: 18,
  },
  errorContainer: {
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  errorText: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '700',
    textAlign: 'center',
  },
  loginButton: {
    height: 58,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  loginButtonText: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  registerLink: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  registerText: {
    fontSize: 18,
    fontWeight: '600',
  },
  registerTextUnderline: {
    textDecorationLine: 'underline',
  },
});
