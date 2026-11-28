const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const first = { idFrase: 8, textoEspanol: 'Quiero agua.', categoria: 'Cotidiano', favorita: false };
const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
function setup() {
  const values = new Map();
  const state = { user: { idUsuario: 1, token: 'token-owner' }, fetch: async () => ok([first]), failCache: false };
  const source = fs.readFileSync(path.join(__dirname, '../src/services/phrases.ts'), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: false, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { exports: module.exports, module, AbortController, setTimeout, clearTimeout,
    fetch: (...args) => state.fetch(...args),
    require(name) {
      if (name === '@react-native-async-storage/async-storage') return { default: {
        getItem: async key => values.get(key) || null,
        setItem: async (key, value) => { if (state.failCache) throw Error('Disk full'); values.set(key, value); },
      } };
      if (name === '@/constants/api') return { API_BASE_URL: 'http://backend.test/api' };
      if (name === '@/services/auth') return { authService: { getSession: async () => state.user } };
      throw Error(name);
    },
  });
  return { service: module.exports.phraseService, state, values };
}

test('loads phrases with bearer identity and validates the response', async () => {
  const { service, state } = setup();
  state.fetch = async (url, options) => {
    assert.equal(url, 'http://backend.test/api/phrases');
    assert.equal(options.headers.Authorization, 'Bearer token-owner');
    return ok([first]);
  };
  assert.equal((await service.list()).phrases[0].textoEspanol, first.textoEspanol);
  state.fetch = async () => ok([{ ...first, favorita: 'false' }]);
  await assert.rejects(service.list(), /inválidas/);
});

test('offline cache stays within the signed-in account', async () => {
  const { service, state } = setup();
  await service.list();
  state.fetch = async () => { throw Error('Offline'); };
  const saved = await service.list();
  assert.equal(saved.offline, true);
  assert.equal(saved.phrases[0].idFrase, 8);
  state.user = { idUsuario: 2, token: 'other-token' };
  await assert.rejects(service.list(), /conectar/);
});

test('expired authentication does not get hidden by offline fallback', async () => {
  const { service, state } = setup();
  await service.list();
  state.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(service.list(), /sesión nuevamente/);
});

test('favorite and deletion update the offline cache only after confirmation', async () => {
  const { service, state } = setup();
  await service.list();
  state.fetch = async (url, options) => {
    assert.equal(options.method, 'PATCH');
    assert.equal(url, 'http://backend.test/api/phrases/8/favorite');
    assert.equal(JSON.parse(options.body).favorita, true);
    return ok({ ...first, favorita: true });
  };
  await service.favorite(8, true);
  state.fetch = async () => { throw Error('Offline'); };
  assert.equal((await service.list()).phrases[0].favorita, true);
  state.fetch = async () => ok(null, 204);
  await service.remove(8);
  state.fetch = async () => { throw Error('Offline'); };
  assert.equal((await service.list()).phrases.length, 0);
});

test('cache failure cannot turn a confirmed creation into a failed creation', async () => {
  const { service, state } = setup();
  await service.list();
  state.failCache = true;
  state.fetch = async () => ok({ ...first, idFrase: 9 }, 201);
  assert.equal((await service.create({ textoEspanol: first.textoEspanol, categoria: first.categoria })).idFrase, 9);
});

test('missing session prevents requests and canceled loads do not use cache', async () => {
  const { service, state } = setup();
  await service.list();
  const controller = new AbortController();
  controller.abort();
  state.fetch = async (_url, options) => { if (options.signal.aborted) throw Error('Aborted'); return ok([]); };
  await assert.rejects(service.list(controller.signal));
  state.user = null;
  state.fetch = async () => { assert.fail('Must not send unauthenticated requests'); };
  await assert.rejects(service.list(), /sesión/);
});

test('catalog is fetched from the server and its cache cannot collide with personal IDs', async () => {
  const { service, state } = setup();
  const predefined = { idFrase: 8, textoEspanol: 'Texto del catálogo', categoria: 'General', frecuenciaUso: 0 };
  state.fetch = async url => ok(url.endsWith('/catalog') ? [predefined] : [first]);
  await service.list();
  const result = await service.catalog();
  assert.equal(result.phrases[0].textoEspanol, 'Texto del catálogo');
  state.fetch = async () => ok(null, 204);
  await service.remove(8);
  state.fetch = async () => { throw Error('Offline'); };
  assert.equal((await service.list()).phrases.length, 0);
  const savedCatalog = await service.catalog();
  assert.equal(savedCatalog.offline, true);
  assert.equal(savedCatalog.phrases[0].idFrase, 8);
  state.user = { idUsuario: 2, token: 'other-token' };
  await assert.rejects(service.catalog(), /conectar/);
});

test('catalog rejects authentication errors and malformed server entries', async () => {
  const { service, state } = setup();
  state.fetch = async () => ok([{ idFrase: 1, textoEspanol: 'Hola', categoria: 'General', frecuenciaUso: 0 }]);
  await service.catalog();
  state.fetch = async () => ({ ok: false, status: 403, json: async () => ({}) });
  await assert.rejects(service.catalog(), /sesión nuevamente/);
  state.fetch = async () => ok([{ idFrase: 1, textoEspanol: 'Hola', categoria: 'General' }]);
  await assert.rejects(service.catalog(), /inválido/);
});
