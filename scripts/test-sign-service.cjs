const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

class NativeFormData {
  constructor() { this.parts = new Map(); }
  append(name, value) { this.parts.set(name, value); }
  get(name) { return this.parts.get(name); }
  entries() { return this.parts.entries(); }
}

async function encodeNativeMultipart(body) {
  const source = fs.readFileSync(path.join(__dirname, '../node_modules/expo/src/winter/fetch/convertFormData.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, {
    module, exports: module.exports, Blob, Uint8Array, TextEncoder,
    require: () => ({ blobToArrayBufferAsync: blob => blob.arrayBuffer() }),
  });
  return module.exports.convertFormDataAsync(body);
}

function loadService(fetchImpl, platform = 'web', FileImpl, legacyRead) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services/sign-recognition.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: false, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  const context = {
    exports: module.exports, module, fetch: fetchImpl, FormData: platform === 'web' ? FormData : NativeFormData, Blob,
    require(name) {
      if (name === '@/services/multipart') {
        const multipartSource = fs.readFileSync(path.join(__dirname, '../src/services/multipart.ts'), 'utf8');
        const multipartJs = ts.transpileModule(multipartSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
        const multipartModule = { exports: {} };
        vm.runInNewContext(multipartJs, {
          exports: multipartModule.exports, module: multipartModule, fetch: fetchImpl,
          Blob: class { constructor() { throw new Error('Native Blob cannot accept ArrayBuffer'); } }, Error, atob,
          require(id) {
            if (id === 'react-native') return { Platform: { OS: platform } };
            if (id === 'expo-file-system') return { File: FileImpl };
            if (id === 'expo-file-system/legacy') return { EncodingType: { Base64: 'base64' }, readAsStringAsync: legacyRead };
            throw new Error(`Unexpected module: ${id}`);
          },
        });
        return multipartModule.exports;
      }
      if (name === '@/constants/api') return { SIGN_API_URL: 'http://sign.test', AI_API_URL: 'http://voice.test' };
      throw new Error(`Unexpected module: ${name}`);
    },
  };
  vm.runInNewContext(js, context);
  return module.exports;
}

test('uploads actual video with browser-generated multipart boundary', async () => {
  const requests = [];
  const service = loadService(async (url, options) => {
    requests.push({ url, options });
    if (url === 'blob:clip') return { blob: async () => new Blob(['video'], { type: 'video/mp4' }) };
    assert.equal(options.body.get('video').name, 'clip.mp4');
    assert.equal(options.headers, undefined);
    return { ok: true, json: async () => ({ status: 'recognized', label: 'Rojo', class_id: 2, message: 'Sugerencia' }) };
  });
  const controller = new AbortController();
  assert.equal((await service.recognizeSign('blob:clip', 'clip.mp4', controller.signal)).label, 'Rojo');
  assert.equal(requests[1].options.signal, controller.signal);
});

test('native audio and video uploads contain binary files instead of URI objects', async () => {
  const uris = [];
  class LocalFile {
    constructor(uri) { uris.push(uri); }
    async arrayBuffer() { return new TextEncoder().encode('recorded media').buffer; }
  }
  const service = loadService(async (url, options) => {
    const video = url.includes('recognize-sign');
    const file = options.body.get(video ? 'video' : 'audio');
    assert.equal(new TextDecoder().decode(await file.bytes()), 'recorded media');
    assert.equal(file.name, video ? 'clip.mp4' : 'voice.m4a');
    assert.equal(file.type, video ? 'video/mp4' : 'audio/mp4');
    assert.equal(options.headers, undefined);
    const encoded = await encodeNativeMultipart(options.body);
    assert.match(new TextDecoder().decode(encoded.body), /recorded media/);
    assert.ok(encoded.boundary);
    return { ok: true, json: async () => video
      ? { status: 'recognized', label: 'Rojo', message: 'Sugerencia' }
      : { text: 'Hola' } };
  }, 'android', LocalFile);
  const signal = { aborted: false };
  await service.recognizeSign('file:///clip.mp4', 'clip.mp4', signal);
  assert.equal(await service.transcribeVoice('file:///voice.m4a', signal), 'Hola');
  assert.deepEqual([...new Set(uris)], ['file:///clip.mp4', 'file:///voice.m4a']);
});

test('reads scoped picker files through legacy API when File rejects READ permission', async () => {
  const bytes = Buffer.from([0, 128, 255, 10]);
  class ScopedFile {
    async arrayBuffer() { throw new Error("Missing 'READ' permission for accessing the file."); }
  }
  const service = loadService(async (url, options) => {
    const file = options.body.get('video');
    assert.deepEqual(Buffer.from(await file.bytes()), bytes);
    const encoded = await encodeNativeMultipart(options.body);
    assert.ok(Buffer.from(encoded.body).includes(bytes));
    assert.equal(file.type, 'video/mp4');
    assert.equal(file.name, 'clip.mp4');
    return { ok: true, json: async () => ({ status: 'not_recognized', message: 'Sin resultado' }) };
  }, 'android', ScopedFile, async (uri, options) => {
    assert.equal(uri, 'file:///picker/clip.mp4');
    assert.equal(options.encoding, 'base64');
    return bytes.toString('base64');
  });
  await service.recognizeSign('file:///picker/clip.mp4', 'clip.mp4', new AbortController().signal);
});

test('preserves not-recognized responses without inventing a label', async () => {
  const service = loadService(async url => url === 'blob:clip'
    ? { blob: async () => new Blob(['video']) }
    : { ok: true, json: async () => ({ status: 'not_recognized', label: null, class_id: null, message: 'No reconocida' }) });
  const response = await service.recognizeSign('blob:clip', 'clip.mp4', new AbortController().signal);
  assert.equal(response.label, null);
});

test('surfaces server rejection and malformed successful responses', async () => {
  const service = loadService(async url => url === 'blob:clip' ? { blob: async () => new Blob(['video']) }
    : { ok: false, json: async () => ({ error: 'Video demasiado largo.' }) });
  await assert.rejects(service.recognizeSign('blob:clip', 'clip.mp4', new AbortController().signal), /demasiado largo/);
  const broken = loadService(async url => url === 'blob:clip' ? { blob: async () => new Blob(['video']) }
    : { ok: true, json: async () => ({ status: 'recognized', label: null, message: 'invalid' }) });
  await assert.rejects(broken.recognizeSign('blob:clip', 'clip.mp4', new AbortController().signal), /inválido/);
});
