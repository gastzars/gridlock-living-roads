const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/core.js');
require('../src/levels.js');
require('../src/engineering.js');
require('../src/simulation.js');
const G = globalThis.GRIDLOCK, E = G.Engineering;
function network() {
  return {
    id: 101, seed: 1254, incidentRisk: 0, startHour: 8,
    units: { speed: 'km/h', demand: 'vehicles/minute' },
    nodes: [{ id: 0, x: -90, z: 0, source: true }, { id: 1, x: 0, z: 0 }, { id: 2, x: 90, z: 0, sink: true }, { id: 3, x: 0, z: 60 }],
    roads: [{ id: 0, a: 0, b: 1, speed: 40, lanes: 1 }, { id: 1, a: 1, b: 2, speed: 40, lanes: 1 }, { id: 2, a: 0, b: 3, speed: 30, lanes: 1 }, { id: 3, a: 3, b: 2, speed: 30, lanes: 1 }],
    demand: [{ from: 0, to: 2, rate: 14, type: 'sedan' }],
    constraints: { maxLanes: 3 }, environment: { width: 200, depth: 150 }
  };
}
const prepare = (level, tool, changes) => E.prepareTool(level, tool, 0, { budget: 2000, mode: 'sandbox', changes });

test('demolition is separate from reversible closure and preserves alternate access', () => {
  const level = network(), original = JSON.stringify(level);
  const closed = prepare(level, 'remove'), demolished = prepare(level, 'demolish');
  assert.equal(closed.kind, 'road'); assert.equal(closed.changes.closed, true);
  assert.equal(demolished.ok, true); assert.equal(demolished.kind, 'remove');
  assert.deepEqual(demolished.edits, [{ kind: 'remove', id: 0, changes: { remove: true } }]);
  assert.equal(JSON.stringify(level), original, 'A construction preview must not mutate the network.');
  level.constraints.protectedRoads = [0];
  assert.equal(prepare(level, 'demolish').code, 'protected-road');
  level.constraints.protectedRoads = [];
  level.roads[2].oneWay = -1;
  assert.equal(prepare(level, 'demolish').code, 'destination-access', 'An alternate road facing the wrong way cannot preserve demand access.');
  level.roads[2].oneWay = false; level.roads[3].closed = true;
  assert.equal(prepare(level, 'demolish').code, 'destination-access');
});

test('approved demolition drains occupied pavement, removes geometry, and serves the alternate route', () => {
  const level = network(), sim = new G.Simulation(level, { maxVehicles: 100 });
  sim.step(12);
  const before = sim.getRenderVehicles().map(v => ({ id: v.id, x: v.x, z: v.z }));
  assert.ok(before.length > 0);
  const prepared = prepare(level, 'demolish'); assert.equal(prepared.ok, true);
  const applied = sim.removeRoad(prepared.id); assert.equal(applied.pending, true);
  const immediatelyAfter = new Map(sim.getRenderVehicles().map(v => [v.id, v]));
  for (const vehicle of before) {
    assert.ok(immediatelyAfter.has(vehicle.id));
    assert.equal(immediatelyAfter.get(vehicle.id).x, vehicle.x);
    assert.equal(immediatelyAfter.get(vehicle.id).z, vehicle.z);
  }
  sim.step(150);
  assert.ok(!sim.level.roads.some(r => r.id === 0));
  assert.ok(sim.metrics().completed > 0);
  assert.equal(sim.metrics().unserved, 0);
  assert.equal(sim.metrics().conserved, true);
});

test('ramp configuration rejects invalid intervals and accepts an explicit off state', () => {
  for (const value of [-1, 0.5, 31, Infinity, NaN, '3']) assert.equal(prepare(network(), 'rampMeter', { rampMeter: value }).code, 'ramp-interval');
  for (const value of [0, 1, 2.5, 30]) assert.equal(prepare(network(), 'rampMeter', { rampMeter: value }).changes.rampMeter, value);
});

test('scheduled access accepts overnight windows and rejects ambiguous or unsupported vehicle classes', () => {
  const level = network();
  assert.deepEqual(prepare(level, 'timedRestriction', { timedRestriction: { start: 22, end: 6, heavy: true } }).changes.timedRestriction, { start: 22, end: 6, heavy: true, all: false });
  assert.equal(prepare(level, 'timedRestriction', { timedRestriction: null }).changes.timedRestriction, null);
  for (const restriction of [false, [], { start: 7, end: 7, heavy: true }, { start: -1, end: 9, all: true }, { start: 7, end: 25, all: true }, { start: 7, end: 9, bus: true }, { start: 7, end: 9, heavy: true, all: true }, { start: 7, end: 9, all: 'yes' }]) assert.equal(prepare(level, 'timedRestriction', { timedRestriction: restriction }).code, 'access-schedule');
});

test('validated schedules produce the intended real heavy and all-vehicle route restrictions', () => {
  const level = network();
  Object.assign(level.roads[0], prepare(level, 'timedRestriction', { timedRestriction: { start: 22, end: 6, heavy: true } }).changes);
  const sim = new G.Simulation(level);
  sim.hour = 23; assert.equal(sim._allowed(level.roads[0], 16, 0), false); assert.equal(sim._allowed(level.roads[0], 1, 0), true);
  sim.hour = 5; assert.equal(sim._allowed(level.roads[0], 16, 0), false);
  sim.hour = 12; assert.equal(sim._allowed(level.roads[0], 16, 0), true);
  Object.assign(level.roads[0], prepare(level, 'timedRestriction', { timedRestriction: { start: 7, end: 9, all: true } }).changes);
  sim.hour = 8; assert.equal(sim._allowed(level.roads[0], 1, 0), false);
});

test('turn controls accept only movements recognized by routing and can remove restrictions', () => {
  for (const directions of [['uturn'], ['right', 'right'], ['all', 'left'], 'left']) assert.equal(prepare(network(), 'turnRestriction', { turnRestrictions: directions }).code, 'turn-restriction');
  for (const directions of [[], ['left'], ['through', 'right'], ['all']]) assert.deepEqual(prepare(network(), 'turnRestriction', { turnRestrictions: directions }).changes.turnRestrictions, directions);
  const level = network(); Object.assign(level.roads[0], prepare(level, 'turnRestriction', { turnRestrictions: ['through'] }).changes);
  const sim = new G.Simulation(level);
  assert.equal(sim._allowed(level.roads[1], 1, 1, 0), false);
  Object.assign(level.roads[0], prepare(level, 'turnRestriction', { turnRestrictions: [] }).changes);
  assert.equal(sim._allowed(level.roads[1], 1, 1, 0), true);
});

test('lane arrows match the actual lane count and accepted combined movements affect routing', () => {
  const level = network();
  assert.deepEqual(prepare(level, 'laneArrows').changes.laneDirections, ['all']);
  level.roads[0].lanes = 2;
  assert.deepEqual(prepare(level, 'laneArrows').changes.laneDirections, ['through', 'left']);
  for (const directions of [['left'], ['left', 'through', 'right'], ['left', 'backward'], ['left+all', 'through'], ['left+left', 'right']]) assert.equal(prepare(level, 'laneArrows', { laneDirections: directions }).code, 'lane-directions');
  Object.assign(level.roads[0], prepare(level, 'laneArrows', { laneDirections: ['through+left', 'right'] }).changes);
  const sim = new G.Simulation(level);
  assert.equal(sim._allowed(level.roads[1], 1, 1, 0), true);
  Object.assign(level.roads[0], prepare(level, 'laneArrows', { laneDirections: ['left', 'right'] }).changes);
  assert.equal(sim._allowed(level.roads[1], 1, 1, 0), false);
});

test('adding and removing lanes keeps the existing lane instruction array aligned', () => {
  const level = network(); level.roads[0].laneDirections = ['through'];
  const added = prepare(level, 'widen');
  assert.equal(added.ok, true); assert.equal(added.changes.lanes, 2);
  assert.deepEqual(added.changes.laneDirections, ['through', 'all']);
  Object.assign(level.roads[0], added.changes);
  const removed = prepare(level, 'narrow');
  assert.equal(removed.ok, true); assert.equal(removed.changes.lanes, 1);
  assert.deepEqual(removed.changes.laneDirections, ['through']);
});

test('protected-turn configuration preserves the default and enforces a useful green share', () => {
  const level = network();
  const configure = share => E.prepareTool(level, 'protectedTurn', { nodeId: 1 }, { budget: 1000, mode: 'sandbox', changes: share === undefined ? {} : { protectedTurnShare: share } });
  assert.equal(configure().changes.protectedTurnShare, 0.36);
  for (const value of [0.2, 0.3, 0.5]) assert.equal(configure(value).changes.protectedTurnShare, value);
  for (const value of [0, 0.19, 0.51, Infinity, '0.3']) assert.equal(configure(value).code, 'protected-turn-share');
});

test('pedestrian controls reject a phase that the chosen cycle cannot actually provide', () => {
  const level = network(), junction = level.nodes[1];
  junction.signal = { cycle: 20, green: 0.5, offset: 0 }; junction.crossing = true; junction.pedestrianPhase = 6;
  const options = changes => ({ budget: 1000, mode: 'sandbox', changes });
  assert.equal(E.prepareTool(level, 'pedestrianTiming', { nodeId: 1 }, options({ pedestrianPhase: 12 })).ok, true);
  assert.equal(E.prepareTool(level, 'pedestrianTiming', { nodeId: 1 }, options({ pedestrianPhase: 13 })).code, 'crossing-phase-cycle');
  junction.signal.cycle = 50; junction.pedestrianPhase = 30;
  assert.equal(E.prepareTool(level, 'pedestrianTiming', { nodeId: 1 }, options({ pedestrianPhase: 30 })).ok, true);
  assert.equal(E.prepareTool(level, 'signalTiming', { nodeId: 1 }, options({ signal: { cycle: 20, green: 0.5 } })).code, 'crossing-phase-cycle');
});
