// Servicio de voz
import * as NativeSpeech from 'expo-speech';
import { readCachedPreferences } from '@/services/profile';

let generation = 0;
export function stop() { generation++; return NativeSpeech.stop(); }
export function speak(text: string, options: NativeSpeech.SpeechOptions = {}) {
  const token = generation;
  void readCachedPreferences().then(p => {
    if (token === generation) NativeSpeech.speak(text, { ...options, rate: options.rate ?? p.velocidadTts });
  }).catch(() => { if (token === generation) NativeSpeech.speak(text, options); });
}
