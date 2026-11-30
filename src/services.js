(function () {
  'use strict';
  const G = globalThis.GRIDLOCK ||= {};
  const SAVE_VERSION = 2;
  const SAVE_KEY = 'gridlock.living-roads.v2';
  const MAX_SAVE_BYTES = 8 * 1024 * 1024;
  const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
  const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const clone = value => JSON.parse(JSON.stringify(value));

  function clean(value, depth = 0, budget = { count: 0 }) {
    if (depth > 40 || ++budget.count > 800000) throw new Error('Save data is too complex.');
    if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) throw new Error('Save data contains an invalid number.');
      return value;
    }
    if (Array.isArray(value)) return value.map(v => clean(v, depth + 1, budget));
    if (ArrayBuffer.isView(value)) return Array.from(value, v => clean(v, depth + 1, budget));
    if (!plain(value)) throw new Error('Unsupported save value.');
    const result = {};
    for (const key of Object.keys(value)) {
      if (forbidden.has(key)) throw new Error('Unsafe property in save data.');
      if (value[key] !== undefined) result[key] = clean(value[key], depth + 1, budget);
    }
    return result;
  }

  function defaults() {
    return {
      version: SAVE_VERSION,
      currentLevel: 1,
      settings: {
        language: 'en', backend: 'auto', quality: 'high', adaptive: true,
        frameLimit: 60, resolutionScale: 1, shadowQuality: 'high',
        reflectionQuality: 'medium', drawDistance: 180, vegetationDensity: 1,
        detail: 1, muted: false, volumes: { master: 0.45, traffic: 0.45, weather: 0.3, effects: 0.5 }
      },
      progression: { ratings: {}, assistedRatings: {}, unlockedTools: [], results: {}, assistedResults: {} },
      layouts: {}, snapshots: {}, seeds: {}, updatedAt: null
    };
  }

  function normalizeSettings(input, previous) {
    const s = Object.assign({}, previous || defaults().settings, plain(input) ? input : {});
    if (!['en', 'th'].includes(s.language)) s.language = 'en';
    if (!['auto', 'webgpu', 'webgl2'].includes(s.backend)) s.backend = 'auto';
    if (!['low', 'medium', 'high', 'ultra'].includes(s.quality)) s.quality = 'high';
    s.adaptive = s.adaptive !== false;
    s.muted = !!s.muted;
    s.frameLimit = [0, 30, 45, 60, 90, 120, 144, 180].includes(s.frameLimit) ? s.frameLimit : 60;
    s.resolutionScale = finite(s.resolutionScale) ? clamp(s.resolutionScale, 0.4, 2) : 1;
    s.drawDistance = finite(s.drawDistance) ? clamp(s.drawDistance, 30, 1000) : 180;
    s.vegetationDensity = finite(s.vegetationDensity) ? clamp(s.vegetationDensity, 0, 1) : 1;
    s.detail = finite(s.detail) ? clamp(s.detail, 0, 1) : 1;
    for (const key of ['shadowQuality', 'reflectionQuality']) {
      if (!['off', 'low', 'medium', 'high', 'ultra'].includes(s[key])) s[key] = 'medium';
    }
    const v = Object.assign({}, defaults().settings.volumes, previous && previous.volumes, input && input.volumes);
    for (const key of Object.keys(defaults().settings.volumes)) v[key] = finite(v[key]) ? clamp(v[key], 0, 1) : 0.5;
    s.volumes = v;
    return s;
  }

  function validateLevel(level) {
    if (!plain(level) || !Array.isArray(level.nodes) || !Array.isArray(level.roads)) throw new Error('The layout needs nodes and roads.');
    if (level.nodes.length < 2 || level.nodes.length > 512 || level.roads.length > 2048) throw new Error('The layout has an unsupported network size.');
    const nodes = new Set(), roads = new Set();
    for (const n of level.nodes) {
      if (!plain(n) || !Number.isInteger(n.id) || nodes.has(n.id)) throw new Error('Node identifiers must be unique integers.');
      if (!finite(n.x) || !finite(n.z) || Math.abs(n.x) > 5000 || Math.abs(n.z) > 5000 || (n.y !== undefined && (!finite(n.y) || Math.abs(n.y) > 1000))) throw new Error('A node is outside the supported world.');
      if (n.signal !== undefined && n.signal !== null) {
        if (!plain(n.signal)) throw new Error('A junction signal is invalid.');
        const s = n.signal;
        if (s.cycle !== undefined && (!finite(s.cycle) || s.cycle < 12 || s.cycle > 3600)) throw new Error('A signal cycle is invalid.');
        if (s.green !== undefined && (!finite(s.green) || s.green <= 0 || s.green >= (s.cycle || 36))) throw new Error('A signal green allocation is invalid.');
        if (s.offset !== undefined && (!finite(s.offset) || Math.abs(s.offset) > 1000000)) throw new Error('A signal offset is invalid.');
      }
      if (n.pedestrianPhase !== undefined && (!finite(n.pedestrianPhase) || n.pedestrianPhase < 0 || n.pedestrianPhase > 120)) throw new Error('A pedestrian phase is invalid.');
      nodes.add(n.id);
    }
    for (const r of level.roads) {
      if (!plain(r) || !Number.isInteger(r.id) || roads.has(r.id) || !nodes.has(r.a) || !nodes.has(r.b) || r.a === r.b) throw new Error('A road has invalid endpoints or a repeated identifier.');
      if (!Number.isInteger(r.lanes) || r.lanes < 1 || r.lanes > 8 || !finite(r.speed) || r.speed <= 0 || r.speed > 160) throw new Error('A road has invalid lane or speed settings.');
      if (r.directionalLanes != null) {
        const d = r.directionalLanes, maximum = level.constraints && level.constraints.maxLanes || 6;
        if (!plain(d) || !Number.isInteger(d.forward) || !Number.isInteger(d.reverse) || d.forward < 0 || d.reverse < 0 || d.forward > maximum || d.reverse > maximum || d.forward + d.reverse < 1 || r.lanes !== Math.max(d.forward, d.reverse)) throw new Error('A directional lane allocation is invalid.');
      }
      if (r.laneDirectionsByDirection != null) {
        const rules = r.laneDirectionsByDirection;
        if (!plain(rules)) throw new Error('Directional lane arrows are invalid.');
        const counts = G.roadLaneCounts ? G.roadLaneCounts(r) : r.directionalLanes || {forward:r.oneWay === -1 ? 0:r.lanes, reverse:r.oneWay ? (r.oneWay === -1 ? r.lanes:0):r.lanes};
        for (const dir of ['forward', 'reverse']) if (rules[dir] !== undefined && (!Array.isArray(rules[dir]) || rules[dir].length !== counts[dir] || !rules[dir].every(value => { if (typeof value !== 'string' || !/^(all|left|through|right)(\+(left|through|right))*$/.test(value)) return false; const parts=value.split('+'); return new Set(parts).size===parts.length && (parts.length===1 || !parts.includes('all')); }))) throw new Error('Directional lane arrows are invalid.');
      }
      if (r.control !== undefined && (!Array.isArray(r.control) || r.control.length !== 2 || !r.control.every(v => finite(v) && Math.abs(v) <= 5000))) throw new Error('A road curve is invalid.');
      if (r.elevation !== undefined && (!finite(r.elevation) || Math.abs(r.elevation) > 1000)) throw new Error('A road height is invalid.');
      if (r.oneWay !== undefined && ![false, true, -1, 0, 1].includes(r.oneWay)) throw new Error('A road direction is invalid.');
      for (const key of ['laneDirections', 'turnRestrictions']) if (r[key] !== undefined && (!Array.isArray(r[key]) || r[key].length > 32 || !r[key].every(value => typeof value === 'string' && value.length <= 80))) throw new Error('A road turning rule is invalid.');
      for (const key of ['weightLimit', 'heightLimit', 'maxLength', 'rampMeter', 'parkingCapacity']) if (r[key] !== undefined && (!finite(r[key]) || r[key] < 0 || r[key] > 1000000)) throw new Error('A road restriction is invalid.');
      if (r.timedRestriction !== undefined) {
        const t = r.timedRestriction;
        if (!plain(t) || ['start', 'end'].some(key => t[key] !== undefined && (!finite(t[key]) || t[key] < 0 || t[key] > 24))) throw new Error('A timed access restriction is invalid.');
      }
      roads.add(r.id);
    }
    if (level.demand !== undefined) {
      if (!Array.isArray(level.demand) || level.demand.length > 4096) throw new Error('The demand matrix is invalid.');
      for (const d of level.demand) {
        if (!plain(d) || !nodes.has(d.from) || !nodes.has(d.to) || d.from === d.to || !finite(d.rate) || d.rate < 0 || d.rate > 100000) throw new Error('A demand entry is invalid.');
        if (d.type !== undefined) {
          const names = G.VEHICLE_TYPES ? G.VEHICLE_TYPES.map(t => t.name) : ['hatchback', 'sedan', 'coupe', 'wagon', 'suv', 'pickup', 'sports', 'luxury', 'minivan', 'motorcycle', 'scooter', 'bicycle', 'taxi', 'rideshare', 'van', 'lightTruck', 'boxTruck', 'heavyTruck', 'semi', 'container', 'dump', 'tanker', 'mixer', 'bus', 'minibus', 'schoolBus', 'coach', 'garbage', 'police', 'ambulance', 'fire', 'tow', 'maintenance', 'construction', 'tractor', 'tuktuk'];
          if (!(Number.isInteger(d.type) && d.type >= 0 && d.type < names.length) && !(typeof d.type === 'string' && names.includes(d.type))) throw new Error('A demand entry refers to an unknown vehicle type.');
        }
      }
    }
    return level;
  }

  function validateLayout(layout, levelId) {
    if (!Number.isInteger(Number(levelId)) || Number(levelId) < 1 || Number(levelId) > 100000) throw new Error('The level identifier is invalid.');
    if (!plain(layout)) throw new Error('The layout is missing.');
    validateLevel(layout.level);
    if (!finite(layout.budget) || layout.budget < 0 || layout.budget > 1000000000) throw new Error('The construction budget is invalid.');
    if (layout.level.id !== undefined && Number(layout.level.id) !== Number(levelId)) throw new Error('The layout belongs to a different level.');
    return layout;
  }

  class SaveStore {
    constructor(storage, key = SAVE_KEY) {
      this.key = key;
      this.status = { ok: true, persistent: true, message: '' };
      this.data = defaults();
      this.storage = storage;
      this.loaded = false;
      if (storage === undefined) {
        try { this.storage = globalThis.localStorage || null; } catch (_) { this.storage = null; }
      }
      if (!this.storage) this.status = { ok: false, persistent: false, message: 'Progress is kept for this session because browser storage is unavailable.' };
    }

    load() {
      if (this.loaded) return clone(this.data);
      this.loaded = true;
      if (!this.storage) return clone(this.data);
      let raw;
      try { raw = this.storage.getItem(this.key); }
      catch (_) {
        this.status = { ok: false, persistent: false, message: 'Browser storage cannot be read. Progress is kept for this session.' };
        return clone(this.data);
      }
      if (!raw) return clone(this.data);
      try {
        if (raw.length > MAX_SAVE_BYTES) throw new Error('Saved data is too large.');
        const parsed = clean(JSON.parse(raw));
        if (!plain(parsed)) throw new Error('The saved data is not an object.');
        if (parsed.version !== SAVE_VERSION && parsed.version !== 1) throw new Error('This save uses an incompatible version.');
        const fresh = defaults();
        fresh.settings = normalizeSettings(parsed.settings);
        fresh.currentLevel = Number.isInteger(parsed.currentLevel) && parsed.currentLevel > 0 ? parsed.currentLevel : 1;
        if (plain(parsed.progression)) {
          for (const group of ['ratings', 'assistedRatings']) {
            const entries = parsed.progression[group];
            if (plain(entries)) for (const id of Object.keys(entries)) {
              if (/^[1-9][0-9]{0,5}$/.test(id) && Number.isInteger(entries[id]) && entries[id] >= 0 && entries[id] <= 3) fresh.progression[group][id] = entries[id];
            }
          }
          if (Array.isArray(parsed.progression.unlockedTools)) fresh.progression.unlockedTools = [...new Set(parsed.progression.unlockedTools.filter(t => typeof t === 'string' && t.length <= 80))].slice(0, 256);
          for (const group of ['results', 'assistedResults']) if (plain(parsed.progression[group])) fresh.progression[group] = parsed.progression[group];
        }
        if (plain(parsed.layouts)) for (const id of Object.keys(parsed.layouts)) {
          try { fresh.layouts[id] = validateLayout(parsed.layouts[id], id); } catch (_) { /* A damaged layout does not discard campaign progress. */ }
        }
        if (plain(parsed.snapshots)) fresh.snapshots = parsed.snapshots;
        if (plain(parsed.seeds)) fresh.seeds = parsed.seeds;
        fresh.updatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
        this.data = fresh;
        this.status = { ok: true, persistent: true, message: parsed.version === 1 ? 'Your previous save was upgraded.' : '' };
      } catch (error) {
        // Preserve original bytes for user recovery; never overwrite a malformed save merely on load.
        this.status = { ok: false, persistent: true, message: 'Saved progress could not be read. A new session has started.', detail: error.message, recovered: true };
      }
      return clone(this.data);
    }

    save(patch = {}) {
      if (!this.loaded) this.load();
      let next;
      try {
        const p = clean(patch);
        if (!plain(p)) throw new Error('The save patch must be an object.');
        next = clone(this.data);
        if (p.settings) next.settings = normalizeSettings(p.settings, next.settings);
        if (p.currentLevel !== undefined) {
          if (!Number.isInteger(p.currentLevel) || p.currentLevel < 1 || p.currentLevel > 100000) throw new Error('The current level is invalid.');
          next.currentLevel = p.currentLevel;
        }
        if (p.progression) {
          if (!plain(p.progression)) throw new Error('Campaign progression is invalid.');
          for (const group of ['ratings', 'assistedRatings', 'results', 'assistedResults']) {
            if (p.progression[group]) {
              if (!plain(p.progression[group])) throw new Error('Campaign progression is invalid.');
              if (group.endsWith('Ratings') || group === 'ratings') for (const id of Object.keys(p.progression[group])) {
                const stars = p.progression[group][id];
                if (!/^[1-9][0-9]{0,5}$/.test(id) || !Number.isInteger(stars) || stars < 0 || stars > 3) throw new Error('A campaign rating is invalid.');
              }
              Object.assign(next.progression[group], p.progression[group]);
            }
          }
          if (p.progression.unlockedTools) {
            if (!Array.isArray(p.progression.unlockedTools) || !p.progression.unlockedTools.every(t => typeof t === 'string' && t.length <= 80)) throw new Error('Tool progression is invalid.');
            next.progression.unlockedTools = [...new Set(p.progression.unlockedTools)].slice(0, 256);
          }
        }
        for (const field of ['layouts', 'snapshots', 'seeds']) {
          if (p[field]) {
            if (!plain(p[field])) throw new Error('The save collection is invalid.');
            if (field === 'layouts') for (const id of Object.keys(p.layouts)) validateLayout(p.layouts[id], id);
            Object.assign(next[field], p[field]);
          }
        }
        next.version = SAVE_VERSION;
        next.updatedAt = new Date().toISOString();
        const raw = JSON.stringify(next);
        if (raw.length > MAX_SAVE_BYTES) throw new Error('Saved data exceeds the supported size.');
        this.data = next;
        if (!this.storage) {
          this.status = { ok: false, persistent: false, message: 'Progress is kept for this session because browser storage is unavailable.' };
          return false;
        }
        try {
          // One atomic setItem: a failed write leaves the previous persisted save intact.
          this.storage.setItem(this.key, raw);
          this.status = { ok: true, persistent: true, message: '' };
          return true;
        } catch (_) {
          this.status = { ok: false, persistent: false, message: 'Browser storage is full or blocked. Changes are kept for this session; export your layout to keep a copy.' };
          return false;
        }
      } catch (error) {
        this.status = { ok: false, persistent: !!this.storage, message: error.message };
        return false;
      }
    }

    updateSettings(settings) { return this.save({ settings }); }

    recordResult(levelId, stars, options = {}) {
      if (!this.loaded) this.load();
      const id = String(levelId);
      if (!/^[1-9][0-9]{0,5}$/.test(id) || !Number.isInteger(stars) || stars < 0 || stars > 3) return false;
      const group = options.assisted ? 'assistedRatings' : 'ratings';
      const resultGroup = options.assisted ? 'assistedResults' : 'results';
      const best = Math.max(this.data.progression[group][id] || 0, stars);
      const p = { [group]: { [id]: best } };
      if (options.metrics) p[resultGroup] = { [id]: { stars, metrics: options.metrics, seed: options.seed || 0, at: new Date().toISOString() } };
      const tools = options.unlockedTools || [];
      if (tools.length) p.unlockedTools = [...new Set([...this.data.progression.unlockedTools, ...tools])];
      return this.save({ progression: p });
    }

    setLayout(levelId, level, budget, extra = {}) {
      const layout = { level, budget, seed: extra.seed === undefined ? level.seed : extra.seed, assisted: !!extra.assisted, savedAt: new Date().toISOString() };
      return this.save({ layouts: { [levelId]: layout } });
    }
    getLayout(levelId) { if (!this.loaded) this.load(); return this.data.layouts[levelId] ? clone(this.data.layouts[levelId]) : null; }
    setSnapshot(levelId, snapshot) { return this.save({ snapshots: { [levelId]: snapshot } }); }
    getSnapshot(levelId) { if (!this.loaded) this.load(); return this.data.snapshots[levelId] ? clone(this.data.snapshots[levelId]) : null; }
    clearSnapshot(levelId) { if (!this.loaded) this.load(); delete this.data.snapshots[levelId]; return this.save(); }
    exportLayout(levelId) {
      const layout = this.getLayout(levelId);
      if (!layout) throw new Error('Save this level before exporting its layout.');
      return JSON.stringify({ kind: 'gridlock-layout', version: 1, levelId: Number(levelId), layout });
    }
    importLayout(text, options = {}) {
      try {
        if (typeof text !== 'string' || text.length > MAX_IMPORT_BYTES) throw new Error('The layout file is too large.');
        const payload = clean(JSON.parse(text));
        if (!plain(payload) || payload.kind !== 'gridlock-layout' || payload.version !== 1) throw new Error('This is not a supported GRIDLOCK layout.');
        const layout = validateLayout(payload.layout, payload.levelId);
        if (options.levelId !== undefined && Number(options.levelId) !== payload.levelId) throw new Error('Open the matching level before importing this layout.');
        if (options.save !== false) this.save({ layouts: { [payload.levelId]: layout } });
        return { ok: true, levelId: payload.levelId, layout: clone(layout), persistent: this.status.persistent };
      } catch (error) { return { ok: false, reason: error.message }; }
    }
    reset() {
      this.data = defaults(); this.loaded = true;
      if (this.storage) {
        try { this.storage.removeItem(this.key); this.status = { ok: true, persistent: true, message: '' }; return true; }
        catch (_) { this.status = { ok: false, persistent: false, message: 'The browser prevented removal of saved progress.' }; return false; }
      }
      return true;
    }
  }

  class AudioEngine {
    constructor() {
      this.context = null; this.ready = false; this.muted = false;
      this.volumes = { master: 0.45, traffic: 0.45, weather: 0.3, effects: 0.5 };
      this.groups = {}; this.voices = []; this.nearest = new Array(5).fill(null);
      this.nearestDistances = new Float64Array(5); this.lastUpdate = -100;
      this.eventAt = Object.create(null); this.maxEvents = 12; this.activeEvents = 0;
      this.lastIncidentCount = 0; this.lastWeather = 'clear';
    }
    async init() {
      if (this.ready) {
        if (this.context.state === 'suspended') try { await this.context.resume(); } catch (_) { return false; }
        return true;
      }
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return false;
      try {
        const c = this.context = new AC({ latencyHint: 'interactive' });
        this.master = c.createGain(); this.master.connect(c.destination);
        for (const key of ['traffic', 'weather', 'effects']) { const n = c.createGain(); n.connect(this.master); this.groups[key] = n; }
        const noiseBuffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        const samples = noiseBuffer.getChannelData(0);
        let state = 0x6c697669, brown = 0;
        for (let i = 0; i < samples.length; i++) {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          const white = state / 2147483648 - 1;
          brown = (brown + 0.025 * white) / 1.025;
          samples[i] = white * 0.25 + brown * 2;
        }
        this.noiseBuffer = noiseBuffer;
        this.rain = this._noise(this.groups.weather, 1900, 0);
        this.ambience = this._noise(this.groups.traffic, 260, 0.03);
        for (let i = 0; i < 5; i++) {
          const osc = c.createOscillator(), filter = c.createBiquadFilter(), gain = c.createGain();
          const pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
          osc.type = 'sawtooth'; osc.frequency.value = 45;
          filter.type = 'lowpass'; filter.frequency.value = 180; filter.Q.value = 0.5;
          gain.gain.value = 0; osc.connect(filter); filter.connect(gain); gain.connect(pan); pan.connect(this.groups.traffic); osc.start();
          this.voices.push({ osc, filter, gain, pan, id: -1 });
        }
        const sirenOsc = c.createOscillator(), sirenGain = c.createGain(), sirenPan = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
        sirenOsc.type = 'sine'; sirenOsc.frequency.value = 650; sirenGain.gain.value = 0;
        sirenOsc.connect(sirenGain); sirenGain.connect(sirenPan); sirenPan.connect(this.groups.effects); sirenOsc.start();
        this.siren = { osc: sirenOsc, gain: sirenGain, pan: sirenPan };
        this.ready = true; this._applyVolumes();
        if (c.state === 'suspended') await c.resume();
        return true;
      } catch (_) { this.dispose(); return false; }
    }
    _noise(destination, frequency, volume) {
      const c = this.context, source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
      source.buffer = this.noiseBuffer; source.loop = true; filter.type = 'lowpass'; filter.frequency.value = frequency; gain.gain.value = volume;
      source.connect(filter); filter.connect(gain); gain.connect(destination); source.start();
      return { source, filter, gain };
    }
    _applyVolumes() {
      if (!this.ready) return;
      const t = this.context.currentTime;
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volumes.master, t, 0.05);
      for (const name of ['traffic', 'weather', 'effects']) this.groups[name].gain.setTargetAtTime(this.volumes[name], t, 0.05);
    }
    setVolumes(volumes) {
      for (const key of ['master', 'traffic', 'weather', 'effects']) if (finite(volumes[key])) this.volumes[key] = clamp(volumes[key], 0, 1);
      this._applyVolumes();
    }
    mute(value = true) { this.muted = !!value; this._applyVolumes(); return this.muted; }
    update(sim, camera) {
      if (!this.ready || this.context.state !== 'running') return;
      const now = this.context.currentTime;
      if (now - this.lastUpdate < 0.1) return;
      this.lastUpdate = now;
      const cx = Array.isArray(camera) || ArrayBuffer.isView(camera) ? camera[0] : (camera && camera.x) || 0;
      const cz = Array.isArray(camera) || ArrayBuffer.isView(camera) ? camera[2] : (camera && camera.z) || 0;
      const vehicles = typeof sim.getRenderVehicles === 'function' ? sim.getRenderVehicles() : [];
      this.nearestDistances.fill(Infinity); this.nearest.fill(null);
      let emergency = null, emergencyDistance = Infinity, active = 0;
      for (const v of vehicles) {
        if (!v || !finite(v.x) || !finite(v.z)) continue;
        active++;
        const d = (v.x - cx) ** 2 + (v.z - cz) ** 2;
        if (v.emergency && !v.disabled && d < emergencyDistance) { emergency = v; emergencyDistance = d; }
        if (v.disabled) continue;
        for (let i = 0; i < 5; i++) if (d < this.nearestDistances[i]) {
          for (let j = 4; j > i; j--) { this.nearest[j] = this.nearest[j - 1]; this.nearestDistances[j] = this.nearestDistances[j - 1]; }
          this.nearest[i] = v; this.nearestDistances[i] = d; break;
        }
      }
      for (let i = 0; i < this.voices.length; i++) {
        const voice = this.voices[i], v = this.nearest[i];
        if (!v) { voice.gain.gain.setTargetAtTime(0, now, 0.3); continue; }
        const d = Math.sqrt(this.nearestDistances[i]);
        const heavy = /truck|bus|coach|tanker|van|mixer|garbage|fire/i.test(String(v.type));
        const speed = Math.max(0, v.speed || 0), base = heavy ? 28 : 45;
        voice.osc.frequency.setTargetAtTime(base + Math.min(speed, 40) * (heavy ? 2.6 : 3.2), now, 0.2);
        voice.filter.frequency.setTargetAtTime(150 + speed * 20, now, 0.2);
        voice.gain.gain.setTargetAtTime((heavy ? 0.035 : 0.022) / (1 + d * d / 600), now, 0.25);
        if (voice.pan.pan) voice.pan.pan.setTargetAtTime(clamp((v.x - cx) / 70, -1, 1), now, 0.25);
        if (voice.id === v.id && heavy && v.braking && (v.acceleration || 0) < -2 && speed < 2) this.event('airbrake', [v.x - cx, 0, v.z - cz]);
        voice.id = v.id;
      }
      this.ambience.gain.gain.setTargetAtTime(Math.min(0.07, active * 0.0004), now, 0.5);
      const rain = /rain|wet|storm/i.test(sim.weather || '');
      this.rain.gain.gain.setTargetAtTime(rain ? (['heavy-rain','heavyRain'].includes(sim.weather) ? 0.12 : 0.065) : 0, now, 1);
      if (emergency) {
        this.siren.osc.frequency.setTargetAtTime(650 + 220 * Math.sin(now * 4.3), now, 0.1);
        this.siren.gain.gain.setTargetAtTime(0.05 / (1 + emergencyDistance / 1800), now, 0.2);
        if (this.siren.pan.pan) this.siren.pan.pan.setTargetAtTime(clamp((emergency.x - cx) / 70, -1, 1), now, 0.25);
      } else this.siren.gain.gain.setTargetAtTime(0, now, 0.5);
    }
    event(name = 'click', position) {
      if (!this.ready || this.muted || this.context.state !== 'running' || this.activeEvents >= this.maxEvents) return false;
      const c = this.context, t = c.currentTime;
      const interval = name === 'airbrake' ? 2 : name === 'horn' ? 3 : 0.04;
      if (t - (this.eventAt[name] || -100) < interval) return false;
      this.eventAt[name] = t;
      const gain = c.createGain(), pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
      const distance = position ? Math.hypot(position[0] || 0, position[2] || 0) : 0;
      const attenuation = 1 / (1 + distance * distance / 1200);
      if (pan.pan && position) pan.pan.value = clamp(position[0] / 70, -1, 1);
      gain.connect(pan); pan.connect(this.groups.effects);
      let source, duration, peak;
      if (name === 'airbrake' || name === 'busdoor' || name === 'build' || name === 'demolish') {
        source = c.createBufferSource(); source.buffer = this.noiseBuffer;
        const filter = c.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = name === 'build' ? 340 : 1800; filter.Q.value = 0.6;
        source.connect(filter); filter.connect(gain); duration = name === 'build' ? 0.17 : 0.45; peak = 0.1;
        source.onended = () => { filter.disconnect(); gain.disconnect(); pan.disconnect(); this.activeEvents--; };
      } else {
        source = c.createOscillator(); source.type = name === 'horn' ? 'triangle' : 'sine';
        const freq = name === 'complete' ? 660 : name === 'error' ? 170 : name === 'horn' ? 330 : name === 'undo' ? 390 : 520;
        duration = name === 'horn' ? 0.35 : name === 'complete' ? 0.7 : 0.12; peak = name === 'horn' ? 0.07 : 0.1;
        source.frequency.setValueAtTime(freq, t); source.frequency.exponentialRampToValueAtTime(name === 'complete' ? 990 : freq * 0.8, t + duration);
        source.connect(gain); source.onended = () => { gain.disconnect(); pan.disconnect(); this.activeEvents--; };
      }
      gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * attenuation), t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      this.activeEvents++; source.start(t); source.stop(t + duration + 0.025); return true;
    }
    async suspend() { if (this.context && this.context.state === 'running') try { await this.context.suspend(); } catch (_) {} }
    dispose() {
      if (this.context) try { this.context.close(); } catch (_) {}
      this.context = null; this.ready = false; this.voices = []; this.groups = {}; this.activeEvents = 0;
    }
  }

  class MonetizationAdapter {
    constructor(options = {}) {
      this.isMock = true; this.adsRemoved = !!options.adsRemoved; this.assisted = false;
      this.busy = false; this.listeners = new Set(); this.history = [];
      this.allowedRewarded = new Set(['budget', 'hint', 'cosmetic', 'challenge-attempt']);
      this.allowedInterstitial = new Set(['level-complete', 'between-sessions']);
    }
    onEvent(listener) { if (typeof listener === 'function') this.listeners.add(listener); return () => this.listeners.delete(listener); }
    _emit(result) {
      this.history.push(result); if (this.history.length > 64) this.history.shift();
      for (const fn of this.listeners) try { fn(result); } catch (_) {}
      return result;
    }
    availability(kind = 'rewarded') {
      return { available: !this.busy && (kind === 'rewarded' || (kind === 'interstitial' && !this.adsRemoved)), mock: true, reason: this.busy ? 'busy' : kind === 'interstitial' && this.adsRemoved ? 'ads-removed' : '' };
    }
    isRewardedAvailable() { return this.availability('rewarded').available; }
    isInterstitialAvailable() { return this.availability('interstitial').available; }
    async rewarded(placement, options = {}) {
      if (!this.allowedRewarded.has(placement)) return this._emit({ kind: 'rewarded', placement, status: 'failed', reason: 'unsupported-placement', mock: true });
      if (!this.isRewardedAvailable()) return this._emit({ kind: 'rewarded', placement, status: 'failed', reason: 'unavailable', mock: true });
      this.busy = true;
      await Promise.resolve();
      const status = ['completed', 'failed', 'cancelled'].includes(options.outcome) ? options.outcome : 'completed';
      this.busy = false;
      if (status === 'completed' && placement !== 'cosmetic') this.assisted = true;
      return this._emit({ kind: 'rewarded', placement, status, mock: true, reward: status === 'completed' ? placement : null, assisted: this.assisted });
    }
    async interstitial(placement, options = {}) {
      if (!this.allowedInterstitial.has(placement)) return this._emit({ kind: 'interstitial', placement, status: 'cancelled', reason: 'active-play-protected', mock: true });
      if (!this.isInterstitialAvailable()) return this._emit({ kind: 'interstitial', placement, status: 'cancelled', reason: this.adsRemoved ? 'ads-removed' : 'unavailable', mock: true });
      this.busy = true;
      await Promise.resolve();
      const status = ['completed', 'failed', 'cancelled'].includes(options.outcome) ? options.outcome : 'completed';
      this.busy = false;
      return this._emit({ kind: 'interstitial', placement, status, mock: true });
    }
    async removeAds(options = {}) {
      const status = ['completed', 'failed', 'cancelled'].includes(options.outcome) ? options.outcome : 'completed';
      if (status === 'completed') this.adsRemoved = true;
      return this._emit({ kind: 'remove-ads', status, mock: true, adsRemoved: this.adsRemoved, charged: false });
    }
    resetSession() { this.assisted = false; }
  }

  G.SaveStore = SaveStore;
  G.AudioEngine = AudioEngine;
  G.MonetizationAdapter = MonetizationAdapter;
  G.validateLayout = validateLayout;
})();
