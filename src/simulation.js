/* GRIDLOCK traffic kernel: deterministic, fixed-step, lane based microscopic traffic. */
globalThis.GRIDLOCK ||= {};
(function(G){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), TAU=Math.PI*2;
const TYPES=[
 ['hatchback',3.85,1.72,1.48,1.1,2.3,28],['sedan',4.5,1.8,1.45,1.4,2.2,32],
 ['coupe',4.3,1.82,1.35,1.35,2.5,35],['wagon',4.65,1.82,1.5,1.55,2,31],
 ['suv',4.65,1.95,1.78,2,1.9,30],['pickup',5.1,1.92,1.8,2.2,1.8,29],
 ['sports',4.35,1.9,1.2,1.4,3.2,38],['luxury',5.1,1.95,1.5,2.1,2.3,34],
 ['minivan',4.9,1.88,1.92,2.1,1.6,28],['motorcycle',2.05,.72,1.15,.22,3,30],
 ['scooter',1.8,.65,1.2,.15,2.5,23],['bicycle',1.75,.58,1.05,.09,.9,7],
 ['taxi',4.5,1.8,1.45,1.5,2.1,30],['rideshare',4.5,1.82,1.5,1.6,2,30],
 ['van',5.3,2,2.5,3.2,1.5,26],['lightTruck',5.7,2.1,2.7,4,1.25,25],
 ['boxTruck',7.4,2.45,3.5,8,1,24],['heavyTruck',9,2.5,3.6,15,.8,23],
 ['semi',14.8,2.5,3.8,26,.65,24],['container',15,2.5,4.1,30,.6,23],
 ['dump',8.2,2.5,3.5,19,.75,22],['tanker',12.5,2.5,3.7,25,.65,23],
 ['mixer',8.5,2.5,3.7,24,.65,21],['bus',11.5,2.5,3.2,13,.9,22],
 ['minibus',6,2.15,2.6,4.5,1.3,24],['schoolBus',9.5,2.45,3.1,10,.8,20],
 ['coach',12,2.5,3.5,14,.9,26],['garbage',8.5,2.5,3.3,16,.8,20],
 ['police',4.6,1.85,1.5,1.7,2.8,36],['ambulance',5.8,2.1,2.7,4,1.8,30],
 ['fire',8.5,2.5,3.2,14,1.2,26],['tow',6.8,2.25,2.55,6,1.3,26],
 ['maintenance',6.5,2.2,2.8,6,1.1,24],['construction',8,2.5,3.4,18,.7,18],
 ['tractor',4.3,2.1,2.8,5,.5,8],['tuktuk',2.8,1.35,1.7,.7,1.5,17]
];
G.VEHICLE_TYPES=TYPES.map((t,i)=>({id:i,name:t[0],length:t[1],width:t[2],height:t[3],mass:t[4],acceleration:t[5],maxSpeed:t[6]}));
const PALETTE=[[.88,.9,.89,1],[.19,.27,.31,1],[.12,.32,.44,1],[.68,.2,.15,1],[.68,.69,.64,1],[.23,.39,.28,1],[.84,.67,.3,1],[.79,.8,.79,1],[.13,.14,.17,1],[.42,.37,.33,1],[.33,.47,.49,1]];
const angleDiff=(a,b)=>{let d=(a-b+Math.PI)%TAU;if(d<0)d+=TAU;return d-Math.PI;};
const clone=o=>JSON.parse(JSON.stringify(o));

class Simulation {
 constructor(level,options={}){
  this.level=level; this.options=options; this.maxVehicles=clamp(options.maxVehicles||1200,1,10000);
  this.rng=new G.RNG(options.seed??level.seed??1234);this.time=0;this.hour=level.startHour??6.5;this.startHour=this.hour;this.day=0;
  this.clockScale=options.clockScale||120;this.mode=options.mode||'campaign';this.weather=level.weather||level.environment?.weather||'clear';this.fixedStep=.05;this._remainder=0;this._ticks=0;
  this.networkVersion=0;this.totalGenerated=0;this.totalCompleted=0;this.totalRecovered=0;this.totalDelay=0;this.totalTravel=0;this.totalFreeTravel=0;
  this.accidents=0;this.collisions=0;this.nearMisses=0;this.totalEmissions=0;this.busStops=0;this.busLate=0;this.serviced=0;this.responseTotal=0;this.responses=0;
  this.nextId=1;this.nextIncidentId=1;this.pending=[];this.incidents=[];this.requests=[];this.idleTaxis=[];this.parkingLots=new Map();this.taxiServed=0;this.parkingServed=0;this.parkingSearches=0;this.history=[];this._lastHistory=0;this._lastRouteCache=0;this._routeCache=new Map();this._connectorCache=new Map();this._bayOwners=new Map();
  this._demandAcc=(level.demand||[]).map(()=>this.rng.next()*.75);this._odFlows=[];this._coverageCache=new Map();this.endlessEvents=[];this.endlessNeeds=[];this._elasticBaselines=new Map();this._elasticFactors=new Map();this._endlessWeatherStage=0;this._endlessDemandStage=0;this._pendingEdits=new Map();this._pendingNodes=new Map();this._junctions=new Map();this._meta=new Array(this.maxVehicles);this._free=new Int32Array(this.maxVehicles);this._freeCount=this.maxVehicles;
  const V=this.vehicles={};for(const key of ['active','type','state','disabled','braking','indicator'])V[key]=new Uint8Array(this.maxVehicles);
  for(const key of ['id'])V[key]=new Uint32Array(this.maxVehicles);
  for(const key of ['lane','changeFrom']){V[key]=new Int32Array(this.maxVehicles);V[key].fill(-1);}
  for(const key of ['s','distance','created','delay','departed'])V[key]=new Float64Array(this.maxVehicles);
  for(const key of ['speed','acceleration','length','width','height','desired','reaction','aggression','patience','courtesy','risk','following','compliance','frustration','dwell','changeTime','wheelRotation','nextDecision'])V[key]=new Float32Array(this.maxVehicles);
  for(let i=0;i<this.maxVehicles;i++)this._free[i]=this.maxVehicles-1-i;
  this._renderPool=Array.from({length:this.maxVehicles},()=>({id:0,x:0,y:0,z:0,heading:0,pitch:0,roll:0,length:0,width:0,height:0,type:'sedan',speed:0,acceleration:0,wheelRotation:0,steer:0,braking:false,indicator:0,emergency:false,disabled:false,color:PALETTE[0],route:null,destination:0,driver:null,state:'driving',carrying:0}));
  this._renderList=[];this._roadStats=new Map();this._metrics={};this._metricTick=-1;
  this.pedestrians=[];this._pedsInitialized=false;this.rebuildNetwork();this._initPedestrians();
 }
 _speed(road){return Math.max(2,Number(road.speed||30)/(this.level.units?.speed==='m/s'?1:3.6));}
 _isBus(type){return type===23||type===24||type===25||type===26;}
 _isHeavy(type){return TYPES[type][4]>7.5;}
 _node(id){return this._nodes.get(id);}
 rebuildNetwork(){
  const oldLanes=this.lanes||[],oldKeys=oldLanes.map(l=>l.key),V=this.vehicles;
  this._nodes=new Map(this.level.nodes.map(n=>[n.id,n]));this._roads=new Map(this.level.roads.map(r=>[r.id,r]));this._outgoing=new Map();this._roadLanes=new Map();this._laneByKey=new Map();this.lanes=[];
  const widths=new Map(),degree=new Map();for(const r of this.level.roads){if(r.closed)continue;for(const n of [r.a,r.b]){widths.set(n,Math.max(widths.get(n)||0,Math.max(G.roadLaneCount(r,1),G.roadLaneCount(r,-1))*3.1+1));degree.set(n,(degree.get(n)||0)+1);}}
  this._junctions=new Map();for(const n of this.level.nodes){this._outgoing.set(n.id,[]);this._junctions.set(n.id,{owner:-1,reservations:new Set(),waiting:0,pedestrians:0,degree:degree.get(n.id)||0});}
  for(const r of this.level.roads){
   if(r.closed||!this._nodes.has(r.a)||!this._nodes.has(r.b))continue;
   const full=G.roadLength(this.level,r);if(full<2)continue;
   const dirs=[1,-1].filter(d=>G.roadLaneCount(r,d)>0),rl=[];this._roadLanes.set(r.id,rl);
   if(r.reversible){if(!r._reversibleDirection)r._reversibleDirection=this.hour<12?1:-1;r.forwardLanes=(r.lanes||1)+(r._reversibleDirection===1?1:0);r.reverseLanes=(r.lanes||1)+(r._reversibleDirection===-1?1:0);}else{delete r.forwardLanes;delete r.reverseLanes;}
   for(const dir of dirs){
    const from=dir===1?r.a:r.b,to=dir===1?r.b:r.a,fn=this._node(from),tn=this._node(to);
    const startTrim=(fn.source||fn.sink)&&(degree.get(from)||0)<2?0:Math.min(fn.roundabout?12:widths.get(from)||4,full*.32),endTrim=(tn.source||tn.sink)&&(degree.get(to)||0)<2?0:Math.min(tn.roundabout?12:widths.get(to)||4,full*.32);
    for(let index=0;index<G.roadLaneCount(r,dir);index++){
     const id=this.lanes.length,key=r.id+':'+dir+':'+index,side=(this.level.trafficSide||this.level.drivingSide)==='right'?1:-1,offset=G.roadLaneOffset(this.level,r,dir,index);
     const lane={id,key,road:r,roadId:r.id,dir,index,from,to,offset,full,startTrim,endTrim,length:full-startTrim-endTrim,list:[],count:0,closing:this._isRoadClosing(r.id),stats:null};
     lane.start=this._point(lane,0);lane.end=this._point(lane,lane.length);this.lanes.push(lane);this._laneByKey.set(key,id);this._outgoing.get(from).push(id);rl.push(id);
    }
   }
   if(!this._roadStats.has(r.id))this._roadStats.set(r.id,{density:0,avgSpeed:0,queue:0,delay:0,occupancy:0,capacity:0,noise:0,emissions:0,flow:0,completed:0,incidents:0});
   if(r.parkingCapacity){const lot=this.parkingLots.get(r.id)||{roadId:r.id,occupied:new Set(),searches:0};lot.capacity=Math.max(0,r.parkingCapacity|0);this.parkingLots.set(r.id,lot);}
  }
  for(let i=0;i<this.maxVehicles;i++)if(V.active[i]){
   const m=this._meta[i],newLane=this._laneByKey.get(oldKeys[V.lane[i]]);
   if(newLane!==undefined){const old=oldLanes[V.lane[i]],replacement=this.lanes[newLane];if(!m?.connector)V.s[i]+=old.startTrim-replacement.startTrim;V.lane[i]=newLane;}
   else if(m?.laneKey&&this._laneByKey.has(m.laneKey))V.lane[i]=this._laneByKey.get(m.laneKey);
   else { /* An unsafe external mutation cannot teleport or delete an occupied lane. Retain its physical lane until it drains. */
    const old=oldLanes[V.lane[i]];if(old){const retained={...old,id:this.lanes.length,list:[],count:0,closing:true,retired:true};this.lanes.push(retained);this._laneByKey.set(old.key,retained.id);V.lane[i]=retained.id;if(!this._roadLanes.has(old.roadId))this._roadLanes.set(old.roadId,[]);this._roadLanes.get(old.roadId).push(retained.id);}
   }
   if(V.changeFrom[i]>=0)V.changeFrom[i]=this._laneByKey.get(oldKeys[V.changeFrom[i]])??-1;
   if(m?.connector){const from=this._laneByKey.get(oldKeys[m.connector.from]),to=this._laneByKey.get(oldKeys[m.connector.to]);if(from!==undefined&&to!==undefined){m.connector={...m.connector,from,to};}else{m.connector=null;m.transition=0;}}
   for(const c of [m?.reservedConnector,...(m?.extraReservations||[]).map(e=>e.connector)])if(c){c.from=this._laneByKey.get(oldKeys[c.from])??c.from;if(c.to>=0)c.to=this._laneByKey.get(oldKeys[c.to])??c.to;}
   for(const e of m?.extraReservations||[]){const j=this._junctions.get(e.node);if(j)j.reservations.add(i);e.lane=this._laneByKey.get(oldKeys[e.lane])??e.lane;}if(m?.heldNode!==null){const junction=this._junctions.get(m.heldNode);if(junction){junction.reservations.add(i);junction.owner=i;}}
  }
  this._routeCache.clear();this._connectorCache.clear();this._conflictCache?.clear();this.networkVersion++;this._indexLanes();
 }
 _point(lane,s,out){
  let t=clamp((lane.startTrim+s)/lane.full,0,1);if(lane.dir===-1)t=1-t;const road=lane.road,a=this._nodes.get(road.a),b=this._nodes.get(road.b),u=1-t,p=out||{};let dx,dz,x,z;
  if(road.control){const cx=road.control[0],cz=road.control[1];x=u*u*a.x+2*u*t*cx+t*t*b.x;z=u*u*a.z+2*u*t*cz+t*t*b.z;dx=2*u*(cx-a.x)+2*t*(b.x-cx);dz=2*u*(cz-a.z)+2*t*(b.z-cz);}else{x=a.x+(b.x-a.x)*t;z=a.z+(b.z-a.z)*t;dx=b.x-a.x;dz=b.z-a.z;}
  const length=Math.hypot(dx,dz)||1;p.x=x+dz/length*lane.offset;p.z=z-dx/length*lane.offset;p.y=(a.y||0)*u+(b.y||0)*t+(road.elevation||0)*Math.sin(Math.PI*t);p.heading=Math.atan2(dx,dz)+(lane.dir===-1?Math.PI:0);return p;
 }
 _allowed(road,type,from,previousRoad){
  if(road.closed||(this._isRoadClosing(road.id)&&!(type>=28&&type<=32)))return false;
  const mass=TYPES[type][4],height=TYPES[type][3];if(road.weightLimit&&mass>road.weightLimit)return false;
  if((road.widthLimit||road.maxWidth)&&TYPES[type][2]>(road.widthLimit||road.maxWidth))return false;if(road.heightLimit&&height>road.heightLimit)return false;if(road.maxLength&&TYPES[type][1]>road.maxLength)return false;
  if(road.busOnly&&!this._isBus(type)&&type<28)return false;
  if(road.timedRestriction){const t=road.timedRestriction,start=t.start??7,end=t.end??9,active=start<=end?(this.hour>=start&&this.hour<end):(this.hour>=start||this.hour<end);if(active&&(t.all||(t.heavy&&this._isHeavy(type))))return false;}
  if(previousRoad!==null&&previousRoad!==undefined){
   const n=this._node(from),pr=this._roads.get(previousRoad),directions=pr?G.roadLaneDirections(pr,pr.a===from?-1:1):null;if(pr&&(pr.turnRestrictions?.length||directions?.length)){
    const pnode=this._node(pr.a===from?pr.b:pr.a),next=this._node(road.a===from?road.b:road.a);
    const diff=angleDiff(Math.atan2(next.x-n.x,next.z-n.z),Math.atan2(n.x-pnode.x,n.z-pnode.z));
    const turn=Math.abs(diff)<.5?'through':diff>0?'right':'left';
    if(pr.turnRestrictions?.includes(turn)||pr.turnRestrictions?.includes('all'))return false;
    if(directions?.length&&!directions.includes('all')&&!directions.some(v=>String(v).includes(turn)))return false;
   }
  }
  return true;
 }
 _route(from,to,type=1,previousRoad=null,cache=true){
  if(from===to)return[];const key=from+'>'+to+':'+type+':'+(previousRoad??'');if(cache&&this._routeCache.has(key))return this._routeCache.get(key);
  const start=from+':'+(previousRoad??'-'),dist=new Map([[start,0]]),states=new Map([[start,{node:from,incoming:previousRoad}]]),prev=new Map(),visited=new Set();let found=null;
  for(let iteration=0;iteration<this.level.roads.length*2+this.level.nodes.length+2;iteration++){
   let u=null,best=Infinity;for(const [state,d]of dist)if(!visited.has(state)&&d<best){u=state;best=d;}if(u===null)break;const current=states.get(u);if(current.node===to){found=u;break;}visited.add(u);
   const incoming=current.incoming,seen=new Set();
   for(const li of this._outgoing.get(current.node)||[]){const l=this.lanes[li],r=l.road;if(seen.has(r.id)||!this._allowed(r,type,current.node,incoming))continue;seen.add(r.id);
    const st=this._roadStats.get(r.id),n=this._node(l.to);let cost=l.full/Math.min(this._speed(r),TYPES[type][6]);
    cost+=(st?.queue||0)*.55/G.roadLaneCount(r,l.dir)+(n.signal?2:0)+(r.stop?2.5:0)+(r.toll&&!r.electronicToll?8:0)+(r.rampMeter?Number(r.rampMeter)/2:0);
    if(r.freight&&this._isHeavy(type))cost*=.7;if(r.busLane&&this._isBus(type))cost*=.8;if(r.elevation)cost+=Math.abs(r.elevation)*.15;
    const nextState=l.to+':'+r.id;if((dist.get(nextState)??Infinity)>best+cost){dist.set(nextState,best+cost);states.set(nextState,{node:l.to,incoming:r.id});prev.set(nextState,{from:u,roadId:r.id,dir:l.dir});}
   }
  }
  if(!found){if(cache)this._routeCache.set(key,null);return null;}
  const result=[];let n=found;while(n!==start){const p=prev.get(n);if(!p){if(cache)this._routeCache.set(key,null);return null;}result.unshift({roadId:p.roadId,dir:p.dir});n=p.from;}
  if(cache)this._routeCache.set(key,result);return result;
 }
 _chooseType(){
  const t=this.level.theme||'residential',r=this.rng.next();
  if(/industrial|port|logistics/.test(t)){if(r<.55)return[15,16,17,18,19,20,21,22][this.rng.int(8)];if(r<.66)return 14;if(r<.72)return 27;}
  if(/school/.test(t)){if(r<.16)return 25;if(r<.4)return 8;}
  if(/commercial|city|airport|stadium|historic/.test(t)){if(r<.28)return this.rng.next()<.7?12:13;if(r<.39)return[23,24,26][this.rng.int(3)];if(r<.48)return 14;}
  if(/highway|interchange/.test(t)){if(r<.2)return[16,17,18,19,26][this.rng.int(5)];if(r<.27)return 7;}
  if(/mountain/.test(t)&&r<.12)return[5,20,34][this.rng.int(3)];
  if(r>.93)return (this.level.trafficSide||this.level.drivingSide)==='right'?9:35;if(r>.88)return 10;if(r>.86&&!/highway|interchange/.test(t))return 11;
  if(r>.78)return 14;if(r>.72)return 23;return this.rng.int(9);
 }
 _driver(type){const professional=this._isHeavy(type)||this._isBus(type);return{
  desiredSpeed:this.rng.range(.84,1.16),reactionTime:this.rng.range(.28,1.1),aggressiveness:this.rng.next(),patience:this.rng.range(.2,1),courtesy:this.rng.next(),riskTolerance:this.rng.next(),followingDistance:this.rng.range(.9,1.8),laneChangingPreference:this.rng.next(),confidence:this.rng.range(.35,1),ruleCompliance:professional?this.rng.range(.9,1):this.rng.range(.78,1),routeFamiliarity:this.rng.next(),distractionProbability:this.rng.range(0,.006),fatigue:this.rng.range(0,.3),willingnessToYield:this.rng.next()
 };}
 _newDemand(from,to,type,emergency=false,incidentId=null){
  const id=this.nextId++;let driver=this._driver(type),color=PALETTE[this.rng.int(PALETTE.length)],fleetId=id,request=null;
  if(type===12||type===13){const idle=this.idleTaxis.pop();if(idle){driver=idle.driver;color=idle.color;fleetId=idle.fleetId;}request={id:'P'+id,from,to,requestedAt:this.time,state:'requested',passengers:1+(id%3),vehicleId:id,fleetId,pickupRoad:null,pickupAt:null,dropoffAt:null};this.requests.push(request);}
  this.pending.push({id,type,from,to,created:this.time,driver,color,emergency,incidentId,fleetId,request});this.totalGenerated++;
 }
 _demandMultiplier(pair){
  const h=this.hour,theme=this.level.theme||'residential',bell=(at,width)=>Math.exp(-Math.pow((h-at)/width,2));
  let f=.22+.78*Math.max(bell(8,1.55),bell(17.8,1.9));
  if(/school/.test(theme))f=.12+.88*Math.max(bell(7.6,.75),bell(15.5,.85));
  else if(/industrial|port|logistics/.test(theme))f=.35+.65*Math.max(bell(7,1.25),bell(15,1.2),bell(22,1.2));
  else if(/stadium/.test(theme))f=.12+.88*Math.max(bell(17.7,.9),bell(21.2,.7));
  else if(/airport/.test(theme))f=.42+.58*Math.max(bell(6.5,1.5),bell(12,1.4),bell(19,1.8));
  else if(/highway|interchange/.test(theme))f=.4+.6*Math.max(bell(8,2),bell(18,2));
  if(pair.peak){const peaks=Array.isArray(pair.peak)?pair.peak:[pair.peak];f=.18+.82*Math.max(...peaks.map(x=>bell(x,1.6)));}
  if(pair.direction==='morning')f*=.35+.65*bell(8,3);if(pair.direction==='evening')f*=.35+.65*bell(18,3);
  const variation=1+.06*Math.sin(this.day*1.73+pair.from*.23+pair.to*.41);
  f*=this._elasticFactors.get(pair.from+'>'+pair.to)||1;if(this.weather!=='clear')f*=1.04;if(this.mode==='endless')f*=1+Math.min(1.5,this.day*.12);
  return f*variation;
 }
 _generate(dt){
  const demand=this.level.demand||[],perSecond=this.level.units?.demand==='vehicles/second';
  for(let j=0;j<demand.length;j++){const d=demand[j];if(this._demandAcc[j]===undefined)this._demandAcc[j]=0;this._demandAcc[j]+=Number(d.rate||0)/(perSecond?1:60)*this._demandMultiplier(d)*dt;
   while(this._demandAcc[j]>=1){this._demandAcc[j]-=1;this._newDemand(d.from,d.to,d.type!==undefined?(typeof d.type==='number'?d.type:Math.max(0,TYPES.findIndex(t=>t[0]===d.type))):this._chooseType());}
  }
 }
 _indexLanes(){
  for(const l of this.lanes){l.count=0;l.list.length=0;}this._activeSlots=[];this._sweepingSlots=new Set();
  const V=this.vehicles;for(let i=0;i<this.maxVehicles;i++)if(V.active[i]){this._activeSlots.push(i);const m=this._meta[i];if(m?.sweptRoadId!==null&&m?.sweptRoadId!==undefined||m?.sweptSourceRoadId!==null&&m?.sweptSourceRoadId!==undefined)this._sweepingSlots.add(i);}
  for(let i=0;i<this.maxVehicles;i++)if(V.active[i]&&V.state[i]!==4){const m=this._meta[i];if(m?.connector)continue;const l=this.lanes[V.lane[i]];if(l)l.list[l.count++]=i;if(V.changeFrom[i]>=0){const other=this.lanes[V.changeFrom[i]];if(other)other.list[other.count++]=i;}}
  const comparator=(a,b)=>V.s[b]-V.s[a];for(const l of this.lanes)l.list.sort(comparator);
 }
 _entryClear(lane,length,spawning=false,emergency=false){
  const V=this.vehicles;if(lane.closing&&!emergency)return false;
  for(const li of this._roadLanes.get(lane.roadId)||[]){const other=this.lanes[li];if(other.dir!==lane.dir||other.id===lane.id)continue;for(const k of other.list)if(this._meta[k]?.bayApproachReserved&&V.s[k]<(V.length[k]+length)*.5+5)return false;}
  const point=this._point(lane,spawning&&!emergency?length*.5+.05:0);point.length=length+2;point.width=2.6;for(const li of this._roadLanes.get(lane.roadId)||[]){if(li===lane.id)continue;for(const k of this.lanes[li].list){const pose=this._renderPool[k];if(V.active[k]&&pose.id===V.id[k]&&pose.cabBounds&&this._physicalContact(point,pose)>0)return false;}}
  if(spawning&&this._junctions.get(lane.from)?.degree>1){const node=this._node(lane.from);for(const k of this._activeSlots){if(!V.active[k]||V.state[k]===4||this.lanes[V.lane[k]]?.roadId===lane.roadId)continue;const q=this._renderPool[k];if(q.id!==V.id[k]||Math.hypot(q.x-node.x,q.z-node.z)>length+V.length[k]+18)continue;for(let a=0;a<=4;a++){const p=this._point(lane,(emergency?0:length*.5+.05)+a*2);p.length=length+1;p.width=2.6;if(this._physicalContact(p,q)>0)return false;}}}
  if(lane.count){const j=lane.list[lane.count-1];return V.s[j]-V.length[j]*.5>(spawning&&!emergency?length+.05:length*.5)+2.2;}return true;
 }
 _spawnPending(){
  if(!this._freeCount||!this.pending.length)return;let tried=0;
  for(let j=0;j<this.pending.length&&this._freeCount&&tried<128;){const p=this.pending[j];tried++;
   const route=p.route||this._route(p.from,p.to,p.type);if(!route||!route.length){j++;continue;}
   const first=route[0],candidates=this._roadLanes.get(first.roadId)||[];let chosen=-1,score=Infinity;
   for(const li of candidates){const l=this.lanes[li];if(l.dir!==first.dir||this._junctions.get(l.from)?.reservations.size||this._activeSweepAgainst(l)||!this._entryClear(l,TYPES[p.type][1],true,p.emergency))continue;if(l.road.busLane&&l.index===G.roadLaneCount(l.road,l.dir)-1&&!this._isBus(p.type)&&p.type<28&&G.roadLaneCount(l.road,l.dir)>1)continue;
    const preference=this._lanePreference(l,route[1]?.roadId),value=l.count*5+this.rng.next()*.35+(l.index===preference?-2:0);if(value<score){chosen=li;score=value;}}
   if(chosen<0){j++;continue;}
   this.pending.splice(j,1);this._spawn(p,route,chosen);
  }
 }
 _spawn(p,route,li){
  const i=this._free[--this._freeCount],V=this.vehicles,t=TYPES[p.type],d=p.driver,l=this.lanes[li];
  for(const key in V)V[key][i]=0;V.active[i]=1;V.id[i]=p.id;V.type[i]=p.type;V.lane[i]=li;V.changeFrom[i]=-1;
  V.length[i]=t[1];V.width[i]=t[2];V.height[i]=t[3];V.s[i]=p.emergency?0:t[1]*.5+.05;V.speed[i]=Math.min(3,this._speed(l.road)*.4);V.created[i]=p.created;V.departed[i]=this.time;
  V.desired[i]=d.desiredSpeed;V.reaction[i]=d.reactionTime*(1+d.fatigue*.3);V.aggression[i]=d.aggressiveness;V.patience[i]=d.patience;V.courtesy[i]=d.courtesy;V.risk[i]=d.riskTolerance;V.following[i]=d.followingDistance;V.compliance[i]=d.ruleCompliance;
  V.nextDecision[i]=this.time+d.reactionTime*.6;this._meta[i]={origin:p.from,destination:p.to,route:route.map(x=>({...x})),routeIndex:0,driver:d,color:p.color,emergency:p.emergency,incidentId:p.incidentId,connector:null,transition:0,heldNode:null,stopDone:false,dwellDone:false,rampReleased:false,decision:'Entering the network',freeTime:route.reduce((s,r)=>{const road=this._roads.get(r.roadId);return s+(road?G.roadLength(this.level,road)/Math.min(this._speed(road),t[6]):0);},0),changeDuration:2.4+this.rng.next()*.8,breakdownAt:this.time+this.rng.range(18000,90000),distractionUntil:0,servicing:0,carried:[],laneKey:l.key};
  const wear=((Math.imul(p.id,2654435761)^(this.level.seed||1234))>>>0)/4294967296,incidentRisk=(this.level.incidentRisk??.003)*(this.mode==='endless'?1+this.time/1800:1),scenario=this.level.incidentScenario;
  this._meta[i].failureKind=scenario&&p.id===scenario.vehicleOrdinal?'breakdown':p.type>=14&&p.type<=22&&p.id%3===0?'fallenCargo':p.type>=14&&p.type<=27?'stall':p.id%2?'flatTire':'breakdown';this._meta[i].breakdownDistance=wear<incidentRisk?30+wear/Math.max(incidentRisk,.00001)*100:1e12;if(scenario&&p.id===scenario.vehicleOrdinal)this._meta[i].breakdownDistance=scenario.distance||35;
  const m=this._meta[i];m.knownNetworkVersion=this.networkVersion;m.fleetId=p.fleetId||p.id;m.request=p.request||null;if(m.request){const pickup=route.find(x=>this._roads.get(x.roadId)?.taxiStop!==undefined)||route.find(x=>this._roads.get(x.roadId)?.taxiBay)||route[Math.floor((route.length-1)/2)];m.request.pickupRoad=pickup.roadId;m.request.dropoffRoad=route[route.length-1].roadId;m.request.state='assigned';m.serviceStage='toPickup';m.passengers=0;}
  if(p.type<9&&p.id%5===0){m.parkingWanted=true;m.parkingState='searching';const parking=route.find(x=>this._roads.get(x.roadId)?.parkingCapacity);m.parkingRoad=parking?.roadId??route[route.length-1].roadId;}
  const pose=this._renderPool[i];this._point(l,V.s[i],pose);Object.assign(pose,{id:V.id[i],length:V.length[i],width:V.width[i],height:V.height[i],cabBounds:null,trailerBounds:null});if(p.type===18||p.type===19)m.trailerHeading=pose.heading;this._activeSlots.push(i);l.list[l.count++]=i;l.list.sort((a,b)=>V.s[b]-V.s[a]);const stats=this._roadStats.get(l.roadId);if(stats)stats.entered=(stats.entered||0)+1;return i;
 }
 _release(i,completed=true,recovered=false){
  const V=this.vehicles,m=this._meta[i];if(!V.active[i])return;
  if(m.heldNode!==null)this._releaseJunction(i,m.heldNode);for(const e of m.extraReservations||[])this._releaseJunction(i,e.node);
  if(completed){this.totalCompleted++;this.totalDelay+=V.delay[i]+Math.max(0,V.departed[i]-V.created[i]);this.totalTravel+=this.time-V.created[i];this.totalFreeTravel+=m.freeTime;const st=this._roadStats.get(this.lanes[V.lane[i]]?.roadId);if(st)st.completed++;}
  if(recovered)this.totalRecovered++;
  if(m.bayKey&&this._bayOwners.get(m.bayKey)===i)this._bayOwners.delete(m.bayKey);if(m.parkingLot!=null)this.parkingLots.get(m.parkingLot)?.occupied.delete(V.id[i]);
  if((V.type[i]===12||V.type[i]===13)&&m.request?.state==='completed')this.idleTaxis.push({fleetId:m.fleetId,type:V.type[i],driver:m.driver,color:m.color});
  for(const slot of m.carried||[])if(V.active[slot])this._release(slot,false,true);
  if(m.incidentId){const inc=this.incidents.find(x=>x.id===m.incidentId);if(inc&&inc.state==='recovering'){inc.state='cleared';inc.clearedAt=this.time;this.serviced++;}}
  V.active[i]=0;V.lane[i]=-1;this._free[this._freeCount++]=i;this._meta[i]=null;
 }
 getSignalState(nodeId){
  const n=this._node(nodeId);if(!n?.signal)return{axis:-1,phase:n?.crossing&&this._junctions.get(nodeId)?.pedestrians?'pedestrian':'uncontrolled',remaining:0};
  const s=n.signal,cycle=Math.max(12,s.cycle||40),ped=n.crossing?Math.min(cycle-8,30,n.pedestrianPhase||6):0,usable=cycle-ped;
  let green=s.green??.5;green=green<=1?green:green/usable;green=clamp(green,.15,.85);
  if(n.adaptive||s.adaptive||n.detector){let x=0,z=0;for(const l of this.lanes)if(l.to===nodeId){const axis=Math.abs(Math.sin(l.end.heading))>.7?0:1;if(axis===0)x+=l.count;else z+=l.count;}if(x+z>0)green=n.adaptive||s.adaptive?clamp(x/(x+z),.25,.75):(x===0?.18:z===0?.82:green);}
  const p=((this.time+(s.offset||0))%cycle+cycle)%cycle,split=usable*green,amber=2,allred=1;
  if(p>=usable)return{axis:-1,phase:'pedestrian',remaining:cycle-p};
  const axis=p<split?0:1,local=axis===0?p:p-split,duration=axis===0?split:usable-split;
  return{axis,phase:local>duration-allred?'allred':local>duration-amber-allred?'amber':'green',remaining:duration-local,protected:!!n.protectedTurn&&local>Math.max(3,duration*(1-(n.protectedTurnShare??.36)))&&local<duration-amber-allred};
 }
 signalState(nodeId,roadId){const state=this.getSignalState(nodeId);if(state.phase==='uncontrolled')return'green';const r=this._roads.get(roadId),n=this._node(nodeId);if(!r||!n)return'red';const other=this._node(r.a===nodeId?r.b:r.a),axis=Math.abs(other.x-n.x)>Math.abs(other.z-n.z)?0:1;return axis===state.axis?state.phase==='green'?'green':state.phase==='amber'?'amber':'red':'red';}
 _turnFor(lane,nextRoadId){const next=this._roads.get(nextRoadId);if(!next)return'through';const node=this._node(lane.to),other=this._node(next.a===node.id?next.b:next.a),heading=Math.atan2(other.x-node.x,other.z-node.z),diff=angleDiff(heading,lane.end.heading);return Math.abs(diff)<.5?'through':diff>0?'right':'left';}
 _lanePreference(lane,nextRoadId){const r=lane.road,turn=this._turnFor(lane,nextRoadId),directions=G.roadLaneDirections(r,lane.dir),count=G.roadLaneCount(r,lane.dir);if(directions?.length){const found=directions.findIndex(x=>String(x).includes(turn)||x==='all');if(found>=0)return Math.min(count-1,found);}if(r.turningLane&&count>1)return turn==='right'?0:count-1;return-1;}
 _pickNextLane(i){
  const V=this.vehicles,m=this._meta[i],lane=this.lanes[V.lane[i]],type=V.type[i];if(lane.to===m.destination&&m.routeIndex>=m.route.length-1)return-2;if(m.reservedConnector&&m.heldNode===lane.to)return m.reservedConnector.to;
  if(m.knownNetworkVersion!==this.networkVersion&&lane.length-V.s[i]<20&&!m.emergency&&!m.request){m.knownNetworkVersion=this.networkVersion;if(m.driver.routeFamiliarity>.5){const informed=this._route(lane.to,m.destination,type,lane.roadId);if(informed)m.route=m.route.slice(0,m.routeIndex+1).concat(informed.map(x=>({...x})));}}
  if(m.parkingDetour&&lane.length-V.s[i]<20){const target=this._roads.get(m.parkingDetour),toLot=this._route(lane.to,target.a,type,lane.roadId),afterLot=this._route(target.b,m.destination,type,target.id);if(toLot&&afterLot){m.route=m.route.slice(0,m.routeIndex+1).concat(toLot.map(x=>({...x})),[{roadId:target.id,dir:1}],afterLot.map(x=>({...x})));m.parkingRoad=target.id;m.parkingState='searching alternative facility';}m.parkingDetour=null;}
  let next=m.route[m.routeIndex+1],road=next&&this._roads.get(next.roadId);
  if(!next||!road||!this._allowed(road,type,lane.to,lane.roadId)||!this._outgoing.get(lane.to)?.some(k=>this.lanes[k].roadId===next.roadId)){
   const route=this._route(lane.to,m.destination,type,lane.roadId);if(!route||!route.length)return-1;m.route=m.route.slice(0,m.routeIndex+1).concat(route.map(x=>({...x})));next=m.route[m.routeIndex+1];
  }
  let chosen=-1,best=Infinity;for(const li of this._roadLanes.get(next.roadId)||[]){const l=this.lanes[li];if(l.dir!==next.dir||l.from!==lane.to||l.closing&&!m.emergency)continue;
   if(l.road.busLane&&G.roadLaneCount(l.road,l.dir)>1&&l.index===G.roadLaneCount(l.road,l.dir)-1&&!this._isBus(type)&&type<28)continue;
   const preferred=this._lanePreference(l,m.route[m.routeIndex+2]?.roadId),cost=l.count*4+Math.abs(l.index-lane.index)*.7-(l.index===preferred?4:0);if(cost<best){chosen=li;best=cost;}}
  return chosen;
 }
 _connector(from,to,pocket=false){
  const key=from.id+'>'+to.id+(pocket?'p':'');if(this._connectorCache.has(key))return this._connectorCache.get(key);
  const a=pocket?{...from.end,x:from.end.x+Math.cos(from.end.heading)*((this.level.trafficSide||this.level.drivingSide)==='right'?3.1:-3.1),z:from.end.z-Math.sin(from.end.heading)*((this.level.trafficSide||this.level.drivingSide)==='right'?3.1:-3.1)}:from.end,b=to.start,d=Math.hypot(b.x-a.x,b.z-a.z),tangent=Math.max(2,d*.55),c={from:from.id,to:to.id,node:from.to,pocket,x0:a.x,y0:a.y,z0:a.z,x1:a.x+Math.sin(a.heading)*tangent,z1:a.z+Math.cos(a.heading)*tangent,x2:b.x-Math.sin(b.heading)*tangent,z2:b.z-Math.cos(b.heading)*tangent,x3:b.x,y3:b.y,z3:b.z,length:0,turn:angleDiff(b.heading,a.heading)};
  const node=this._node(from.to);if(node.roundabout){
   const side=(this.level.trafficSide||this.level.drivingSide)==='right'?1:-1,radius=node.roundaboutRadius||7,entry=Math.atan2(a.z-node.z,a.x-node.x),exit=Math.atan2(b.z-node.z,b.x-node.x);let arc=exit-entry;
   if(side<0){while(arc>=-.05)arc-=TAU;}else while(arc<=.05)arc+=TAU;
   c.circular={x:node.x,z:node.z,radius,entry,arc,side};
  }
  let last=this._connectorPoint(c,0);for(let k=1;k<=24;k++){const p=this._connectorPoint(c,k/24);c.length+=Math.hypot(p.x-last.x,p.y-last.y,p.z-last.z);last=p;}c.length=Math.max(c.length,.5);this._connectorCache.set(key,c);return c;
 }
 _connectorPoint(c,t,out){
  if(c.circular){const q=c.circular,p=out||{},entryPortion=.2,exitPortion=.2;let x,z,dx,dz;
   if(t<entryPortion){const k=t/entryPortion,u=1-k,angle=q.entry,ex=q.x+Math.cos(angle)*q.radius,ez=q.z+Math.sin(angle)*q.radius,tx=-Math.sin(angle)*q.side,tz=Math.cos(angle)*q.side;
    const x1=c.x0+Math.sin(this.lanes[c.from].end.heading)*3,z1=c.z0+Math.cos(this.lanes[c.from].end.heading)*3,x2=ex-tx*2,z2=ez-tz*2;x=u*u*u*c.x0+3*u*u*k*x1+3*u*k*k*x2+k*k*k*ex;z=u*u*u*c.z0+3*u*u*k*z1+3*u*k*k*z2+k*k*k*ez;dx=3*u*u*(x1-c.x0)+6*u*k*(x2-x1)+3*k*k*(ex-x2);dz=3*u*u*(z1-c.z0)+6*u*k*(z2-z1)+3*k*k*(ez-z2);
   }else if(t>1-exitPortion){const k=(t-(1-exitPortion))/exitPortion,u=1-k,angle=q.entry+q.arc,sx=q.x+Math.cos(angle)*q.radius,sz=q.z+Math.sin(angle)*q.radius,tx=-Math.sin(angle)*q.side,tz=Math.cos(angle)*q.side,x1=sx+tx*2,z1=sz+tz*2,x2=c.x3-Math.sin(this.lanes[c.to].start.heading)*3,z2=c.z3-Math.cos(this.lanes[c.to].start.heading)*3;x=u*u*u*sx+3*u*u*k*x1+3*u*k*k*x2+k*k*k*c.x3;z=u*u*u*sz+3*u*u*k*z1+3*u*k*k*z2+k*k*k*c.z3;dx=3*u*u*(x1-sx)+6*u*k*(x2-x1)+3*k*k*(c.x3-x2);dz=3*u*u*(z1-sz)+6*u*k*(z2-z1)+3*k*k*(c.z3-z2);
   }else{const k=(t-entryPortion)/(1-entryPortion-exitPortion),angle=q.entry+q.arc*k;x=q.x+Math.cos(angle)*q.radius;z=q.z+Math.sin(angle)*q.radius;dx=-Math.sin(angle)*q.side;dz=Math.cos(angle)*q.side;}
   p.x=x;p.y=c.y0+(c.y3-c.y0)*t;p.z=z;p.heading=Math.atan2(dx,dz);return p;
  }
  const u=1-t,x=u*u*u*c.x0+3*u*u*t*c.x1+3*u*t*t*c.x2+t*t*t*c.x3,z=u*u*u*c.z0+3*u*u*t*c.z1+3*u*t*t*c.z2+t*t*t*c.z3;
  const dx=3*u*u*(c.x1-c.x0)+6*u*t*(c.x2-c.x1)+3*t*t*(c.x3-c.x2),dz=3*u*u*(c.z1-c.z0)+6*u*t*(c.z2-c.z1)+3*t*t*(c.z3-c.z2);
  const p=out||{};p.x=x;p.y=c.y0+(c.y3-c.y0)*t;p.z=z;p.heading=Math.atan2(dx,dz);return p;
 }
 _releaseJunction(i,node){const j=this._junctions.get(node);if(!j)return;j.reservations.delete(i);j.owner=j.reservations.size?j.reservations.values().next().value:-1;}
 _movementConflict(a,b,width,lengthA=5,lengthB=5){
  if(a.terminal||b.terminal||a.from===b.from||a.to===b.to)return true;if(a.circular||b.circular)return true;
  const key=a.from+'>'+a.to+(a.pocket?'p':'')+'|'+b.from+'>'+b.to+(b.pocket?'p':'')+'|'+Math.ceil(width*2)+':'+Math.ceil(lengthA)+':'+Math.ceil(lengthB);this._conflictCache ||=new Map();if(this._conflictCache.has(key))return this._conflictCache.get(key);
  let hit=false;for(let i=0;i<=12&&!hit;i++){const p=this._connectorPoint(a,i/12);p.length=lengthA+1;p.width=width+.5;for(let j=0;j<=12;j++){const q=this._connectorPoint(b,j/12);q.length=lengthB+1;q.width=width+.5;if(this._rectangleContact(p,q)>0){hit=true;break;}}}this._conflictCache.set(key,hit);return hit;
 }
 _activeSweepAgainst(lane){for(const i of this._sweepingSlots||[])if(this.vehicles.active[i]){const m=this._meta[i];if(lane.index===0&&(m.sweptRoadId===lane.roadId&&m.sweptDirection!==lane.dir&&lane.length<(m.sweepZone||24)+12||m.sweptSourceRoadId===lane.roadId&&m.sweptSourceDirection!==lane.dir))return true;}return false;}
 _sweepGap(lane,i){let gap=Infinity;const V=this.vehicles;if(lane.index!==0)return gap;for(const k of this._sweepingSlots||[])if(k!==i&&V.active[k]){const m=this._meta[k];if(m.sweptRoadId===lane.roadId&&m.sweptDirection!==lane.dir)gap=Math.min(gap,lane.length-(m.sweepZone||24)-V.s[i]-V.length[i]*.5);}return gap;}
 _longTurnClear(i,c){const V=this.vehicles,target=this.lanes[c.to],source=this.lanes[c.from],articulated=V.type[i]===18||V.type[i]===19,wideTurn=articulated&&Math.abs(c.turn)>.3;if(this._activeSweepAgainst(target))return false;if(!wideTurn)return true;for(const k of this._activeSlots)if(k!==i&&V.active[k]&&V.state[k]!==4){const m=this._meta[k],l=this.lanes[V.lane[k]];if(target.index===0&&l.index===0&&l.roadId===target.roadId&&l.dir!==target.dir&&l.length-V.s[k]-V.length[k]*.5<V.length[i]+8)return false;if(source.index===0&&l.index===0&&l.roadId===source.roadId&&l.dir!==source.dir&&V.s[k]<V.length[i]+8)return false;if(m.connector||m.reservedConnector){const exit=this.lanes[(m.connector||m.reservedConnector).to];if(exit&&(target.index===0&&exit.index===0&&exit.roadId===target.roadId&&exit.dir!==target.dir&&exit.length<V.length[i]+20||source.index===0&&exit.index===0&&exit.roadId===source.roadId&&exit.dir!==source.dir))return false;}}return true;}
 _disabledTurnClear(i,c){const V=this.vehicles;for(const inc of this.incidents)if(inc.state!=='cleared')for(const j of inc.slots)if(j!==i&&V.active[j]&&V.disabled[j]){const q=this._renderPool[j];if(q.id!==V.id[j])continue;for(let k=0;k<=12;k++){const p=this._connectorPoint(c,k/12);p.length=V.length[i]+.5;p.width=V.width[i]+.5;if(this._physicalContact(p,q)>0)return false;}}return true;}
 _reserveMovement(i,c,node){const V=this.vehicles,m=this._meta[i],j=this._junctions.get(node);j.owner=i;j.reservations.add(i);if(m.heldNode!==null&&m.heldNode!==node){m.extraReservations ||= [];m.extraReservations.push({node:m.heldNode,connector:m.reservedConnector,lane:V.lane[i]});}m.reservedConnector=c;m.heldNode=node;if((V.type[i]===18||V.type[i]===19)&&Math.abs(c.turn)>.3){m.sweptRoadId=this.lanes[c.to].index===0?this.lanes[c.to].roadId:null;m.sweepZone=V.length[i]+8;m.sweptDirection=this.lanes[c.to].dir;m.sweptSourceRoadId=this.lanes[c.from].index===0?this.lanes[c.from].roadId:null;m.sweptSourceDirection=this.lanes[c.from].dir;this._sweepingSlots.add(i);}}
 _terminalClear(i,l){const V=this.vehicles,node=this._node(l.to);for(const k of this._activeSlots){if(k===i||!V.active[k]||V.state[k]===4)continue;const other=this.lanes[V.lane[k]],q=this._renderPool[k];if(other.roadId===l.roadId||q.id!==V.id[k]||Math.hypot(q.x-node.x,q.z-node.z)>V.length[i]+V.length[k]+15)continue;for(let a=0;a<=10;a++){const p=this._point(l,l.length-12+(12+V.length[i]*.6)*a/10);p.length=V.length[i]+.5;p.width=V.width[i]+.4;if(this._physicalContact(p,q)>0)return false;}}return true;}
 _sinkAllowed(i,l,j){const V=this.vehicles,m=this._meta[i];if(j.degree<2)return true;if(j.reservations.has(i))return true;if(!this._terminalClear(i,l))return false;if(V.changeFrom[i]>=0||m.stopS!==undefined&&!m.dwellDone)return false;for(const owner of j.reservations){const om=this._meta[owner];if(!V.active[owner]||om.heldNode!==l.to&&!om.extraReservations?.some(e=>e.node===l.to)){j.reservations.delete(owner);continue;}return false;}this._reserveMovement(i,{from:l.id,to:-2,node:l.to,terminal:true,turn:0},l.to);return true;}
 _junctionAllowed(i,next){
  const V=this.vehicles,m=this._meta[i],l=this.lanes[V.lane[i]],n=this._node(l.to),j=this._junctions.get(l.to);if(next===-2)return this._sinkAllowed(i,l,j);if(next<0)return false;if(V.changeFrom[i]>=0||m.stopS!==undefined&&!m.dwellDone)return false;
  if(n.constructionPending&&V.s[i]<l.length-Math.max(0,12-l.endTrim)-V.length[i]*.5-.5){m.decision='Waiting outside the junction works';return false;}
  if(j.reservations.has(i))return true;
  const connector=this._connector(l,this.lanes[next],m.inPocket);for(const owner of j.reservations){if(!V.active[owner]){j.reservations.delete(owner);continue;}const om=this._meta[owner],other=om.heldNode===l.to?om.reservedConnector||om.connector:om.extraReservations?.find(e=>e.node===l.to)?.connector;if(!other){j.reservations.delete(owner);continue;}if(other&&this._movementConflict(connector,other,(V.width[i]+V.width[owner])*.5+.35+((V.type[i]===18||V.type[i]===19||V.type[owner]===18||V.type[owner]===19)?2:0),V.length[i],V.length[owner]))return false;}
  if(!this._entryClear(this.lanes[next],V.length[i],false,m.emergency)){m.decision='Waiting for downstream space';return false;}
  if(!this._longTurnClear(i,connector)){m.decision='Waiting for swept turning clearance';return false;}
  if(!this._disabledTurnClear(i,connector)){m.decision='Waiting for incident recovery to clear the turn';return false;}
  if(j.pedestrians>0){m.decision='Yielding to pedestrians';return false;}
  const turn=Math.abs(connector.turn)<.5?'through':connector.turn>0?'right':'left',slip=l.road.channelized&&turn==='left';
  if(n.signal&&this.signalState(n.id,l.roadId)!=='green'&&!m.emergency&&!slip){m.decision='Waiting at the signal';return false;}
  if(n.protectedTurn&&n.signal&&!m.emergency){const phase=this.getSignalState(n.id);if(turn==='right'&&!phase.protected||turn==='through'&&phase.protected){m.decision='Waiting for the protected movement';return false;}}
  if(l.road.stop&&!m.stopDone){if(V.speed[i]<.35&&l.length-V.s[i]<V.length[i]*.5+5.6){m.stopWait=(m.stopWait||0)+this.fixedStep;if(m.stopWait>1.2+V.reaction[i])m.stopDone=true;}m.decision='Stopping at the stop line';return false;}
  if(l.road.rampMeter&&!m.rampReleased){const period=Math.max(1,Number(l.road.rampMeter));if((this.time+(l.road.id%3))%period>.7){m.decision='Waiting for ramp meter';return false;}m.rampReleased=true;}
  if(l.road.yield||n.roundabout){
   let priority=false;for(const other of this.lanes){if(other.to!==l.to||other.id===l.id||!other.count)continue;const k=other.list[0],exit=this._pickNextLane(k);if(exit===-1||(exit>=0&&!this._entryClear(this.lanes[exit],V.length[k])))continue;const hasPriority=n.roundabout?V.id[k]<V.id[i]:(!other.road.yield||V.id[k]<V.id[i]);if(V.s[k]>other.length-V.length[k]*.5-5&&hasPriority){priority=true;break;}}
   if(priority){m.decision=n.roundabout?'Yielding at the roundabout':'Accepting a safe gap';return false;}
  }
  if(m.gapWait===undefined)m.gapWait=this.time+V.reaction[i]*(1-V.aggression[i])*.6;
  if(this.time<m.gapWait)return false;this._reserveMovement(i,connector,l.to);return true;
 }
 _bodyOccupiesLane(j,lane,width){const pose=this._renderPool[j];if(pose.id!==this.vehicles.id[j])return true;const p=this._point(lane,this.vehicles.s[j]),boxes=pose.cabBounds?[pose.cabBounds,pose.trailerBounds]:[pose];for(const b of boxes){const angle=angleDiff(b.heading,p.heading),dx=b.x-p.x,dz=b.z-p.z,lateral=Math.abs(dx*Math.cos(p.heading)-dz*Math.sin(p.heading)),radius=Math.abs(Math.sin(angle))*b.length*.5+Math.abs(Math.cos(angle))*b.width*.5;if(lateral<radius+width*.5+.2)return true;}return false;}
 _leader(lane,i){const V=this.vehicles,s=V.s[i],own=this._meta[i],ownPocket=own?.inPocket&&this.time-own.pocketSince>2.4;let leader=-1,nearest=Infinity;for(const j of lane.list)if(j!==i&&V.active[j]&&V.s[j]>s-.01&&V.s[j]<nearest){const m=this._meta[j],rearGap=V.s[j]-s-(V.length[j]+V.length[i])*.5;if(m?.stopBay&&V.dwell[j]>0&&this._bayBlend(j)>.9&&!this._bodyOccupiesLane(j,lane,V.width[i])&&!(m.mergeWaiting&&own.driver.courtesy>.25&&rearGap>.5))continue;const otherPocket=m?.inPocket&&this.time-m.pocketSince>2.4;if(!!otherPocket!==!!ownPocket)continue;leader=j;nearest=V.s[j];}for(const li of this._roadLanes.get(lane.roadId)||[]){const other=this.lanes[li];if(other.id===lane.id||other.dir!==lane.dir)continue;for(const j of other.list){if(j===i||!V.active[j]||V.s[j]<=s||V.s[j]>=nearest)continue;const pose=this._renderPool[j],tail=pose.trailerBounds;if(this._meta[j]?.bayApproachReserved||this._meta[j]?.bayYieldRequest){const rearGap=V.s[j]-s-(V.length[j]+V.length[i])*.5;if(rearGap>.5){leader=j;nearest=V.s[j];continue;}}if(!tail||pose.id!==V.id[j])continue;const p=this._point(lane,V.s[j]),dx=tail.x-p.x,dz=tail.z-p.z,angle=angleDiff(tail.heading,p.heading),lateral=Math.abs(dx*Math.cos(p.heading)-dz*Math.sin(p.heading)),radius=Math.abs(Math.sin(angle))*tail.length*.5+Math.abs(Math.cos(angle))*tail.width*.5;if(lateral<radius+V.width[i]*.5+.25){leader=j;nearest=V.s[j];}}}return leader;}
 _obstacleGap(lane,i){const V=this.vehicles,m=this._meta[i];let gap=Infinity;for(const inc of this.incidents)if(inc.obstacle&&inc.state!=='cleared'&&inc.roadId===lane.roadId&&inc.dir===lane.dir&&inc.lane===lane.index&&inc.s>V.s[i]&&m?.incidentId!==inc.id)gap=Math.min(gap,inc.s-V.s[i]-(V.length[i]+inc.obstacle.length)*.5);return gap;}
 _tryLaneChange(i){
  const V=this.vehicles,m=this._meta[i],l=this.lanes[V.lane[i]];if(!l||(V.type[i]===18||V.type[i]===19)&&m.trailerHeading!==undefined&&Math.abs(angleDiff(m.trailerHeading,this._point(l,V.s[i]).heading))>.08||m.reservedConnector&&m.heldNode===l.to||G.roadLaneCount(l.road,l.dir)<2||V.changeFrom[i]>=0||V.disabled[i]||V.dwell[i]>0||V.s[i]<8||l.length-V.s[i]<V.length[i]*.5+1)return;
  const leader=this._leader(l,i),obstacleGap=this._obstacleGap(l,i),gap=Math.min(obstacleGap,leader<0?100:V.s[leader]-V.s[i]-V.length[leader]*.5-V.length[i]*.5);
  const sirenBehind=l.list.some(k=>k!==i&&this._meta[k]?.emergency&&V.s[k]<V.s[i]&&V.s[i]-V.s[k]<35),wantsYield=sirenBehind&&m.driver.willingnessToYield>.2&&!m.emergency;
  const preferred=this._lanePreference(l,m.route[m.routeIndex+1]?.roadId),wantsTurn=preferred>=0&&preferred!==l.index,wantsBus=(this._isBus(V.type[i])&&l.road.busLane)||m.needsCurb,wantsPass=obstacleGap<30||(leader>=0&&gap<25&&V.speed[leader]<Math.min(this._speed(l.road)*.8,V.speed[i]+1)),returnCurb=leader<0&&l.index<G.roadLaneCount(l.road,l.dir)-1&&V.courtesy[i]>.3;
  if(!wantsPass&&!wantsBus&&!returnCurb&&!wantsTurn&&!wantsYield)return;
  let best=-1,bestGain=0;for(const li of this._roadLanes.get(l.roadId)||[]){const target=this.lanes[li];if(target.dir!==l.dir||Math.abs(target.index-l.index)!==1||target.closing)continue;
   if(l.road.busLane&&target.index===G.roadLaneCount(l.road,l.dir)-1&&!this._isBus(V.type[i])&&V.type[i]<28)continue;
   let front=this._obstacleGap(target,i),back=Infinity,frontSpeed=front<35?0:this._speed(l.road),backSpeed=0;
   for(const j of target.list){const d=V.s[j]-V.s[i],space=Math.abs(d)-(V.length[j]+V.length[i])*.5;if(d>=0&&space<front){front=space;frontSpeed=V.speed[j];}else if(d<0&&space<back){back=space;backSpeed=V.speed[j];}}
   for(const j of this._activeSlots){if(j===i||!V.active[j])continue;const jm=this._meta[j],c=jm.connector;if(c?.to!==target.id)continue;const d=jm.transition-c.length-V.s[i],space=Math.abs(d)-(V.length[j]+V.length[i])*.5;if(d>=0&&space<front){front=space;frontSpeed=V.speed[j];}else if(d<0&&space<back){back=space;backSpeed=V.speed[j];}}
   const safeFront=2+V.speed[i]*.7*(1.2-m.driver.confidence*.2),safeBack=(3+Math.max(0,backSpeed-V.speed[i])*1.7+backSpeed*.5)*(1.1-m.driver.confidence*.1);
   const unsafe=V.risk[i]>.98&&V.compliance[i]<.83&&(V.id[i]+Math.floor(this.time*4))%127===0&&front>1.2&&back>1.2;
   if((front<safeFront||back<safeBack)&&!unsafe){m.decision='Waiting for a lane-change gap';continue;}if(unsafe)m.unsafeLaneChange=true;
   const gain=(frontSpeed-(obstacleGap<30?0:leader<0?this._speed(l.road):V.speed[leader]))+Math.min(front,40)*.035-Math.min(gap,40)*.035+(wantsBus&&target.index===G.roadLaneCount(l.road,l.dir)-1?5:0)+(returnCurb&&target.index>l.index?2:0)+(wantsTurn&&target.index===preferred?8:0)+(wantsYield&&target.index>l.index?10:0);
   if(gain>bestGain+.3+(1-m.driver.laneChangingPreference)*.25){best=li;bestGain=gain;}
  }
  if(best>=0){V.changeFrom[i]=l.id;V.lane[i]=best;V.changeTime[i]=0;V.indicator[i]=this.lanes[best].index<l.index?2:1;m.decision='Changing lanes';this._meta[i].laneKey=this.lanes[best].key;}
 }
 _roadsideStop(i,dt){
  const V=this.vehicles,m=this._meta[i],l=this.lanes[V.lane[i]],r=l.road,type=V.type[i];if(m.emergency)return false;
  if(m.nextServiceStop&&V.s[i]>m.nextServiceStop.after&&this._bayBlend(i)<.01){m.serviceStage=m.nextServiceStop.stage;m.nextServiceStop=null;m.dwellDone=false;m.stopStarted=0;}
  let fraction=null,bay=false,duration=0,label='';
  if(this._isBus(type)&&r.busStop!==false&&(r.busStop!==undefined||l.roadId%5===1)){fraction=typeof r.busStop==='number'?r.busStop:.64;bay=!!r.busBay;duration=5+(type===23?4:2)+m.driver.patience*5;label='Boarding passengers';}
  else if((type===12||type===13)&&m.request){if(m.serviceStage==='toPickup'&&r.id===m.request.pickupRoad){fraction=typeof r.taxiStop==='number'?r.taxiStop:.42;bay=!!r.taxiBay;duration=3+m.request.passengers*.7;label='Passenger pickup';}else if(m.serviceStage==='toDropoff'&&r.id===m.request.dropoffRoad){fraction=.84;bay=!!r.taxiBay;duration=2+m.request.passengers*.5;label='Passenger drop-off';}}
  else if((type>=14&&type<=22)&&(r.loadingStop!==undefined||r.loadingBay||l.roadId%9===3)){fraction=typeof r.loadingStop==='number'?r.loadingStop:.6;bay=!!r.loadingBay;duration=6+m.driver.patience*8;label='Unloading delivery';}
  else if(m.parkingWanted&&m.parkingState!=='complete'&&r.id===m.parkingRoad){fraction=.72;bay=!!r.parkingCapacity;duration=7+m.driver.patience*7;label=bay?'Parking in an available space':'Curbside parking';}
  else if(r.toll&&!r.electronicToll){fraction=.7;duration=3+m.driver.patience*3;label='Paying toll';}
  if(fraction===null||m.dwellDone)return false;
  if(r.parkingAllowed===false&&!bay&&!this._isBus(type)&&m.driver.ruleCompliance>.85){m.dwellDone=true;return false;}
  const stopS=clamp(l.length*fraction,V.length[i]*.5+2,l.length-V.length[i]*.5-4);m.stopS=stopS;m.needsCurb=bay&&(l.index<G.roadLaneCount(r,l.dir)-1||V.changeFrom[i]>=0);m.stopBay=bay&&!m.needsCurb;if(m.needsCurb){m.decision='Moving to the curbside bay';return false;}
  if(m.parkingWanted&&r.id===m.parkingRoad&&r.parkingCapacity&&m.parkingState!=='parked'){
   const lot=this.parkingLots.get(r.id);if(lot&&lot.occupied.size>=lot.capacity&&!lot.occupied.has(V.id[i])){m.stopBay=false;m.decision='Searching for an available parking space';if(!m.parkingCounted){this.parkingSearches++;lot.searches++;m.parkingCounted=true;}let alternative=null;for(const other of this.parkingLots.values())if(other.roadId!==r.id&&other.occupied.size<other.capacity){const rr=this._roads.get(other.roadId);if(rr&&this._route(l.to,rr.a,type,r.id)){alternative=rr;break;}}if(alternative){m.parkingDetour=alternative.id;m.stopS=undefined;return false;}m.stopS=stopS-V.length[i]-3;return false;}
   if(lot&&V.s[i]>stopS-15){lot.occupied.add(V.id[i]);m.parkingLot=r.id;m.parkingState='entering';}
  }
  if(bay&&(type===18||type===19)&&!m.bayApproachReserved){m.bayYieldRequest=true;let clear=true;for(const li of this._roadLanes.get(r.id)||[]){const other=this.lanes[li];if(other.dir!==l.dir||other.id===l.id)continue;for(const j of other.list){const gap=Math.abs(V.s[j]-V.s[i])-(V.length[j]+V.length[i])*.5;if(gap<1.1||V.s[j]<V.s[i]&&gap<12&&V.speed[j]>1){clear=false;break;}}}if(!clear){m.stopBay=false;m.stopS=Math.max(V.length[i]*.5+1,stopS-8);m.decision='Waiting for trailer maneuvering space';return false;}m.bayApproachReserved=true;}
  if(bay){const key=r.id+':'+l.dir;let owner=this._bayOwners.get(key);if(owner!==undefined&&(!V.active[owner]||(this._meta[owner].dwellDone&&this.time-(this._meta[owner].bayLeaveAt||0)>2.5))){this._bayOwners.delete(key);owner=undefined;}
   if(owner!==undefined&&this._meta[owner]?.bayKey!==key){this._bayOwners.delete(key);owner=undefined;}
   if(owner!==undefined&&owner!==i){m.stopBay=false;m.stopS=Math.min(stopS,V.s[owner]-(V.length[owner]+V.length[i])*.5-3);m.decision='Waiting for the occupied stopping bay';return false;}
   if(V.s[i]>stopS-Math.max(20,V.length[i]*2)){if(owner!==i)m.bayEnterAt=this.time;this._bayOwners.set(key,i);m.bayKey=key;}
  }
  if(V.s[i]>=stopS-2.3&&V.speed[i]<.8){
   if(!m.stopStarted){m.stopStarted=this.time;V.dwell[i]=duration;m.decision=label;if(m.parkingWanted&&r.id===m.parkingRoad)m.parkingState='parked';if(m.request)m.request.state=m.serviceStage==='toPickup'?'boarding':'alighting';if(this._isBus(type)){this.busStops++;if(V.delay[i]>20)this.busLate++;}for(const p of this.pedestrians)if(p.state==='waiting'&&Math.hypot(p.x-l.end.x,p.z-l.end.z)<12){p.state='boarding';p.boardUntil=this.time+duration;p.vehicleId=V.id[i];break;}}
   V.dwell[i]=Math.max(0,V.dwell[i]-dt);V.speed[i]=0;V.acceleration[i]=0;m.decision=label;
   if(V.dwell[i]<=0){let mergeSafe=true;if(bay){for(const other of l.list)if(other!==i&&V.active[other]&&!(this._meta[other]?.stopBay&&V.dwell[other]>0)){const separation=V.s[other]-V.s[i],gap=Math.abs(separation)-(V.length[other]+V.length[i])*.5,required=separation<0?(V.speed[other]<.15?.12:.8+V.speed[other]*1.2):2;if(gap<required){mergeSafe=false;break;}}}
    m.mergeWaiting=!mergeSafe;if(mergeSafe){m.bayExitBlend=bay?this._bayBlend(i):0;m.bayLeaveAt=this.time;m.dwellDone=true;m.stopS=undefined;m.stopStarted=0;m.decision='Rejoining traffic';
     if(m.request&&m.serviceStage==='toPickup'){m.request.state='onboard';m.request.pickupAt=this.time;m.passengers=m.request.passengers;m.serviceStage='toDropoff';if(m.request.dropoffRoad===r.id)m.nextServiceStop={stage:'toDropoff',after:V.s[i]+V.length[i]+2};}
     else if(m.request&&m.serviceStage==='toDropoff'){m.request.state='completed';m.request.dropoffAt=this.time;m.passengers=0;m.serviceStage='available';this.taxiServed+=m.request.passengers;}
     if(m.parkingWanted&&r.id===m.parkingRoad){m.parkingState='complete';this.parkingServed++;this.parkingLots.get(m.parkingLot)?.occupied.delete(V.id[i]);m.parkingLot=null;}
    }
    else{V.dwell[i]=.05;m.decision='Waiting for a gap to rejoin';}
   }
   return true;
  }
  return false;
 }
 _advanceVehicle(i,dt){
  const V=this.vehicles,m=this._meta[i];if(V.state[i]===4)return;
  const l=this.lanes[V.lane[i]];if(!l)return;
  if(m.extraReservations?.length){m.extraReservations=m.extraReservations.filter(e=>{if(V.lane[i]!==e.lane||V.s[i]+(m.connector?m.transition:0)>V.length[i]*.5+1){this._releaseJunction(i,e.node);return false;}return true;});}
  if(V.disabled[i]){V.speed[i]=0;V.acceleration[i]=0;V.braking[i]=1;V.delay[i]+=dt;m.decision='Disabled — awaiting recovery';return;}
  if(m.connector){
   const c=m.connector,desired=Math.min(8,Math.max(3,10-Math.abs(c.turn)*2.5)),acc=clamp((desired-V.speed[i])*.9,-3,TYPES[V.type[i]][5]);V.acceleration[i]=acc;V.speed[i]=Math.max(0,V.speed[i]+acc*dt);const d=V.speed[i]*dt;m.transition+=d;V.distance[i]+=d;V.wheelRotation[i]+=d/.32;
   if(m.transition>=c.length){V.lane[i]=c.to;V.s[i]=m.transition-c.length;m.connector=null;m.transition=0;m.routeIndex++;if(m.bayKey&&this._bayOwners.get(m.bayKey)===i)this._bayOwners.delete(m.bayKey);m.bayApproachReserved=false;m.bayYieldRequest=false;m.bayKey=null;m.stopBay=false;m.stopDone=false;m.dwellDone=false;m.stopS=undefined;m.gapWait=undefined;m.rampReleased=false;m.inPocket=false;m.junctionWait=0;m.laneKey=this.lanes[c.to].key;m.decision='Following route';const stats=this._roadStats.get(this.lanes[c.to].roadId);if(stats)stats.entered=(stats.entered||0)+1;}
   return;
  }
  if(m.heldNode!==null&&l.from===m.heldNode&&V.s[i]>V.length[i]*.5+1){this._releaseJunction(i,m.heldNode);m.heldNode=null;m.reservedConnector=null;}
  if(V.changeFrom[i]>=0){V.changeTime[i]+=dt;if(V.changeTime[i]>=m.changeDuration){V.changeFrom[i]=-1;V.changeTime[i]=0;V.indicator[i]=0;}}
  if(this.time>=V.nextDecision[i]){V.nextDecision[i]=this.time+.6+V.reaction[i];this._tryLaneChange(i);if(m.driver.distractionProbability>this.rng.next()&&V.speed[i]>3)m.distractionUntil=this.time+.25+V.reaction[i]*.5;}
  const lane=this.lanes[V.lane[i]],type=V.type[i],spec=TYPES[type];
  if(lane.road.turnPocket&&!m.inPocket&&V.s[i]>lane.length*.55&&this._turnFor(lane,m.route[m.routeIndex+1]?.roadId)!=='through'){m.inPocket=true;m.pocketSince=this.time;}
  if(this._roadsideStop(i,dt)){V.braking[i]=1;V.delay[i]+=dt;return;}
  const wet=this.weather==='heavyRain'?.65:this.weather==='rain'?.82:this.weather==='snow'?.55:this.weather==='fog'?.7:1;
  let desired=Math.min(this._speed(lane.road)*V.desired[i],spec[6])*wet;if(m.emergency)desired*=1.25;if(lane.road.elevation)desired*=1-Math.min(.25,Math.abs(lane.road.elevation)*.02)*(this._isHeavy(type)?1:.3);
  let gap=Infinity,leaderSpeed=desired,leader=this._leader(lane,i);if(leader>=0){gap=V.s[leader]-V.s[i]-(V.length[leader]+V.length[i])*.5;leaderSpeed=V.speed[leader];
   const lm=this._meta[leader];if(lm?.stopBay&&V.dwell[leader]>0&&lane.index!==G.roadLaneCount(lane.road,lane.dir)-1){gap=Infinity;leaderSpeed=desired;}
  }
  if(V.changeFrom[i]>=0){const oldLane=this.lanes[V.changeFrom[i]],oldLeader=oldLane?this._leader(oldLane,i):-1;if(oldLeader>=0){const oldGap=V.s[oldLeader]-V.s[i]-(V.length[oldLeader]+V.length[i])*.5;if(oldGap<gap){gap=oldGap;leaderSpeed=V.speed[oldLeader];leader=oldLeader;}}}
  const obstacleGap=Math.min(this._obstacleGap(lane,i),this._sweepGap(lane,i));if(obstacleGap<gap){gap=Math.max(.08,obstacleGap);leaderSpeed=0;m.decision='Avoiding an obstruction';}
  const pendingNode=this._node(lane.to)?.constructionPending,approachSetback=this._junctions.get(lane.to)?.degree>1?3:0,constructionLine=lane.length-Math.max(0,12-lane.endTrim),stopLine=pendingNode&&V.s[i]<constructionLine-V.length[i]*.5-.5?constructionLine:lane.length-approachSetback;
  const next=this._pickNextLane(i),distanceToLine=stopLine-V.s[i]-V.length[i]*.5;
  let permit=false;if(distanceToLine<Math.max(12,V.speed[i]*2+3)&&leader<0)permit=this._junctionAllowed(i,next);
  if(next===-2&&this._junctions.get(lane.to)?.degree<2)permit=true;
  if(!permit&&distanceToLine<gap){gap=Math.max(.08,distanceToLine);leaderSpeed=0;}if(!permit&&V.speed[i]<1&&distanceToLine<Math.max(12,lane.length*.55))m.junctionWait=(m.junctionWait||0)+dt;
  if(m.stopS!==undefined&&!m.dwellDone){const stopGap=m.stopS-V.s[i];if(stopGap<gap){gap=Math.max(.08,stopGap);leaderSpeed=0;}}
  if(m.emergency&&m.incidentId){const inc=this.incidents.find(x=>x.id===m.incidentId);if(inc&&inc.roadId===lane.roadId&&inc.dir===lane.dir&&inc.state!=='cleared'&&inc.state!=='recovering'){
    const victim=inc.slots.find(k=>V.active[k]),stop=inc.s-V.length[i]*.5-(victim===undefined?2:V.length[victim]*.5)-1.8;if(V.s[i]>=stop-2.5&&V.speed[i]<1){this._serviceIncident(i,inc,dt);return;}if(stop-V.s[i]<gap){gap=Math.max(.08,stop-V.s[i]);leaderSpeed=0;}
   }}
  const minGap=1.35+(1-V.aggression[i])*.7,timeGap=V.following[i]*(wet<1?1.35:1),a=spec[5]*(.85+V.aggression[i]*.25),b=this._isHeavy(type)?2:3.4;
  const desiredGap=minGap+Math.max(0,V.speed[i]*timeGap+V.speed[i]*(V.speed[i]-leaderSpeed)/(2*Math.sqrt(a*b)));
  let acceleration=a*(1-Math.pow(V.speed[i]/Math.max(1,desired),4)-(Number.isFinite(gap)?Math.pow(desiredGap/Math.max(.2,gap),2):0));
  acceleration=clamp(acceleration,-b*1.8,a);if(m.distractionUntil>this.time)acceleration=Math.max(-.3,V.acceleration[i]);
  const previous=V.speed[i],nextSpeed=Math.max(0,previous+acceleration*dt);let travel=(previous+nextSpeed)*.5*dt;
  if(Number.isFinite(gap)&&travel>Math.max(0,gap-.18)){const collisionRisk=leader>=0&&previous-leaderSpeed>6&&m.distractionUntil>this.time&&V.risk[i]>.88&&gap<.45;
   travel=Math.max(0,gap-.18);V.speed[i]=Math.min(nextSpeed,leaderSpeed);if(collisionRisk)this._collision(i,leader,previous-leaderSpeed);
  }else V.speed[i]=nextSpeed;
  V.acceleration[i]=dt>0?(V.speed[i]-previous)/dt:0;V.braking[i]=V.acceleration[i]<-.65||V.speed[i]<.3?1:0;V.s[i]+=travel;V.distance[i]+=travel;V.wheelRotation[i]+=travel/(type===9||type===10?.25:.33);
  V.delay[i]+=dt*Math.max(0,1-V.speed[i]/Math.max(1,desired));V.frustration[i]=clamp(V.delay[i]/(60+V.patience[i]*120),0,1);this.totalEmissions+=dt*(.14+V.speed[i]*.017+Math.max(0,V.acceleration[i])*.09)*spec[4];
  if(V.speed[i]<.4&&gap<4&&!m.stopS)m.decision=permit?'Waiting for traffic':'Waiting at the junction';else if(!m.connector&&V.changeFrom[i]<0&&V.dwell[i]<=0)m.decision=leader>=0&&gap<15?'Following the vehicle ahead':'Travelling to destination';
  if(V.s[i]>=lane.length){
   if(next===-2){if(V.s[i]>=lane.length+V.length[i]*.6)this._release(i,true);}
   else if(permit&&next>=0){m.connector=m.reservedConnector||this._connector(lane,this.lanes[next],m.inPocket);m.transition=V.s[i]-lane.length;V.indicator[i]=Math.abs(m.connector.turn)>.3?(m.connector.turn>0?2:1):0;V.changeFrom[i]=-1;}
   else {V.s[i]=Math.min(V.s[i],lane.length-V.length[i]*.5-.1);V.speed[i]=0;}
  }
  if(V.active[i]&&V.distance[i]>m.breakdownDistance&&!m.emergency&&V.speed[i]>1){this.triggerIncident(V.id[i],m.failureKind||'breakdown');m.breakdownDistance=1e12;}
 }
 _collision(a,b,relativeSpeed,kind='rear-end'){const V=this.vehicles;if(!V.active[a]||!V.active[b]||V.disabled[a]&&V.disabled[b])return;const lane=this.lanes[V.lane[a]],mass=TYPES[V.type[a]][4],severity=clamp(relativeSpeed*relativeSpeed*mass/100,1,10);
  if(V.disabled[a]||V.disabled[b]){const stopped=V.disabled[a]?a:b,moving=V.disabled[a]?b:a,inc=this.incidents.find(x=>x.slots.includes(stopped)&&x.state!=='cleared');if(inc){if(!inc.slots.includes(moving)){inc.slots.push(moving);inc.vehicleIds.push(V.id[moving]);inc.collisionType='multi-vehicle';inc.severity=clamp(inc.severity+severity*.4,1,10);V.disabled[moving]=1;V.speed[moving]=0;V.braking[moving]=1;}return;}}
  const inc=this._createIncident([a,b],lane,'collision',severity);inc.collisionType=kind;
 }
 _physicalContact(a,b){if(a.cabBounds&&b.cabBounds)return Math.max(this._rectangleContact(a.cabBounds,b.cabBounds),this._rectangleContact(a.cabBounds,b.trailerBounds),this._rectangleContact(a.trailerBounds,b.cabBounds),this._rectangleContact(a.trailerBounds,b.trailerBounds));if(a.cabBounds)return Math.max(this._rectangleContact(a.cabBounds,b),this._rectangleContact(a.trailerBounds,b));if(b.cabBounds)return Math.max(this._rectangleContact(a,b.cabBounds),this._rectangleContact(a,b.trailerBounds));return this._rectangleContact(a,b);}
 _rectangleContact(a,b){
  if(Math.abs(a.y-b.y)>2.5)return 0;const dx=b.x-a.x,dz=b.z-a.z;if(Math.hypot(dx,dz)>(a.length+b.length)*.55)return 0;
  const afx=Math.sin(a.heading),afz=Math.cos(a.heading),arx=afz,arz=-afx,bfx=Math.sin(b.heading),bfz=Math.cos(b.heading),brx=bfz,brz=-bfx;
  let penetration=Infinity;for(let k=0;k<4;k++){const x=k===0?afx:k===1?arx:k===2?bfx:brx,z=k===0?afz:k===1?arz:k===2?bfz:brz;
   const ra=Math.abs(x*afx+z*afz)*Math.max(0,a.length*.5-.06)+Math.abs(x*arx+z*arz)*Math.max(0,a.width*.5-.06),rb=Math.abs(x*bfx+z*bfz)*Math.max(0,b.length*.5-.06)+Math.abs(x*brx+z*brz)*Math.max(0,b.width*.5-.06),overlap=ra+rb-Math.abs(dx*x+dz*z);if(overlap<=0)return 0;penetration=Math.min(penetration,overlap);
  }return penetration;
 }
 _checkPhysicalContacts(){
  this._collisionHeads ||= new Int32Array(8192);this._collisionNext ||=new Int32Array(this.maxVehicles);this._collisionHeads.fill(-1);const vehicles=this.getRenderVehicles(),V=this.vehicles,hash=(x,y,z)=>(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))&8191;
  for(const a of vehicles){const i=a.slot,cx=Math.floor(a.x/18),cy=Math.floor(a.y/5),cz=Math.floor(a.z/18);
   for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(let dy=-1;dy<=1;dy++)for(let j=this._collisionHeads[hash(cx+dx,cy+dy,cz+dz)];j>=0;j=this._collisionNext[j]){
    if(V.disabled[i]&&V.disabled[j])continue;const b=this._renderPool[j],overlap=this._physicalContact(a,b);if(overlap<.2)continue;
    const avx=Math.sin(a.heading)*V.speed[i],avz=Math.cos(a.heading)*V.speed[i],bvx=Math.sin(b.heading)*V.speed[j],bvz=Math.cos(b.heading)*V.speed[j],relative=Math.hypot(avx-bvx,avz-bvz);if(relative<1.5)continue;
    const kind=V.changeFrom[i]>=0||V.changeFrom[j]>=0?'merging':Math.abs(angleDiff(a.heading,b.heading))>.5?'side-impact':'rear-end';this._collision(i,j,relative,kind);
   }
   const key=hash(cx,cy,cz);this._collisionNext[i]=this._collisionHeads[key];this._collisionHeads[key]=i;
  }
 }
 triggerIncident(vehicleId,kind='breakdown'){
  const i=this._slot(vehicleId);if(i<0||this.vehicles.disabled[i]||this._meta[i]?.connector||this._meta[i]?.emergency)return{ok:false,reason:'Select an ordinary vehicle on a road.'};
  const lane=this.lanes[this.vehicles.lane[i]];if(kind==='debris'||kind==='fallenCargo'){if(kind==='fallenCargo'&&(this.vehicles.type[i]<14||this.vehicles.type[i]>22))return{ok:false,reason:'Cargo can only fall from a freight vehicle.'};return{ok:true,incident:this._createObstacleIncident(lane,Math.max(3,this.vehicles.s[i]-this.vehicles.length[i]*.5-1.5),kind,vehicleId)};}
  return{ok:true,incident:this._createIncident([i],lane,kind,kind==='collision'?3:1)};
 }
 reportRoadDebris(roadId,fraction=.5,laneIndex=0,dir=1){const lane=this.lanes.find(l=>l.roadId===roadId&&l.index===laneIndex&&l.dir===dir);if(!lane)return{ok:false,reason:'Road lane not found.'};return{ok:true,incident:this._createObstacleIncident(lane,clamp(fraction,.1,.9)*lane.length,'debris',null)};}
 _createObstacleIncident(lane,s,kind,sourceVehicleId){const inc={id:this.nextIncidentId++,roadId:lane.roadId,dir:lane.dir,lane:lane.index,s,type:kind,severity:1,state:'reported',createdAt:this.time,responderIds:[],vehicleIds:[],slots:[],sourceVehicleId,elapsed:0,obstacle:{length:kind==='fallenCargo'?2.4:1.5,width:kind==='fallenCargo'?1.8:1.2,height:kind==='fallenCargo'?.8:.35},x:0,y:0,z:0};this._point(lane,s,inc);this.incidents.push(inc);this.accidents++;this.dispatchEmergency(inc.id,'maintenance');return inc;}
 _createIncident(slots,lane,kind,severity){
  const V=this.vehicles,inc={id:this.nextIncidentId++,roadId:lane.roadId,dir:lane.dir,lane:lane.index,s:V.s[slots[0]],type:kind,severity,state:'reported',createdAt:this.time,responderIds:[],vehicleIds:slots.map(i=>V.id[i]),slots:slots.slice(),elapsed:0,x:0,y:0,z:0};
  this._point(lane,inc.s,inc);const physical=this._meta[slots[0]]?.connector;if(physical)this._connectorPoint(physical,clamp(this._meta[slots[0]].transition/physical.length,0,1),inc);this.incidents.push(inc);this.accidents++;if(kind==='collision')this.collisions++;for(const i of slots){V.disabled[i]=1;V.speed[i]=0;V.braking[i]=1;this._meta[i].decision='Disabled — emergency response requested';}
  this.dispatchEmergency(inc.id,kind==='debris'||kind==='flatTire'||kind==='stall'?'maintenance':'tow');if(kind==='collision'&&severity>3)this.dispatchEmergency(inc.id,'ambulance');
  return inc;
 }
 dispatchEmergency(incidentId,kind='tow'){
  const inc=this.incidents.find(x=>x.id===incidentId);if(!inc||inc.state==='cleared')return{ok:false,reason:'No active incident.'};
  const road=this._roads.get(inc.roadId),from=inc.dir===1?road.a:road.b,to=inc.dir===1?road.b:road.a,type=kind==='ambulance'?29:kind==='police'?28:kind==='fire'?30:kind==='maintenance'?32:31;
  let origins=this.level.nodes.filter(n=>n.serviceStation||['hospital','fire','police','tow','maintenance'].includes(n.kind));if(!origins.length)origins=this.level.nodes.filter(n=>n.source);
  let best=null,bestCost=Infinity;for(const n of origins){const route=n.id===from?[]:this._route(n.id,from,type);if(route===null)continue;const cost=route.length;if(cost<bestCost){best=n.id;bestCost=cost;}}
  if(best===null)return{ok:false,reason:'Emergency station has no connected route.'};
  let destination=to,returnPath=[],returnCost=Infinity;for(const n of this.level.nodes)if(n.sink){const route=to===n.id?[]:this._route(to,n.id,type,inc.roadId);if(route&&route.length<returnCost){destination=n.id;returnPath=route;returnCost=route.length;}}
  const id=this.nextId;this._newDemand(best,destination,type,true,inc.id);this.pending[this.pending.length-1].route=(best===from?[]:this._route(best,from,type)).concat([{roadId:inc.roadId,dir:inc.dir}],returnPath);inc.responderIds.push(id);inc.state='responding';return{ok:true,vehicleId:id};
 }
 _serviceIncident(i,inc,dt){
  const V=this.vehicles,m=this._meta[i];V.speed[i]=0;V.braking[i]=1;V.acceleration[i]=0;m.decision='Securing and recovering the incident';
  if(!m.servicing){m.servicing=dt;inc.arrivalAt=inc.arrivalAt||this.time;inc.state='servicing';if(!inc.responseRecorded){this.responseTotal+=this.time-inc.createdAt;this.responses++;inc.responseRecorded=true;}}else m.servicing+=dt;
  if(V.type[i]!==31&&V.type[i]!==32){if(m.servicing>8){m.incidentId=null;m.emergency=false;}return;}
  const repairTime=inc.type==='flatTire'?20:inc.type==='stall'?10:inc.obstacle?8+inc.obstacle.length*2:12+inc.severity*2;if(m.servicing<repairTime)return;
  if(inc.obstacle||inc.type==='flatTire'||inc.type==='stall'){for(const slot of inc.slots)if(V.active[slot]){V.disabled[slot]=0;this._meta[slot].decision=inc.type==='flatTire'?'Tyre repaired; resuming journey':'Engine restarted; resuming journey';this._meta[slot].breakdownDistance=1e12;}inc.state='cleared';inc.clearedAt=this.time;this.serviced++;m.incidentId=null;m.emergency=false;m.servicing=0;m.decision=inc.obstacle?'Obstruction collected; returning to station':'Repair complete; returning to station';return;}
  for(const slot of inc.slots)if(V.active[slot]){V.state[slot]=4;V.disabled[slot]=0;m.carried.push(slot);this._meta[slot].carriedBy=i;}
  inc.state='recovering';inc.recoveryAt=this.time;m.emergency=false;m.decision='Transporting recovered vehicle';m.stopS=undefined;m.dwellDone=true;
  // The damaged agents remain counted and physically carried by the recovery truck until its boundary exit.
 }
 _updateIncidents(dt){
  for(const inc of this.incidents){if(inc.state==='cleared')continue;inc.elapsed=this.time-inc.createdAt;if(inc.state==='reported'&&this._ticks%200===0)this.dispatchEmergency(inc.id,inc.obstacle||inc.type==='flatTire'||inc.type==='stall'?'maintenance':'tow');}
 }
 _initPedestrians(){
  const theme=this.level.theme||'';if(/highway|interchange|port/.test(theme))return;
  const eligible=this.level.nodes.filter(n=>!n.source&&!n.sink);for(let i=0;i<Math.min(36,eligible.length*4);i++){
   const node=eligible[i%eligible.length],out=this._outgoing.get(node.id)||[];if(!out.length)continue;const lane=this.lanes[out[i%out.length]],p=this._point(lane,lane.length*this.rng.next()),side=lane.offset<0?-1:1;
   this.pedestrians.push({id:i+1,x:p.x+Math.cos(p.heading)*side*4.8,y:p.y,z:p.z-Math.sin(p.heading)*side*4.8,heading:p.heading,state:'walking',destination:lane.to,speed:.9+this.rng.next()*.5,lane:lane.id,s:this.rng.next()*lane.length,side,wait:0,boardUntil:0,color:PALETTE[i%PALETTE.length]});
  }
 }
 _updatePedestrians(dt){
  for(const j of this._junctions.values())j.pedestrians=0;
  for(const p of this.pedestrians){const lane=this.lanes[p.lane];if(!lane)continue;
   if(p.state==='boarding'){if(this.time>p.boardUntil){p.state='walking';p.s=0;}else continue;}
   if(p.state==='walking'){p.s+=p.speed*dt;if(p.s>=lane.length){p.s=lane.length;p.state='waiting';p.wait=0;}const point=this._point(lane,p.s);p.x=point.x+Math.cos(point.heading)*p.side*4.8;p.z=point.z-Math.sin(point.heading)*p.side*4.8;p.y=point.y;p.heading=point.heading;}
   else if(p.state==='waiting'){
    p.wait+=dt;const node=this._node(lane.to),j=this._junctions.get(lane.to),signal=this.getSignalState(lane.to),safe=(!node.signal&&j.owner===-1&&p.wait>2)||(signal.phase==='pedestrian');
    if(node.crossing&&safe){p.state='crossing';p.crossProgress=0;p.crossStartX=p.x;p.crossStartZ=p.z;}
    else if(!node.crossing&&p.wait>3){const candidates=this._outgoing.get(lane.to)||[];if(candidates.length){p.lane=candidates[(p.id+this.day)%candidates.length];p.s=0;p.state='walking';}}
   }else if(p.state==='crossing'){
    const j=this._junctions.get(lane.to);j.pedestrians++;p.crossProgress+=p.speed*dt;const distance=(G.roadLaneCount(lane.road,lane.dir)||1)*6.2+3,t=clamp(p.crossProgress/distance,0,1);p.x=p.crossStartX-Math.cos(lane.end.heading)*p.side*distance*t;p.z=p.crossStartZ+Math.sin(lane.end.heading)*p.side*distance*t;p.heading=lane.end.heading-p.side*Math.PI/2;
    if(t>=1){p.side*=-1;p.state='walking';p.s=0;const candidates=this._outgoing.get(lane.to)||[];if(candidates.length)p.lane=candidates[p.id%candidates.length];}
   }
  }
 }
 step(dt=.05){
  if(!Number.isFinite(dt)||dt<=0)return;this._remainder+=Math.min(dt,3600);let steps=0;
  while(this._remainder+1e-9>=this.fixedStep&&steps<72000){this._remainder-=this.fixedStep;this._tick(this.fixedStep);steps++;}
 }
 _tick(dt){
  this.time+=dt;this._ticks++;const hours=this.startHour+this.time*this.clockScale/3600;this.day=Math.floor(hours/24);this.hour=hours%24;
  if(this.time-this._lastRouteCache>5){this._routeCache.clear();this._coverageCache.clear();this._lastRouteCache=this.time;}
  if(this.mode==='endless')this._advanceEndless();else if(this.level.elasticDemand&&this._ticks%200===1)this._advanceElasticDemand();
  this._generate(dt);this._indexLanes();this._spawnPending();this._updatePedestrians(dt);
  const V=this.vehicles;
  // Front-to-back lane updates prevent a follower from consuming a leader's previous space.
  this._advanced ||= new Uint32Array(this.maxVehicles);for(const l of this.lanes)for(const i of l.list)if(this._advanced[i]!==this._ticks&&V.active[i]){this._advanced[i]=this._ticks;this._advanceVehicle(i,dt);}
  for(let i=0;i<this.maxVehicles;i++)if(V.active[i]&&this._advanced[i]!==this._ticks){this._advanced[i]=this._ticks;this._advanceVehicle(i,dt);}
  for(let i=0;i<this.maxVehicles;i++)if(V.active[i]){const m=this._meta[i],target=m.stopBay&&m.stopS!==undefined&&!m.dwellDone?(m.stopStarted?1:clamp(1-Math.abs(V.s[i]-m.stopS)/7,0,1)):0;m.bayBlendState=(m.bayBlendState||0)+clamp(target-(m.bayBlendState||0),-dt*.4,dt*.4);}
  for(const p of this.getRenderVehicles())if(p.type==='semi'||p.type==='container'){const i=p.slot,m=this._meta[i],l=this.lanes[V.lane[i]];const hitch=V.length[i]*.5-3.6,hx=p.x+Math.sin(p.heading)*hitch,hz=p.z+Math.cos(p.heading)*hitch;if(m.trailerHeading===undefined)m.trailerHeading=p.heading;if(m.hitchX!==undefined){const vx=(hx-m.hitchX)/dt,vz=(hz-m.hitchZ)/dt;m.trailerHeading+=(vx*Math.cos(m.trailerHeading)-vz*Math.sin(m.trailerHeading))/Math.max(3,(V.length[i]-3.6)*.72)*dt;}m.hitchX=hx;m.hitchZ=hz;if(m.bayApproachReserved&&m.dwellDone&&this._bayBlend(i)<.01&&Math.abs(angleDiff(p.heading,m.trailerHeading))<.08){m.bayApproachReserved=false;m.bayYieldRequest=false;}if(m.sweptSourceRoadId!==undefined&&l.roadId!==m.sweptSourceRoadId&&!m.connector&&V.s[i]>V.length[i]*.5+1)m.sweptSourceRoadId=null;if(m.sweptRoadId===l.roadId&&!m.connector&&V.s[i]>V.length[i]*.5+1&&Math.abs(angleDiff(p.heading,m.trailerHeading))<.06)m.sweptRoadId=null;}
  if(this._ticks%2===0)this._checkPhysicalContacts();
  this._updateIncidents(dt);if(this._ticks%10===0){this._updateRoadStats();this._applyDrainedEdits();}
  if(this._ticks%200===0){const direction=this.hour<12?1:-1;for(const r of this.level.roads)if(r.reversible&&r._reversibleDirection!==direction&&!this._pendingEdits.has(r.id))this.editRoad(r.id,{_reversibleDirection:direction});}
  if(this.time-this._lastHistory>=5){const m=this.metrics();this.history.push({time:this.time,hour:this.hour,completed:m.completed,pending:m.pending,speed:m.avgSpeed,delay:m.avgDelay,queue:m.maxQueue,throughput:m.throughput});if(this.history.length>576)this.history.shift();this._lastHistory=this.time;}
 }
 _updateRoadStats(){
  const V=this.vehicles;for(const r of this.level.roads){let count=0,speed=0,queued=0,occupied=0,delay=0,capacity=0;
   for(const li of this._roadLanes.get(r.id)||[]){const l=this.lanes[li];capacity+=l.length/6;for(const i of l.list){if(V.lane[i]!==li)continue;count++;speed+=V.speed[i];delay+=this._meta[i]?.junctionWait||0;occupied+=V.length[i]+1.8;if(V.speed[i]<1)queued++;}}
   const st=this._roadStats.get(r.id);if(!st)continue;const totalLength=(this._roadLanes.get(r.id)||[]).reduce((s,li)=>s+this.lanes[li].length,0);
   st.density=totalLength?count/totalLength*1000:0;st.avgSpeed=count?speed/count:this._speed(r);st.queue=queued;st.delay=count?delay/count:0;st.occupancy=totalLength?clamp(occupied/totalLength,0,1):0;st.capacity=capacity;st.flow=(st.entered||0)/Math.max(1,this.time)*3600;st.noise=count*(.3+st.avgSpeed*.06);st.emissions=count*(.2+st.avgSpeed*.015);const incidents=this.incidents.filter(x=>x.roadId===r.id&&x.state!=='cleared');st.incidents=incidents.length;st.emergencyTime=incidents.length?incidents.reduce((s,x)=>s+(x.arrivalAt||this.time)-x.createdAt,0)/incidents.length:0;st.weightLimit=r.weightLimit||60;st.pedestrianConflicts=(this._junctions.get(r.a)?.pedestrians||0)+(this._junctions.get(r.b)?.pedestrians||0);
   let routes=0,active=0;for(let i=0;i<this.maxVehicles;i++)if(V.active[i]){active++;if(this._meta[i]?.route.some(p=>p.roadId===r.id))routes++;}st.routePopularity=active?routes/active:0;st.parkingCapacity=this.parkingLots.get(r.id)?.capacity||0;st.parkingOccupied=this.parkingLots.get(r.id)?.occupied.size||0;st.demand=0;for(const d of this.level.demand||[]){const path=this._route(d.from,d.to,1);if(path?.some(p=>p.roadId===r.id))st.demand+=d.rate*this._demandMultiplier(d);}
  }
 }
 getRoadStats(id){return this._roadStats.get(id)||{density:0,avgSpeed:0,queue:0,delay:0,occupancy:0,capacity:0,noise:0,emissions:0,flow:0};}
 getODFlows(){const V=this.vehicles,demand=this.level.demand||[];this._odFlowRows ||=new Map();for(const row of this._odFlowRows.values()){row.rate=0;row.active=0;row.pending=0;}for(const d of demand){const key=d.from+'>'+d.to;let row=this._odFlowRows.get(key);if(!row){row={from:d.from,to:d.to,rate:0,active:0,pending:0};this._odFlowRows.set(key,row);}row.rate+=d.rate*(this.level.units?.demand==='vehicles/second'?60:1)*this._demandMultiplier(d);}for(let i=0;i<this.maxVehicles;i++)if(V.active[i]){const m=this._meta[i],row=this._odFlowRows.get(m.origin+'>'+m.destination);if(row)row.active++;}for(const p of this.pending){const row=this._odFlowRows.get(p.from+'>'+p.to);if(row)row.pending++;}this._odFlows.length=0;for(const row of this._odFlowRows.values())this._odFlows.push(row);return this._odFlows;}
 getEmergencyCoverage(roadId){if(this._coverageCache.has(roadId))return this._coverageCache.get(roadId);const r=this._roads.get(roadId);if(!r||r.closed)return Infinity;let stations=this.level.nodes.filter(n=>n.serviceStation||['hospital','fire','police','tow','maintenance'].includes(n.kind));if(!stations.length)stations=this.level.nodes.filter(n=>n.source);let best=Infinity;
  for(const station of stations)for(const li of this._roadLanes.get(roadId)||[]){const lane=this.lanes[li],path=this._route(station.id,lane.from,31,null,false);if(path===null)continue;let seconds=lane.full*.5/Math.max(2,this.getRoadStats(roadId).avgSpeed||this._speed(r));for(const edge of path){const rr=this._roads.get(edge.roadId),st=this.getRoadStats(edge.roadId);seconds+=G.roadLength(this.level,rr)/Math.max(2,st.avgSpeed||this._speed(rr))+(st.delay||0);}best=Math.min(best,seconds);}
  this._coverageCache.set(roadId,best);return best;
 }
 _accessibilityCost(pair){const route=this._route(pair.from,pair.to,1,null,false);if(!route)return Infinity;let cost=0;for(const e of route){const r=this._roads.get(e.roadId),count=G.roadLaneCount(r,e.dir);cost+=G.roadLength(this.level,r)/this._speed(r)/Math.pow(count,.18)+(this._roadStats.get(r.id)?.queue||0)*.35/Math.max(1,count);}return Math.max(1,cost);}
 _advanceElasticDemand(){for(const d of this.level.demand){const key=d.from+'>'+d.to,cost=this._accessibilityCost(d);if(!Number.isFinite(cost))continue;if(!this._elasticBaselines.has(key))this._elasticBaselines.set(key,cost);const elasticity=this.level.demandElasticity??.35,factor=clamp(Math.pow(this._elasticBaselines.get(key)/cost,elasticity),1,1.8),old=this._elasticFactors.get(key)||1;this._elasticFactors.set(key,factor);if(factor>old+.04)this.endlessEvents.push({time:this.time,type:'induced-demand',from:d.from,to:d.to,factor,message:'Lower journey costs attract additional trips to this corridor.'});}}
 _advanceEndless(){if(this._ticks%200===1)this._advanceElasticDemand();const weatherStage=Math.floor(this.time/90);if(weatherStage>this._endlessWeatherStage){this._endlessWeatherStage=weatherStage;const conditions=['clear','overcast','rain','heavyRain','fog'],index=((this.level.seed||1)+Math.imul(weatherStage,7919))>>>0;this.weather=conditions[index%conditions.length];this.endlessEvents.push({time:this.time,type:'weather',weather:this.weather,message:'Weather changed; braking and visibility now affect traffic.'});}
  const demandStage=Math.floor(this.time/180);if(demandStage>this._endlessDemandStage){this._endlessDemandStage=demandStage;const sources=this.level.nodes.filter(n=>n.source),sinks=this.level.nodes.filter(n=>n.sink);if(sources.length&&sinks.length){const from=sources[demandStage%sources.length].id;let to=sinks[(demandStage+1)%sinks.length].id;if(to===from)to=sinks[(demandStage+2)%sinks.length].id;if(to!==from&&this._route(from,to,1)){const existing=this.level.demand.find(d=>d.from===from&&d.to===to);if(existing)existing.rate*=1.12;else{this.level.demand.push({from,to,rate:3+demandStage%4});this._demandAcc.push(0);}this.endlessEvents.push({time:this.time,type:'demand',from,to,message:'A growing district adds trips to the road network.'});}}}
  if(this._ticks%200===0){this.endlessNeeds.length=0;for(const[r,s]of this._roadStats)if(s.queue>4||s.occupancy>.65)this.endlessNeeds.push({roadId:r,type:'capacity',queue:s.queue,occupancy:s.occupancy});for(const inc of this.incidents)if(inc.state!=='cleared'&&!inc.arrivalAt)this.endlessNeeds.push({roadId:inc.roadId,type:'emergency-access',waiting:this.time-inc.createdAt});}if(this.endlessEvents.length>80)this.endlessEvents.shift();
 }
 metrics(){
  if(this._metricTick===this._ticks)return this._metrics;const V=this.vehicles,reachability=new Map(),reachable=(from,to,type,prev=null)=>{const key=from+'>'+to+':'+type+':'+prev;if(!reachability.has(key))reachability.set(key,!!this._route(from,to,type,prev,false));return reachability.get(key);};let active=0,speed=0,delay=this.totalDelay,queue=0,unserved=0;
  for(let i=0;i<this.maxVehicles;i++)if(V.active[i]){active++;speed+=V.speed[i];delay+=V.delay[i]+Math.max(0,V.departed[i]-V.created[i]);const l=this.lanes[V.lane[i]],m=this._meta[i];if(V.state[i]!==4&&l&&l.to!==m.destination&&!reachable(l.to,m.destination,V.type[i],l.roadId))unserved++;}
  for(const p of this.pending){delay+=this.time-p.created;if(!reachable(p.from,p.to,p.type))unserved++;}
  for(const s of this._roadStats.values())queue=Math.max(queue,s.queue);
  let overdue=0;for(const inc of this.incidents)if(!inc.arrivalAt&&inc.state!=='cleared')overdue=Math.max(overdue,this.time-inc.createdAt);
  const m={};m.active=active;m.completed=this.totalCompleted;m.generated=this.totalGenerated;m.pending=this.pending.length;m.recovered=this.totalRecovered;m.avgSpeed=active?speed/active:0;m.avgDelay=this.totalGenerated?delay/this.totalGenerated:0;m.maxQueue=queue;m.throughput=this.totalGenerated?this.totalCompleted/this.totalGenerated*100:0;m.accidents=this.collisions;m.incidentCount=this.accidents;m.activeIncidents=this.incidents.filter(x=>x.state!=='cleared').length;m.passengersServed=this.taxiServed;m.passengerRequests=this.requests.length;m.parkingServed=this.parkingServed;m.parkingSearches=this.parkingSearches;m.collisions=this.collisions;m.emergencyTime=Math.max(overdue,this.responses?this.responseTotal/this.responses:0);m.emissions=this.totalEmissions;m.safety=Math.max(0,100-(this.collisions*5+this.nearMisses)*100/Math.max(100,this.totalGenerated));m.busReliability=this.busStops?Math.max(0,100-this.busLate/this.busStops*100):100;m.unserved=unserved;m.conserved=this.totalGenerated===active+this.pending.length+this.totalCompleted+this.totalRecovered;m.day=this.day;m.time=this.time;this._metricTick=this._ticks;this._metrics=m;return m;
 }
 _slot(id){const V=this.vehicles;for(let i=0;i<this.maxVehicles;i++)if(V.active[i]&&V.id[i]===Number(id))return i;return-1;}
 getRenderVehicles(){
  const V=this.vehicles,result=this._renderList;result.length=0;
  for(let i=0;i<this.maxVehicles;i++)if(V.active[i]&&V.state[i]!==4){const m=this._meta[i],r=this._renderPool[i],l=this.lanes[V.lane[i]];if(!l)continue;
   const previous=r.heading;if(m.connector)this._connectorPoint(m.connector,clamp(m.transition/m.connector.length,0,1),r);else this._point(l,V.s[i],r);
   if(V.changeFrom[i]>=0){const old=this.lanes[V.changeFrom[i]];if(old){const p=this._point(old,V.s[i]),q=clamp(V.changeTime[i]/m.changeDuration,0,1),smooth=q*q*(3-2*q);r.x=p.x+(r.x-p.x)*smooth;r.z=p.z+(r.z-p.z)*smooth;r.heading+=Math.sin(q*Math.PI)*.09*(l.offset-old.offset);}}
   const bay=this._bayBlend(i);if(bay){const side=(this.level.trafficSide||this.level.drivingSide)==='right'?1:-1;r.x+=Math.cos(r.heading)*side*2.5*bay;r.z-=Math.sin(r.heading)*side*2.5*bay;}
   if(m.inPocket&&!m.connector){const blend=clamp((this.time-m.pocketSince)/2.4,0,1),side=(this.level.trafficSide||this.level.drivingSide)==='right'?1:-1;r.x+=Math.cos(r.heading)*side*3.1*blend;r.z-=Math.sin(r.heading)*side*3.1*blend;}
   r._before ||= {};r._after ||= {};const before=m.connector?this._connectorPoint(m.connector,clamp((m.transition-.1)/m.connector.length,0,1),r._before):this._point(l,V.s[i]-.1,r._before),after=m.connector?this._connectorPoint(m.connector,clamp((m.transition+.1)/m.connector.length,0,1),r._after):this._point(l,V.s[i]+.1,r._after);r.grade=-Math.atan2(after.y-before.y,Math.hypot(after.x-before.x,after.z-before.z));
   r.id=V.id[i];r.length=V.length[i];r.width=V.width[i];r.height=V.height[i];r.type=TYPES[V.type[i]][0];r.speed=V.speed[i];r.acceleration=V.acceleration[i];r.wheelRotation=V.wheelRotation[i];r.distance=V.distance[i];r.steer=m.connector?clamp(m.connector.turn*.18,-.55,.55):clamp(angleDiff(r.heading,previous)*2,-.35,.35);r.pitch=clamp(-V.acceleration[i]*.007,-.03,.03);r.roll=clamp(r.steer*V.speed[i]*.006,-.035,.035);r.braking=!!V.braking[i];r.indicator=V.indicator[i];r.emergency=!!m.emergency;r.disabled=!!V.disabled[i];r.color=m.color;r.route=m.route;r.destination=m.destination;r.driver=m.driver;r.state=m.decision;r.carrying=m.carried.length;r.slot=i;r.passengers=m.passengers||0;r.serviceStage=m.serviceStage||null;r.fleetId=m.fleetId;r.parkingState=m.parkingState||null;
   if(V.type[i]===18||V.type[i]===19){r.trailerHeading=m.trailerHeading??r.heading;r.cabLength=3.6;r.trailerLength=r.length-3.6;const front=r.length*.5-1.8,hitch=r.length*.5-3.6;r.cabX=r.x+Math.sin(r.heading)*front;r.cabZ=r.z+Math.cos(r.heading)*front;r.hitchX=r.x+Math.sin(r.heading)*hitch;r.hitchZ=r.z+Math.cos(r.heading)*hitch;r.trailerX=r.hitchX-Math.sin(r.trailerHeading)*r.trailerLength*.5;r.trailerZ=r.hitchZ-Math.cos(r.trailerHeading)*r.trailerLength*.5;r.cabBounds ||= {};r.trailerBounds ||= {};Object.assign(r.cabBounds,{x:r.cabX,y:r.y,z:r.cabZ,length:r.cabLength,width:r.width,heading:r.heading});Object.assign(r.trailerBounds,{x:r.trailerX,y:r.y,z:r.trailerZ,length:r.trailerLength,width:r.width,heading:r.trailerHeading});}else{r.trailerHeading=undefined;r.cabBounds=null;r.trailerBounds=null;}
   r.carriedVehicles ||= [];r.carriedVehicles.length=m.carried.length;for(let k=0;k<m.carried.length;k++){const slot=m.carried[k];r.carriedVehicles[k] ||= {};Object.assign(r.carriedVehicles[k],{id:V.id[slot],type:TYPES[V.type[slot]][0],length:V.length[slot],width:V.width[slot],height:V.height[slot],color:this._meta[slot]?.color||PALETTE[0]});}result.push(r);
  }
  return result;
 }
 getVehicle(id){const slot=this._slot(id);if(slot<0)return null;this.getRenderVehicles();return this._renderPool[slot];}
 _bayBlend(i){return this._meta[i]?.bayBlendState||0;}
 setWeather(name){if(!['clear','overcast','rain','heavyRain','fog','snow'].includes(name))return false;this.weather=name;return true;}
 _roadOccupied(id){const V=this.vehicles;for(let i=0;i<this.maxVehicles;i++)if(V.active[i]&&V.state[i]!==4){const m=this._meta[i],l=this.lanes[V.lane[i]];if(l?.roadId===id||m?.reservedConnector&&m.reservedConnector.to>=0&&this.lanes[m.reservedConnector.to]?.roadId===id||m?.connector&&(this.lanes[m.connector.to]?.roadId===id||this.lanes[m.connector.from]?.roadId===id))return true;}return false;}
 _isRoadClosing(id){return this._pendingEdits.size>0&&this._pendingEdits.keys().next().value===id;}
 editRoad(id,changes){
  const road=this._roads.get(id);if(!road)return{ok:false,reason:'Road not found.'};
  if(changes.lanes!==undefined&&(!Number.isInteger(changes.lanes)||changes.lanes<1||changes.lanes>6))return{ok:false,reason:'Roads need one to six lanes in each direction.'};
  if(changes.directionalLanes){const d=changes.directionalLanes;if(!Number.isInteger(d.forward)||!Number.isInteger(d.reverse)||d.forward<0||d.reverse<0||d.forward>6||d.reverse>6||d.forward+d.reverse<1)return{ok:false,reason:'Set zero to six lanes per direction, retaining at least one.'};}
  const topology=['lanes','directionalLanes','oneWay','closed','a','b','control','elevation','remove','reversible','_reversibleDirection','reversed'].some(k=>k in changes&&JSON.stringify(changes[k])!==JSON.stringify(road[k]));
  if(topology&&this._roadOccupied(id)){this._pendingEdits.set(id,{...changes});for(const li of this._roadLanes.get(id)||[])this.lanes[li].closing=this._isRoadClosing(id);this._routeCache.clear();return{ok:true,pending:true,reason:'Waiting for vehicles to clear the construction area.'};}
  if(topology)this._commitRoad(id,changes);else{Object.assign(road,changes);this._routeCache.clear();this.networkVersion++;}return{ok:true,pending:false};
 }
 _commitRoad(id,changes){const road=this._roads.get(id);if(!road)return;if(changes.remove)this.level.roads=this.level.roads.filter(r=>r.id!==id);else Object.assign(road,changes);this._pendingEdits.delete(id);this.rebuildNetwork();}
 _junctionClearForWorks(id){const V=this.vehicles;for(let i=0;i<this.maxVehicles;i++)if(V.active[i]&&V.state[i]!==4){const l=this.lanes[V.lane[i]],m=this._meta[i];if(m.connector?.node===id)return false;if(l?.to===id&&V.s[i]>l.length-Math.max(0,12-l.endTrim)-V.length[i]*.5-1)return false;if(l?.from===id&&V.s[i]<Math.max(0,12-l.startTrim)+V.length[i]*.5+1)return false;}return true;}
 _applyDrainedEdits(){const first=this._pendingEdits.entries().next().value;if(first&&!this._roadOccupied(first[0]))this._commitRoad(first[0],first[1]);for(const [id,changes]of this._pendingNodes)if(this._junctionClearForWorks(id)){const node=this._node(id);Object.assign(node,changes);delete node.constructionPending;this._pendingNodes.delete(id);this.rebuildNetwork();break;}}
 editNode(id,changes){const n=this._node(id);if(!n)return{ok:false,reason:'Junction not found.'};if(['x','z','y'].some(k=>k in changes&&changes[k]!==n[k])&&this.level.roads.some(r=>(r.a===id||r.b===id)&&this._roadOccupied(r.id)))return{ok:false,reason:'Wait for connected roads to clear before moving a junction.'};const geometric=('roundabout'in changes&&!!changes.roundabout!==!!n.roundabout)||('roundaboutRadius'in changes&&changes.roundaboutRadius!==n.roundaboutRadius);if(geometric&&!this._junctionClearForWorks(id)){this._pendingNodes.set(id,clone(changes));n.constructionPending=true;return{ok:true,pending:true,reason:'Waiting for the junction construction area to clear.'};}Object.assign(n,changes);if(geometric)this.rebuildNetwork();else{this._routeCache.clear();this.networkVersion++;}return{ok:true};}
 addRoad(road){if(this._roads.has(road.id))return{ok:false,reason:'This road ID is already used.'};if(!this._nodes.has(road.a)||!this._nodes.has(road.b)||road.a===road.b)return{ok:false,reason:'Connect two different existing junctions.'};if(G.roadLength(this.level,road)<10)return{ok:false,reason:'Road is too short.'};this.level.roads.push(clone(road));this.rebuildNetwork();return{ok:true};}
 removeRoad(id){return this.editRoad(id,{remove:true});}
 applyLayout(layout){
  if(!layout?.roads||!layout?.nodes)return{ok:false,reason:'Invalid layout.'};let pending=false;
  // A complete layout replaces the construction intent as well as installed roads.
  // Undoing a queued widening must cancel it, not refund it and let it build later.
  this._pendingEdits.clear();this._pendingNodes.clear();for(const l of this.lanes)l.closing=false;for(const n of this.level.nodes)delete n.constructionPending;this._routeCache.clear();
  for(const n of layout.nodes){const old=this._node(n.id);if(old){const changes=clone(n);for(const key of Object.keys(old))if(!(key in n)&&key!=='constructionPending')changes[key]=null;const result=this.editNode(n.id,changes);if(!result.ok)return result;pending||=!!result.pending;}else this.level.nodes.push(clone(n));}
  for(const road of this.level.roads.slice())if(!layout.roads.some(r=>r.id===road.id)){const result=this.removeRoad(road.id);pending||=!!result.pending;}
  for(const road of layout.roads){const old=this._roads.get(road.id),changes=clone(road);if(old)for(const key of Object.keys(old))if(!(key in road))changes[key]=null;const result=old?this.editRoad(road.id,changes):this.addRoad(road);if(!result.ok)return result;pending||=!!result.pending;}
  return{ok:true,pending};
 }
 getConstructionLayout(){const layout=clone(this.level);for(const n of layout.nodes)delete n.constructionPending;for(const [id,changes]of this._pendingEdits){if(changes.remove)layout.roads=layout.roads.filter(r=>r.id!==id);else{const road=layout.roads.find(r=>r.id===id);if(road)Object.assign(road,clone(changes));}}for(const[id,changes]of this._pendingNodes){const n=layout.nodes.find(n=>n.id===id);if(n)Object.assign(n,clone(changes));}return layout;}
 snapshot(){
  const vehicles={};for(const key in this.vehicles)vehicles[key]=Array.from(this.vehicles[key]);
  return{version:1,level:clone(this.level),options:{maxVehicles:this.maxVehicles,mode:this.mode,clockScale:this.clockScale},time:this.time,startHour:this.startHour,networkVersion:this.networkVersion,weather:this.weather,rngState:this.rng.state,ticks:this._ticks,remainder:this._remainder,nextId:this.nextId,nextIncidentId:this.nextIncidentId,totals:{generated:this.totalGenerated,completed:this.totalCompleted,recovered:this.totalRecovered,delay:this.totalDelay,travel:this.totalTravel,free:this.totalFreeTravel,accidents:this.accidents,collisions:this.collisions,emissions:this.totalEmissions,busStops:this.busStops,busLate:this.busLate,serviced:this.serviced,response:this.responseTotal,responses:this.responses},vehicles,meta:clone(this._meta),pending:clone(this.pending),incidents:clone(this.incidents),pedestrians:clone(this.pedestrians),demandAcc:this._demandAcc.slice(),history:clone(this.history),pendingEdits:Array.from(this._pendingEdits),pendingNodes:Array.from(this._pendingNodes),endless:{elasticBaselines:Array.from(this._elasticBaselines),elasticFactors:Array.from(this._elasticFactors),weatherStage:this._endlessWeatherStage,demandStage:this._endlessDemandStage,events:clone(this.endlessEvents),needs:clone(this.endlessNeeds)},services:{requests:clone(this.requests),idleTaxis:clone(this.idleTaxis),taxiServed:this.taxiServed,parkingServed:this.parkingServed,parkingSearches:this.parkingSearches,bayOwners:Array.from(this._bayOwners),parkingLots:Array.from(this.parkingLots.values()).map(x=>({...x,occupied:Array.from(x.occupied)}))}};
 }
 restore(data){
  if(!data||data.version!==1||!data.vehicles||!Array.isArray(data.level?.nodes)||!Array.isArray(data.level?.roads))return{ok:false,reason:'Unsupported or damaged simulation save.'};
  try{
   for(const key of ['time','startHour','rngState','ticks','nextId','nextIncidentId'])if(!Number.isFinite(data[key])||data[key]<0)throw Error('Invalid clock or random state');
   if(!data.totals||Object.values(data.totals).some(x=>!Number.isFinite(x)||x<0))throw Error('Invalid totals');
   if(!Array.isArray(data.meta)||data.meta.length!==this.maxVehicles)throw Error('Invalid agent metadata');
   for(const key in this.vehicles){const a=data.vehicles[key];if(!Array.isArray(a)||a.length!==this.maxVehicles||a.some(x=>!Number.isFinite(x)))throw Error('Invalid vehicle array');}
   const temp=new Simulation(clone(data.level),{...data.options,maxVehicles:this.maxVehicles});
   for(let i=0;i<this.maxVehicles;i++)if(data.vehicles.active[i]){const m=data.meta[i];if(data.vehicles.active[i]!==1||data.vehicles.type[i]<0||data.vehicles.type[i]>=TYPES.length||!Number.isInteger(data.vehicles.type[i])||!temp.lanes[data.vehicles.lane[i]]||!m||!Array.isArray(m.route)||!temp._nodes.has(m.destination)||!Number.isFinite(data.vehicles.s[i])||data.vehicles.speed[i]<0)throw Error('Invalid active vehicle');}
   const result=temp._loadSnapshot(data);if(result.ok)Object.assign(this,temp);return result;
  }catch(error){return{ok:false,reason:'The simulation save could not be restored: '+error.message};}
 }
 _loadSnapshot(data){
  if(!data||data.version!==1||!data.vehicles||!Array.isArray(data.level?.nodes)||!Array.isArray(data.level?.roads))return{ok:false,reason:'Unsupported or damaged simulation save.'};
  try{
   if(data.vehicles.active.length!==this.maxVehicles)return{ok:false,reason:'Vehicle capacity differs from this save.'};
   this.level=clone(data.level);this._pendingEdits=new Map(data.pendingEdits||[]);this._pendingNodes=new Map(data.pendingNodes||[]);this.vehicles.active.fill(0);this.rebuildNetwork();
   for(const key in this.vehicles){if(!Array.isArray(data.vehicles[key])||data.vehicles[key].length!==this.maxVehicles)throw Error('Invalid vehicle array');this.vehicles[key].set(data.vehicles[key]);}
   this._meta=clone(data.meta);if(data.endless){this._elasticBaselines=new Map(data.endless.elasticBaselines||[]);this._elasticFactors=new Map(data.endless.elasticFactors||[]);this._endlessWeatherStage=data.endless.weatherStage;this._endlessDemandStage=data.endless.demandStage;this.endlessEvents=clone(data.endless.events||[]);this.endlessNeeds=clone(data.endless.needs||[]);}if(data.services){this.requests=clone(data.services.requests||[]);this.idleTaxis=clone(data.services.idleTaxis||[]);this.taxiServed=data.services.taxiServed||0;this.parkingServed=data.services.parkingServed||0;this.parkingSearches=data.services.parkingSearches||0;this._bayOwners=new Map(data.services.bayOwners||[]);this.parkingLots=new Map((data.services.parkingLots||[]).map(x=>[x.roadId,{...x,occupied:new Set(x.occupied)}]));for(const m of this._meta)if(m?.request)m.request=this.requests.find(x=>x.id===m.request.id)||m.request;}this.pending=clone(data.pending||[]);for(const p of this.pending)if(p.request)p.request=this.requests.find(x=>x.id===p.request.id)||p.request;this.incidents=clone(data.incidents||[]);this.pedestrians=clone(data.pedestrians||[]);this._demandAcc=data.demandAcc.slice();this.history=clone(data.history||[]);
   this.networkVersion=data.networkVersion??this.networkVersion;this.time=data.time;this.startHour=data.startHour;this.weather=data.weather;this.rng.state=data.rngState;this._ticks=data.ticks;this._remainder=data.remainder||0;this.nextId=data.nextId;this.nextIncidentId=data.nextIncidentId;
   const t=data.totals;this.totalGenerated=t.generated;this.totalCompleted=t.completed;this.totalRecovered=t.recovered;this.totalDelay=t.delay;this.totalTravel=t.travel;this.totalFreeTravel=t.free;this.accidents=t.accidents;this.collisions=t.collisions;this.totalEmissions=t.emissions;this.busStops=t.busStops;this.busLate=t.busLate;this.serviced=t.serviced;this.responseTotal=t.response;this.responses=t.responses||0;
   this._freeCount=0;for(let i=this.maxVehicles-1;i>=0;i--)if(!this.vehicles.active[i])this._free[this._freeCount++]=i;
   for(const j of this._junctions.values()){j.owner=-1;j.reservations.clear();}for(let i=0;i<this.maxVehicles;i++)if(this.vehicles.active[i]&&this._meta[i]?.heldNode!==null){for(const e of this._meta[i].extraReservations||[]){const x=this._junctions.get(e.node);if(x)x.reservations.add(i);}const j=this._junctions.get(this._meta[i].heldNode);if(j){j.owner=i;j.reservations.add(i);}}
   const hours=this.startHour+this.time*this.clockScale/3600;this.day=Math.floor(hours/24);this.hour=hours%24;this._metricTick=-1;this._lastRouteCache=this.time;this._lastHistory=this.time;this._advanced=new Uint32Array(this.maxVehicles);this._indexLanes();this._updateRoadStats();return{ok:true};
  }catch(error){return{ok:false,reason:'The simulation save could not be restored: '+error.message};}
 }
}
G.Simulation=Simulation;
})(globalThis.GRIDLOCK);
