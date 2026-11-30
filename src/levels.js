(function (G) {
  'use strict';
  const L = (en, th) => ({ en, th });
  const tool = (id, en, th, description, descriptionTh, cost, unlock, kind, changes, extra = {}) =>
    ({ id, name: L(en, th), description: L(description, descriptionTh), cost, unlock, kind, changes, ...extra });
  G.TOOLS = [
    tool('road', 'New road', 'สร้างถนน', 'Connect two existing junctions with a curved road.', 'เชื่อมสองทางแยกด้วยถนนโค้ง', 320, 1, 'build', { lanes: 1, speed: 30 }),
    tool('widen', 'Add lane', 'เพิ่มช่องจราจร', 'Add one lane in each direction. Check the next junction first.', 'เพิ่มเลนทั้งสองทิศทาง ตรวจทางแยกถัดไปก่อน', 280, 1, 'road', {}, { operation: 'increment', field: 'lanes', value: 1 }),
    tool('narrow', 'Remove lane', 'ลดช่องจราจร', 'Reduce the carriageway by one lane in each direction.', 'ลดจำนวนเลนทั้งสองทิศทาง', 60, 1, 'road', {}, { operation: 'increment', field: 'lanes', value: -1 }),
    tool('laneAllocation', 'Individual lanes', 'จัดช่องจราจรรายเลน', 'Add, remove or transfer one lane between the two travel directions.', 'เพิ่ม ลด หรือสลับช่องจราจรทีละเลนระหว่างสองทิศทาง', 160, 4, 'road', {}, { operation: 'allocateLanes', category: 'basic' }),
    tool('speed', 'Speed limit', 'จำกัดความเร็ว', 'Set a 40 km/h limit. A smooth stream beats hard braking.', 'ตั้งความเร็ว 40 กม./ชม. ให้รถไหลต่อเนื่อง', 45, 1, 'road', { speed: 40 }, { control: { field: 'speed', min: 10, max: 100, step: 5, unit: 'km/h' } }),
    tool('remove', 'Close road', 'ปิดถนน', 'Close to new traffic; existing vehicles leave safely.', 'ปิดรับรถใหม่และให้รถเดิมออกอย่างปลอดภัย', 90, 2, 'road', { closed: true }, { destructive: true }),
    tool('demolish', 'Demolish road', 'รื้อถนน', 'Remove the road after vehicles leave. Every active destination must retain another route.', 'รื้อถนนเมื่อรถออกแล้ว ต้องมีเส้นทางอื่นไปยังทุกจุดหมายที่ใช้งาน', 120, 2, 'road', { remove: true }, { destructive: true, category: 'basic' }),
    tool('reopen', 'Reopen road', 'เปิดถนน', 'Restore traffic access to a closed road.', 'เปิดถนนที่ปิดไว้ให้รถกลับมาใช้', 40, 2, 'road', { closed: false }),
    tool('stop', 'Stop control', 'ป้ายหยุด', 'Vehicles stop before entering the junction.', 'รถต้องหยุดก่อนเข้าทางแยก', 60, 2, 'road', { stop: true, yield: false }),
    tool('yield', 'Give way', 'ป้ายให้ทาง', 'Replace a compulsory stop with gap-based yielding.', 'เปลี่ยนเป็นการให้ทางเมื่อมีรถทางหลัก', 60, 2, 'road', { yield: true, stop: false }),
    tool('signal', 'Traffic signals', 'ติดไฟจราจร', 'Separate conflicting movements into timed phases.', 'แยกรถที่ตัดกันออกเป็นเฟสไฟ', 360, 2, 'node', { signal: { cycle: 36, green: 0.55, offset: 0 } }),
    tool('signalTiming', 'Signal timing', 'ตั้งเวลาไฟ', 'Allocate a longer green phase to the busy corridor.', 'ให้ไฟเขียวทางหลักนานขึ้น', 90, 2, 'node', { signal: { cycle: 36, green: 0.7, offset: 0 } }, { control: { field: 'green', min: 0.2, max: 0.8, step: 0.05, unit: 'ratio' } }),
    tool('crosswalk', 'Pedestrian crossing', 'ทางข้ามคนเดิน', 'Provide a protected crossing and a pedestrian phase.', 'เพิ่มทางข้ามและช่วงให้คนเดินข้าม', 150, 2, 'node', { crossing: true, pedestrianPhase: 6 }),
    tool('pedestrianTiming', 'Crossing phase', 'เวลาไฟคนข้าม', 'Configure the dedicated pedestrian crossing interval.', 'กำหนดระยะเวลาสัญญาณให้คนเดินข้าม', 75, 3, 'node', { crossing: true, pedestrianPhase: 8 }),
    tool('taxiBay', 'Pickup bay', 'จุดรับส่งผู้โดยสาร', 'Move taxi dwell time away from through traffic.', 'ย้ายจุดจอดแท็กซี่ออกจากเลนทางผ่าน', 260, 3, 'road', { taxiBay: true }),
    tool('parkingBan', 'No stopping', 'ห้ามจอด', 'Prevent parking and double-parking in the traffic lane.', 'ห้ามจอดรถขวางช่องจราจร', 100, 3, 'road', { parkingAllowed: false }),
    tool('turnRestriction', 'Turn restrictions', 'กำหนดการเลี้ยว', 'Choose restricted movements to reduce junction conflicts.', 'เลือกทิศทางที่ห้ามใช้เพื่อลดจุดตัดในทางแยก', 85, 4, 'road', { turnRestrictions: ['right'] }),
    tool('laneArrows', 'Lane directions', 'ทิศทางประจำเลน', 'Separate through and turning traffic by lane.', 'แยกช่องตรงและช่องเลี้ยว', 130, 4, 'road', { laneDirections: ['through', 'left'], turningLane: true }),
    tool('turnLane', 'Turning lane', 'ช่องเลี้ยวเฉพาะ', 'Give turning vehicles their own approach lane.', 'เพิ่มช่องสำหรับรถที่รอเลี้ยว', 310, 4, 'road', { lanes: 2, turningLane: true }),
    tool('turnPocket', 'Turning pocket', 'ช่องพักรอเลี้ยว', 'Store turning vehicles outside the main traffic stream.', 'แยกพื้นที่รอเลี้ยวออกจากช่องทางหลัก', 220, 4, 'road', { turnPocket: true }),
    tool('channelized', 'Slip turn', 'ช่องเลี้ยวแยก', 'Use a yielding slip movement for compatible turns.', 'แยกช่องเลี้ยวที่ให้ทางกับรถทางหลัก', 290, 4, 'road', { channelized: true, yield: true }),
    tool('busBay', 'Bus bay', 'เว้าจอดรถโดยสาร', 'Board passengers without blocking a through lane.', 'รับส่งผู้โดยสารโดยไม่ขวางช่องรถวิ่ง', 300, 5, 'road', { busBay: true }),
    tool('busLane', 'Bus priority lane', 'ช่องรถโดยสาร', 'Reserve the outer lane for buses and emergency vehicles.', 'สงวนเลนนอกสำหรับรถโดยสารและรถฉุกเฉิน', 340, 5, 'road', { lanes: 2, busLane: true }),
    tool('relocateBus', 'Move bus stop', 'ย้ายป้ายรถเมล์', 'Choose where buses stop along this road.', 'เลือกตำแหน่งป้ายรถโดยสารบนถนน', 170, 5, 'road', { busStop: 0.78 }),
    tool('oneWay', 'One-way street', 'ถนนเดินรถทางเดียว', 'Allow travel from the road start to its end only.', 'ให้รถเดินทางจากต้นถนนไปปลายถนนเท่านั้น', 130, 6, 'road', { oneWay: true }),
    tool('twoWay', 'Two-way street', 'ถนนสองทิศทาง', 'Restore both directions on this road.', 'คืนการเดินรถทั้งสองทิศทาง', 100, 6, 'road', { oneWay: false, reversed: false }),
    tool('reverse', 'Reverse direction', 'สลับทิศทางเลน', 'Reverse the permitted direction of a one-way street.', 'กลับทิศทางถนนเดินรถทางเดียว', 110, 6, 'road', { oneWay: true }, { operation: 'reverse' }),
    tool('roundabout', 'Roundabout', 'วงเวียน', 'Replace signal phases with yielding circular priority.', 'เปลี่ยนทางแยกเป็นวงเวียนที่ให้ทางรถภายใน', 650, 6, 'node', { roundabout: true, signal: null }),
    tool('protectedTurn', 'Protected turn', 'ไฟเลี้ยวเฉพาะ', 'Configure the share of green time reserved for crossing turns.', 'กำหนดสัดส่วนไฟเขียวสำหรับรถที่เลี้ยวตัดกระแสรถสวน', 160, 7, 'node', { protectedTurn: true, protectedTurnShare: 0.36 }),
    tool('freight', 'Freight route', 'เส้นทางรถบรรทุก', 'Prefer this corridor for commercial vehicle routing.', 'แนะนำให้รถขนส่งใช้เส้นทางนี้', 170, 7, 'road', { freight: true, weightLimit: 60 }),
    tool('heavyBan', 'Weight restriction', 'จำกัดน้ำหนักรถ', 'Route vehicles above 7.5 tonnes elsewhere.', 'ให้รถเกิน 7.5 ตันใช้เส้นทางอื่น', 110, 7, 'road', { weightLimit: 7.5 }),
    tool('loadingBay', 'Loading bay', 'จุดขนถ่ายสินค้า', 'Move freight loading clear of the main traffic lane.', 'ย้ายการขนถ่ายสินค้าออกจากเลนหลัก', 320, 7, 'road', { loadingBay: true }),
    tool('bridge', 'Bridge', 'สร้างสะพาน', 'Cross water on a raised road with validated approaches.', 'สร้างถนนข้ามน้ำพร้อมตรวจความลาดชัน', 1000, 8, 'build', { lanes: 1, speed: 40, elevation: 4, type: 'bridge' }),
    tool('sensor', 'Traffic detector', 'ตัวตรวจจับรถ', 'Detect queues to inform responsive signal control.', 'ตรวจคิวรถเพื่อปรับการควบคุมทางแยก', 180, 9, 'node', { detector: true }),
    tool('adaptiveSignal', 'Adaptive signals', 'ไฟจราจรปรับตามรถ', 'Adjust green allocation to measured approach queues.', 'ปรับไฟเขียวจากความยาวคิวจริง', 430, 9, 'node', { adaptive: true, detector: true, signal: { cycle: 40, green: 0.55, offset: 0 } }),
    tool('greenWave', 'Coordinate signals', 'ประสานไฟเขียว', 'Offset corridor signals using travel time between them.', 'เหลื่อมเวลาไฟตามระยะเดินทางของรถ', 300, 9, 'node', {}, { operation: 'coordinateSignals' }),
    tool('rampMeter', 'Ramp meter', 'ไฟควบคุมทางเข้า', 'Configure the release interval for entering traffic.', 'กำหนดช่วงเวลาปล่อยรถจากทางเข้า', 230, 10, 'road', { rampMeter: 3 }),
    tool('ramp', 'Entrance / exit ramp', 'ทางขึ้นลง', 'Connect junctions with a curved single-lane ramp.', 'เชื่อมทางแยกด้วยทางขึ้นลงโค้งหนึ่งเลน', 700, 10, 'build', { lanes: 1, speed: 50, elevation: 2, type: 'ramp', oneWay: true }),
    tool('frontage', 'Frontage road', 'ถนนคู่ขนาน', 'Keep local trips and slow traffic off the express route.', 'แยกการเดินทางระยะใกล้ออกจากถนนสายด่วน', 550, 10, 'build', { lanes: 1, speed: 35, type: 'frontage' }),
    tool('tunnel', 'Tunnel', 'สร้างอุโมงค์', 'Create a below-grade road with safe approach gradients.', 'สร้างถนนลอดใต้พื้นที่พร้อมตรวจทางเข้าออก', 1300, 11, 'build', { lanes: 1, speed: 35, elevation: -3, type: 'tunnel' }),
    tool('parking', 'Parking access', 'ที่จอดรถ', 'Provide twenty off-street spaces for parking demand.', 'เพิ่มที่จอดนอกถนนยี่สิบช่อง', 350, 12, 'road', { parkingCapacity: 20, parkingAllowed: true }),
    tool('reversible', 'Reversible lane', 'ช่องจราจรสลับทิศ', 'Favor outbound morning traffic and inbound evening traffic.', 'สลับช่องจราจรตามทิศทางเร่งด่วนเช้าเย็น', 380, 13, 'road', { reversible: true }),
    tool('timedRestriction', 'Scheduled access', 'กำหนดเวลาใช้ถนน', 'Set restricted vehicle classes and access hours, including overnight windows.', 'กำหนดประเภทรถและเวลาห้ามใช้ถนน รวมถึงช่วงข้ามคืน', 190, 13, 'road', { timedRestriction: { start: 7, end: 9, heavy: true } }),
    tool('toll', 'Toll / inspection gate', 'ด่านเก็บเงินหรือตรวจ', 'Add a stopping gate to regulate access.', 'เพิ่มด่านที่รถต้องหยุดตรวจหรือชำระเงิน', 250, 14, 'road', { toll: true, electronicToll: false }),
    tool('electronicToll', 'Electronic gate', 'ด่านอิเล็กทรอนิกส์', 'Process eligible vehicles without a full stop.', 'ตรวจผ่านแบบอิเล็กทรอนิกส์โดยไม่ต้องหยุด', 390, 14, 'road', { electronicToll: true, toll: false }),
    tool('overpass', 'Overpass', 'สะพานข้ามแยก', 'Separate crossing streams with an elevated link.', 'แยกกระแสรถที่ตัดกันด้วยสะพาน', 1400, 15, 'build', { lanes: 1, speed: 45, elevation: 6, type: 'overpass' }),
    tool('underpass', 'Underpass', 'ทางลอด', 'Carry a stream beneath conflicting surface traffic.', 'แยกกระแสรถลงใต้ทางแยก', 1500, 16, 'build', { lanes: 1, speed: 40, elevation: -4, type: 'underpass' }),
    tool('interchange', 'Express connector', 'ทางเชื่อมต่างระดับ', 'Join routes with a higher-capacity grade-separated road.', 'เชื่อมเส้นทางด้วยถนนต่างระดับสองเลน', 1850, 18, 'build', { lanes: 2, speed: 60, elevation: 6, type: 'interchange' }),
    tool('multilevel', 'Upper-level link', 'ถนนระดับบน', 'Add a high-level link within the level height limit.', 'สร้างทางเชื่อมชั้นบนภายใต้ข้อจำกัดความสูง', 2000, 20, 'build', { lanes: 2, speed: 50, elevation: 8, type: 'multilevel' })
  ];

  const N = (id, x, z, extra = {}) => ({ id, x, z, y: 0, ...extra });
  const R = (id, a, b, speed = 30, lanes = 1, extra = {}) => ({ id, a, b, speed, lanes, parkingAllowed: true, ...extra });
  const D = (from, to, rate, extra = {}) => ({ from, to, rate, ...extra });
  const boundary = { source: true, sink: true };
  const clone = value => JSON.parse(JSON.stringify(value));
  const corridor = () => ({
    nodes: [N(0, -60, 0, boundary), N(1, -24, 0), N(2, 24, 0), N(3, 60, 0, boundary), N(4, -24, -42, boundary), N(5, 24, -42, boundary)],
    roads: [R(0, 0, 1), R(1, 1, 2), R(2, 2, 3), R(3, 4, 1), R(4, 2, 5)],
    demand: [D(0, 3, 9), D(3, 0, 4), D(4, 3, 3), D(3, 5, 2)]
  });
  const cross = () => ({
    nodes: [N(0, -60, 0, boundary), N(1, 0, 0), N(2, 60, 0, boundary), N(3, 0, -48, boundary), N(4, 0, 48, boundary)],
    roads: [R(0, 0, 1), R(1, 1, 2), R(2, 3, 1), R(3, 1, 4)],
    demand: [D(0, 2, 9), D(2, 0, 4), D(3, 4, 5), D(4, 2, 3)]
  });
  const grid = () => {
    const nodes = [], roads = [];
    [-44, 0, 44].forEach((z, row) => [-60, -22, 22, 60].forEach((x, col) => nodes.push(N(row * 4 + col, x, z, col === 0 || col === 3 ? boundary : {}))));
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) roads.push(R(roads.length, row * 4 + col, row * 4 + col + 1));
    for (let row = 0; row < 2; row++) for (let col = 1; col < 3; col++) roads.push(R(roads.length, row * 4 + col, (row + 1) * 4 + col));
    return { nodes, roads, demand: [D(4, 7, 12), D(7, 4, 5), D(0, 11, 4), D(8, 3, 4), D(3, 8, 2)] };
  };
  const ring = () => ({
    nodes: [N(0, -60, -20, boundary), N(1, -28, -20), N(2, 28, -20), N(3, 60, -20, boundary), N(4, 28, 25), N(5, -28, 25), N(6, -60, 25, boundary), N(7, 60, 25, boundary)],
    roads: [R(0, 0, 1), R(1, 1, 2), R(2, 2, 3), R(3, 2, 4), R(4, 4, 5), R(5, 5, 1), R(6, 6, 5), R(7, 4, 7)],
    demand: [D(0, 7, 10), D(6, 3, 6), D(3, 6, 5), D(7, 0, 4)]
  });
  const highway = () => {
    const q = corridor();
    q.nodes[4].x = -52; q.nodes[4].z = -44; q.nodes[5].x = 52; q.nodes[5].z = 44;
    q.roads = [R(0, 0, 1, 70, 2), R(1, 1, 2, 70, 1), R(2, 2, 3, 70, 2), R(3, 4, 1, 40, 1, { control: [-20, -35], oneWay: true, yield: true, type: 'ramp' }), R(4, 2, 5, 40, 1, { control: [20, 35], oneWay: true, type: 'ramp' })];
    q.demand = [D(0, 3, 15), D(3, 0, 7), D(4, 3, 8), D(0, 5, 5)];
    return q;
  };
  const interchange = () => {
    const q = highway();
    q.nodes.push(N(6, 0, -49, { ...boundary, y: 7 }), N(7, 0, -19, { y: 7 }), N(8, 0, 19, { y: 7 }), N(9, 0, 49, { ...boundary, y: 7 }));
    q.roads.push(R(5, 6, 7, 60, 2, { type: 'overpass' }), R(6, 7, 8, 60, 2, { type: 'overpass' }), R(7, 8, 9, 60, 2, { type: 'overpass' }), R(8, 1, 7, 30, 1, { control: [-14, -8], oneWay: true, type: 'ramp' }), R(9, 8, 2, 30, 1, { control: [14, 8], oneWay: true, type: 'ramp' }));
    q.demand.push(D(6, 9, 13), D(9, 6, 5), D(0, 6, 5), D(6, 3, 4));
    return q;
  };

  const base = (id, en, th, theme, layout, budget, description, descriptionTh, hint, hintTh) => ({
    id, name: L(en, th), theme, description: L(description, descriptionTh), hint: L(hint, hintTh), seed: 39113 + id * 7919,
    units: { speed: 'km/h', demand: 'vehicles/minute' }, drivingSide: 'left', budget,
    unlocks: G.TOOLS.filter(t => t.unlock <= id).map(t => t.id),
    targets: { throughput: 63, maxDelay: 45, maxQueue: 16, minCompleted: 35, evaluationTime: 360 },
    constraints: { maxLanes: 3, maxSpeed: 60, maxGradient: 0.18, maxBridgeHeight: 8, protectedRoads: [], protectedAreas: [], forbiddenAreas: [], maxFootprint: 2600 },
    environment: { width: 128, depth: 108, architecture: theme, buildingDensity: 0.55, vegetation: 0.65, weather: 'clear', landmarks: [], districts: [] },
    startHour: 6.5, clockMinutesPerSecond: 2, validation: { status: 'candidate', duration: 360, warmup: 30, note: 'Solution candidates require deterministic headless verification.' },
    solutions: [], ...layout
  });
  const edit = (roadId, changes) => ({ kind: 'road', id: roadId, changes });
  const nodeEdit = (nodeId, changes) => ({ kind: 'node', id: nodeId, changes });
  const add = (a, b, changes) => ({ kind: 'build', a, b, changes });
  const solution = (name, cost, edits) => ({ name, cost, edits, verified: false });
  const levels = [];
  let p;

  p = base(1, 'A Better Morning', 'เช้าที่คล่องตัว', 'residential', corridor(), 850,
    'A narrow neighborhood link holds up the morning commute. Find the bottleneck and let the queue unwind.',
    'ถนนคอขวดกลางชุมชนทำให้รถติดตอนเช้า หาเหตุและค่อย ๆ คลายคิวรถ',
    'Inspect the middle road. Its 15 km/h limit and stop control constrain the whole corridor.',
    'ลองดูถนนช่วงกลาง ความเร็ว 15 กม./ชม. และป้ายหยุดทำให้รถทั้งสายช้า');
  p.roads[1].speed = 15; p.roads[1].stop = true; p.roads[0].lanes = 2; p.roads[2].lanes = 2;
  p.targets = { throughput: 85, maxDelay: 14, maxQueue: 8, minCompleted: 35, evaluationTime: 360 };
  p.unlocks.push('yield');
  p.environment.landmarks = [{ type: 'housing', x: -5, z: 29, width: 22, depth: 17, label: 'BANGSAEN' }];
  p.solutions = [solution('Steady priority corridor', 105, [edit(1, { speed: 35, stop: false, yield: true })]), solution('A wider neighborhood link', 385, [edit(1, { speed: 30, lanes: 2, stop: false, yield: true })])];
  levels.push(p);

  p = base(2, 'Morning Bell', 'ก่อนเสียงกริ่ง', 'school', cross(), 1100,
    'School buses and parents arrive together. Protect the crossing while keeping the school gate accessible.',
    'รถโรงเรียนและผู้ปกครองมาพร้อมกัน ดูแลทางข้ามและการเข้าถึงหน้าโรงเรียน',
    'Balance the signal. A protected pedestrian phase reduces conflicts; leave room for the bus queue.',
    'ปรับสัดส่วนไฟเขียวและช่วงคนข้าม พร้อมเผื่อพื้นที่คิวรถโรงเรียน');
  p.nodes[1].signal = { cycle: 50, green: 0.24, offset: 0 }; p.nodes[1].crossing = true; p.nodes[1].pedestrianPhase = 10;
  p.roads.forEach(r => r.speed = 20); p.roads[1].busStop = 0.38; p.roads[1].parkingAllowed = true;
  p.constraints.maxSpeed = 30; p.constraints.maxLanes = 2; p.constraints.protectedAreas = [{ x: 29, z: -28, width: 29, depth: 22 }];
  p.environment.landmarks = [{ type: 'school', x: 29, z: -28, width: 29, depth: 22, label: 'BELL SCHOOL' }];
  p.demand = [D(0, 2, 11), D(2, 0, 4), D(3, 2, 5), D(4, 2, 4)];
  Object.assign(p.targets, { throughput: 65, maxDelay: 70, maxQueue: 12 });
  p.solutions = [solution('A fair school phase', 240, [nodeEdit(1, { signal: { cycle: 32, green: 0.6, offset: 0 }, crossing: true, pedestrianPhase: 6 })]), solution('Shorter cycle and extra storage', 520, [nodeEdit(1, { signal: { cycle: 30, green: 0.65, offset: 0 }, crossing: true, pedestrianPhase: 6 }), edit(0, { lanes: 2 })])];
  levels.push(p);

  p = base(3, 'The Curbside Problem', 'ปัญหาข้างทาง', 'commercial', corridor(), 1150,
    'Taxis stop outside the market, sending a wave of brake lights back through the neighborhood.',
    'แท็กซี่จอดหน้าตลาดทำให้ไฟเบรกส่งต่อย้อนไปถึงชุมชน',
    'Moving a pickup off the carriageway can be cheaper than widening an entire street.',
    'ย้ายจุดรับส่งออกจากเลน อาจคุ้มกว่าขยายถนนทั้งสาย');
  p.roads[1].taxiStop = 0.47; p.roads[1].speed = 25; p.roads[1].parkingAllowed = true;
  p.environment.buildingDensity = 0.8; p.environment.landmarks = [{ type: 'retail', x: 2, z: 28, width: 30, depth: 19, label: 'TALAD MARKET' }];
  p.demand[0].rate = 12; p.demand[2].rate = 5;
  Object.assign(p.targets, { throughput: 68, maxDelay: 52 });
  p.solutions = [solution('Give pickups a home', 360, [edit(1, { taxiBay: true, parkingAllowed: false })]), solution('Pickup bay and free-flow approach', 585, [edit(1, { taxiBay: true, lanes: 2, speed: 35 })])];
  levels.push(p);

  p = base(4, 'Merge, Gently', 'รวมเลนอย่างนุ่มนวล', 'highway', highway(), 1300,
    'Two fast lanes squeeze into one just as an entrance ramp joins. Smooth out the merge.',
    'ถนนสองเลนหดเหลือเลนเดียวตรงที่ทางเข้ามาบรรจบ แก้จุดรวมรถให้ลื่นไหล',
    'The downstream road needs enough capacity before you accelerate the entrance ramp.',
    'เพิ่มความจุถนนปลายทางก่อนเร่งรถจากทางขึ้น');
  p.constraints.maxSpeed = 90; p.environment.buildingDensity = 0.22; p.environment.vegetation = 0.8;
  p.roads[1].speed = 45; p.roads[3].stop = true;
  p.targets.throughput = 60; p.targets.maxDelay = 75; p.targets.minCompleted = 50;
  p.solutions = [solution('Matching downstream lanes', 340, [edit(1, { lanes: 2 }), edit(3, { stop: false, yield: true })]), solution('A separate through route', 320, [add(0, 2, { lanes: 1, speed: 50, control: [-18, 32] })])];
  levels.push(p);

  p = base(5, 'Room for the Bus', 'ที่ทางของรถเมล์', 'commercial', corridor(), 1450,
    'The bus route is reliable until it reaches the busiest stop. Make transit a useful part of the solution.',
    'รถเมล์มาตรงเวลาจนถึงป้ายที่คับคั่ง จัดระบบให้รถโดยสารช่วยแก้ปัญหา',
    'Compare a bus bay with a dedicated lane. A bay preserves through capacity while passengers board.',
    'เปรียบเทียบช่องจอดเว้ากับเลนรถเมล์ ให้รถอื่นผ่านได้ระหว่างรับคน');
  p.roads[1].busStop = 0.48; p.roads[1].speed = 30; p.roads[3].busStop = 0.35;
  p.demand[0].rate = 13; p.environment.landmarks = [{ type: 'transit', x: -4, z: 29, width: 27, depth: 16, label: 'CITY LINE' }];
  p.targets.busReliability = 65;
  p.solutions = [solution('Two unobstructed stops', 600, [edit(1, { busBay: true }), edit(3, { busBay: true })]), solution('Priority corridor', 640, [edit(1, { lanes: 2, busLane: true }), edit(3, { busBay: true })])];
  levels.push(p);

  p = base(6, 'Streets With History', 'ถนนในวันวาน', 'historic', ring(), 1550,
    'The old town has little room to grow. Reorganize the streets without demolishing the historic center.',
    'เมืองเก่าไม่มีพื้นที่ขยาย จัดทิศทางถนนโดยรักษาศูนย์กลางประวัติศาสตร์',
    'A clockwise one-way circulation can reduce head-on conflicts while preserving every destination.',
    'ลองวงทางเดียวรอบเมืองเพื่อลดการตัดกัน และตรวจว่าทุกปลายทางยังเข้าถึงได้');
  p.roads.forEach(r => r.speed = 25); p.nodes[1].signal = { cycle: 55, green: 0.25, offset: 0 }; p.nodes[4].signal = { cycle: 55, green: 0.25, offset: 5 };
  p.constraints.maxLanes = 2; p.constraints.maxSpeed = 30; p.constraints.protectedAreas = [{ x: 0, z: 3, width: 36, depth: 26 }];
  p.environment.landmarks = [{ type: 'historic', x: 0, z: 3, width: 31, depth: 22, label: 'OLD TOWN' }];
  p.targets.maxDelay = 55;
  p.solutions = [solution('Gentler junction cycles', 180, [nodeEdit(1, { signal: { cycle: 28, green: 0.55, offset: 0 } }), nodeEdit(4, { signal: { cycle: 28, green: 0.55, offset: 10 } })]), solution('Two yielding squares', 1300, [nodeEdit(1, { signal: null, roundabout: true }), nodeEdit(4, { signal: null, roundabout: true })])];
  levels.push(p);

  p = base(7, 'Shift Change', 'เวลาเปลี่ยนกะ', 'industrial', corridor(), 1750,
    'Workers and freight share a road lined with loading docks. Separate the delays without stranding heavy vehicles.',
    'พนักงานและรถขนส่งใช้ถนนเดียวกัน จัดจุดขนถ่ายโดยไม่ตัดเส้นทางรถหนัก',
    'Give through freight a separate route along the southern verge. Keep the loading docks accessible.',
    'แยกรถขนส่งผ่านทางไปถนนด้านใต้ โดยยังรักษาการเข้าถึงท่าขนถ่าย');
  p.roads.push(R(5, 4, 5, 25, 1, { weightLimit: 7.5 })); p.roads[1].loadingStop = 0.55; p.roads[1].speed = 25;
  p.demand = [D(0, 3, 11), D(3, 0, 6), D(4, 3, 5), D(3, 5, 4)];
  p.environment.buildingDensity = 0.5; p.environment.vegetation = 0.25; p.environment.landmarks = [{ type: 'warehouse', x: 1, z: 30, width: 38, depth: 23, label: 'NORTH WORKS' }];
  p.constraints.maxSpeed = 50; p.targets.freightAccess = true;
  p.solutions = [solution('A clear freight corridor', 490, [edit(1, { loadingBay: true, freight: true, weightLimit: 60 })]), solution('Separate through freight from dock traffic', 320, [add(0, 3, { lanes: 1, speed: 35, control: [0, 28] })])];
  levels.push(p);

  p = base(8, 'Across the Canal', 'อีกฝั่งคลอง', 'coastal', corridor(), 2350,
    'One bridge carries almost every trip across the canal. Space on the banks is limited.',
    'รถแทบทุกคันต้องใช้สะพานเดียวข้ามคลอง พื้นที่สองฝั่งมีจำกัด',
    'Improve the existing crossing or connect the northern junctions with a second bridge.',
    'ปรับปรุงสะพานเดิม หรือเชื่อมทางแยกด้านเหนือด้วยสะพานที่สอง');
  p.roads[1].elevation = 3; p.roads[1].type = 'bridge'; p.roads[1].speed = 15;
  p.environment.water = { axis: 'z', position: 0, width: 15 }; p.environment.buildingDensity = 0.4;
  p.constraints.maxBridgeHeight = 6; p.constraints.protectedRoads = [1]; p.constraints.maxGradient = 0.24;
  p.demand[0].rate = 13; p.demand[2].rate = 6; p.demand.push(D(4, 5, 5));
  Object.assign(p.targets, { throughput: 80, maxDelay: 30 });
  p.solutions = [solution('Improve the existing bridge', 325, [edit(1, { lanes: 2, speed: 35 })]), solution('Northern crossing', 1045, [add(4, 5, { lanes: 1, speed: 35, elevation: 3, type: 'bridge' }), edit(1, { speed: 30 })])];
  levels.push(p);

  p = base(9, 'A Green Wave', 'คลื่นไฟเขียว', 'commercial', corridor(), 1800,
    'Drivers stop at every light. Coordinate the arterial instead of asking everyone to drive faster.',
    'รถเจอไฟแดงทุกแยก ประสานไฟจราจรให้รถผ่านต่อเนื่อง',
    'At 35 km/h, the 48-metre gap takes about five seconds. Try a matching offset.',
    'ที่ 35 กม./ชม. ระยะ 48 เมตรใช้เวลาราวห้าวินาที ลองตั้งไฟเหลื่อมกัน');
  p.roads.forEach(r => r.speed = 35); p.nodes[1].signal = { cycle: 46, green: 0.25, offset: 0 }; p.nodes[2].signal = { cycle: 46, green: 0.25, offset: 23 };
  p.demand[0].rate = 15; p.demand[1].rate = 8; p.environment.buildingDensity = 0.85;
  p.demand.forEach(d => d.rate *= 0.7); Object.assign(p.targets, { throughput: 62, maxDelay: 65 });
  p.solutions = [solution('Five-second progression', 180, [nodeEdit(1, { signal: { cycle: 34, green: 0.65, offset: 0 } }), nodeEdit(2, { signal: { cycle: 34, green: 0.65, offset: 5 } })]), solution('Demand-responsive corridor', 860, [nodeEdit(1, { adaptive: true, detector: true, signal: { cycle: 36, green: 0.6, offset: 0 } }), nodeEdit(2, { adaptive: true, detector: true, signal: { cycle: 36, green: 0.6, offset: 5 } })])];
  levels.push(p);

  p = base(10, 'Last Exit', 'ก่อนทางออก', 'highway', highway(), 2250,
    'The ramp queue reaches the local street while a weaving bottleneck slows the expressway.',
    'คิวทางขึ้นยาวถึงถนนท้องถิ่น ขณะรถเปลี่ยนเลนทำให้ทางด่วนชะลอ',
    'Meter the entrance only after fixing downstream capacity. Local trips can use a frontage route.',
    'แก้ความจุปลายทางก่อนใช้ไฟคุมทางขึ้น และแยกทริประยะใกล้ไปถนนคู่ขนาน');
  p.constraints.maxSpeed = 90; p.demand[2].rate = 12; p.roads[3].speed = 60; p.roads[1].speed = 55;
  p.targets.throughput = 55; p.targets.maxDelay = 85; p.targets.minCompleted = 55; p.environment.buildingDensity = 0.2;
  p.solutions = [solution('A separate through route', 320, [add(0, 2, { lanes: 1, speed: 50, control: [-18, 32] })]), solution('Through route and metered entrance', 595, [add(0, 2, { lanes: 1, speed: 50, control: [-18, 32] }), edit(3, { rampMeter: 3, speed: 35 })])];
  levels.push(p);

  p = base(11, 'Hill Country', 'ถนนบนไหล่เขา', 'mountain', {
    nodes: [N(0, -60, 35, boundary), N(1, -28, 30, { y: 1.5 }), N(2, 20, 25, { y: 3 }), N(3, 25, -14, { y: 4 }), N(4, -27, -20, { y: 5 }), N(5, -30, -48, { ...boundary, y: 6 }), N(6, 60, -15, { ...boundary, y: 4 })],
    roads: [R(0, 0, 1, 35), R(1, 1, 2, 25, 1, { control: [-4, 48] }), R(2, 2, 3, 20, 1, { control: [53, 8] }), R(3, 3, 4, 25, 1, { control: [-1, -36] }), R(4, 4, 5, 30), R(5, 3, 6, 30)],
    demand: [D(0, 5, 9), D(5, 0, 4), D(0, 6, 5), D(6, 5, 3)]
  }, 2700, 'Slow freight and sharp bends produce long platoons. Respect the slopes and the forest.',
    'รถหนักกับโค้งหักศอกทำให้รถสะสม ต้องเคารพความลาดชันและแนวป่า',
    'Provide passing space on the long sections; keep the hairpin calm. A direct tunnel is expensive but useful.',
    'เพิ่มพื้นที่แซงบนช่วงยาวและชะลอที่โค้ง ทางลอดตรงมีราคาแต่ช่วยลดระยะได้');
  p.constraints.maxGradient = 0.13; p.constraints.maxSpeed = 45; p.constraints.maxLanes = 2; p.environment.terrain = 'mountain'; p.environment.vegetation = 1; p.environment.buildingDensity = 0.15;
  p.environment.landmarks = [{ type: 'lodge', x: -9, z: 0, width: 16, depth: 12, label: 'HIGH PASS' }];
  Object.assign(p.targets, { throughput: 78, maxDelay: 24 });
  p.solutions = [solution('Two passing sections', 560, [edit(1, { lanes: 2 }), edit(3, { lanes: 2 })]), solution('A safer direct connection', 1345, [add(1, 4, { lanes: 1, speed: 35, type: 'tunnel', elevation: -0.8 }), edit(2, { speed: 25 })])];
  levels.push(p);

  p = base(12, 'Arrivals', 'เที่ยวบินขาเข้า', 'airport', ring(), 2400,
    'A flight bank sends taxis, coaches and private cars to the same terminal curb.',
    'เที่ยวบินลงพร้อมกันทำให้แท็กซี่ รถโค้ช และรถส่วนตัวแย่งพื้นที่หน้าอาคาร',
    'A short road along the eastern perimeter lets through traffic avoid the terminal curb altogether.',
    'ถนนสั้นตามขอบฝั่งตะวันออกช่วยให้รถผ่านทางไม่ต้องอ้อมจุดรับส่งหน้าอาคาร');
  p.roads[1].taxiStop = 0.35; p.roads[1].busStop = 0.65; p.roads[4].parkingAllowed = true;
  p.demand[0].rate = 14; p.demand[1].rate = 9; p.environment.landmarks = [{ type: 'airport', x: 0, z: 2, width: 40, depth: 22, label: 'TERMINAL 1' }];
  p.constraints.maxBridgeHeight = 4; p.constraints.maxSpeed = 40;
  Object.assign(p.targets, { throughput: 70, maxDelay: 60 });
  p.solutions = [solution('Eastern terminal access', 320, [add(3, 7, { lanes: 1, speed: 40, control: [60, 2.5] })]), solution('Two perimeter connections', 640, [add(3, 7, { lanes: 1, speed: 40, control: [60, 2.5] }), add(0, 6, { lanes: 1, speed: 40, control: [-60, 2.5] })])];
  levels.push(p);

  p = base(13, 'After the Final Whistle', 'หลังเสียงนกหวีด', 'stadium', grid(), 2800,
    'Thousands leave the stadium in one direction. Prepare a reversible corridor without losing access to the district.',
    'คนออกจากสนามพร้อมกันในทิศเดียว เตรียมเส้นทางขากลับโดยไม่ตัดการเข้าถึงย่าน',
    'The event creates bus, taxi and delivery stops across the district. Clear those curbs before extending green times.',
    'งานใหญ่ทำให้มีรถเมล์ แท็กซี่ และรถส่งของจอดหลายจุด จัดข้างทางก่อนเพิ่มเวลาไฟเขียว');
  p.startHour = 17.5; p.nodes[5].signal = { cycle: 52, green: 0.25, offset: 0 }; p.nodes[6].signal = { cycle: 52, green: 0.25, offset: 20 };
  p.nodes[5].crossing = true; p.nodes[6].crossing = true;
  p.demand = [D(0, 7, 12), D(8, 7, 13), D(4, 11, 9), D(7, 0, 3)];
  p.environment.landmarks = [{ type: 'stadium', x: 0, z: 23, width: 28, depth: 23, label: 'NIGHT MATCH' }];
  p.constraints.maxFootprint = 2200;
  Object.assign(p.targets, { throughput: 90, maxDelay: 65 });
  p.solutions = [solution('Separate event pickup and loading', 2060, [edit(1, { busBay: true }), edit(6, { busBay: true }), edit(11, { busBay: true }), edit(2, { taxiBay: true }), edit(9, { taxiBay: true }), edit(3, { loadingBay: true }), edit(12, { loadingBay: true })]), solution('Responsive event corridor', 1140, [nodeEdit(5, { adaptive: true, detector: true, signal: { cycle: 38, green: 0.65, offset: 0 } }), nodeEdit(6, { adaptive: true, detector: true, signal: { cycle: 38, green: 0.65, offset: 5 } }), edit(5, { lanes: 2 })])];
  levels.push(p);

  p = base(14, 'Freight Gate', 'ประตูขนส่ง', 'port', corridor(), 2950,
    'Inspection queues back up into the port road. Keep container access while improving gate processing.',
    'คิวตรวจรถยาวออกมาขวางถนนท่าเรือ ปรับด่านโดยรักษาเส้นทางตู้คอนเทนเนอร์',
    'An electronic gate removes a stopping bottleneck. Loading bays prevent a second queue beyond it.',
    'ด่านอิเล็กทรอนิกส์ช่วยลดการหยุด และจุดขนถ่ายช่วยไม่ให้เกิดคิวอีกฝั่ง');
  p.roads[1].toll = true; p.roads[1].loadingStop = 0.72; p.roads[1].speed = 20; p.roads[0].lanes = 2; p.roads[2].lanes = 2;
  p.demand = [D(0, 3, 13), D(3, 0, 8), D(4, 3, 6), D(3, 5, 4)];
  p.environment.water = { axis: 'x', position: 46, width: 17 }; p.environment.vegetation = 0.12; p.environment.landmarks = [{ type: 'crane', x: -31, z: 31, width: 22, depth: 18, label: 'EAST PORT' }, { type: 'warehouse', x: 25, z: 28, width: 30, depth: 20 }];
  p.targets.freightAccess = true; p.constraints.maxSpeed = 40;
  Object.assign(p.targets, { throughput: 65, maxDelay: 70 });
  p.solutions = [solution('A continuous freight corridor', 1675, [edit(0, { loadingBay: true }), edit(1, { electronicToll: true, toll: false, loadingBay: true, lanes: 2, speed: 30 }), edit(2, { loadingBay: true })]), solution('A parallel electronic freight gate', 1030, [add(0, 3, { lanes: 1, speed: 30, control: [0, 24], electronicToll: true, loadingBay: true })])];
  levels.push(p);

  p = base(15, 'Island Lifeline', 'เส้นทางชีวิตบนเกาะ', 'coastal', ring(), 3300,
    'Bridge congestion delays access to the island hospital. Preserve an alternative route when incidents occur.',
    'รถติดสะพานทำให้การเข้าโรงพยาบาลช้า รักษาทางสำรองเมื่อเกิดเหตุ',
    'A vehicle has a worn component. Keep the western approach and connecting street clear for recovery, then tune bridge priority.',
    'มีรถที่ชิ้นส่วนสึกหรอ เตรียมทางเข้าฝั่งตะวันตกและถนนเชื่อมให้รถกู้ภัยผ่าน แล้วปรับสิทธิ์ทางสะพาน');
  p.roads[1].type = 'bridge'; p.roads[1].elevation = 3; p.roads[1].speed = 12; p.roads[1].stop = true; p.roads[4].type = 'bridge'; p.roads[4].elevation = 3; p.roads[4].speed = 12; p.roads[4].stop = true;
  p.environment.water = { axis: 'z', position: 0, width: 16 }; p.environment.weather = 'rain'; p.environment.landmarks = [{ type: 'hospital', x: 44, z: 3, width: 22, depth: 18, label: 'ISLAND CARE' }, { type: 'lighthouse', x: -46, z: 41, width: 7, depth: 7 }];
  p.constraints.maxBridgeHeight = 7; p.constraints.maxGradient = 0.25; p.targets.emergencyTime = 30;
  p.incidentScenario = { vehicleOrdinal: 8, distance: 35 };
  Object.assign(p.targets, { throughput: 78, maxDelay: 20, maxQueue: 8 });
  p.solutions = [solution('Preserve a recovery corridor', 1050, [edit(0, { lanes: 2 }), edit(5, { lanes: 2 }), edit(6, { lanes: 2 }), edit(1, { speed: 30, stop: false, yield: true }), edit(4, { speed: 30, stop: false, yield: true })]), solution('Bridge priority without recovery access', 210, [edit(1, { speed: 30, stop: false, yield: true }), edit(4, { speed: 30, stop: false, yield: true })])];
  levels.push(p);

  p = base(16, 'Rain on the Avenue', 'ฝนบนถนนใหญ่', 'commercial', grid(), 3400,
    'Rain lowers grip and visibility while the evening peak fills every approach. Aim for predictable, safe movement.',
    'ฝนลดการยึดเกาะและทัศนวิสัยขณะรถเต็มทุกทาง ควบคุมให้เคลื่อนไหวอย่างปลอดภัย',
    'Adaptive signals and lower approach speeds reduce abrupt braking. Inspect the real queue lengths.',
    'ไฟปรับตามคิวและความเร็วเข้าแยกที่เหมาะสมช่วยลดการเบรกแรง');
  p.startHour = 17; p.environment.weather = 'rain'; p.environment.buildingDensity = 0.9;
  [1, 2, 5, 6, 9, 10].forEach(n => p.nodes[n].signal = { cycle: 54, green: 0.3, offset: n * 8 });
  p.roads.forEach(r => r.speed = 50); p.demand[0].rate = 16; p.demand[1].rate = 10;
  p.targets.safety = 92;
  p.targets.maxDelay = 120; p.targets.throughput = 65;
  p.solutions = [solution('Measured rainy-day control', 1040, [nodeEdit(5, { adaptive: true, detector: true, signal: { cycle: 36, green: 0.65, offset: 0 } }), nodeEdit(6, { adaptive: true, detector: true, signal: { cycle: 36, green: 0.65, offset: 5 } }), edit(3, { speed: 35 }), edit(4, { speed: 35 }), edit(5, { speed: 35 }), edit(10, { speed: 30 })]), solution('Consistent short cycles', 830, [nodeEdit(5, { signal: { cycle: 30, green: 0.65, offset: 0 } }), nodeEdit(6, { signal: { cycle: 30, green: 0.65, offset: 5 } }), edit(4, { lanes: 2, speed: 35 }), edit(10, { lanes: 2, speed: 30 })])];
  levels.push(p);

  p = base(17, 'A Quiet Saturday', 'วันเสาร์ในเมืองเก่า', 'historic', grid(), 2850,
    'Visitors, deliveries and pedestrians crowd protected streets. Create access without turning the square into a motorway.',
    'นักท่องเที่ยว รถส่งของ และคนเดินใช้ถนนเขตอนุรักษ์ร่วมกัน รักษาการเข้าถึงและความสงบ',
    'Peripheral loading and parking keep the center open. Restrict freight only when an alternative remains.',
    'จอดและขนถ่ายรอบนอกช่วยเปิดทางในเมือง ห้ามรถหนักได้เมื่อมีทางอื่นให้ใช้');
  p.startHour = 10; p.weekend = true; p.roads.forEach(r => r.speed = 25);
  p.roads[4].loadingStop = 0.45; p.roads[4].taxiStop = 0.6; p.nodes[5].crossing = true; p.nodes[6].crossing = true;
  p.constraints.maxLanes = 2; p.constraints.maxSpeed = 30; p.constraints.maxFootprint = 1900; p.constraints.protectedAreas = [{ x: 0, z: 22, width: 30, depth: 28 }, { x: 0, z: -23, width: 30, depth: 26 }];
  p.environment.landmarks = [{ type: 'historic', x: 0, z: 22, width: 27, depth: 22, label: 'HERITAGE SQUARE' }];
  Object.assign(p.targets, { throughput: 75, maxDelay: 44 });
  p.solutions = [solution('A useful curbside plan', 930, [edit(4, { loadingBay: true, taxiBay: true }), edit(1, { parkingCapacity: 20 })]), solution('Keep the existing center clear', 825, [edit(4, { loadingBay: true, taxiBay: true, speed: 30 }), edit(3, { parkingAllowed: false }), edit(5, { parkingAllowed: false })])];
  levels.push(p);

  p = base(18, 'Weaving Room', 'พื้นที่เปลี่ยนเลน', 'interchange', interchange(), 4100,
    'Two levels, several destinations and short merging sections make the interchange sensitive to small mistakes.',
    'ถนนสองระดับและจุดรวมเลนสั้นทำให้ทางต่างระดับไวต่อการออกแบบที่ผิดเพียงนิด',
    'A ground-level distributor can pass beneath the existing upper deck. Keep roadside bus stops out of through traffic.',
    'ถนนกระจายรถระดับพื้นลอดใต้ทางเดิมได้ และแยกจุดจอดรถเมล์ออกจากเลนหลัก');
  p.environment.buildingDensity = 0.3; p.constraints.maxBridgeHeight = 12; p.constraints.maxGradient = 0.3; p.constraints.maxSpeed = 90;
  p.targets.minCompleted = 70; p.targets.throughput = 67; p.targets.maxQueue = 20; p.targets.maxDelay = 60;
  p.solutions = [solution('Use the existing grade separation', 920, [add(0, 2, { lanes: 1, speed: 50, control: [-18, 32] }), edit(1, { busBay: true }), edit(6, { busBay: true })]), solution('A separate through route', 320, [add(0, 2, { lanes: 1, speed: 50, control: [-18, 32] })])];
  levels.push(p);

  p = base(19, 'The Night Shift', 'กะกลางคืน', 'industrial', ring(), 3600,
    'Freight still moves after dark. Fog and a busy hospital connection put reliability ahead of raw speed.',
    'การขนส่งยังทำงานกลางคืน หมอกและเส้นทางโรงพยาบาลทำให้ความแน่นอนสำคัญกว่าความเร็ว',
    'Separate through freight with a northern distributor. Keep the loading streets and hospital connection accessible.',
    'แยกรถบรรทุกผ่านทางไปถนนด้านเหนือ และรักษาการเข้าถึงถนนขนถ่ายกับโรงพยาบาล');
  p.startHour = 21; p.environment.weather = 'fog'; p.environment.vegetation = 0.2; p.roads[1].loadingStop = 0.5; p.roads[4].loadingStop = 0.4;
  p.nodes[4].signal = { cycle: 60, green: 0.2, offset: 0 }; p.environment.landmarks = [{ type: 'hospital', x: 43, z: 3, width: 20, depth: 19, label: 'NIGHT CARE' }, { type: 'warehouse', x: -4, z: 3, width: 30, depth: 21 }];
  p.demand = [D(0, 3, 12), D(6, 7, 8), D(3, 0, 7), D(7, 6, 6)]; p.targets.emergencyTime = 100; p.targets.throughput = 70; p.targets.maxDelay = 50;
  p.solutions = [solution('Northern night-freight distributor', 320, [add(0, 3, { lanes: 1, speed: 45, control: [0, -44] })]), solution('Distributor with separate loading', 960, [add(0, 3, { lanes: 1, speed: 40, control: [0, -44] }), edit(1, { loadingBay: true }), edit(4, { loadingBay: true })])];
  levels.push(p);

  p = base(20, 'A Living Metropolis', 'มหานครที่มีชีวิต', 'interchange', interchange(), 6000,
    'Bring every lesson together: commuters, freight, transit, an elevated corridor and changing demand throughout the day.',
    'รวมทุกบทเรียน ทั้งรถคนทำงาน รถสินค้า รถโดยสาร ถนนยกระดับ และความต้องการตลอดวัน',
    'Connect the southern neighborhood directly to the eastern junction. The upper-deck gate is another bottleneck.',
    'เชื่อมชุมชนด้านใต้เข้าทางแยกฝั่งตะวันออกโดยตรง และตรวจคอขวดที่ด่านบนทางยกระดับ');
  p.nodes.push(N(10, -36, 42, boundary), N(11, 36, -42, boundary)); p.roads.push(R(10, 10, 1, 35), R(11, 2, 11, 35));
  p.roads[10].busStop = 0.5; p.roads[11].taxiStop = 0.45; p.roads[1].loadingStop = 0.6; p.roads[6].toll = true;
  p.demand.push(D(10, 11, 8), D(11, 10, 6), D(10, 9, 4));
  p.demand.forEach(d => d.rate *= 0.7);
  p.environment.buildingDensity = 0.7; p.environment.landmarks = [{ type: 'office', x: -38, z: -29, width: 15, depth: 17, label: 'GRIDLOCK' }, { type: 'hospital', x: 40, z: 27, width: 20, depth: 20 }];
  p.constraints.maxSpeed = 90; p.constraints.maxBridgeHeight = 14; p.constraints.maxGradient = 0.3; p.constraints.maxFootprint = 4500;
  p.targets = { throughput: 67, maxDelay: 62, maxQueue: 16, minCompleted: 110, evaluationTime: 360, emergencyTime: 100, busReliability: 65, safety: 90 };
  p.solutions = [solution('A curved southern distributor', 710, [add(2, 10, { lanes: 1, speed: 50, control: [7.763096264719881, 40.66156609245697] }), edit(6, { electronicToll: true, toll: false })]), solution('A direct southern distributor', 710, [add(2, 10, { lanes: 1, speed: 50, control: [-6, 21] }), edit(6, { electronicToll: true, toll: false })])];
  levels.push(p);

  // Authored engineering corridors keep future connections buildable. They are
  // vacant land, not existing roads, and never participate in routing or scoring.
  for (const level of levels) {
    const widened = new Map(), reserved = [];
    for (const plan of level.solutions) for (const action of plan.edits) {
      if (action.kind === 'build') {
        const road = { id: -1000 - reserved.length, a: action.a, b: action.b, lanes: 1, speed: 30, ...clone(action.changes) };
        if (!reserved.some(r => r.a === road.a && r.b === road.b && JSON.stringify(r.control) === JSON.stringify(road.control))) reserved.push(road);
      } else if (action.kind === 'road' && ['lanes', 'busBay', 'taxiBay', 'loadingBay'].some(key => key in action.changes)) {
        const original = level.roads.find(r => r.id === action.id);
        if (!original) continue;
        const road = widened.get(action.id) || clone(original);
        road.lanes = Math.max(road.lanes || 1, action.changes.lanes || 1);
        for (const key of ['busBay', 'taxiBay', 'loadingBay']) if (action.changes[key]) road[key] = true;
        widened.set(action.id, road);
      }
    }
    level.environment.reservedRoads = reserved.concat([...widened.values()]);
  }
  G.LEVELS = levels;
  G.getLevel = id => clone(levels.find(level => level.id === Number(id)) || levels[0]);
  G.availableTools = (levelId, fullAccess = false) => G.TOOLS.filter(t => fullAccess || t.unlock <= levelId || (levels[levelId - 1] && levels[levelId - 1].unlocks.includes(t.id)));
  G.assessLevel = function (level, metrics, options = {}) {
    const target = level.targets || {}, objectives = [], checks = {};
    const addObjective = (key, en, th, current, goal, operator) => {
      if (goal === undefined || goal === null) return;
      const finite = Number.isFinite(current), pass = finite && (operator === '>=' ? current >= goal : current <= goal);
      checks[key] = pass; objectives.push({ key, label: L(en, th), current, target: goal, operator, pass });
    };
    addObjective('throughput', 'Completed journeys', 'การเดินทางที่สำเร็จ', metrics.throughput, target.throughput, '>=');
    addObjective('delay', 'Average delay', 'เวลารอเฉลี่ย', metrics.avgDelay, target.maxDelay, '<=');
    addObjective('queue', 'Longest queue', 'คิวที่ยาวที่สุด', metrics.maxQueue, target.maxQueue, '<=');
    addObjective('minimumTrips', 'Completed trips', 'จำนวนเที่ยวที่สำเร็จ', metrics.completed, target.minCompleted, '>=');
    addObjective('busReliability', 'Bus reliability', 'ความตรงเวลารถโดยสาร', metrics.busReliability, target.busReliability, '>=');
    addObjective('emergencyTime', 'Emergency response', 'เวลาเข้าถึงเหตุฉุกเฉิน', metrics.emergencyTime, target.emergencyTime, '<=');
    addObjective('safety', 'Safe journeys', 'ความปลอดภัย', metrics.safety, target.safety, '>=');
    addObjective('unserved', 'Trips without a route', 'เที่ยวที่ไม่มีเส้นทาง', metrics.unserved, 0, '<=');
    const elapsed = Number(options.time ?? metrics.time ?? 0), required = Number(target.evaluationTime || 360);
    const ready = elapsed + 1e-6 >= required, initialBudget = Number(options.initialBudget ?? level.budget), budget = Number(options.budget ?? level.budget);
    checks.budget = Number.isFinite(budget) && Number.isFinite(initialBudget) && initialBudget >= 0 && budget >= 0 && (options.assisted === true || budget <= initialBudget + 0.001);
    checks.conservation = metrics.conserved === true;
    const passed = ready && Object.values(checks).every(Boolean);
    const safety = Number(metrics.safety ?? 100), ratio = initialBudget > 0 ? budget / initialBudget : 0;
    let stars = passed ? 1 : 0;
    if (passed && ratio >= 0.25 && safety >= 95) stars = 2;
    if (passed && ratio >= 0.5 && safety >= 98 && Number(metrics.accidents || 0) === 0) stars = 3;
    return { ready, passed, stars, checks, objectives, elapsed, required, remaining: Math.max(0, required - elapsed), assisted: !!options.assisted };
  };
})(globalThis.GRIDLOCK ||= {});
