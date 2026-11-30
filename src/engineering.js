(function (G) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const clone = value => JSON.parse(JSON.stringify(value));
  const fail = (code, reason, details) => ({ ok: false, code, reason, ...(details ? { details } : {}) });
  const node = (level, id) => level.nodes.find(n => n.id === id);
  const laneWidth = 3.1;
  const TAU = Math.PI * 2;

  function point(level, road, t) {
    if (G.roadPoint) return G.roadPoint(level, road, t, G.roadCenterOffset?.(level, road) || 0);
    const a = node(level, road.a), b = node(level, road.b), u = 1 - t, c = road.control;
    return { x: c ? u * u * a.x + 2 * u * t * c[0] + t * t * b.x : a.x + (b.x - a.x) * t,
      z: c ? u * u * a.z + 2 * u * t * c[1] + t * t * b.z : a.z + (b.z - a.z) * t,
      y: (a.y || 0) * u + (b.y || 0) * t + (road.elevation || 0) * Math.sin(Math.PI * t) };
  }
  function width(road) { return (G.roadCarriagewayWidth ? G.roadCarriagewayWidth(road, 1.2) : laneWidth * (road.lanes || 1) * (road.oneWay ? 1 : 2) + 1.2) + (road.busBay || road.taxiBay || road.loadingBay ? 2.6 : 0); }
  function validAllocation(value, limit) { return value && typeof value === 'object' && Number.isInteger(value.forward) && Number.isInteger(value.reverse) && value.forward >= 0 && value.reverse >= 0 && value.forward <= limit && value.reverse <= limit && value.forward + value.reverse > 0; }
  function sample(level, road, steps = 80) {
    const points = [], a = node(level, road.a), b = node(level, road.b);
    let length = 0, maxGradient = 0, minRadius = Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i <= steps; i++) {
      const p = point(level, road, i / steps); points.push(p); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      if (i) {
        const q = points[i - 1], horizontal = Math.hypot(p.x - q.x, p.z - q.z);
        length += Math.hypot(horizontal, p.y - q.y);
        maxGradient = Math.max(maxGradient, horizontal > 1e-8 ? Math.abs(p.y - q.y) / horizontal : Math.abs(p.y - q.y) > 1e-8 ? Infinity : 0);
      }
      if (road.control) {
        const t = i / steps, c = road.control;
        const dx = 2 * ((1 - t) * (c[0] - a.x) + t * (b.x - c[0]));
        const dz = 2 * ((1 - t) * (c[1] - a.z) + t * (b.z - c[1]));
        const ddx = 2 * (b.x - 2 * c[0] + a.x), ddz = 2 * (b.z - 2 * c[1] + a.z);
        const cross = Math.abs(dx * ddz - dz * ddx), derivative = Math.hypot(dx, dz);
        if (derivative < 1e-6) minRadius = 0;
        else if (cross > 1e-8) minRadius = Math.min(minRadius, derivative ** 3 / cross);
      }
    }
    return { points, length, maxGradient, minRadius, minY, maxY, width: width(road), footprint: length * width(road) };
  }

  function distanceSegment(x, z, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, d = dx * dx + dz * dz;
    const t = d > 0 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / d, 0, 1) : 0;
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  }
  function inFootprint(p, area, padding = 0) {
    if (!area || !finite(area.x) || !finite(area.z)) return false;
    const angle = -(area.rotation || area.heading || 0), dx = p.x - area.x, dz = p.z - area.z;
    const x = Math.cos(angle) * dx - Math.sin(angle) * dz, z = Math.sin(angle) * dx + Math.cos(angle) * dz;
    if (finite(area.radius) || finite(area.r)) return Math.hypot(x, z) <= (area.radius || area.r) + padding;
    if (Array.isArray(area.polygon) && area.polygon.length >= 3) {
      let inside = false;
      for (let i = 0, j = area.polygon.length - 1; i < area.polygon.length; j = i++) {
        const a = area.polygon[i], b = area.polygon[j];
        const ax = Array.isArray(a) ? a[0] : a.x, az = Array.isArray(a) ? a[1] : a.z;
        const bx = Array.isArray(b) ? b[0] : b.x, bz = Array.isArray(b) ? b[1] : b.z;
        if ((az > p.z) !== (bz > p.z) && p.x < (bx - ax) * (p.z - az) / (bz - az) + ax) inside = !inside;
        if (distanceSegment(p.x, p.z, { x: ax, z: az }, { x: bx, z: bz }) <= padding) return true;
      }
      return inside;
    }
    return Math.abs(x) <= (area.width || area.w || 0) / 2 + padding && Math.abs(z) <= (area.depth || area.d || 0) / 2 + padding;
  }
  function waterAt(level, p) {
    const source = level.environment && level.environment.water;
    const waters = Array.isArray(source) ? source : source ? [source] : [];
    for (const w of waters) {
      const hit = w.axis ? Math.abs((w.axis === 'z' ? p.x : p.z) - (w.position || 0)) <= (w.width || 0) / 2 : inFootprint(p, w);
      if (hit) return w;
    }
    return null;
  }
  function terrainHeight(level, p) {
    const terrain = level.terrain || level.environment && level.environment.terrain;
    if (!terrain || typeof terrain !== 'object') return null;
    if (typeof terrain.heightAt === 'function') { const h = terrain.heightAt(p.x, p.z); return finite(h) ? h : null; }
    const map = terrain.heightmap || terrain;
    if (Array.isArray(map.values) && Number.isInteger(map.columns) && Number.isInteger(map.rows) && map.columns > 1 && map.rows > 1) {
      const w = map.width || level.environment.width, d = map.depth || level.environment.depth;
      const x = clamp((p.x - (map.x || 0)) / w + 0.5, 0, 1) * (map.columns - 1), z = clamp((p.z - (map.z || 0)) / d + 0.5, 0, 1) * (map.rows - 1);
      const ix = Math.min(map.columns - 2, Math.floor(x)), iz = Math.min(map.rows - 2, Math.floor(z)), u = x - ix, v = z - iz;
      const a = map.values[iz * map.columns + ix], b = map.values[iz * map.columns + ix + 1], c = map.values[(iz + 1) * map.columns + ix], e = map.values[(iz + 1) * map.columns + ix + 1];
      return [a, b, c, e].every(finite) ? a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + e * u * v : null;
    }
    return finite(terrain.height) ? terrain.height : null;
  }
  function constructionFootprint(level) {
    const original = level.initialRoads ? { nodes: level.nodes, roads: level.initialRoads } : (G.LEVELS || []).find(l => l.id === level.id && l !== level);
    if (!original) return Math.max(0, level.constructionFootprint || 0);
    let used = 0;
    for (const r of level.roads) {
      const prior = original.roads.find(o => o.id === r.id);
      const s = sample(level, r, 32);
      if (!prior) used += s.footprint;
      else if (prior.a !== r.a || prior.b !== r.b || JSON.stringify(prior.control || null) !== JSON.stringify(r.control || null)) used += s.footprint;
      else used += Math.max(0, s.footprint - sample(original, prior, 32).footprint);
    }
    return used;
  }
  function intersect(a, b, c, d) {
    const ax = b.x - a.x, az = b.z - a.z, bx = d.x - c.x, bz = d.z - c.z, den = ax * bz - az * bx;
    if (Math.abs(den) < 1e-8) return null;
    const x = c.x - a.x, z = c.z - a.z, t = (x * bz - z * bx) / den, u = (x * az - z * ax) / den;
    return t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 ? { t: clamp(t, 0, 1), u: clamp(u, 0, 1), x: a.x + ax * t, z: a.z + az * t, y: a.y + (b.y - a.y) * t, otherY: c.y + (d.y - c.y) * u } : null;
  }

  function validateBuild(level, road, budget, cost, options = {}) {
    if (!level || !Array.isArray(level.nodes) || !Array.isArray(level.roads) || !road) return fail('invalid-network', 'The road network is not available.');
    const c = level.constraints || {}, env = level.environment || {}, a = node(level, road.a), b = node(level, road.b);
    const prior = options.original || (options.editing ? level.roads.find(r => r.id === road.id) : null);
    if (!a || !b || a.id === b.id) return fail('endpoints', 'Connect two different existing junctions.');
    if (![a.x, a.z, b.x, b.z, a.y || 0, b.y || 0, road.elevation || 0].every(finite)) return fail('invalid-geometry', 'Road coordinates must be finite numbers.');
    if (road.control && (!Array.isArray(road.control) || road.control.length !== 2 || !road.control.every(finite))) return fail('invalid-curve', 'Choose a valid road curve.');
    if (!finite(cost) || cost < 0 || !finite(budget) || budget < cost) return fail('budget', 'Insufficient construction budget.');
    if (!prior && c.noNewRoads) return fail('new-road-restricted', 'New roads are restricted in this district.');
    if (!Number.isInteger(road.lanes) || road.lanes < 1 || road.lanes > (c.maxLanes || 6)) return fail('lane-limit', 'This district allows at most ' + (c.maxLanes || 6) + ' lanes per direction.');
    if (road.directionalLanes && !validAllocation(road.directionalLanes, c.maxLanes || 6)) return fail('lane-allocation', 'Choose a whole number of lanes within the district limit for each direction, with at least one lane in total.');
    if (!finite(road.speed) || road.speed < (c.minSpeed || 5) || road.speed > (c.maxSpeed || 130)) return fail('speed-limit', 'This district permits speed limits from ' + (c.minSpeed || 5) + ' to ' + (c.maxSpeed || 130) + ' km/h.');
    if (c.maxRoads && !prior && level.roads.length >= c.maxRoads) return fail('road-count', 'This district has reached its road limit.');
    const s = sample(level, road), details = { length: s.length, width: s.width, footprint: s.footprint, maxGradient: s.maxGradient, minRadius: s.minRadius };
    if (s.length < (c.minRoadLength || 15)) return fail('road-length', 'Roads must be at least ' + (c.minRoadLength || 15) + ' metres long.', details);
    if (c.maxRoadLength && s.length > c.maxRoadLength) return fail('road-length', 'This road exceeds the maximum length.', details);
    if (s.maxGradient > (c.maxGradient === undefined ? 0.3 : c.maxGradient) + 0.001) return fail('gradient', 'The approach is too steep. Lower the road or use a longer connection.', details);
    const heavy = road.freight || (road.weightLimit || 60) > 7.5, radius = c.minTurnRadius || (heavy ? 10 : 6);
    if (s.minRadius < radius) return fail('turn-radius', 'This curve is too tight. Increase the turn radius to at least ' + radius + ' metres.', details);
    const maxHeight = c.maxBridgeHeight === undefined ? (c.maxHeight === undefined ? 15 : c.maxHeight) : c.maxBridgeHeight;
    if (s.maxY > maxHeight + 0.001) return fail('height-limit', 'The road exceeds the district height limit of ' + maxHeight + ' metres.', details);
    if (s.minY < -(c.maxTunnelDepth || c.maxDepth || 12) - 0.001) return fail('depth-limit', 'The tunnel is deeper than this district allows.', details);
    const tunnel = road.type === 'tunnel' || road.type === 'underpass' || (road.elevation || 0) < 0;
    const bridge = ['bridge', 'overpass', 'interchange', 'multilevel', 'ramp'].includes(road.type) || (road.elevation || 0) > 0;
    if (tunnel && c.noTunnels) return fail('tunnel-restricted', 'Tunnels are restricted in this district.', details);
    if (bridge && c.noBridges) return fail('bridge-restricted', 'Raised structures are restricted in this district.', details);
    if (prior && (c.protectedRoads || []).includes(prior.id) && (road.closed || road.remove || road.a !== prior.a || road.b !== prior.b)) return fail('protected-road', 'This existing route must remain open.', details);
    const addedArea = prior ? Math.max(0, s.footprint - sample(level, prior, 32).footprint) : s.footprint;
    details.totalFootprint = constructionFootprint(level) + addedArea;
    if (finite(c.maxFootprint) && details.totalFootprint > c.maxFootprint + 0.1) return fail('footprint', 'The design exceeds the construction footprint limit.', details);
    const protectedAreas = [...(c.protectedAreas || []), ...(c.forbiddenAreas || []), ...(env.restrictedAreas || [])];
    const buildings = options.buildings || env.collisionBuildings || env.buildings || env.landmarks || [];
    const half = s.width / 2, priorSample = prior ? sample(level, prior, 64) : null;
    const structural = !prior || Math.abs(s.width - width(prior)) > 0.01 || road.a !== prior.a || road.b !== prior.b || JSON.stringify(road.control) !== JSON.stringify(prior.control) || road.elevation !== prior.elevation;
    if (!structural) return { ok: true, details };
    for (let i = 0; i < s.points.length; i++) {
      const p = s.points[i], nearEnd = i < 4 || i > s.points.length - 5;
      if (finite(env.width) && Math.abs(p.x) > env.width / 2 + 0.5 || finite(env.depth) && Math.abs(p.z) > env.depth / 2 + 0.5) return fail('world-bounds', 'The road must remain inside the diorama.', details);
      for (const area of protectedAreas) if (inFootprint(p, area, half)) {
        if (area.allowTunnel && tunnel || area.allowOverpass && bridge && p.y >= (area.height || 0) + (c.minClearance || 4.8)) continue;
        return fail('protected-area', 'The construction footprint overlaps a protected or restricted area.', details);
      }
      for (const building of buildings) {
        if (building.collidable === false || ['park', 'water', 'landscape'].includes(building.type)) continue;
        if (inFootprint(p, building, half + 0.3)) {
          const floor = building.y || 0, top = floor + (building.height || 12);
          if (p.y + 4.5 > floor - 1 && p.y < top + (c.minClearance || 4.8)) return fail('building-collision', 'The road overlaps a building. Choose a clear route.', details);
        }
      }
      const water = waterAt(level, p);
      if (water && !nearEnd && !prior) {
        if (!bridge && !tunnel) return fail('water-crossing', 'Use a bridge or tunnel to cross water.', details);
        if (bridge && p.y < (water.y || 0) + (water.clearance || c.waterClearance || 1.5)) return fail('water-clearance', 'Raise the crossing to keep the deck clear of the water.', details);
        if (tunnel && p.y > (water.y || 0) - (water.depth || 2) - 2) return fail('underwater-cover', 'The tunnel needs more cover beneath the water.', details);
      }
      const ground = terrainHeight(level, p);
      if (ground !== null && !nearEnd) {
        const difference = p.y - ground;
        if (tunnel) {
          if (difference > -1 && i > 12 && i < s.points.length - 13) return fail('tunnel-cover', 'The tunnel needs sufficient ground cover.', details);
        } else if (bridge) {
          if (difference < -0.5) return fail('terrain-collision', 'The raised road intersects the terrain.', details);
        } else if (Math.abs(difference) > (c.maxEarthwork || 1.5)) return fail('terrain-collision', 'The route needs a tunnel, raised road, or a gentler terrain alignment.', details);
      }
    }
    if (!prior || road.a !== prior.a || road.b !== prior.b || JSON.stringify(road.control) !== JSON.stringify(prior.control) || road.elevation !== prior.elevation) {
      for (const other of level.roads) {
        if (other.id === road.id && prior || other.closed) continue;
        const o = sample(level, other, 40), shared = [road.a, road.b].filter(id => id === other.a || id === other.b);
        for (let i = 1; i < s.points.length; i++) for (let j = 1; j < o.points.length; j++) {
          const hit = intersect(s.points[i - 1], s.points[i], o.points[j - 1], o.points[j]);
          if (!hit) continue;
          if (shared.some(id => { const n = node(level, id); return Math.hypot(hit.x - n.x, hit.z - n.z) < Math.max(10, half + o.width / 2); })) continue;
          if (Math.abs(hit.y - hit.otherY) < (c.minClearance || 4.8)) return fail('road-crossing', 'This crossing needs a shared junction or at least ' + (c.minClearance || 4.8) + ' metres of vertical clearance.', details);
        }
        if (shared.length === 2) {
          let close = 0;
          for (let i = 10; i < s.points.length - 10; i += 5) {
            const p = s.points[i];
            for (let j = 1; j < o.points.length; j++) if (distanceSegment(p.x, p.z, o.points[j - 1], o.points[j]) < Math.min(half, o.width / 2) && Math.abs(p.y - o.points[j].y) < 4.8) { close++; break; }
          }
          if (close > 3) return fail('duplicate-road', 'This road overlaps an existing connection. Adjust its curve or height.', details);
        }
      }
    }
    return { ok: true, details };
  }

  function normalizeSignal(signal, target = {}) {
    const previous = target.signal || {}, input = signal || {};
    const cycle = finite(input.cycle) ? clamp(input.cycle, 16, 180) : previous.cycle || 36;
    const usable = Math.max(8, cycle - (target.crossing ? target.pedestrianPhase || 6 : 0));
    let green = input.green === undefined ? previous.green === undefined ? 0.55 : previous.green : input.green;
    if (!finite(green)) green = 0.55;
    if (green > 1) green /= usable;
    green = clamp(green, 0.15, 0.85);
    const offset = finite(input.offset) ? input.offset : previous.offset || 0;
    return { ...previous, ...input, cycle, green, offset: ((offset % cycle) + cycle) % cycle };
  }
  function unlocked(level, tool, options) {
    if (['sandbox', 'observation'].includes(options.mode) || options.fullAccess) return true;
    if ((level.unlocks || []).includes(tool.id) || (options.unlockedTools || []).includes(tool.id)) return true;
    if (Array.isArray(level.unlocks)) return false;
    return (tool.unlock || 1) <= (options.progressionLevel || level.id || 1);
  }
  function coordinateSignals(level, reference, options = {}) {
    const signaled = level.nodes.filter(n => n.signal), base = node(level, reference);
    if (!base || !base.signal) return fail('no-signal', 'Select a junction with traffic signals first.');
    if (signaled.length < 2) return fail('no-corridor', 'Install signals at a second connected junction before coordinating them.');
    const distance = new Map(level.nodes.map(n => [n.id, Infinity])), visited = new Set(); distance.set(base.id, 0);
    while (visited.size < level.nodes.length) {
      let current = null, best = Infinity;
      for (const [id, value] of distance) if (!visited.has(id) && value < best) { current = id; best = value; }
      if (current === null) break;
      visited.add(current);
      for (const road of level.roads) {
        if (road.closed || road.a !== current && road.b !== current) continue;
        if (road.oneWay && (road.oneWay === -1 ? road.b !== current : road.a !== current)) continue;
        const next = road.a === current ? road.b : road.a;
        const travel = sample(level, road, 24).length / Math.max(2.5, (road.speed || 30) / 3.6);
        if (best + travel < distance.get(next)) distance.set(next, best + travel);
      }
    }
    const common = normalizeSignal(options.signal || base.signal, base), edits = [];
    for (const n of signaled) {
      const travel = distance.get(n.id); if (!finite(travel)) continue;
      // The simulation uses phase=(time+offset)%cycle: a downstream green begins later with a smaller phase offset.
      const offset = ((common.offset - travel) % common.cycle + common.cycle) % common.cycle;
      edits.push({ kind: 'node', id: n.id, changes: { signal: normalizeSignal({ cycle: common.cycle, green: common.green, offset }, n), coordinated: true } });
    }
    return edits.length > 1 ? { ok: true, edits } : fail('no-corridor', 'No other signal is reachable along the selected traffic direction.');
  }

  function prepareTool(level, tool, target, options = {}) {
    if (typeof tool === 'string') tool = (G.TOOLS || []).find(t => t.id === tool);
    if (!tool) return fail('unknown-tool', 'Choose an engineering tool.');
    if (!unlocked(level, tool, options)) return fail('locked-tool', 'This tool has not been unlocked for this district.');
    const cost = tool.cost || 0;
    if (options.budget !== undefined && (!finite(options.budget) || options.budget < cost)) return fail('budget', 'Insufficient construction budget.');
    if (tool.kind === 'build') return { ok: true, kind: 'build', tool, cost, changes: clone(tool.changes || {}), edits: [] };
    const targetObj = typeof target === 'object' && target !== null ? target : { id: target };
    const targetRoad = targetObj.roadId === undefined ? null : level.roads.find(r => r.id === targetObj.roadId);
    const id = tool.kind === 'node' ? (targetObj.nodeId === undefined ? targetRoad ? targetRoad.b : targetObj.id : targetObj.nodeId) : targetObj.roadId === undefined ? targetObj.id : targetObj.roadId;
    const object = tool.kind === 'node' ? node(level, id) : level.roads.find(r => r.id === id);
    if (!object) return fail('missing-target', tool.kind === 'node' ? 'Select a junction.' : 'Select a road.');
    let changes = Object.assign({}, clone(tool.changes || {}), clone(options.changes || {}));
    if (tool.id === 'laneArrows' && options.changes?.laneDirections === undefined) {
      const count = changes.lanes || object.lanes || 1;
      changes.laneDirections = Array.from({ length: count }, (_, i) => count === 1 ? 'all' : i === count - 1 ? 'left' : 'through');
    }
    const c = level.constraints || {};
    if (tool.operation === 'increment') changes[tool.field] = (object[tool.field] || 1) + tool.value;
    if (tool.operation === 'allocateLanes') changes.directionalLanes ||= G.roadLaneCounts(object);
    else if (object.directionalLanes && tool.operation === 'increment' && tool.field === 'lanes') {
      const counts = G.roadLaneCounts(object);
      changes.directionalLanes = { forward: counts.forward ? counts.forward + tool.value : 0, reverse: counts.reverse ? counts.reverse + tool.value : 0 };
    } else if (object.directionalLanes && (changes.lanes !== undefined || changes.oneWay !== undefined || changes.reversible)) changes.directionalLanes = null;
    if (changes.directionalLanes) {
      if (!validAllocation(changes.directionalLanes, c.maxLanes || 6)) return fail('lane-allocation', 'Choose a whole number of lanes within the district limit for each direction, with at least one lane in total.');
      const counts = changes.directionalLanes;
      changes.lanes = Math.max(counts.forward, counts.reverse);
      changes.oneWay = !counts.reverse ? 1 : !counts.forward ? -1 : false;
      changes.reversed = !counts.forward;
      changes.reversible = false;
    }
    if (Number.isInteger(changes.lanes) && changes.lanes > 0 && object.laneDirections && changes.laneDirections === undefined) {
      changes.laneDirections = Array.from({ length: changes.lanes }, (_, i) => object.laneDirections[i] || 'all');
    }
    if (tool.operation === 'reverse') changes = { ...changes, oneWay: object.oneWay === -1 ? 1 : -1, reversed: object.oneWay !== -1 };
    if (tool.kind === 'road' && (tool.id === 'laneArrows' || object.laneDirectionsByDirection && (changes.lanes !== undefined || changes.oneWay !== undefined || changes.directionalLanes !== undefined)) && options.changes?.laneDirectionsByDirection === undefined) {
      const counts = G.roadLaneCounts({ ...object, ...changes }), previous = object.laneDirectionsByDirection || {};
      changes.laneDirectionsByDirection = {};
      for (const direction of ['forward', 'reverse']) changes.laneDirectionsByDirection[direction] = Array.from({ length: counts[direction] }, (_, i) => options.changes?.laneDirections?.[i] || previous[direction]?.[i] || changes.laneDirections?.[i] || object.laneDirections?.[i] || 'all');
    }
    if (tool.operation === 'coordinateSignals') {
      const result = coordinateSignals(level, id, options);
      return result.ok ? { ok: true, kind: 'nodes', id, tool, cost, changes: result.edits.find(e => e.id === id).changes, edits: result.edits } : result;
    }
    if (tool.kind === 'node') {
      if (changes.protectedTurnShare !== undefined && (!finite(changes.protectedTurnShare) || changes.protectedTurnShare < 0.2 || changes.protectedTurnShare > 0.5)) return fail('protected-turn-share', 'Reserve between 20% and 50% of the green phase for protected turns.');
      if (changes.signal) changes.signal = normalizeSignal(changes.signal, { ...object, ...changes });
      if (changes.signal && object.roundabout) changes.roundabout = false;
      if (changes.pedestrianPhase !== undefined) {
        if (!finite(changes.pedestrianPhase) || changes.pedestrianPhase < 3 || changes.pedestrianPhase > 30) return fail('crossing-phase', 'A pedestrian phase must be between 3 and 30 seconds.');
        if (object.signal && !changes.signal) changes.signal = normalizeSignal(object.signal, { ...object, ...changes });
      }
      const finalSignal = changes.signal === undefined ? object.signal : changes.signal;
      const finalCrossing = changes.crossing === undefined ? object.crossing : changes.crossing;
      if (finalSignal && finalCrossing && (changes.pedestrianPhase ?? object.pedestrianPhase ?? 6) > finalSignal.cycle - 8) return fail('crossing-phase-cycle', 'The pedestrian phase must leave at least eight seconds of the signal cycle for vehicles. Increase the cycle or shorten the crossing phase.');
      if (changes.roundabout && c.noRoundabouts) return fail('roundabout-restricted', 'There is no room for a roundabout in this district.');
      if (changes.roundabout) {
        const radius = c.roundaboutRadius || 7;
        for (const area of [...(c.protectedAreas || []), ...(c.forbiddenAreas || []), ...(level.environment?.collisionBuildings || [])]) if (inFootprint(object, area, radius)) return fail('roundabout-space', 'The roundabout would overlap a protected area or building.');
      }
    } else {
      if ((c.protectedRoads || []).includes(id) && (changes.closed || changes.remove || changes.a !== undefined || changes.b !== undefined)) return fail('protected-road', 'This existing route must remain open.');
      if (changes.rampMeter !== undefined && (!finite(changes.rampMeter) || changes.rampMeter !== 0 && (changes.rampMeter < 1 || changes.rampMeter > 30))) return fail('ramp-interval', 'Set a ramp interval from 1 to 30 seconds, or zero to disable metering.');
      if (changes.timedRestriction !== undefined && changes.timedRestriction !== null) {
        const restriction = changes.timedRestriction;
        if (typeof restriction !== 'object' || Array.isArray(restriction) || !finite(restriction.start) || !finite(restriction.end) || restriction.start < 0 || restriction.start >= 24 || restriction.end < 0 || restriction.end > 24 || restriction.start === restriction.end || restriction.all !== undefined && typeof restriction.all !== 'boolean' || restriction.heavy !== undefined && typeof restriction.heavy !== 'boolean' || !!restriction.all === !!restriction.heavy) return fail('access-schedule', 'Choose different start and end hours between 00:00 and 24:00, and restrict either heavy vehicles or all vehicles.');
        changes.timedRestriction = { start: restriction.start, end: restriction.end, all: !!restriction.all, heavy: !!restriction.heavy };
      }
      const movements = ['left', 'through', 'right', 'all'];
      if (changes.turnRestrictions !== undefined && (!Array.isArray(changes.turnRestrictions) || changes.turnRestrictions.some(v => !movements.includes(v)) || new Set(changes.turnRestrictions).size !== changes.turnRestrictions.length || changes.turnRestrictions.includes('all') && changes.turnRestrictions.length !== 1)) return fail('turn-restriction', 'Choose left, through, right, all movements, or no restriction.');
      if (changes.laneDirections !== undefined) {
        const directions = changes.laneDirections, count = changes.lanes || object.lanes || 1;
        const valid = value => {
          if (typeof value !== 'string') return false;
          const parts = value.split('+');
          return parts.every(p => movements.includes(p)) && new Set(parts).size === parts.length && (!parts.includes('all') || parts.length === 1);
        };
        if (!Array.isArray(directions) || directions.length !== count || !directions.every(valid)) return fail('lane-directions', 'Choose one valid movement or combined movements for each lane.');
      }
      if (changes.laneDirectionsByDirection !== undefined) {
        const directions = changes.laneDirectionsByDirection, counts = G.roadLaneCounts({ ...object, ...changes });
        const valid = value => typeof value === 'string' && value.split('+').every(p => movements.includes(p)) && new Set(value.split('+')).size === value.split('+').length && (!value.includes('all') || value === 'all');
        if (!directions || typeof directions !== 'object' || Array.isArray(directions) || ['forward', 'reverse'].some(direction => !Array.isArray(directions[direction]) || directions[direction].length !== counts[direction] || !directions[direction].every(valid))) return fail('lane-directions', 'Choose valid directions for every existing forward and reverse lane.');
      }
      if (changes.speed !== undefined && (changes.speed < (c.minSpeed || 5) || changes.speed > (c.maxSpeed || 130))) return fail('speed-limit', 'The speed limit exceeds this district’s permitted range.');
      if (changes.lanes !== undefined && (!Number.isInteger(changes.lanes) || changes.lanes < 1 || changes.lanes > (c.maxLanes || 6))) return fail('lane-limit', 'This district allows one to ' + (c.maxLanes || 6) + ' lanes per direction.');
      if ((changes.closed || changes.remove || changes.directionalLanes) && c.preserveAccess !== false) {
        const open = level.roads.filter(r => !r.closed && (!(changes.closed || changes.remove) || r.id !== id)).map(r => r.id === id ? { ...r, ...changes } : r), reachable = start => {
          const seen = new Set([start]), queue = [start];
          for (let i = 0; i < queue.length; i++) for (const r of open) {
            const from = queue[i]; let to = null;
            const counts = G.roadLaneCounts ? G.roadLaneCounts(r) : { forward: r.oneWay === -1 || r.reversed ? 0 : r.lanes || 1, reverse: r.oneWay && r.oneWay !== -1 && !r.reversed ? 0 : r.lanes || 1 };
            if (r.a === from && counts.forward > 0) to = r.b;
            if (r.b === from && counts.reverse > 0) to = r.a;
            if (to !== null && !seen.has(to)) { seen.add(to); queue.push(to); }
          }
          return seen;
        };
        for (const demand of level.demand || []) if (demand.rate > 0 && !reachable(demand.from).has(demand.to)) return fail('destination-access', 'Removing access to this road would leave an active destination without a route.');
      }
      if (['lanes', 'directionalLanes', 'busBay', 'taxiBay', 'loadingBay', 'control', 'elevation', 'a', 'b'].some(key => key in changes)) {
        const result = validateBuild(level, { ...object, ...changes }, options.budget === undefined ? cost : options.budget, cost, { editing: true, original: object, buildings: options.buildings });
        if (!result.ok) return result;
      }
    }
    const kind = tool.kind === 'road' && changes.remove ? 'remove' : tool.kind;
    return { ok: true, kind, id, tool, cost, changes, edits: [{ kind, id, changes }] };
  }

  G.Engineering = { validateBuild, prepareTool, normalizeSignal, coordinateSignals, constructionFootprint, sampleRoad: sample, roadWidth: width };
})(globalThis.GRIDLOCK ||= {});
