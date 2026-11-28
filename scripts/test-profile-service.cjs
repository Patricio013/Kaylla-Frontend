const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm'); const ts = require('typescript');
const profile = { idUsuario: 1, nombre: 'Persona real', email: 'owner@test.com', preferencias: { tipoDiscapacidad: 'VISUAL', distanciaAlertaMetros: 3, vibracionActivada: true, velocidadTts: 1.5 } };
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
function setup() {
  const values = new Map();
  const state = { user: { idUsuario: 1, nombre: 'Antes', email: 'owner@test.com', token: 'old-token', tipoDiscapacidad: 'VISUAL' }, fetch: async () => response(profile) };
  const source = fs.readFileSync(path.join(__dirname, '../src/services/profile.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: false, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, setTimeout, clearTimeout, AbortController, fetch: (...args) => state.fetch(...args),
    require(name) {
      if (name === '@react-native-async-storage/async-storage') return { default: { getItem: async key => values.get(key) || null, setItem: async (key, value) => values.set(key, value) } };
      if (name === '@/constants/api') return { API_BASE_URL: 'http://backend.test/api' };
      if (name === '@/services/auth') return { authService: { getSession: async () => state.user, saveSession: async user => { state.user = user; } } };
      throw Error(name);
    },
  });
  return { ...module.exports, state };
}

test('loads real account fields and applies cached preferences within the same user', async () => {
  const { profileService, readCachedPreferences, state } = setup();
  state.fetch = async (url, options) => { assert.equal(url, 'http://backend.test/api/profile'); assert.equal(options.headers.Authorization, 'Bearer old-token'); return response(profile); };
  assert.equal((await profileService.load()).profile.nombre, 'Persona real');
  assert.equal((await readCachedPreferences()).velocidadTts, 1.5);
  state.user = { ...state.user, idUsuario: 2 };
  assert.equal((await readCachedPreferences()).velocidadTts, 1);
});

test('offline profile cannot bypass expired authentication', async () => {
  const { profileService, state } = setup(); await profileService.load();
  state.fetch = async () => { throw Error('Network failed'); };
  assert.equal((await profileService.load()).offline, true);
  state.fetch = async () => response({}, 401);
  await assert.rejects(profileService.load(), /sesión/);
});

test('changing assistance updates persistent session and keeps all other preferences', async () => {
  const { profileService, state, readCachedPreferences } = setup();
  state.fetch = async (url, options) => {
    assert.equal(url, 'http://backend.test/api/profile/preferences');
    assert.equal(options.method, 'PATCH'); assert.deepEqual(JSON.parse(options.body), { tipoDiscapacidad: 'AUDITIVA' });
    return response({ ...profile, preferencias: { ...profile.preferencias, tipoDiscapacidad: 'AUDITIVA' } });
  };
  await profileService.preferences({ tipoDiscapacidad: 'AUDITIVA' });
  assert.equal(state.user.tipoDiscapacidad, 'AUDITIVA'); assert.equal((await readCachedPreferences()).velocidadTts, 1.5);
});

test('email update saves the replacement JWT used by subsequent contact requests', async () => {
  const { profileService, state } = setup();
  state.fetch = async () => response({ ...state.user, token: 'new-token', email: 'new@test.com' });
  await profileService.account({ nombre: 'Nombre', email: 'new@test.com', passwordActual: 'current-secret' });
  state.fetch = async (url, options) => { assert.equal(url, 'http://backend.test/api/profile/contacts'); assert.equal(options.headers.Authorization, 'Bearer new-token'); return response([]); };
  await profileService.contacts(); assert.equal(state.user.email, 'new@test.com');
});

test('failed writes leave preferences and session unchanged', async () => {
  const { profileService, readCachedPreferences, state } = setup(); await profileService.load();
  state.fetch = async () => response({ message: 'No se pudo guardar.' }, 400);
  await assert.rejects(profileService.preferences({ velocidadTts: 2 }), /guardar/);
  assert.equal((await readCachedPreferences()).velocidadTts, 1.5);
  assert.equal(state.user.tipoDiscapacidad, 'VISUAL');
});

test('late response from another account cannot replace the active session', async () => {
  const { profileService, state } = setup();
  state.fetch = async () => { state.user = { ...state.user, idUsuario: 2, token: 'other-token' }; return response(profile); };
  await assert.rejects(profileService.load(), /sesión cambió/);
  assert.equal(state.user.idUsuario, 2);
});

test('contacts use persisted IDs and authenticated mutations', async () => {
  const { profileService, state } = setup();
  const contact = { idContacto: 9, nombreContacto: 'Contacto', telefono: '1122334455', relacionParentesco: 'Amistad', esPrincipal: false };
  state.fetch = async (url, options) => { assert.equal(url, 'http://backend.test/api/profile/contacts/9'); assert.equal(options.method, 'PUT'); return response(contact); };
  assert.equal((await profileService.saveContact(contact, 9)).idContacto, 9);
  state.fetch = async (url, options) => { assert.equal(url, 'http://backend.test/api/profile/contacts/9/primary'); assert.equal(options.method, 'PATCH'); return response(null, 204); };
  await profileService.primary(9);
});

test('speech uses saved speed and cancels pending speech on stop', async () => {
  let resolvePreferences;
  const preferences = new Promise(resolve => { resolvePreferences = resolve; }); const calls = [];
  const source = fs.readFileSync(path.join(__dirname, '../src/services/speech.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: false, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, require(name) {
    if (name === 'expo-speech') return { speak: (text, options) => calls.push({ text, options }), stop: async () => {} };
    if (name === '@/services/profile') return { readCachedPreferences: () => preferences };
    throw Error(name);
  } });
  module.exports.speak('No reproducir'); await module.exports.stop(); resolvePreferences({ velocidadTts: 1.5 });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls.length, 0);
  module.exports.speak('Texto', { language: 'es-AR' }); await new Promise(resolve => setImmediate(resolve)); assert.equal(calls[0].options.rate, 1.5);
  module.exports.speak('Prueba', { rate: .8 }); await new Promise(resolve => setImmediate(resolve)); assert.equal(calls[1].options.rate, .8);
});
