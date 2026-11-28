// Servicio de autenticación
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface UserSession {
  token: string;
  idUsuario: number;
  nombre: string;
  email: string;
  tipoDiscapacidad: string;
}

const SESSION_KEY = '@kaylla_user_session';

export const authService = {
  async saveSession(session: UserSession): Promise<void> {
    try {
      await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (e) {
      console.error('Error saving session', e);
      throw e;
    }
  },

  async getSession(): Promise<UserSession | null> {
    try {
      const sessionStr = await AsyncStorage.getItem(SESSION_KEY);
      return sessionStr ? JSON.parse(sessionStr) : null;
    } catch (e) {
      console.error('Error retrieving session', e);
      return null;
    }
  },

  async clearSession(): Promise<void> {
    try {
      await AsyncStorage.removeItem(SESSION_KEY);
    } catch (e) {
      console.error('Error clearing session', e);
      throw e;
    }
  }
};
