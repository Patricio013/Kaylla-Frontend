import Constants from 'expo-constants';
import { Platform } from 'react-native';

const getBackendUrl = () => {
  const hostUri = Constants.expoConfig?.hostUri || '';
  const host = hostUri.split(':')[0];
  
  const fallback = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.hostname : '10.0.2.2';
  return `http://${host || fallback}:8080/api`;
};

export const API_BASE_URL = getBackendUrl();

const serviceHost = new URL(API_BASE_URL).hostname;
export const SIGN_API_URL = (process.env.EXPO_PUBLIC_SIGN_API_URL || `http://${serviceHost}:5001`).replace(/\/$/, '');
export const AI_API_URL = (process.env.EXPO_PUBLIC_AI_API_URL || `http://${serviceHost}:5000`).replace(/\/$/, '');
