// Servicio de reconocimiento de señas
import { appendUploadFile } from '@/services/multipart';
import { AI_API_URL, SIGN_API_URL } from '@/constants/api';

export type SignResult = {
  status: 'recognized' | 'not_recognized';
  label: string | null;
  class_id: number | null;
  message: string;
  experimental: boolean;
};
export type VocabularySign = { class_id: number; label: string };

async function uploadFile(url: string, field: string, uri: string, name: string, type: string, signal: AbortSignal) {
  let stage = 'preparar archivo';
  let response: Response;
  try {
    const body = new FormData();
    await appendUploadFile(body, field, uri, name, type, signal);
    stage = 'enviar archivo';
    response = await fetch(url, { method: 'POST', body, signal });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    const error = new Error(`No se pudo ${stage}: ${detail}`);
    error.stack = `${error.message}\nDestino: ${url}\n${cause instanceof Error ? cause.stack || '' : ''}`;
    throw error;
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('El servicio no devolvió una respuesta válida. Intentá nuevamente.');
  }
  if (!response.ok) throw new Error(result.error || 'No se pudo procesar la grabación.');
  return result;
}

export async function recognizeSign(uri: string, name: string, signal: AbortSignal): Promise<SignResult> {
  const extension = name.split('.').pop()?.toLowerCase();
  const type = extension === 'mov' ? 'video/quicktime' : extension === 'webm' ? 'video/webm' : 'video/mp4';
  const result = await uploadFile(`${SIGN_API_URL}/recognize-sign`, 'video', uri, name, type, signal);
  if (!['recognized', 'not_recognized'].includes(result.status) || typeof result.message !== 'string'
      || (result.status === 'recognized' && typeof result.label !== 'string')) {
    throw new Error('El servicio devolvió un resultado de señas inválido.');
  }
  return result;
}

export async function transcribeVoice(uri: string, signal: AbortSignal): Promise<string> {
  const result = await uploadFile(`${AI_API_URL}/transcribe`, 'audio', uri, 'voice.m4a', 'audio/mp4', signal);
  if (typeof result.text !== 'string') throw new Error('No se recibió una transcripción válida.');
  return result.text;
}

export async function getSignVocabulary(signal: AbortSignal): Promise<VocabularySign[]> {
  const response = await fetch(`${SIGN_API_URL}/vocabulary`, { signal });
  if (!response.ok) throw new Error('No se pudo consultar el vocabulario.');
  const result = await response.json();
  if (!Array.isArray(result.signs)) throw new Error('Vocabulario inválido.');
  return result.signs;
}
