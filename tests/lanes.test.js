const test = require('node:test');
const assert = require('node:assert/strict');
for (const file of ['core', 'levels', 'engineering', 'simulation', 'scene', 'services']) require('../src/' + file + '.js');
const G = globalThis.GRIDLOCK, E = G.Engineering, copy = G.clone;
function corridor() {
  return { id: 901, seed: 231, startHour: 8, incidentRisk: 0, drivingSide: 'left', units: { speed: 'km/h', demand: 'vehicles/minute' },
    nodes: [{ id: 0, x: -90, z: 0, source: true, sink: true }, { id: 1, x: 0, z: 0 }, { id: 2, x: 90, z: 0, source: true, sink: true }],
    roads: [{ id: 0, a: 0, b: 1, lanes: 1, speed: 40 }, { id: 1, a: 1, b: 2, lanes: 1, speed: 40 }],
    demand: [{ from: 0, to: 2, rate: 6, type: 'sedan' }, { from: 2, to: 0, rate: 4, type: 'sedan' }],
    constraints: { maxLanes: 3, maxSpeed: 60 }, environment: { width: 210, depth: 100, buildingDensity: 0, vegetation: 0 } };
}
function allocation(level, forward, reverse, extra = {}) {
  return E.prepareTool(level, 'laneAllocation', 0, { mode: 'sandbox', budget: 2000, changes: { directionalLanes: { forward, reverse } }, ...extra });
}

test('legacy roads retain their exact counts, offsets and reversible allocation without migration', () => {
  const level = { drivingSide: 'left' }, road = { lanes: 2 };
  assert.deepEqual(G.roadLaneCounts(road), { forward: 2, reverse: 2 });
  assert.equal(G.roadLaneOffset(level, road, 1, 0), -1.55);
  assert.equal(G.roadLaneOffset(level, road, -1, 1), 4.65);
  assert.equal(G.roadCenterOffset(level, road), 0);
  assert.equal(G.roadCarriagewayWidth(road), 13.1);
  assert.deepEqual(G.roadLaneCounts({ lanes: 2, oneWay: true }), { forward: 2, reverse: 0 });
  assert.deepEqual(G.roadLaneCounts({ lanes: 2, oneWay: -1 }), { forward: 0, reverse: 2 });
  assert.deepEqual(G.roadLaneCounts({ lanes: 2, oneWay: true, reversed: true }), { forward: 0, reverse: 2 });
  assert.deepEqual(G.roadLaneCounts({ lanes: 1, reversible: true, _reversibleDirection: 1 }), { forward: 2, reverse: 1 });
  assert.deepEqual(G.roadLaneCounts({ lanes: 1, reversible: true, _reversibleDirection: -1 }), { forward: 1, reverse: 2 });
  for (const authored of G.LEVELS) for (const r of authored.roads) assert.equal(r.directionalLanes, undefined, 'The new optional format must not rewrite campaign geometry.');
});

test('one forward lane adds exactly one lane of pavement, not a pair', () => {
  const level = corridor(), road = level.roads[0], before = E.roadWidth(road), prepared = allocation(level, 2, 1);
  assert.equal(prepared.ok, true); Object.assign(road, prepared.changes);
  assert.ok(Math.abs(E.roadWidth(road) - before - 3.1) < 1e-9);
  assert.deepEqual(G.roadLaneCounts(road), { forward: 2, reverse: 1 });
  assert.equal(G.roadCenterOffset(level, road), -1.55);
  const sim = new G.Simulation(level); assert.equal(sim.lanes.filter(l => l.roadId === 0).length, 3);
  const reverse = allocation(level, 1, 1); assert.equal(reverse.ok, true); assert.equal(sim.editRoad(0, reverse.changes).ok, true);
  assert.equal(sim.lanes.filter(l => l.roadId === 0).length, 2);
  assert.ok(Math.abs(E.roadWidth(road) - before) < 1e-9);
});

test('single-lane direction transfer preserves total width and moves the actual direction boundary', () => {
  const level = corridor(), road = level.roads[0]; Object.assign(road, allocation(level, 3, 1).changes);
  const sim = new G.Simulation(level); assert.equal(sim.lanes.filter(l => l.roadId === 0 && l.dir === 1).length, 3);
  const width = E.roadWidth(road), originalCenter = G.roadCenterOffset(level, road), transfer = allocation(level, 2, 2);
  assert.equal(transfer.ok, true); assert.equal(sim.editRoad(0, transfer.changes).ok, true);
  assert.equal(E.roadWidth(road), width); assert.notEqual(G.roadCenterOffset(level, road), originalCenter);
  assert.deepEqual(G.roadLaneCounts(road), { forward: 2, reverse: 2 });
  assert.equal(sim.lanes.filter(l => l.roadId === 0 && l.dir === 1).length, 2);
  assert.equal(sim.lanes.filter(l => l.roadId === 0 && l.dir === -1).length, 2);
  assert.ok(sim._route(0, 2, 1)); assert.ok(sim._route(2, 0, 1));
});

test('allocation validates directional access, integer counts and per-direction district limits', () => {
  const level = corridor();
  for (const pair of [[0, 0], [-1, 2], [1.5, 1], [4, 1]]) assert.equal(allocation(level, ...pair).code, 'lane-allocation');
  assert.equal(allocation(level, 0, 2).code, 'destination-access');
  assert.equal(allocation(level, 2, 0).code, 'destination-access');
  level.demand = [{ from: 2, to: 0, rate: 6, type: 'sedan' }];
  const reverse = allocation(level, 0, 2); assert.equal(reverse.ok, true);
  assert.equal(reverse.changes.oneWay, -1); assert.equal(reverse.changes.reversed, true);
});

test('asymmetric construction checks the added side against actual building footprints', () => {
  const level = corridor(), buildings = [{ x: -45, z: 6, width: 12, depth: 1.5, height: 10 }];
  assert.equal(allocation(level, 2, 1, { buildings }).code, 'building-collision', 'The added left-hand forward lane reaches the building on positive z.');
  assert.equal(allocation(level, 1, 2, { buildings }).ok, true, 'Adding on the opposite side must not invent a collision.');
});

test('standard one-way and reversible tools explicitly leave custom fixed allocation', () => {
  const level = corridor(); Object.assign(level.roads[0], allocation(level, 2, 1).changes);
  for (const id of ['oneWay', 'twoWay', 'reverse', 'reversible']) {
    const prepared = E.prepareTool(level, id, 0, { mode: 'sandbox', budget: 2000 });
    assert.equal(prepared.ok, true); assert.equal(prepared.changes.directionalLanes, null);
  }
});

test('simulated directional lanes and rendered road footprint use the same physical allocation', () => {
  const level = corridor(); Object.assign(level.roads[0], allocation(level, 2, 1).changes);
  const sim = new G.Simulation(level, { maxVehicles: 100 }), lanes = sim.lanes.filter(l => l.roadId === 0);
  assert.equal(lanes.filter(l => l.dir === 1).length, 2); assert.equal(lanes.filter(l => l.dir === -1).length, 1);
  const scene = new G.Scene({ registerMesh() {}, setStatic() {} }, level), road = level.roads[0];
  assert.equal(scene.roadWidth(road), G.roadCarriagewayWidth(road));
  assert.equal(scene.roadCenter(road), G.roadCenterOffset(level, road));
  const half = scene.roadWidth(road) / 2, center = scene.roadCenter(road);
  for (const lane of lanes) {
    assert.equal(lane.offset, G.roadLaneOffset(level, road, lane.dir, lane.index));
    assert.ok(Math.abs(lane.offset - center) + 1.25 < half, 'Every 2.5m vehicle must fit inside the actual carriageway.');
  }
  sim.step(180); assert.ok(sim.metrics().completed > 5); assert.equal(sim.metrics().unserved, 0); assert.equal(sim.metrics().conserved, true);
});

test('occupied individual-lane edits drain without moving existing vehicles or deleting demand', () => {
  const level = corridor(), sim = new G.Simulation(level, { maxVehicles: 100 }); sim.step(12);
  const before = sim.getRenderVehicles().map(v => ({ id: v.id, x: v.x, z: v.z })); assert.ok(before.length > 0);
  const edit = allocation(level, 2, 1), result = sim.editRoad(0, edit.changes); assert.equal(result.ok, true); assert.equal(result.pending, true);
  const after = new Map(sim.getRenderVehicles().map(v => [v.id, v]));
  for (const vehicle of before) { assert.equal(after.get(vehicle.id)?.x, vehicle.x); assert.equal(after.get(vehicle.id)?.z, vehicle.z); }
  sim.step(180);
  assert.deepEqual(G.roadLaneCounts(level.roads[0]), { forward: 2, reverse: 1 });
  assert.equal(sim.lanes.filter(l => l.roadId === 0).length, 3);
  assert.equal(sim.metrics().conserved, true); assert.equal(sim.metrics().unserved, 0);
});

test('a direction with zero lanes has no route while its remaining direction serves real trips', () => {
  const level = corridor(); level.demand = [{ from: 2, to: 0, rate: 8, type: 'sedan' }];
  Object.assign(level.roads[0], allocation(level, 0, 2).changes);
  const sim = new G.Simulation(level, { maxVehicles: 100 });
  assert.equal(sim._route(0, 2, 1), null); assert.ok(sim._route(2, 0, 1));
  sim.step(180); assert.ok(sim.metrics().completed > 5); assert.equal(sim.metrics().conserved, true);
});

test('shared turn arrows cannot imply a movement on a nonexistent reverse lane', () => {
  const road = { lanes: 2, directionalLanes: { forward: 2, reverse: 1 }, laneDirections: ['left', 'through'] };
  assert.deepEqual(G.roadLaneDirections(road, 1), ['left', 'through']);
  assert.deepEqual(G.roadLaneDirections(road, -1), ['left']);
  const level = corridor(); level.demand = [];
  level.nodes.push({ id: 3, x: -180, z: 0 }); level.roads.push({ id: 2, a: 3, b: 0, lanes: 1, speed: 40 });
  Object.assign(level.roads[0], road);
  const sim = new G.Simulation(level);
  assert.equal(sim._allowed(level.roads[1], 1, 1, 0), true, 'The forward direction has a through lane.');
  assert.equal(sim._allowed(level.roads[2], 1, 0, 0), false, 'The single reverse lane is left-only, so routing must reject its nonexistent through lane.');
});

test('asymmetric layouts survive export and import with their actual lane counts', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const level = corridor(); Object.assign(level.roads[0], allocation(level, 2, 1).changes);
  const arrows = E.prepareTool(level, 'laneArrows', 0, { mode: 'sandbox', budget: 2000, changes: { laneDirectionsByDirection: { forward: ['through', 'left'], reverse: ['all'] } } });
  assert.equal(arrows.ok, true); Object.assign(level.roads[0], arrows.changes);
  const store = new G.SaveStore(storage); assert.equal(store.setLayout(level.id, level, 1840), true);
  const exported = store.exportLayout(level.id), imported = new G.SaveStore(storage, 'separate-lane-import').importLayout(exported);
  assert.equal(imported.ok, true); assert.deepEqual(imported.layout.level.roads[0].directionalLanes, { forward: 2, reverse: 1 });
  assert.deepEqual(imported.layout.level.roads[0].laneDirectionsByDirection, { forward: ['through', 'left'], reverse: ['all'] });
  const sim = new G.Simulation(imported.layout.level, { maxVehicles: 100 });
  assert.equal(sim.lanes.filter(l => l.roadId === 0 && l.dir === 1).length, 2);
  assert.equal(sim.lanes.filter(l => l.roadId === 0 && l.dir === -1).length, 1);
  assert.equal(imported.layout.budget, 1840);
});

test('import rejects fractional, negative, empty and over-limit directional allocations atomically', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const store = new G.SaveStore(storage), level = corridor(); assert.equal(store.setLayout(level.id, level, 2000), true);
  const valid = store.exportLayout(level.id), original = JSON.stringify(store.getLayout(level.id));
  for (const counts of [{ forward: NaN, reverse: 1 }, { forward: 1.5, reverse: 1 }, { forward: -1, reverse: 2 }, { forward: 0, reverse: 0 }, { forward: 4, reverse: 1 }]) {
    const payload = JSON.parse(valid); payload.layout.level.roads[0].directionalLanes = counts; payload.layout.level.roads[0].lanes = Math.max(counts.forward, counts.reverse);
    assert.equal(store.importLayout(JSON.stringify(payload)).ok, false);
    assert.equal(JSON.stringify(store.getLayout(level.id)), original);
  }
  const inconsistent = JSON.parse(valid); inconsistent.layout.level.roads[0].directionalLanes = { forward: 2, reverse: 1 };
  assert.equal(store.importLayout(JSON.stringify(inconsistent)).ok, false, 'The legacy maximum lane count must agree with the allocation.');
});

test('restored asymmetric traffic continues deterministically on the same real lanes', () => {
  const level = corridor(); Object.assign(level.roads[0], allocation(level, 2, 1).changes);
  const original = new G.Simulation(level, { maxVehicles: 100 }); original.step(80);
  const restored = new G.Simulation(corridor(), { maxVehicles: 100 });
  assert.equal(restored.restore(original.snapshot()).ok, true);
  assert.deepEqual(restored.lanes.map(l => [l.key, l.offset]), original.lanes.map(l => [l.key, l.offset]));
  const activeState = sim => { const V = sim.vehicles, rows = []; for (let i = 0; i < sim.maxVehicles; i++) if (V.active[i]) rows.push({ id: V.id[i], type: V.type[i], lane: sim.lanes[V.lane[i]].key, s: V.s[i], speed: V.speed[i], delay: V.delay[i], dwell: V.dwell[i] }); return rows.sort((a, b) => a.id - b.id); };
  let comparedVehicles = 0;
  for (let sample = 0; sample < 7; sample++) {
    const expected = activeState(original); comparedVehicles += expected.length;
    assert.deepEqual(activeState(restored), expected); assert.deepEqual(restored.metrics(), original.metrics());
    original.step(5); restored.step(5);
  }
  assert.ok(comparedVehicles > 0, 'Restoration must compare actual running vehicles, not only an empty network.');
});

test('a standard conversion clearing custom allocation still persists and imports', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const level = corridor(); Object.assign(level.roads[0], allocation(level, 2, 1).changes);
  Object.assign(level.roads[0], E.prepareTool(level, 'oneWay', 0, { mode: 'sandbox', budget: 2000 }).changes);
  const store = new G.SaveStore(storage); assert.equal(store.setLayout(level.id, level, 1710), true);
  const result = store.importLayout(store.exportLayout(level.id), { save: false });
  assert.equal(result.ok, true); assert.deepEqual(G.roadLaneCounts(result.layout.level.roads[0]), { forward: 2, reverse: 0 });
});

test('independent lane arrows configure opposite directions without changing the other approach', () => {
  const level = corridor(); level.demand = [];
  level.nodes.push({ id: 3, x: -180, z: 0 }); level.roads.push({ id: 2, a: 3, b: 0, lanes: 1, speed: 40 });
  const options = changes => ({ budget: 2000, mode: 'sandbox', changes });
  const prepared = E.prepareTool(level, 'laneArrows', 0, options({ laneDirectionsByDirection: { forward: ['through'], reverse: ['left'] } }));
  assert.equal(prepared.ok, true); Object.assign(level.roads[0], prepared.changes);
  const sim = new G.Simulation(level);
  assert.ok(sim._route(0, 2, 1)); assert.equal(sim._route(2, 3, 1), null);
  const updated = E.prepareTool(level, 'laneArrows', 0, options({ laneDirectionsByDirection: { forward: ['left'], reverse: ['through'] } }));
  assert.equal(updated.ok, true); assert.equal(sim.editRoad(0, updated.changes).ok, true);
  assert.equal(sim._route(0, 2, 1), null); assert.ok(sim._route(2, 3, 1));
  const widened = allocation(level, 2, 1); assert.equal(widened.ok, true);
  assert.deepEqual(widened.changes.laneDirectionsByDirection, { forward: ['left', 'all'], reverse: ['through'] });
});

test('directional arrow validation matches existing lanes in construction and imported layouts', () => {
  const data = new Map(), storage = { getItem: key => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
  const level = corridor(); Object.assign(level.roads[0], allocation(level, 2, 1).changes);
  const store = new G.SaveStore(storage); assert.equal(store.setLayout(level.id, level, 1840), true);
  for (const rules of [{ forward: ['through'], reverse: ['all'] }, { forward: ['through', 'left'], reverse: ['all', 'all'] }, { forward: ['left+left', 'through'], reverse: ['all'] }, { forward: ['all+left', 'through'], reverse: ['all'] }, { forward: ['uturn', 'through'], reverse: ['all'] }]) {
    assert.equal(E.prepareTool(level, 'laneArrows', 0, { mode: 'sandbox', budget: 2000, changes: { laneDirectionsByDirection: rules } }).code, 'lane-directions');
    const payload = JSON.parse(store.exportLayout(level.id)); payload.layout.level.roads[0].laneDirectionsByDirection = rules;
    assert.equal(store.importLayout(JSON.stringify(payload)).ok, false);
  }
});
