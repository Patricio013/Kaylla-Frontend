import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { EncodingType, readAsStringAsync } from 'expo-file-system/legacy';

function checkAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    const error = new Error('La solicitud fue cancelada.');
    error.name = 'AbortError';
    throw error;
  }
}

async function readLocalFile(uri: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await new File(uri).arrayBuffer());
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("Missing 'READ' permission")) throw error;
    const encoded = await readAsStringAsync(uri, { encoding: EncodingType.Base64 });
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
}

export async function appendUploadFile(
  body: FormData, field: string, uri: string, name: string, type: string, signal?: AbortSignal,
) {
  checkAborted(signal);
  if (Platform.OS !== 'web') {
    body.append(field, {
      name,
      type,
      bytes: async () => {
        checkAborted(signal);
        const bytes = await readLocalFile(uri);
        checkAborted(signal);
        return bytes;
      },
    } as unknown as Blob);
    return;
  }
  const blob = await (await fetch(uri, { signal })).blob();
  checkAborted(signal);
  body.append(field, blob, name);
}
