/* Independent behavioral verification. Run: node --test tests/integration.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
for (const name of ['core', 'levels', 'simulation', 'engineering', 'scene']) {
  const file = path.join(root, 'src', name + '.js');
  if (!fs.existsSync(file)) throw new Error('Verification cannot run: missing ' + file);
  require(file);
}
const G = globalThis.GRIDLOCK;
const copy = x => JSON.parse(JSON.stringify(x));
const advance = (sim, seconds, batch = 1) => {
  const steps = Math.round(seconds / 0.05);
  for (let first = 0; first < steps; first += batch) {
    for (let i = first; i < Math.min(steps, first + batch); i++) sim.step(0.05);
  }
  return sim.metrics();
};
function lineLevel(overrides = {}) {
  return Object.assign({
    id: 9001, seed: 401, name: { en: 'Verification corridor', th: 'ทดสอบทางตรง' },
    theme: 'residential', budget: 20000, units: { speed: 'km/h', demand: 'vehicles/minute' },
    targets: { throughput: 75, maxDelay: 25, maxQueue: 12 }, constraints: {},
    nodes: [
      { id: 0, x: -60, z: 0, source: true },
      { id: 1, x: 0, z: 0 },
      { id: 2, x: 60, z: 0, sink: true }
    ],
    roads: [
      { id: 0, a: 0, b: 1, lanes: 1, speed: 40 },
      { id: 1, a: 1, b: 2, lanes: 1, speed: 40 }
    ],
    demand: [{ from: 0, to: 2, rate: 12 }]
  }, overrides);
}
function checkConservation(sim, label) {
  const m = sim.metrics();
  for (const field of ['generated', 'completed', 'active', 'pending']) {
    assert.ok(Number.isFinite(m[field]) && m[field] >= 0, label + ': invalid ' + field + '=' + m[field]);
  }
  assert.equal(m.generated, m.completed + m.active + m.pending + (m.recovered || 0),
    label + ': generated trips must equal completed + active + queued incoming demand + physically recovered failures');
  if (m.generated) assert.ok(Math.abs(m.throughput - m.completed / m.generated * 100) < 1e-6,
    label + ': recovered or unserved trips must not earn completion credit');
  return m;
}
function stableState(sim) {
  return {
    metrics: sim.metrics(),
    hour: sim.hour,
    time: sim.time,
    vehicles: sim.getRenderVehicles().map(v => ({
      id: v.id, x: v.x, y: v.y, z: v.z, speed: v.speed, heading: v.heading,
      type: v.type, destination: v.destination, disabled: v.disabled
    })).sort((a, b) => a.id - b.id)
  };
}

test('seeded random streams and shared road geometry are reproducible', () => {
  const a = new G.RNG(1234), b = new G.RNG(1234), c = new G.RNG(1235);
  const x = Array.from({ length: 1000 }, () => a.next());
  assert.deepEqual(x, Array.from({ length: 1000 }, () => b.next()));
  assert.notDeepEqual(x, Array.from({ length: 1000 }, () => c.next()));
  assert.ok(x.every(v => v >= 0 && v < 1));
  const level = lineLevel();
  assert.ok(Math.abs(G.roadLength(level, level.roads[0]) - 60) < 1e-6);
  const p = G.roadPoint(level, level.roads[0], 0.5, 3);
  assert.equal(p.x, -30); assert.equal(p.z, -3);
  const curved = Object.assign({}, level.roads[0], { control: [-30, 20], elevation: 6 });
  assert.ok(G.roadLength(level, curved) > 60);
  assert.equal(G.roadPoint(level, curved, 0).y, 0);
  assert.equal(G.roadPoint(level, curved, 0.5).y, 6);
});

test('camera matrices round-trip world coordinates without changing simulation data', () => {
  const matrix = G.M4.multiply(G.M4.perspective(Math.PI / 4, 16 / 9, 0.1, 1000), G.M4.lookAt([80, 90, 100], [0, 0, 0], [0, 1, 0]));
  const inverse = G.M4.invert(matrix);
  for (const p of [[0, 0, 0, 1], [20, 5, -40, 1], [-50, 2, 30, 1]]) {
    const q = G.M4.transform(inverse, G.M4.transform(matrix, p));
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(q[i] / q[3] - p[i]) < 0.02);
  }
});

test('campaign contains twenty unique connected levels and every OD has a legal initial path', () => {
  assert.ok(Array.isArray(G.LEVELS) && G.LEVELS.length >= 20);
  assert.equal(new Set(G.LEVELS.map(l => l.id)).size, G.LEVELS.length);
  assert.ok(new Set(G.LEVELS.map(l => l.theme)).size >= 12, 'All twelve required theme archetypes must be represented.');
  const networks = new Set();
  for (const level of G.LEVELS) {
    assert.ok(level.budget > 0 && level.nodes.length >= 3 && level.roads.length >= 2);
    assert.ok(level.name.en && level.name.th && level.description.en && level.description.th);
    const ids = new Set(level.nodes.map(n => n.id));
    assert.equal(ids.size, level.nodes.length);
    assert.equal(new Set(level.roads.map(r => r.id)).size, level.roads.length);
    for (const r of level.roads) {
      assert.ok(ids.has(r.a) && ids.has(r.b) && r.a !== r.b, `Level ${level.id}, road ${r.id}: invalid endpoints`);
      assert.ok(G.roadLength(level, r) >= 12, `Level ${level.id}: road ${r.id} is too short for a normal vehicle transition`);
      assert.ok(Number.isInteger(r.lanes) && r.lanes > 0 && r.speed > 0);
    }
    for (const demand of level.demand) {
      assert.ok(ids.has(demand.from) && ids.has(demand.to) && demand.rate > 0);
      const seen = new Set([demand.from]), stack = [demand.from];
      while (stack.length) {
        const id = stack.pop();
        for (const r of level.roads) {
          if (r.closed) continue;
          const next = r.a === id ? r.b : (!r.oneWay && r.b === id ? r.a : null);
          if (next !== null && !seen.has(next)) { seen.add(next); stack.push(next); }
        }
      }
      assert.ok(seen.has(demand.to), `Level ${level.id}: OD ${demand.from}→${demand.to} unreachable`);
    }
    networks.add(JSON.stringify([level.roads, level.nodes, level.demand, level.constraints]));
  }
  assert.ok(networks.size >= 20, 'Campaign scenarios must be distinct, not twenty relabelled copies.');
});

test('unobstructed corridor completes trips and conserves all admitted and pending demand', () => {
  const sim = new G.Simulation(lineLevel(), { seed: 401, maxVehicles: 128 });
  for (let i = 0; i < 12; i++) { advance(sim, 10); checkConservation(sim, 'corridor t=' + sim.time); }
  const m = sim.metrics();
  assert.ok(m.generated > 0 && m.completed > 0, 'Open corridor must serve real trips.');
  for (const v of sim.getRenderVehicles()) {
    for (const k of ['x', 'y', 'z', 'speed', 'heading']) assert.ok(Number.isFinite(v[k]), `Vehicle ${v.id} has invalid ${k}`);
    assert.ok(v.speed >= 0 && v.speed < 70, 'Physical speed must stay plausible.');
  }
});

test('fixed-timestep scheduling at 1×, 10× and 30× produces identical traffic outcomes', () => {
  const level = copy(G.LEVELS[0]);
  const a = new G.Simulation(copy(level), { seed: 2107, maxVehicles: 256 });
  const b = new G.Simulation(copy(level), { seed: 2107, maxVehicles: 256 });
  const c = new G.Simulation(copy(level), { seed: 2107, maxVehicles: 256 });
  advance(a, 120, 1); advance(b, 120, 10); advance(c, 120, 30);
  assert.deepEqual(stableState(a), stableState(b));
  assert.deepEqual(stableState(a), stableState(c));
});

test('capacity-limited spawning queues incoming demand instead of discarding trips', () => {
  const level = lineLevel({ demand: [{ from: 0, to: 2, rate: 180 }] });
  const sim = new G.Simulation(level, { seed: 401, maxVehicles: 5 });
  advance(sim, 90);
  const m = checkConservation(sim, 'limited capacity');
  assert.ok(m.active <= 5, 'Active vehicles must respect the configured pool limit.');
  assert.ok(m.pending > 0, 'Excess demand must remain in a real backlog.');
  assert.ok(m.throughput < 90, 'Suppressed entry cannot count as successfully completed travel.');
});

test('snapshot and restore preserve deterministic continuation, including queued demand', () => {
  const level = copy(G.LEVELS[0]);
  const a = new G.Simulation(copy(level), { seed: 923, maxVehicles: 256 });
  advance(a, 75);
  const snapshot = JSON.parse(JSON.stringify(a.snapshot()));
  const b = new G.Simulation(copy(level), { seed: 923, maxVehicles: 256 });
  b.restore(snapshot);
  advance(a, 75); advance(b, 75);
  assert.deepEqual(stableState(a), stableState(b));
  checkConservation(b, 'restored simulation');
});

test('malformed simulation snapshots are rejected atomically without breaking the running world', () => {
  const sim = new G.Simulation(lineLevel(), { seed: 923, maxVehicles: 128 });
  advance(sim, 30);
  const good = sim.snapshot(), slot = good.vehicles.active.findIndex(v => v);
  assert.ok(slot >= 0);
  const attacks = [
    s => { s.vehicles.type[slot] = 999; },
    s => { s.vehicles.lane[slot] = 9999; },
    s => { s.meta[slot] = null; },
    s => { s.time = NaN; },
    s => { s.totals.generated = -1; }
  ];
  for (const corrupt of attacks) {
    const bad = copy(good), before = copy(stableState(sim)); corrupt(bad);
    const result = sim.restore(bad);
    assert.equal(result.ok, false, 'Corrupt simulation state must not be accepted.');
    assert.deepEqual(copy(stableState(sim)), before, 'Rejected restore must leave the current simulation untouched.');
  }
  advance(sim, 10);
  checkConservation(sim, 'after invalid restore');
});

test('occupied road edits never delete in-flight vehicles or erase unmet demand', () => {
  const sim = new G.Simulation(lineLevel({ demand: [{ from: 0, to: 2, rate: 30 }] }), { seed: 35, maxVehicles: 128 });
  advance(sim, 25);
  const before = copy(sim.metrics());
  assert.ok(before.active > 0);
  const result = sim.editRoad(0, { lanes: 2 });
  assert.equal(result.ok, true);
  checkConservation(sim, 'immediate edit');
  assert.equal(sim.metrics().completed, before.completed, 'Construction must not finish or remove a trip instantaneously.');
  for (let i = 0; i < 12; i++) { advance(sim, 10); checkConservation(sim, 'draining edit t=' + sim.time); }
  assert.equal(sim.level.roads.find(r => r.id === 0).lanes, 2, 'Safe queued topology edit must eventually apply.');
});

test('an unrelated speed edit preserves every vehicle position, including vehicles turning in a junction', () => {
  const sim = new G.Simulation(copy(G.LEVELS[0]), { seed: 1601, maxVehicles: 128 });
  let sampledTurning = false;
  for (let k = 0; k < 240; k++) {
    advance(sim, 0.5);
    if (!sim._meta.some(m => m && m.connector)) continue;
    sampledTurning = true;
    const before = new Map(sim.getRenderVehicles().map(v => [v.id, [v.x, v.y, v.z]]));
    const result = sim.editRoad(sim.level.roads[sim.level.roads.length - 1].id, { speed: 35 });
    assert.equal(result.ok, true);
    const after = sim.getRenderVehicles();
    assert.equal(after.length, before.size);
    for (const v of after) {
      const p = before.get(v.id);
      assert.ok(p, 'Editing an unrelated speed limit must preserve vehicle identity.');
      assert.ok(Math.hypot(v.x - p[0], v.y - p[1], v.z - p[2]) < 0.02,
        `Vehicle ${v.id} teleported during a speed-only edit.`);
    }
    break;
  }
  assert.ok(sampledTurning, 'Scenario never exercised a junction transition.');
});

test('layout undo can restore a speed change while unchanged junctions remain occupied', () => {
  const level = lineLevel(), sim = new G.Simulation(copy(level), { seed: 85, maxVehicles: 128 });
  advance(sim, 30);
  assert.ok(sim.metrics().active > 0);
  assert.equal(sim.editRoad(0, { speed: 30 }).ok, true);
  const result = sim.applyLayout(copy(level));
  assert.equal(result.ok, true, result.reason);
  assert.equal(sim.level.roads.find(r => r.id === 0).speed, 40);
  advance(sim, 60);
  checkConservation(sim, 'undo while occupied');
  assert.ok(sim.metrics().completed > 0);
});

test('vehicle presentation stays continuous through roadside bays and junction transitions', () => {
  const jumps = [];
  for (const id of [3, 5]) {
    const level = copy(G.LEVELS.find(l => l.id === id));
    for (const r of level.roads) { r.taxiBay = true; r.busBay = true; }
    const sim = new G.Simulation(level, { seed: level.seed, maxVehicles: 256 });
    let previous = new Map();
    for (let tick = 0; tick < 2400; tick++) {
      sim.step(0.05);
      const current = new Map();
      for (const v of sim.getRenderVehicles()) {
        const p = previous.get(v.id);
        if (p) {
          const distance = Math.hypot(v.x - p.x, v.y - p.y, v.z - p.z);
          const limit = Math.max(v.speed, p.speed) * 0.05 * 2.5 + 0.1;
          if (distance > limit && jumps.length < 12) jumps.push({ level: id, id: v.id, time: sim.time, distance, limit, state: v.state });
        }
        current.set(v.id, { x: v.x, y: v.y, z: v.z, speed: v.speed });
      }
      previous = current;
    }
  }
  assert.deepEqual(jumps, [], 'Unexplained discontinuities in rendered trajectories: ' + JSON.stringify(jumps));
});

function rectanglesOverlap(a, b, clearance = 0.15) {
  if (a.cabBounds || b.cabBounds) {
    const first = a.cabBounds ? [a.cabBounds, a.trailerBounds] : [a];
    const second = b.cabBounds ? [b.cabBounds, b.trailerBounds] : [b];
    return first.some(x => second.some(y => rectanglesOverlap(x, y, clearance)));
  }
  if (Math.abs(a.y - b.y) > 2.5 || Math.hypot(a.x - b.x, a.z - b.z) > (a.length + b.length) * 0.6) return false;
  const af = [Math.sin(a.heading), Math.cos(a.heading)], ar = [af[1], -af[0]];
  const bf = [Math.sin(b.heading), Math.cos(b.heading)], br = [bf[1], -bf[0]];
  const d = [b.x - a.x, b.z - a.z], dot = (u, v) => u[0] * v[0] + u[1] * v[1];
  for (const axis of [af, ar, bf, br]) {
    const ra = Math.abs(dot(axis, af)) * Math.max(0, a.length / 2 - clearance) + Math.abs(dot(axis, ar)) * Math.max(0, a.width / 2 - clearance);
    const rb = Math.abs(dot(axis, bf)) * Math.max(0, b.length / 2 - clearance) + Math.abs(dot(axis, br)) * Math.max(0, b.width / 2 - clearance);
    if (Math.abs(dot(axis, d)) >= ra + rb) return false;
  }
  return true;
}

test('busy road and intersection scenarios do not systematically overlap physical vehicle footprints', () => {
  const collisions = [];
  for (const id of [1, 2, 4]) {
    const level = copy(G.LEVELS.find(l => l.id === id));
    const sim = new G.Simulation(level, { seed: level.seed, maxVehicles: 256 });
    const pairs = new Map(), observations = new Map();
    for (let sample = 0; sample < 480; sample++) {
      advance(sim, 0.25);
      const cars = sim.getRenderVehicles();
      for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
        if (cars[a].disabled || cars[b].disabled || !rectanglesOverlap(cars[a], cars[b])) continue;
        const key = [cars[a].id, cars[b].id].sort((x, y) => x - y).join(':');
        pairs.set(key, (pairs.get(key) || 0) + 1);
        if (!observations.has(key)) observations.set(key, { time: sim.time, vehicles: [cars[a], cars[b]].map(v => {
          const m = sim._meta[v.slot], V = sim.vehicles;
          return { id: v.id, type: v.type, x: v.x, z: v.z, heading: v.heading, length: v.length, width: v.width,
            lane: sim.lanes[V.lane[v.slot]]?.key, s: V.s[v.slot], speed: v.speed,
            connector: m.connector ? [m.connector.from, m.connector.to, m.transition, m.connector.length] : null,
            changeFrom: V.changeFrom[v.slot], state: m.decision };
        }) });
      }
    }
    for (const [pair, count] of pairs) if (count >= 3) collisions.push({ level: id, pair, overlappingSamples: count, first: observations.get(pair) });
  }
  assert.deepEqual(collisions, [], 'Repeated footprint intersections at 250ms sampling: ' + JSON.stringify(collisions.slice(0, 15)));
});

test('ordinary articulated freight clears narrow junctions without colliding with opposing traffic', () => {
  const level = copy(G.LEVELS.find(l => l.id === 12));
  level.incidentRisk = 0;
  level.demand = [{ from: 6, to: 3, rate: 6, type: 'semi' }, { from: 0, to: 7, rate: 6, type: 'garbage' }];
  const sim = new G.Simulation(level, { seed: 801, maxVehicles: 128 });
  advance(sim, 240);
  const metrics = checkConservation(sim, 'articulated opposing freight');
  assert.ok(metrics.completed > 8, 'Normal wide turns must continue serving both freight directions.');
  assert.equal(metrics.collisions, 0, 'Junction admission must account for trailer offtracking into the opposing lane.');
});

test('complete simulated day retains trip conservation and bounded finite state', () => {
  const sim = new G.Simulation(lineLevel(), { seed: 765, maxVehicles: 256 });
  const startHour = sim.hour, startDay = sim.day;
  for (let i = 0; i < 72; i++) { advance(sim, 10); checkConservation(sim, 'day t=' + sim.time); }
  assert.ok(sim.day > startDay || Math.abs(sim.hour - startHour) < 0.1, '720 physical seconds should cover a full configured day.');
  assert.ok(sim.metrics().completed > 20, 'Full day must move actual trips.');
  assert.ok(sim.hour >= 0 && sim.hour < 24);
});

test('endless mode changes real weather and demand, identifies capacity needs and restores its evolving state', () => {
  const level = lineLevel({ seed: 808, startHour: 8, incidentRisk: 0, demand: [{ from: 0, to: 2, rate: 80, type: 'sedan' }] });
  level.nodes[0].x = -150; level.nodes[2].x = 150;
  level.nodes[1].signal = { cycle: 100, green: 0.2 };
  const a = new G.Simulation(copy(level), { mode: 'endless', maxVehicles: 64 });
  advance(a, 220);
  assert.ok(a.level.demand[0].rate > level.demand[0].rate, 'Growth must change actual incoming demand.');
  assert.ok(a.endlessEvents.some(e => e.type === 'weather') && a.endlessEvents.some(e => e.type === 'demand'));
  assert.ok(a.endlessNeeds.some(n => n.type === 'capacity'), 'Congested roads must produce concrete engineering needs.');
  const b = new G.Simulation(copy(level), { mode: 'endless', maxVehicles: 64 });
  assert.equal(b.restore(copy(a.snapshot())).ok, true);
  advance(a, 180); advance(b, 180);
  assert.deepEqual(stableState(a), stableState(b));
  assert.deepEqual(a.endlessEvents, b.endlessEvents);
  assert.deepEqual(a.endlessNeeds, b.endlessNeeds);
  assert.ok(new Set(a.endlessEvents.filter(e => e.type === 'weather').map(e => e.weather)).size > 1);
  checkConservation(a, 'endless growth');
});

test('rain reduces vehicle progress through the same open corridor', () => {
  const level = lineLevel({ theme: 'highway', demand: [{ from: 0, to: 2, rate: 10, type: 'sedan' }] });
  const dry = new G.Simulation(copy(level), { seed: 228, maxVehicles: 128 });
  const wet = new G.Simulation(copy(level), { seed: 228, maxVehicles: 128 });
  assert.equal(wet.setWeather('rain'), true);
  advance(dry, 180); advance(wet, 180);
  checkConservation(dry, 'dry corridor'); checkConservation(wet, 'wet corridor');
  assert.ok(dry.metrics().completed > 0 && wet.metrics().completed > 0);
  assert.ok(wet.totalTravel / wet.metrics().completed > dry.totalTravel / dry.metrics().completed,
    'Rain must have a physical speed/following effect rather than being a visual toggle.');
});

test('accessibility improvements induce additional generated trips only when demand elasticity is enabled', () => {
  const level = lineLevel({ seed: 991, startHour: 8, incidentRisk: 0, elasticDemand: true,
    demand: [{ from: 0, to: 2, rate: 8, type: 'sedan' }] });
  level.roads.forEach(r => { r.speed = 20; });
  const elastic = new G.Simulation(copy(level), { maxVehicles: 64 });
  const fixed = new G.Simulation({ ...copy(level), elasticDemand: false }, { maxVehicles: 64 });
  advance(elastic, 20); advance(fixed, 20);
  assert.equal(elastic.metrics().generated, fixed.metrics().generated, 'The unchanged starting corridor must receive the same seeded demand.');
  for (const sim of [elastic, fixed]) for (const road of sim.level.roads) {
    assert.ok(sim.editRoad(road.id, { speed: 60 }).ok);
  }
  advance(elastic, 180); advance(fixed, 180);
  const a = checkConservation(elastic, 'elastic OD demand'), b = checkConservation(fixed, 'fixed OD demand');
  assert.ok(a.generated >= b.generated + 3, 'Lower generalized travel costs must generate extra real trips, not only an overlay label.');
  assert.ok(elastic.endlessEvents.some(e => e.type === 'induced-demand'));
  assert.ok(a.completed > 0 && b.completed > 0);
});

test('faster vehicles change lanes and physically overtake slow traffic on a two-lane corridor', () => {
  const level = lineLevel({
    seed: 121, theme: 'highway', startHour: 8, incidentRisk: 0,
    nodes: [{ id: 0, x: -500, z: 0, source: true }, { id: 1, x: 0, z: 0 }, { id: 2, x: 500, z: 0, sink: true }],
    roads: [{ id: 0, a: 0, b: 1, lanes: 2, speed: 90 }, { id: 1, a: 1, b: 2, lanes: 2, speed: 90 }],
    demand: [{ from: 0, to: 2, rate: 8, type: 'sedan' }, { from: 0, to: 2, rate: 2, type: 'tractor' }]
  });
  const sim = new G.Simulation(level, { maxVehicles: 128 }), relative = new Map();
  let physicalPasses = 0, laneChangeSamples = 0;
  for (let sample = 0; sample < 1200; sample++) {
    advance(sim, 0.25);
    const cars = sim.getRenderVehicles(), fast = cars.filter(v => v.type === 'sedan'), slow = cars.filter(v => v.type === 'tractor');
    for (const v of fast) if (sim.vehicles.changeFrom[v.slot] >= 0) laneChangeSamples++;
    for (const a of fast) for (const b of slow) {
      const key = a.id + ':' + b.id, distance = a.x - b.x;
      if (relative.get(key) < 0 && distance >= 0) physicalPasses++;
      relative.set(key, distance);
    }
  }
  assert.ok(physicalPasses >= 3 && laneChangeSamples > 0, 'Fast traffic must actually pass slow agents, not just report overtaking.');
  checkConservation(sim, 'slow-vehicle overtaking');
});

test('an initial braking perturbation propagates upstream after its source clears on an unconstrained road', () => {
  const level = lineLevel({ seed: 991, theme: 'highway', incidentRisk: 0,
    nodes: [{ id: 0, x: 0, z: 0, source: true }, { id: 1, x: 5000, z: 0, sink: true }],
    roads: [{ id: 0, a: 0, b: 1, lanes: 1, oneWay: true, speed: 60, parkingAllowed: false }], demand: [] });
  function platoon(perturbed) {
    const sim = new G.Simulation(copy(level), { maxVehicles: 64 }), slots = [];
    // Controlled initial condition: 23 moving followers and one lead vehicle.
    // No speed/position is manipulated once physical stepping begins.
    for (let j = 0; j < 24; j++) {
      sim._newDemand(0, 1, 1);
      const pending = sim.pending.pop(), slot = sim._spawn(pending, sim._route(0, 1, 1), 0), V = sim.vehicles;
      slots.push(slot); V.s[slot] = 700 - j * 20; V.speed[slot] = perturbed && j === 0 ? 0 : 12;
      V.desired[slot] = 1; V.following[slot] = 1; V.aggression[slot] = 0.5; V.nextDecision[slot] = 1e6;
      sim._meta[slot].parkingWanted = false;
    }
    sim._indexLanes();
    const minima = slots.map(() => ({ speed: Infinity, time: 0, position: 0 })); let leaderRecovered = null;
    for (let tick = 0; tick < 1200; tick++) {
      sim.step(0.05);
      slots.forEach((slot, j) => { if (sim.vehicles.speed[slot] < minima[j].speed) minima[j] = {
        speed: sim.vehicles.speed[slot], time: sim.time, position: sim.vehicles.s[slot] }; });
      if (leaderRecovered === null && sim.vehicles.speed[slots[0]] > 12) leaderRecovered = sim.time;
    }
    return { sim, slots, minima, leaderRecovered };
  }
  const disturbed = platoon(true), control = platoon(false);
  for (let j = 8; j <= 16; j++) {
    assert.ok(disturbed.minima[j].time > disturbed.leaderRecovered + 5,
      'Followers must still respond after the original lead vehicle has resumed cruising.');
    assert.ok(disturbed.minima[j].speed < control.minima[j].speed - 1,
      'The slowdown must come from the perturbation, not the initial spacing alone.');
    assert.ok(disturbed.minima[j].time > disturbed.minima[j - 1].time + 0.5);
  }
  assert.ok(disturbed.minima[16].position < disturbed.minima[8].position,
    'The location of minimum speed must propagate against the direction of travel.');
  assert.ok(disturbed.slots.every(slot => disturbed.sim.vehicles.speed[slot] > 12), 'The transient wave must dissipate without a permanent queue.');
  assert.equal(checkConservation(disturbed.sim, 'unconstrained braking wave').collisions, 0);
});

test('a downstream signal queue spills into an upstream road and discharges after the bottleneck is removed', () => {
  const level = lineLevel({ seed: 882, startHour: 8, incidentRisk: 0,
    nodes: [{ id: 0, x: -100, z: 0, source: true }, { id: 1, x: 0, z: 0 },
      { id: 2, x: 30, z: 0, signal: { cycle: 120, green: 0.1 } }, { id: 3, x: 130, z: 0, sink: true }],
    roads: [0, 1, 2].map(id => ({ id, a: id, b: id + 1, lanes: 1, speed: 40, parkingAllowed: false })),
    demand: [{ from: 0, to: 3, rate: 60, type: 'sedan' }] });
  const sim = new G.Simulation(level, { maxVehicles: 128 });
  assert.equal(sim.metrics().active, 0, 'Congestion starts from incoming trips, never pre-spawned stationary queues.');
  advance(sim, 120);
  const before = checkConservation(sim, 'downstream bottleneck'), upstreamQueue = sim.getRoadStats(0).queue;
  assert.ok(sim.getRoadStats(1).queue >= 3 && upstreamQueue >= 8, 'A full short downstream link must propagate waiting to the preceding road.');
  assert.equal(sim.getRoadStats(2).queue, 0, 'The downstream exit remains clear while the signal obstructs upstream links.');
  assert.ok(before.pending > 0, 'Incoming demand must remain recorded when the backed-up road cannot admit it.');
  assert.ok(sim.editNode(2, { signal: null }).ok);
  sim.level.demand[0].rate = 0; // Stop future arrivals, retaining every already generated trip.
  advance(sim, 180);
  const after = checkConservation(sim, 'released downstream bottleneck');
  assert.equal(after.generated, before.generated);
  assert.ok(after.completed >= before.completed + 20 && sim.getRoadStats(0).queue < upstreamQueue / 2,
    'Removing the cause must discharge the physical backlog rather than leave persistent deadlock.');
  assert.equal(after.collisions, 0);
});

test('weight restrictions retain heavy-vehicle demand and never award completed trips for inaccessible destinations', () => {
  const level = lineLevel({ theme: 'industrial', demand: [{ from: 0, to: 2, rate: 12, type: 'container' }] });
  level.roads[1].weightLimit = 7.5;
  const sim = new G.Simulation(level, { seed: 737, maxVehicles: 128 });
  advance(sim, 90);
  const m = checkConservation(sim, 'weight restriction');
  assert.ok(m.generated > 0 && m.pending > 0 && m.unserved > 0);
  assert.equal(m.completed, 0);
  assert.equal(m.throughput, 0);
  assert.equal(sim.editRoad(1, { weightLimit: 60 }).ok, true);
  advance(sim, 120);
  checkConservation(sim, 'freight route restored');
  assert.ok(sim.metrics().completed > 0, 'Restoring a legal freight route must serve retained demand.');
});

test('turn restrictions find a longer legal approach instead of incorrectly stranding demand', () => {
  const level = lineLevel({
    theme: 'highway',
    nodes: [{ id: 0, x: -60, z: 0, source: true }, { id: 1, x: 0, z: 0 },
      { id: 2, x: 0, z: 60, sink: true }, { id: 3, x: -30, z: -40 }],
    roads: [
      { id: 0, a: 0, b: 1, lanes: 1, speed: 40, oneWay: true, turnRestrictions: ['left', 'right'] },
      { id: 1, a: 1, b: 2, lanes: 1, speed: 40, oneWay: true },
      { id: 2, a: 0, b: 3, lanes: 1, speed: 40, oneWay: true },
      { id: 3, a: 3, b: 1, lanes: 1, speed: 40, oneWay: true }
    ], demand: [{ from: 0, to: 2, rate: 12, type: 'sedan' }]
  });
  const sim = new G.Simulation(level, { seed: 12, maxVehicles: 128 });
  advance(sim, 90);
  const m = checkConservation(sim, 'turn-restricted route');
  assert.ok(m.completed > 0, 'The legal route 0→3→1→2 must be discovered.');
  assert.equal(m.unserved, 0);
  for (const car of sim.getRenderVehicles()) assert.ok(!car.route.some(r => r.roadId === 0), 'Cars must avoid the prohibited approach.');
});

test('a roundabout with four occupied approaches does not enter permanent mutual yielding', () => {
  const level = lineLevel({
    seed: 401, incidentRisk: 0,
    nodes: [{ id: 0, x: -70, z: 0, source: true, sink: true }, { id: 1, x: 0, z: 0, roundabout: true },
      { id: 2, x: 70, z: 0, source: true, sink: true }, { id: 3, x: 0, z: -70, source: true, sink: true },
      { id: 4, x: 0, z: 70, source: true, sink: true }],
    roads: [{ id: 0, a: 0, b: 1, lanes: 1, speed: 30 }, { id: 1, a: 1, b: 2, lanes: 1, speed: 30 },
      { id: 2, a: 3, b: 1, lanes: 1, speed: 30 }, { id: 3, a: 1, b: 4, lanes: 1, speed: 30 }],
    demand: [{ from: 0, to: 2, rate: 10, type: 'sedan' }, { from: 2, to: 0, rate: 10, type: 'sedan' },
      { from: 3, to: 4, rate: 10, type: 'sedan' }, { from: 4, to: 3, rate: 10, type: 'sedan' }]
  });
  const sim = new G.Simulation(level, { seed: 401, maxVehicles: 256 });
  advance(sim, 120);
  const first = copy(checkConservation(sim, 'roundabout first interval'));
  advance(sim, 120);
  const second = copy(checkConservation(sim, 'roundabout second interval'));
  advance(sim, 120);
  const third = copy(checkConservation(sim, 'roundabout third interval'));
  assert.ok(first.completed > 4, 'The circle must serve demand from its initial queue.');
  assert.ok(second.completed > first.completed + 4 && third.completed > second.completed + 4,
    'Stable busy approaches must continue completing trips instead of waiting on one another forever.');
});

test('a bus bay continues merging into ordinary traffic and improves an otherwise identical open corridor', () => {
  const level = lineLevel({
    seed: 787, startHour: 8, incidentRisk: 0,
    nodes: [{ id: 0, x: -150, z: 0, source: true }, { id: 1, x: 0, z: 0 }, { id: 2, x: 150, z: 0, sink: true }],
    roads: [{ id: 0, a: 0, b: 1, lanes: 1, speed: 40, busStop: 0.5 },
      { id: 1, a: 1, b: 2, lanes: 1, speed: 40, busStop: false }],
    demand: [{ from: 0, to: 2, rate: 20, type: 'sedan' }, { from: 0, to: 2, rate: 3, type: 'bus' }]
  });
  const baseline = new G.Simulation(copy(level), { maxVehicles: 256 });
  level.roads[0].busBay = true;
  const bay = new G.Simulation(level, { maxVehicles: 256 }), overlaps = new Map();
  let midpointCompleted = 0;
  for (let sample = 0; sample < 1440; sample++) {
    advance(baseline, 0.25); advance(bay, 0.25);
    if (sample === 719) midpointCompleted = bay.metrics().completed;
    const cars = bay.getRenderVehicles();
    for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
      if (!rectanglesOverlap(cars[a], cars[b])) continue;
      const key = [cars[a].id, cars[b].id].sort((a, b) => a - b).join(':');
      overlaps.set(key, (overlaps.get(key) || 0) + 1);
    }
  }
  const before = checkConservation(baseline, 'in-lane bus stop'), after = checkConservation(bay, 'separate bus bay');
  assert.ok(after.completed > midpointCompleted + 8, 'Buses and courteous following cars must not mutually wait forever.');
  assert.ok(after.avgDelay < before.avgDelay, 'A clear stopping bay should reduce delay in this controlled open corridor.');
  assert.deepEqual([...overlaps].filter(([, count]) => count >= 3), [], 'Bay merging must not introduce repeated physical overlap.');
});

test('a disabled vehicle persists until a routed tow truck reaches and physically recovers it', () => {
  const level = lineLevel({ theme: 'highway', demand: [{ from: 0, to: 2, rate: 8, type: 'sedan' }] });
  const sim = new G.Simulation(level, { seed: 718, maxVehicles: 128 });
  advance(sim, 8);
  const cars = sim.getRenderVehicles();
  assert.ok(cars.length > 0);
  const victim = cars.find(v => !sim._meta[v.slot]?.connector);
  assert.ok(victim);
  const id = victim.id, generatedBefore = sim.metrics().generated;
  const injection = sim.triggerIncident(id, 'breakdown');
  assert.equal(injection.ok, true);
  assert.ok(sim.getVehicle(id)?.disabled, 'Broken vehicle must remain in road space.');
  assert.ok(sim.metrics().generated >= generatedBefore, 'Responder is a real additional agent.');
  let sawDrivingResponder = false, sawService = false, sawRecovery = false;
  for (let sample = 0; sample < 600; sample++) {
    advance(sim, 0.5);
    const states = sim.incidents.map(i => i.state);
    sawService ||= states.includes('servicing');
    sawRecovery ||= states.includes('recovering');
    sawDrivingResponder ||= sim.getRenderVehicles().some(v => v.type === 'tow' && v.speed > 0.1);
    checkConservation(sim, 'incident recovery');
    if (sim.incidents.every(i => i.state === 'cleared')) break;
  }
  assert.ok(sawDrivingResponder && sawService && sawRecovery, 'Recovery needs road travel, service, and carrying states.');
  assert.ok(sim.incidents.every(i => i.state === 'cleared'), 'The recoverable single-lane incident must eventually clear.');
  assert.equal(sim.getVehicle(id), null);
  assert.ok(sim.metrics().recovered >= 1);
});

function applyCandidate(level, candidate) {
  const l = copy(level);
  for (const e of candidate.edits) {
    if (e.kind === 'road') Object.assign(l.roads.find(r => r.id === e.id), copy(e.changes));
    else if (e.kind === 'node') Object.assign(l.nodes.find(n => n.id === e.id), copy(e.changes));
    else if (e.kind === 'build') l.roads.push({
      id: Math.max(...l.roads.map(r => r.id)) + 1,
      a: e.a, b: e.b, lanes: 1, speed: 30, ...copy(e.changes)
    });
    else assert.fail('Unknown proposed solution edit: ' + e.kind);
  }
  return l;
}
function objectiveCheck(level, metrics) {
  const t = level.targets;
  const checks = {
    throughput: metrics.throughput >= t.throughput,
    delay: metrics.avgDelay <= t.maxDelay,
    queue: metrics.maxQueue <= t.maxQueue,
    minimumTrips: metrics.completed >= (t.minCompleted || 0),
    access: metrics.unserved === 0,
    conserved: metrics.conserved === true
  };
  if (t.busReliability !== undefined) checks.busReliability = metrics.busReliability >= t.busReliability;
  if (t.emergencyTime !== undefined) checks.emergencyTime = metrics.emergencyTime <= t.emergencyTime;
  if (t.safety !== undefined) checks.safety = metrics.safety >= t.safety;
  if (t.freightAccess) checks.freightAccess = metrics.unserved === 0;
  return { passed: Object.values(checks).every(Boolean), checks };
}

test('authored campaign construction fits actual procedural building footprints and preserves buildings', () => {
  // This renderer stub only permits CPU scene geometry inspection. It is not a graphics execution test.
  const renderer = { registerMesh() {}, setStatic() {} };
  const scene = new G.Scene(renderer, copy(G.LEVELS[0])), failures = [];
  for (const original of G.LEVELS) {
    scene.rebuild(copy(original));
    const footprints = copy(scene.buildingFootprints);
    for (const candidate of original.solutions) {
      const level = copy(original);
      for (const edit of candidate.edits) {
        if (edit.kind === 'node') Object.assign(level.nodes.find(n => n.id === edit.id), copy(edit.changes));
        else if (edit.kind === 'build') {
          const road = { id: Math.max(...level.roads.map(r => r.id)) + 1, a: edit.a, b: edit.b, lanes: 1, speed: 30, ...copy(edit.changes) };
          const result = G.Engineering.validateBuild(level, road, original.budget, candidate.cost, { buildings: footprints });
          if (!result.ok) failures.push(`L${original.id} ${candidate.name}: ${result.code} (${result.reason})`);
          level.roads.push(road);
        } else if (edit.kind === 'road') {
          const road = level.roads.find(r => r.id === edit.id), revised = { ...road, ...copy(edit.changes) };
          if (['lanes', 'busBay', 'taxiBay', 'loadingBay', 'control', 'elevation', 'a', 'b'].some(key => key in edit.changes)) {
            const result = G.Engineering.validateBuild(level, revised, original.budget, candidate.cost,
              { original: road, editing: true, buildings: footprints });
            if (!result.ok) failures.push(`L${original.id} ${candidate.name}: road ${road.id} ${result.code} (${result.reason})`);
          }
          Object.assign(road, revised);
        }
      }
      scene.rebuild(level);
      assert.deepEqual(scene.buildingFootprints, footprints, `L${original.id}: construction must not move existing buildings.`);
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});

test('junction construction previews produce finite connectors without changing live traffic', () => {
  // Inspect CPU draw output, not pixels or graphics-driver behavior.
  const level = copy(G.LEVELS[1]);
  const sim = new G.Simulation(level, { seed: level.seed, maxVehicles: 128 });
  advance(sim, 40);
  const control = new G.Simulation(copy(level), { seed: level.seed, maxVehicles: 128 });
  assert.ok(control.restore(copy(sim.snapshot())).ok);
  const scene = new G.Scene({ registerMesh() {}, setStatic() {} }, sim.level);
  const node = [...level.nodes].sort((a, b) =>
    level.roads.filter(r => r.a === b.id || r.b === b.id).length -
    level.roads.filter(r => r.a === a.id || r.b === a.id).length)[0];
  const options = { camera: [node.x + 35, 30, node.z + 35], quality: 'high' };
  scene.update(sim, options);
  const ordinaryCount = scene.dynamic.list.reduce((sum, batch) => sum + batch.count, 0);
  const layoutBefore = copy(sim.level);
  for (const radius of [4, 7]) {
    scene.setPreview({ kind: 'node', nodeId: node.id, node: [node.x, node.y || 0, node.z], radius, valid: true });
    scene.update(sim, options);
    assert.ok(scene.dynamic.list.reduce((sum, batch) => sum + batch.count, 0) > ordinaryCount + 64,
      'A junction preview must include connection paths as well as its boundary ring.');
    assert.ok(scene.dynamic.list.some(batch => batch.mesh === 'roadArrow' && batch.count > 0),
      'A junction preview must indicate connection directions.');
    for (const batch of scene.dynamic.list) {
      assert.ok(batch.instances.subarray(0, batch.count * 20).every(Number.isFinite),
        'Preview draw geometry must be finite: ' + batch.mesh);
    }
  }
  scene.setPreview(null);
  scene.update(sim, options);
  assert.deepEqual(sim.level, layoutBefore, 'Previewing must not apply the proposed intersection.');
  advance(sim, 60); advance(control, 60);
  assert.deepEqual(stableState(sim), stableState(control), 'Inspecting connectors must not alter traffic trajectories or random state.');
});

test('campaign assessment requires a complete objective set, sufficient real trips, elapsed evaluation, and valid budget', () => {
  assert.equal(typeof G.assessLevel, 'function');
  const level = copy(G.LEVELS[0]), t = level.targets;
  const success = { throughput: 99, avgDelay: 0, maxQueue: 0, completed: Math.max(100, t.minCompleted || 0), generated: 110,
    active: 1, pending: 9, conserved: true, accidents: 0, safety: 100, busReliability: 100, emergencyTime: 0, unserved: 0, time: t.evaluationTime || 360 };
  assert.ok(G.assessLevel(level, success, { budget: level.budget }).passed);
  for (const patch of [
    { throughput: 0 }, { avgDelay: (t.maxDelay || 0) + 1 }, { maxQueue: (t.maxQueue || 0) + 1 },
    { completed: 0 }, { conserved: false }, { conserved: undefined }, { unserved: 1 }, { time: 0 }
  ]) {
    const result = G.assessLevel(level, { ...success, ...patch }, { budget: level.budget });
    assert.equal(result.passed, false, 'Failed objective should block progression: ' + JSON.stringify(patch));
    assert.equal(result.stars, 0);
  }
  assert.equal(G.assessLevel(level, success, { budget: -1 }).passed, false);
  assert.equal(G.assessLevel(level, success, { budget: level.budget + 1 }).passed, false);
  assert.equal(G.assessLevel(level, success, { budget: level.budget + 1, assisted: true }).passed, true);
  assert.equal(G.assessLevel(level, success, { budget: level.budget, assisted: true }).assisted, true);
});

test('each campaign level has an affordable successful proposed solution and meaningful starting problem', () => {
  const rows = [], failures = [];
  for (const original of G.LEVELS) {
    const duration = Math.max(original.targets.evaluationTime || 240, original.validation?.duration || 360);
    const baselineSim = new G.Simulation(copy(original), { seed: original.seed, maxVehicles: 512 });
    advance(baselineSim, duration);
    const before = checkConservation(baselineSim, 'campaign baseline L' + original.id);
    const baseline = objectiveCheck(original, before);
    const solutions = [];
    assert.ok(original.solutions.length > 0, 'Level ' + original.id + ' has no solution candidates.');
    for (const candidate of original.solutions) {
      assert.ok(candidate.cost <= original.budget, 'Level ' + original.id + ': candidate exceeds budget.');
      const sim = new G.Simulation(applyCandidate(original, candidate), { seed: original.seed, maxVehicles: 512 });
      advance(sim, duration);
      const metrics = checkConservation(sim, 'campaign solution L' + original.id);
      const result = objectiveCheck(original, metrics);
      solutions.push({ name: candidate.name, cost: candidate.cost, passed: result.passed, checks: result.checks,
        throughput: +metrics.throughput.toFixed(2), delay: +metrics.avgDelay.toFixed(2), maxQueue: metrics.maxQueue,
        completed: metrics.completed, generated: metrics.generated, pending: metrics.pending,
        collisions: metrics.collisions, recovered: metrics.recovered,
        busReliability: metrics.busReliability, emergencyTime: metrics.emergencyTime, safety: metrics.safety, unserved: metrics.unserved });
    }
    const row = { id: original.id, name: original.name.en, duration, baselinePassed: baseline.passed,
      baseline: { throughput: +before.throughput.toFixed(2), delay: +before.avgDelay.toFixed(2), maxQueue: before.maxQueue,
        completed: before.completed, generated: before.generated, pending: before.pending,
        collisions: before.collisions, recovered: before.recovered, busReliability: before.busReliability,
        emergencyTime: before.emergencyTime, safety: before.safety, unserved: before.unserved }, solutions };
    rows.push(row);
    if (!solutions.some(s => s.passed)) failures.push('L' + original.id + ': no tested solution meets all targets');
    if (baseline.passed) failures.push('L' + original.id + ': untouched starting network already meets all targets');
  }
  console.log('CAMPAIGN_RESULTS=' + JSON.stringify(rows));
  assert.deepEqual(failures, [], failures.join('\n'));
});

module.exports = { G, advance, checkConservation, lineLevel, stableState, applyCandidate, objectiveCheck };
