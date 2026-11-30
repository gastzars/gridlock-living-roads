const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/core.js');
require('../src/levels.js');
require('../src/engineering.js');
const G = globalThis.GRIDLOCK, E = G.Engineering;
const copy = x => JSON.parse(JSON.stringify(x));
function empty() {
  return { id: 101, nodes: [{ id: 0, x: -50, z: 0 }, { id: 1, x: 50, z: 0 }, { id: 2, x: 0, z: -50 }, { id: 3, x: 0, z: 50 }], roads: [], demand: [], constraints: { maxLanes: 3, maxSpeed: 60, maxGradient: 0.3, maxBridgeHeight: 8, maxFootprint: 2000 }, environment: { width: 128, depth: 128 } };
}
const road = (extra = {}) => ({ id: 10, a: 0, b: 1, speed: 40, lanes: 1, ...extra });
test('a clear valid road passes without mutating level or candidate', () => {
  const level = empty(), r = road({ control: [0, 8] }), before = JSON.stringify([level, r]);
  const result = E.validateBuild(level, r, 1000, 320);
  assert.equal(result.ok, true); assert.ok(result.details.length > 100); assert.ok(result.details.footprint > 700);
  assert.equal(JSON.stringify([level, r]), before);
});
test('budget, lane, speed, height, slope, radius and footprint limits are enforced', () => {
  const cases = [
    [empty(), road(), 100, 320, 'budget'],
    [empty(), road({ lanes: 4 }), 1000, 320, 'lane-limit'],
    [empty(), road({ speed: 90 }), 1000, 320, 'speed-limit'],
    [empty(), road({ elevation: 9 }), 1000, 320, 'height-limit'],
    [{ ...empty(), constraints: { ...empty().constraints, maxGradient: 0.05 } }, road({ elevation: 4 }), 1000, 320, 'gradient'],
    [{ ...empty(), nodes: [{ id: 0, x: -10, z: 0 }, { id: 1, x: 10, z: 0 }], constraints: { maxGradient: 0.3, minTurnRadius: 10 } }, road({ control: [0, 50] }), 1000, 320, 'turn-radius'],
    [{ ...empty(), constraints: { ...empty().constraints, maxFootprint: 100 } }, road(), 1000, 320, 'footprint']
  ];
  for (const [level, r, budget, cost, code] of cases) assert.equal(E.validateBuild(level, r, budget, cost).code, code);
});
test('protected footprint and procedural building collisions include carriageway width', () => {
  const level = empty(); level.constraints.protectedAreas = [{ x: 0, z: 6, width: 10, depth: 6 }];
  assert.equal(E.validateBuild(level, road(), 1000, 320).code, 'protected-area');
  level.constraints.protectedAreas = [];
  assert.equal(E.validateBuild(level, road(), 1000, 320, { buildings: [{ x: 0, z: 3, width: 12, depth: 6, height: 8 }] }).code, 'building-collision');
});
test('water needs a structure and sufficient deck clearance', () => {
  const level = empty(); level.environment.water = { axis: 'z', position: 0, width: 15 };
  assert.equal(E.validateBuild(level, road(), 2000, 1000).code, 'water-crossing');
  assert.equal(E.validateBuild(level, road({ type: 'bridge', elevation: 0.5 }), 2000, 1000).code, 'water-clearance');
  assert.equal(E.validateBuild(level, road({ type: 'bridge', elevation: 3 }), 2000, 1000).ok, true);
});
test('metadata terrain height blocks roads through hills and permits elevated clearance', () => {
  const level = empty(); level.environment.terrain = { heightAt: (x, z) => Math.abs(x) < 10 ? 3 : 0 };
  assert.equal(E.validateBuild(level, road(), 2000, 320).code, 'terrain-collision');
  assert.equal(E.validateBuild(level, road({ type: 'bridge', elevation: 5 }), 2000, 1000).ok, true);
});
test('same-grade crossings need a junction while grade-separated crossings are valid', () => {
  const level = empty(); level.roads = [{ id: 0, a: 2, b: 3, speed: 40, lanes: 1 }];
  assert.equal(E.validateBuild(level, road(), 2000, 320).code, 'road-crossing');
  assert.equal(E.validateBuild(level, road({ elevation: 6, type: 'overpass' }), 2000, 1400).ok, true);
});
test('duplicate collinear links are rejected but a separated curved alternative is accepted', () => {
  const level = empty(); level.roads = [road({ id: 0 })];
  assert.equal(E.validateBuild(level, road(), 2000, 320).code, 'duplicate-road');
  assert.equal(E.validateBuild(level, road({ control: [0, 30] }), 2000, 320).ok, true);
});
test('level-specific unlock exceptions work and locked tools cannot be applied', () => {
  const level = copy(G.LEVELS[0]);
  assert.equal(E.prepareTool(level, 'yield', { roadId: 1 }, { budget: 850 }).ok, true);
  assert.equal(E.prepareTool(level, 'bridge', 1, { budget: 2000 }).code, 'locked-tool');
  assert.equal(E.prepareTool(level, 'bridge', 1, { budget: 2000, mode: 'sandbox' }).ok, true);
});
test('increment tool respects per-level lane limits', () => {
  const level = copy(G.LEVELS[0]); level.roads[1].lanes = 3;
  assert.equal(E.prepareTool(level, 'widen', 1, { budget: 850 }).code, 'lane-limit');
  assert.equal(E.prepareTool(level, 'narrow', 1, { budget: 850 }).changes.lanes, 2);
});
test('protected roads may be improved but cannot be closed', () => {
  const level = copy(G.LEVELS[7]);
  assert.equal(E.prepareTool(level, 'remove', 1, { budget: 2350 }).code, 'protected-road');
  assert.equal(E.prepareTool(level, 'speed', 1, { budget: 2350, changes: { speed: 35 } }).ok, true);
});
test('closing the only active route is rejected with a useful explanation', () => {
  const level = empty(); level.roads = [road({ id: 0 })]; level.demand = [{ from: 0, to: 1, rate: 10 }];
  assert.equal(E.prepareTool(level, 'remove', 0, { mode: 'sandbox', budget: 1000 }).code, 'destination-access');
});
test('reverse operation uses simulation-native signed one-way values', () => {
  const level = copy(G.LEVELS[5]); level.roads[1].oneWay = true;
  const first = E.prepareTool(level, 'reverse', 1, { budget: 1000 });
  assert.equal(first.changes.oneWay, -1);
  Object.assign(level.roads[1], first.changes);
  assert.equal(E.prepareTool(level, 'reverse', 1, { budget: 1000 }).changes.oneWay, 1);
});
test('signal green duration normalizes to usable-cycle ratio and offset wraps', () => {
  const s = E.normalizeSignal({ cycle: 40, green: 20, offset: 45 }, { crossing: true, pedestrianPhase: 8 });
  assert.equal(s.green, 20 / 32); assert.equal(s.offset, 5);
  const level = copy(G.LEVELS[1]);
  const edit = E.prepareTool(level, 'signalTiming', { roadId: 0 }, { budget: 1000, changes: { signal: { cycle: 40, green: 20, offset: 5 } } });
  assert.equal(edit.id, 1); assert.equal(edit.changes.signal.green, 20 / 30);
});
test('green-wave tool creates multiple actual node edits with travel-time offsets', () => {
  const level = copy(G.LEVELS[8]);
  const before = JSON.stringify(level), result = E.prepareTool(level, 'greenWave', { nodeId: 1 }, { budget: 1000 });
  assert.equal(result.ok, true); assert.equal(result.kind, 'nodes'); assert.equal(result.edits.length, 2);
  const downstream = result.edits.find(e => e.id === 2).changes.signal;
  assert.ok(Math.abs(downstream.offset - (46 - 48 / (35 / 3.6))) < 0.05);
  assert.equal(JSON.stringify(level), before);
});
