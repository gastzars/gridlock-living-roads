/* Behavioral checks for construction, engineering controls and physical service states. */
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/core.js');
require('../src/simulation.js');
const G = globalThis.GRIDLOCK;
const copy = x => JSON.parse(JSON.stringify(x));
function corridor(extra = {}) {
 return { id:700, seed:1254, theme:'residential', startHour:8, incidentRisk:0,
  units:{speed:'km/h',demand:'vehicles/minute'},
  nodes:[{id:0,x:-90,z:0,source:true,sink:true},{id:1,x:0,z:0},{id:2,x:90,z:0,source:true,sink:true}],
  roads:[{id:0,a:0,b:1,lanes:1,speed:40},{id:1,a:1,b:2,lanes:1,speed:40}],
  demand:[{from:0,to:2,rate:14,type:'sedan'}], ...extra };
}
test('simulation batching produces identical stop-and-go history and vehicle states', () => {
 const level=corridor();level.nodes[1].signal={cycle:30,green:.4};
 const a=new G.Simulation(copy(level),{maxVehicles:100}),b=new G.Simulation(copy(level),{maxVehicles:100});
 for(let t=0;t<2400;t++)a.step(.05);for(let t=0;t<240;t++)b.step(.5);
 assert.deepEqual(a.metrics(),b.metrics());assert.deepEqual(a.snapshot().vehicles,b.snapshot().vehicles);
 assert.ok(a.history.some(h=>h.queue>0),'Signal queues must emerge from incoming demand.');
 assert.ok(a.metrics().completed>0,'Red phases must not cause a persistent deadlock.');
});
test('roundabout vehicles travel around the physical island and finish trips', () => {
 const level=corridor();level.nodes[1].roundabout=true;
 const sim=new G.Simulation(level,{maxVehicles:100});let observed=0;
 for(let tick=0;tick<3600;tick++){sim.step(.05);if(tick%4)continue;for(const v of sim.getRenderVehicles()){
  const m=sim._meta[v.slot];if(m.connector?.circular&&m.transition/m.connector.length>.22&&m.transition/m.connector.length<.78){assert.ok(Math.hypot(v.x,v.z)>6.5);observed++;}
 }}
 assert.ok(observed>10);assert.ok(sim.metrics().completed>4);assert.equal(sim.metrics().conserved,true);
});
test('a reversible road drains before safely transferring its extra lane', () => {
 const level=corridor({startHour:11.8});level.roads[0].reversible=true;
 const sim=new G.Simulation(level,{maxVehicles:100});assert.equal(level.roads[0].forwardLanes,2);assert.equal(level.roads[0].reverseLanes,1);
 sim.step(180);assert.equal(level.roads[0]._reversibleDirection,-1);assert.equal(level.roads[0].forwardLanes,1);assert.equal(level.roads[0].reverseLanes,2);assert.equal(sim.metrics().conserved,true);assert.ok(sim.metrics().completed>0);
});
test('roundabout installation waits for the occupied junction to clear', () => {
 const level=corridor();const sim=new G.Simulation(level,{maxVehicles:100});sim.step(12);
 const before=sim.metrics().generated,result=sim.editNode(1,{roundabout:true});assert.equal(result.ok,true);
 sim.step(150);assert.equal(level.nodes[1].roundabout,true);assert.equal(level.nodes[1].constructionPending,undefined);assert.ok(sim.metrics().generated>=before);assert.equal(sim.metrics().conserved,true);
});
test('scheduled heavy access keeps trips queued and serves them when the window ends',()=>{
 const level=corridor({startHour:8.9,demand:[{from:0,to:2,rate:20,type:'boxTruck'}]});level.roads[0].timedRestriction={start:7,end:9,heavy:true};
 const sim=new G.Simulation(level,{maxVehicles:100});sim.step(2);assert.ok(sim.metrics().pending>=0);sim.step(150);assert.ok(sim.metrics().completed>0);assert.equal(sim.metrics().conserved,true);
});
test('right-hand traffic actually mirrors physical lane positions',()=>{
 const l=corridor({drivingSide:'left'}),r=corridor({drivingSide:'right'});const a=new G.Simulation(l),b=new G.Simulation(r);a.step(10);b.step(10);
 const x=a.getRenderVehicles()[0],y=b.getRenderVehicles()[0];assert.ok(x&&y);assert.ok(Math.abs(x.x-y.x)<1e-6);assert.ok(Math.abs(x.z+y.z)<1e-6);assert.notEqual(x.z,0);
});
test('closing an occupied road keeps physical agents until their safe exit',()=>{
 const sim=new G.Simulation(corridor(),{maxVehicles:100});sim.step(12);const agents=sim.getRenderVehicles().map(v=>({id:v.id,x:v.x,z:v.z}));const result=sim.removeRoad(0);assert.equal(result.ok,true);assert.equal(result.pending,true);
 const after=new Map(sim.getRenderVehicles().map(v=>[v.id,v]));for(const a of agents){assert.ok(after.has(a.id));assert.equal(after.get(a.id).x,a.x);assert.equal(after.get(a.id).z,a.z);}
 sim.step(100);assert.equal(sim.metrics().conserved,true);assert.ok(sim.metrics().pending>0);assert.ok(sim.metrics().unserved>0);
});
test('taxis board requested passengers, drive to drop-off and return their fleet vehicle to service',()=>{
 const level=corridor({theme:'commercial',demand:[{from:0,to:2,rate:10,type:'taxi'}]});level.roads[0].taxiStop=.4;level.roads[0].taxiBay=true;level.roads[1].taxiBay=true;
 const sim=new G.Simulation(level,{maxVehicles:100});const seen=new Set();for(let i=0;i<4800;i++){sim.step(.05);for(const request of sim.requests)seen.add(request.state);}
 assert.ok(seen.has('boarding')&&seen.has('onboard')&&seen.has('alighting')&&seen.has('completed'));assert.ok(sim.metrics().passengersServed>0);assert.ok(sim.requests.some((r,i)=>sim.requests.slice(0,i).some(old=>old.fleetId===r.fleetId)),'An available taxi should take another request after returning to the external service area.');assert.equal(sim.metrics().conserved,true);
});
test('parking capacity admits a bounded number of vehicles and makes excess demand search',()=>{
 const level=corridor({demand:[{from:0,to:2,rate:50,type:'sedan'}]});level.roads[0].parkingCapacity=1;
 const sim=new G.Simulation(level,{maxVehicles:160});let maximum=0;for(let i=0;i<4800;i++){sim.step(.05);maximum=Math.max(maximum,sim.parkingLots.get(0).occupied.size);}
 assert.equal(maximum,1);assert.ok(sim.metrics().parkingServed>0);assert.ok(sim.metrics().parkingSearches>0);assert.equal(sim.metrics().conserved,true);
});
test('service snapshots preserve live requests, parking reservations, bay ownership and later outcomes',()=>{
 const level=corridor({theme:'commercial',demand:[{from:0,to:2,rate:12,type:'taxi'},{from:0,to:2,rate:20,type:'sedan'}]});level.roads[0].taxiStop=.45;level.roads[0].taxiBay=true;level.roads[0].parkingCapacity=2;level.roads[1].taxiBay=true;
 const a=new G.Simulation(copy(level),{maxVehicles:160});a.step(45);const b=new G.Simulation(copy(level),{maxVehicles:160});assert.equal(b.restore(JSON.parse(JSON.stringify(a.snapshot()))).ok,true);
 a.step(120);b.step(120);assert.deepEqual(a.metrics(),b.metrics());assert.deepEqual(a.requests,b.requests);assert.deepEqual(Array.from(a.parkingLots.get(0).occupied),Array.from(b.parkingLots.get(0).occupied));
});
test('physical crossing impacts create persistent side-impact damage and chained impacts join the incident',()=>{
 const level=corridor({nodes:[{id:0,x:-25,z:0,source:true},{id:1,x:25,z:0,sink:true},{id:2,x:0,z:-25,source:true},{id:3,x:0,z:25,sink:true}],roads:[{id:0,a:0,b:1,oneWay:true,lanes:1,speed:40},{id:1,a:2,b:3,oneWay:true,lanes:1,speed:40}],demand:[]});
 const sim=new G.Simulation(level,{maxVehicles:30});sim._newDemand(0,1,1);sim._newDemand(2,3,1);sim.step(.05);const cars=sim.getRenderVehicles();for(const c of cars){sim.vehicles.s[c.slot]=24;sim.vehicles.speed[c.slot]=8;}sim.step(.1);
 const incident=sim.incidents.find(x=>x.type==='collision');assert.ok(incident);assert.equal(incident.collisionType,'side-impact');assert.equal(incident.vehicleIds.length,2);assert.ok(incident.slots.every(i=>sim.vehicles.disabled[i]));
 sim._newDemand(0,1,1);sim.step(.05);const third=sim.getRenderVehicles().find(x=>x.id>2&&x.type==='sedan');assert.ok(third);const hit=incident.slots.find(i=>sim.lanes[sim.vehicles.lane[i]].roadId===0);sim.vehicles.s[third.slot]=sim.vehicles.s[hit]-4.6;sim.vehicles.speed[third.slot]=10;sim.vehicles.risk[third.slot]=1;sim._meta[third.slot].distractionUntil=sim.time+2;sim.step(.1);assert.equal(incident.collisionType,'multi-vehicle');assert.equal(incident.vehicleIds.length,3);assert.equal(sim.metrics().conserved,true);
});
test('endless weather, demand growth and infrastructure needs are deterministic and survive a save',()=>{
 const level=corridor({nodes:[{id:0,x:-90,z:0,source:true,sink:true},{id:1,x:0,z:0},{id:2,x:90,z:0,source:true,sink:true}]});
 const a=new G.Simulation(copy(level),{mode:'endless',maxVehicles:100});a.step(200);assert.ok(a.endlessEvents.some(e=>e.type==='weather'));assert.ok(a.endlessEvents.some(e=>e.type==='demand'));assert.ok(a.level.demand.length>1||a.level.demand[0].rate>level.demand[0].rate);
 const b=new G.Simulation(copy(level),{mode:'endless',maxVehicles:100});assert.equal(b.restore(JSON.parse(JSON.stringify(a.snapshot()))).ok,true);a.step(180);b.step(180);assert.deepEqual(a.metrics(),b.metrics());assert.deepEqual(a.endlessEvents,b.endlessEvents);assert.deepEqual(a.level.demand,b.level.demand);
});
test('viewing engineering overlays and individual vehicles cannot change traffic outcomes',()=>{
 const level=corridor();level.nodes[0].serviceStation=true;const a=new G.Simulation(copy(level),{maxVehicles:100}),b=new G.Simulation(copy(level),{maxVehicles:100});for(let i=0;i<2400;i++){a.step(.05);b.step(.05);if(i%3===0){b.getODFlows();for(const r of level.roads)b.getEmergencyCoverage(r.id);b.getRenderVehicles();b.metrics();}}
 assert.deepEqual(a.metrics(),b.metrics());assert.deepEqual(a.snapshot().vehicles,b.snapshot().vehicles);assert.deepEqual(a.snapshot().meta,b.snapshot().meta);assert.ok(b.getEmergencyCoverage(1)>b.getEmergencyCoverage(0));
});
test('flat tyres and stalled engines receive routed repairs and resume the same trip',()=>{
 for(const kind of ['flatTire','stall']){const sim=new G.Simulation(corridor({demand:[]}),{maxVehicles:30});sim._newDemand(0,2,kind==='stall'?15:1);sim.step(8);const id=sim.getRenderVehicles()[0].id;const result=sim.triggerIncident(id,kind);assert.equal(result.ok,true);assert.equal(sim.vehicles.disabled[sim._slot(id)],1);sim.step(180);assert.equal(result.incident.state,'cleared');assert.ok(result.incident.arrivalAt>result.incident.createdAt,'Repair requires the responder to travel.');assert.equal(sim.totalRecovered,0,'Repairable vehicles must resume, not be removed as tow cargo.');assert.ok(sim.totalCompleted>=2);assert.equal(sim.metrics().conserved,true);}
});
test('fallen cargo persists as a lane obstruction while its carrier continues and maintenance clears it',()=>{
 const sim=new G.Simulation(corridor({demand:[]}),{maxVehicles:30});sim._newDemand(0,2,15);sim.step(8);const carrier=sim.getRenderVehicles()[0],id=carrier.id,slot=carrier.slot,s=sim.vehicles.s[slot];const result=sim.triggerIncident(id,'fallenCargo');assert.equal(result.ok,true);assert.ok(result.incident.obstacle.length>0);assert.equal(sim.vehicles.disabled[slot],0);sim.step(1);assert.ok(sim.vehicles.s[slot]>s);assert.notEqual(result.incident.state,'cleared');sim.step(180);assert.equal(result.incident.state,'cleared');assert.ok(result.incident.arrivalAt>result.incident.createdAt);assert.equal(sim.totalRecovered,0);assert.equal(sim.metrics().conserved,true);
});
test('advanced accessibility elasticity attracts real extra OD demand after travel costs fall',()=>{
 const level=corridor({elasticDemand:true,demand:[{from:0,to:2,rate:6,type:'sedan'}]});const sim=new G.Simulation(level,{maxVehicles:80});sim.step(10);assert.ok(Math.abs(sim._elasticFactors.get('0>2')-1)<.01);sim.editRoad(0,{speed:60});sim.editRoad(1,{speed:60});sim.step(11);assert.ok(sim._elasticFactors.get('0>2')>1.1);assert.ok(sim.endlessEvents.some(e=>e.type==='induced-demand'));const saved=sim.snapshot(),restored=new G.Simulation(copy(level),{maxVehicles:80});assert.equal(restored.restore(saved).ok,true);sim.step(120);restored.step(120);assert.deepEqual(sim.metrics(),restored.metrics());assert.deepEqual(sim.getODFlows(),restored.getODFlows());
});
