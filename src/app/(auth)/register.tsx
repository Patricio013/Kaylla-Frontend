// Pantalla de registro
import React, { useEffect, useState } from 'react';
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
import { Ionicons } from '@expo/vector-icons';
import * as Speech from '@/services/speech';
import { API_BASE_URL } from '@/constants/api';
import { authService } from '@/services/auth';

export default function RegisterScreen() {
  const router = useRouter();
  const theme = useTheme();

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [nombreContacto, setNombreContacto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [relacion, setRelacion] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const showError = (message: string) => {
    setErrorMessage(message);
    Alert.alert('No se pudo completar el registro', message);
    Speech.stop();
    Speech.speak(message, { language: 'es-AR' });
  };

  useEffect(() => {
    Speech.stop();
    Speech.speak(
      'Pantalla de registro. Completa tus datos personales y el contacto de emergencia.',
      { language: 'es-AR'}
    );
    return () => {
      Speech.stop();
    };
  }, []);

  const handleRegister = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    setErrorMessage(null);

    if (!nombre.trim() || !normalizedEmail || !password
        || !nombreContacto.trim() || !telefono.trim() || !relacion.trim()) {
      showError('Por favor completa todos los campos, incluyendo el contacto de emergencia.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      showError('Ingresa un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      showError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    let serverResponded = false;
    try {
      const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nombre: nombre.trim(),
          email: normalizedEmail,
          password: password,
          tipoDiscapacidad: 'VISUAL',
          contactoEmergencia: {
            nombreContacto: nombreContacto.trim(),
            telefono: telefono.trim(),
            relacionParentesco: relacion.trim(),
          },
        }),
      });
      serverResponded = true;

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 409 || data.code === 'EMAIL_ALREADY_EXISTS') {
          throw new Error('El correo electrónico ya está registrado.');
        }
        if (response.status === 400) {
          throw new Error(data.message || 'Revisa los datos ingresados.');
        }
        throw new Error('No se pudo crear la cuenta en este momento. Intenta nuevamente.');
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

      Speech.speak('Registro completado con éxito.', { language: 'es-AR' });
      Alert.alert('Éxito', 'Registro completado con éxito.', [
        {
          text: 'OK',
          onPress: () => {
            router.replace('/choose-assistance');
          },
        },
      ]);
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
            <TouchableOpacity
              style={[styles.backButton, { borderColor: theme.text }]}
              onPress={() => router.back()}
              disabled={loading}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Volver atrás"
              accessibilityHint="Te regresa a la pantalla de inicio de sesión"
            >
              <Ionicons name="arrow-back" size={32} color={theme.text} />
            </TouchableOpacity>
            <Text
              style={[styles.title, { color: theme.text }]}
              accessibilityRole="header"
              accessibilityLabel="Registro de usuario"
            >
              Registracion
            </Text>
          </View>

          <View style={styles.form}>
            <View style={styles.inputContainer}>
              <Text style={[styles.label, { color: theme.text }]} nativeID="nameLabel">
                Nombre completo
              </Text>
              <TextInput
                style={[styles.input, {
                  backgroundColor: theme.backgroundElement,
                  color: theme.text,
                  borderColor: theme.border,
                }]}
                placeholder="Tu nombre completo"
                placeholderTextColor={theme.textSecondary}
                value={nombre}
                onChangeText={(value) => {
                  setNombre(value);
                  setErrorMessage(null);
                }}
                autoCapitalize="words"
                editable={!loading}
                accessibilityLabel="Nombre completo"
                accessibilityLabelledBy="nameLabel"
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={[styles.label, { color: theme.text }]} nativeID="emailLabel">
                Correo electrónico
              </Text>
              <TextInput
                style={[styles.input, {
                  backgroundColor: theme.backgroundElement,
                  color: theme.text,
                  borderColor: theme.border,
                }]}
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
                accessibilityLabelledBy="emailLabel"
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={[styles.label, { color: theme.text }]} nativeID="passwordLabel">
                Contraseña
              </Text>
              <TextInput
                style={[styles.input, {
                  backgroundColor: theme.backgroundElement,
                  color: theme.text,
                  borderColor: theme.border,
                }]}
                placeholder="Mínimo 6 caracteres"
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
                accessibilityHint="Introduce una contraseña de al menos seis caracteres"
                accessibilityLabelledBy="passwordLabel"
              />
            </View>

            <View
              style={[
                styles.emergencyContainer,
                { backgroundColor: theme.backgroundSelected, borderColor: theme.border },
              ]}
            >
              <Text
                style={[styles.emergencyTitle, { color: theme.text }]}
                accessibilityRole="header"
              >
                Contacto de Emergencia
              </Text>

              <View style={styles.inputContainer}>
                <Text style={[styles.label, { color: theme.text }]} nativeID="contactNameLabel">
                  Nombre del contacto
                </Text>
                <TextInput
                  style={[styles.input, {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  }]}
                  placeholder="Nombre del contacto"
                  placeholderTextColor={theme.textSecondary}
                  value={nombreContacto}
                  onChangeText={(value) => {
                    setNombreContacto(value);
                    setErrorMessage(null);
                  }}
                  autoCapitalize="words"
                  editable={!loading}
                  accessibilityLabel="Nombre del contacto de emergencia"
                  accessibilityLabelledBy="contactNameLabel"
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={[styles.label, { color: theme.text }]} nativeID="contactPhoneLabel">
                  Teléfono
                </Text>
                <TextInput
                  style={[styles.input, {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  }]}
                  placeholder="Número de teléfono"
                  placeholderTextColor={theme.textSecondary}
                  value={telefono}
                  onChangeText={(value) => {
                    setTelefono(value);
                    setErrorMessage(null);
                  }}
                  keyboardType="phone-pad"
                  editable={!loading}
                  accessibilityLabel="Teléfono del contacto de emergencia"
                  accessibilityLabelledBy="contactPhoneLabel"
                />
              </View>

              <View style={styles.inputContainer}>
                <Text style={[styles.label, { color: theme.text }]} nativeID="contactRelationLabel">
                  Relación o parentesco
                </Text>
                <TextInput
                  style={[styles.input, {
                    backgroundColor: theme.backgroundElement,
                    color: theme.text,
                    borderColor: theme.border,
                  }]}
                  placeholder="Ejemplo: madre, padre o amigo"
                  placeholderTextColor={theme.textSecondary}
                  value={relacion}
                  onChangeText={(value) => {
                    setRelacion(value);
                    setErrorMessage(null);
                  }}
                  autoCapitalize="words"
                  editable={!loading}
                  accessibilityLabel="Relación o parentesco"
                  accessibilityLabelledBy="contactRelationLabel"
                />
              </View>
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
              style={[styles.registerButton, { backgroundColor: theme.primary }]}
              onPress={handleRegister}
              disabled={loading}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Confirmar registro"
              accessibilityHint="Presiona para crear tu cuenta y continuar"
            >
              {loading ? (
                <ActivityIndicator color={theme.primaryText} />
              ) : (
                <Text style={[styles.registerButtonText, { color: theme.primaryText }]}> 
                  Registrarme
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.loginLink}
              onPress={() => router.back()}
              disabled={loading}
              accessible={true}
              accessibilityRole="link"
              accessibilityLabel="¿Ya tienes cuenta? iniciar sesión"
              accessibilityHint="Te regresa a la pantalla de inicio de sesión"
            >
              <Text style={[styles.loginLinkText, { color: theme.accent }]}>
                ¿Ya tienes cuenta? <Text style={styles.loginLinkUnderline}>iniciar sesion</Text>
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
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 32,
    gap: 16,
  },
  backButton: {
    width: 56,
    height: 56,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  form: {
    gap: 20,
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
  emergencyContainer: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 2,
    gap: 16,
    marginTop: 8,
  },
  emergencyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 4,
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
  registerButton: {
    alignSelf: 'stretch',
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
  registerButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  loginLink: {
    alignItems: 'center',
    paddingVertical: 8,
    marginTop: 8,
  },
  loginLinkText: {
    fontSize: 16,
    fontWeight: '600',
  },
  loginLinkUnderline: {
    textDecorationLine: 'underline',
  },
});
