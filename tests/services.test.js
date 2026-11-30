/* Run: node --test tests/services.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/services.js');
const { SaveStore, AudioEngine, MonetizationAdapter } = globalThis.GRIDLOCK;

function memoryStorage() {
  const data = new Map();
  return { data, getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}
const level = () => ({ id: 1, seed: 47, name: { en: 'Test', th: 'ทดสอบ' }, nodes: [{ id: 0, x: -50, z: 0, source: true }, { id: 1, x: 50, z: 0, sink: true }], roads: [{ id: 0, a: 0, b: 1, lanes: 1, speed: 14 }], demand: [{ from: 0, to: 1, rate: 12 }] });

test('save and restore settings, construction, snapshot and best campaign rating', () => {
  const storage = memoryStorage(), s = new SaveStore(storage);
  assert.equal(s.load().version, 2);
  assert.equal(s.updateSettings({ language: 'th', backend: 'webgl2', volumes: { traffic: 0.2 } }), true);
  assert.equal(s.setLayout(1, level(), 900), true);
  assert.equal(s.setSnapshot(1, { time: 42, pending: 8, positions: new Float32Array([2, 3, 4]) }), true);
  assert.equal(s.recordResult(1, 3, { unlockedTools: ['signal'], metrics: { completed: 70 } }), true);
  s.recordResult(1, 1);
  const fresh = new SaveStore(storage), data = fresh.load();
  assert.equal(data.settings.language, 'th');
  assert.equal(data.settings.backend, 'webgl2');
  assert.equal(data.settings.volumes.traffic, 0.2);
  assert.equal(data.settings.volumes.effects, 0.5);
  assert.equal(data.progression.ratings[1], 3);
  assert.deepEqual(data.progression.unlockedTools, ['signal']);
  assert.equal(fresh.getLayout(1).budget, 900);
  assert.deepEqual(fresh.getSnapshot(1).positions, [2, 3, 4]);
});

test('assisted ratings remain separate and never overwrite unassisted ratings', () => {
  const s = new SaveStore(memoryStorage());
  s.recordResult(1, 1);
  s.recordResult(1, 3, { assisted: true, metrics: { completed: 100 } });
  const p = s.load().progression;
  assert.equal(p.ratings[1], 1);
  assert.equal(p.assistedRatings[1], 3);
  assert.equal(p.assistedResults[1].metrics.completed, 100);
  assert.equal(p.results[1], undefined);
});

test('corrupted and future saves recover safely without erasing original bytes on read', () => {
  for (const raw of ['{broken', JSON.stringify({ version: 999 }), JSON.stringify({ version: 2, settings: { '__proto__': null }, layouts: [] })]) {
    const storage = memoryStorage(); storage.setItem('test', raw);
    const s = new SaveStore(storage, 'test');
    assert.equal(s.load().version, 2);
    assert.equal(storage.getItem('test'), raw);
  }
});

test('version 1 save migrates settings and campaign ratings', () => {
  const storage = memoryStorage(); storage.setItem('old', JSON.stringify({ version: 1, settings: { language: 'th' }, progression: { ratings: { 1: 2 } } }));
  const s = new SaveStore(storage, 'old');
  assert.equal(s.load().version, 2); assert.equal(s.load().progression.ratings[1], 2);
  assert.match(s.status.message, /upgraded/);
});

test('quota failure preserves prior persisted data and session changes', () => {
  const storage = memoryStorage(), s = new SaveStore(storage);
  s.updateSettings({ language: 'en' });
  const original = storage.getItem(s.key);
  storage.setItem = () => { throw new Error('quota'); };
  assert.equal(s.updateSettings({ language: 'th' }), false);
  assert.equal(s.load().settings.language, 'th');
  assert.equal(storage.getItem(s.key), original);
  assert.equal(s.status.persistent, false);
});

test('missing storage retains full session functionality', () => {
  const s = new SaveStore(null);
  assert.equal(s.setLayout(1, level(), 100), false);
  assert.equal(s.getLayout(1).budget, 100);
  assert.equal(s.status.persistent, false);
});

test('compact layout round trip preserves Thai text and network geometry', () => {
  const s = new SaveStore(memoryStorage()), target = new SaveStore(memoryStorage());
  const l = level(); l.roads[0].control = [0, 20]; l.roads[0].elevation = 4;
  s.setLayout(1, l, 4200);
  const text = s.exportLayout(1), r = target.importLayout(text);
  assert.equal(r.ok, true); assert.equal(r.levelId, 1);
  assert.equal(r.layout.level.name.th, 'ทดสอบ');
  assert.deepEqual(r.layout.level.roads[0].control, [0, 20]);
  assert.equal(target.getLayout(1).budget, 4200);
  assert.equal(target.importLayout(text, { levelId: 2 }).ok, false);
});

test('invalid imported topology, dimensions, costs, version and prototype pollution are rejected atomically', () => {
  const s = new SaveStore(memoryStorage()); s.setLayout(1, level(), 500);
  const original = s.exportLayout(1);
  const cases = [];
  let p = JSON.parse(original); p.layout.level.roads[0].b = 99; cases.push(JSON.stringify(p));
  p = JSON.parse(original); p.layout.level.nodes[1].id = 0; cases.push(JSON.stringify(p));
  p = JSON.parse(original); p.layout.level.nodes[0].x = 1e10; cases.push(JSON.stringify(p));
  p = JSON.parse(original); p.layout.level.roads[0].lanes = 0; cases.push(JSON.stringify(p));
  p = JSON.parse(original); p.layout.budget = -10; cases.push(JSON.stringify(p));
  p = JSON.parse(original); p.version = 9; cases.push(JSON.stringify(p));
  cases.push('{"kind":"gridlock-layout","version":1,"__proto__":{"polluted":true}}');
  cases.push('{"kind":"gridlock-layout","version":1,"constructor":{"prototype":{"polluted":true}}}');
  for (const raw of cases) assert.equal(s.importLayout(raw).ok, false);
  assert.equal({}.polluted, undefined);
  assert.equal(s.exportLayout(1), original);
});

test('settings values are normalized without mutating caller data', () => {
  const s = new SaveStore(memoryStorage());
  const patch = { language: 'invalid', backend: 'fake', resolutionScale: 999, volumes: { effects: -10 } };
  s.updateSettings(patch);
  const data = s.load();
  assert.equal(data.settings.backend, 'auto'); assert.equal(data.settings.resolutionScale, 2);
  assert.equal(data.settings.volumes.effects, 0); assert.equal(patch.volumes.effects, -10);
});

test('imports reject invalid vehicle types, signal timing and direction data before simulation', () => {
  const s = new SaveStore(memoryStorage()); s.setLayout(1, level(), 500);
  const original = s.exportLayout(1);
  const modify = fn => { const p = JSON.parse(original); fn(p.layout.level); return s.importLayout(JSON.stringify(p)); };
  for (const value of [999, -1, 1.5, 'unknown-car', {}, null]) assert.equal(modify(l => l.demand[0].type = value).ok, false);
  for (const value of [0, 35, 'taxi', 'tuktuk']) assert.equal(modify(l => l.demand[0].type = value).ok, true);
  for (const signal of [{ cycle: 'bad', green: 0.5 }, { cycle: 0 }, { cycle: 40, green: -2 }, { cycle: 40, green: 'half' }, { cycle: 40, offset: 'NaN' }]) assert.equal(modify(l => l.nodes[0].signal = signal).ok, false);
  assert.equal(modify(l => l.nodes[0].signal = { cycle: 40, green: 0.6, offset: 5 }).ok, true);
  assert.equal(modify(l => l.nodes[0].signal = { cycle: 40, green: 20, offset: 5 }).ok, true);
  for (const value of ['reverse', 4, {}]) assert.equal(modify(l => l.roads[0].oneWay = value).ok, false);
  for (const value of [true, false, -1, 1]) assert.equal(modify(l => l.roads[0].oneWay = value).ok, true);
  assert.equal(modify(l => l.roads[0].laneDirections = 'through').ok, false);
  assert.equal(modify(l => l.roads[0].timedRestriction = { start: -1, end: 'nine' }).ok, false);
});

test('reset removes persisted progression and construction; clone getters prevent accidental mutation', () => {
  const storage = memoryStorage(), s = new SaveStore(storage);
  s.setLayout(1, level(), 300);
  s.getLayout(1).level.roads[0].lanes = 7;
  assert.equal(s.getLayout(1).level.roads[0].lanes, 1);
  assert.equal(s.reset(), true); assert.equal(s.getLayout(1), null);
  assert.equal(storage.getItem(s.key), null);
});

test('monetization mock handles completion, failure and cancellation without simulated waiting or charges', async () => {
  const a = new MonetizationAdapter(), events = [];
  a.onEvent(e => events.push(e));
  assert.equal(a.isRewardedAvailable(), true);
  assert.equal((await a.rewarded('budget', { outcome: 'failed' })).reward, null);
  assert.equal(a.assisted, false);
  assert.equal((await a.rewarded('hint', { outcome: 'cancelled' })).status, 'cancelled');
  assert.equal(a.assisted, false);
  assert.equal((await a.rewarded('budget')).status, 'completed');
  assert.equal(a.assisted, true);
  a.resetSession();
  await a.rewarded('cosmetic'); assert.equal(a.assisted, false);
  assert.equal((await a.removeAds()).charged, false);
  assert.equal(a.isInterstitialAvailable(), false);
  assert.equal(events.length, 5);
});

test('interstitial cannot be requested during active traffic or construction', async () => {
  const a = new MonetizationAdapter();
  assert.equal((await a.interstitial('construction')).reason, 'active-play-protected');
  assert.equal((await a.interstitial('observation')).status, 'cancelled');
  assert.equal((await a.interstitial('level-complete')).status, 'completed');
  assert.equal((await a.interstitial('between-sessions', { outcome: 'failed' })).status, 'failed');
});

test('audio is lazy, independent of simulation and safe when Web Audio is unavailable', async () => {
  const a = new AudioEngine();
  assert.equal(a.context, null); assert.equal(a.ready, false);
  a.setVolumes({ master: 0.7, traffic: 0.3 }); a.mute(true);
  let calls = 0; const sim = { getRenderVehicles: () => { calls++; return []; } };
  a.update(sim, [0, 0, 0]); assert.equal(calls, 0);
  assert.equal(await a.init(), false); assert.equal(a.event('build'), false);
  assert.equal(a.volumes.master, 0.7); assert.equal(a.volumes.traffic, 0.3);
});
