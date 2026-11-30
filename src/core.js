/* GRIDLOCK — Living Roads. Shared deterministic mathematics. */
globalThis.GRIDLOCK ||= {};
(function(G){
'use strict';
G.VERSION='1.0.0';
G.clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
G.lerp=(a,b,t)=>a+(b-a)*t;
G.RNG=class{constructor(seed=1){this.state=seed>>>0||1;}next(){let t=this.state+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;}range(a,b){return a+(b-a)*this.next();}int(n){return Math.floor(this.next()*n);}};
const M=G.M4={};
M.identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
M.multiply=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;};
M.perspective=(fov,aspect,n,f)=>{const q=1/Math.tan(fov/2),m=new Float32Array(16);m[0]=q/aspect;m[5]=q;m[10]=(f+n)/(n-f);m[11]=-1;m[14]=2*f*n/(n-f);return m;};
M.ortho=(l,r,b,t,n,f)=>new Float32Array([2/(r-l),0,0,0,0,2/(t-b),0,0,0,0,-2/(f-n),0,-(r+l)/(r-l),-(t+b)/(t-b),-(f+n)/(f-n),1]);
M.lookAt=(eye,target,up=[0,1,0])=>{let z=eye.map((v,i)=>v-target[i]),len=Math.hypot(...z);z=z.map(v=>v/len);let x=[up[1]*z[2]-up[2]*z[1],up[2]*z[0]-up[0]*z[2],up[0]*z[1]-up[1]*z[0]];len=Math.hypot(...x);x=x.map(v=>v/len);const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-x.reduce((s,v,i)=>s+v*eye[i],0),-y.reduce((s,v,i)=>s+v*eye[i],0),-z.reduce((s,v,i)=>s+v*eye[i],0),1]);};
M.transform=(m,p)=>{let o=[];for(let r=0;r<4;r++)o[r]=m[r]*p[0]+m[4+r]*p[1]+m[8+r]*p[2]+m[12+r]*(p[3]??1);return o;};
M.invert=m=>{const a=Array.from({length:4},(_,r)=>Array.from({length:8},(_,c)=>c<4?m[c*4+r]:(c-4===r?1:0)));for(let i=0;i<4;i++){let j=i;for(let k=i+1;k<4;k++)if(Math.abs(a[k][i])>Math.abs(a[j][i]))j=k;if(Math.abs(a[j][i])<1e-12)return M.identity();[a[i],a[j]]=[a[j],a[i]];const v=a[i][i];for(let k=0;k<8;k++)a[i][k]/=v;for(let r=0;r<4;r++)if(r!==i){const q=a[r][i];for(let c=0;c<8;c++)a[r][c]-=q*a[i][c];}}return new Float32Array(Array.from({length:16},(_,i)=>a[i%4][4+Math.floor(i/4)]));};
G.instance=(x,y,z,sx=1,sy=1,sz=1,heading=0,color=[1,1,1,1],pitch=0,roll=0)=>{const c=Math.cos(heading),s=Math.sin(heading),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);return new Float32Array([(c*cr+s*sp*sr)*sx,cp*sr*sx,(-s*cr+c*sp*sr)*sx,0,(-c*sr+s*sp*cr)*sy,cp*cr*sy,(s*sr+c*sp*cr)*sy,0,s*cp*sz,-sp*sz,c*cp*sz,0,x,y,z,1,color[0],color[1],color[2],color[3]??1]);};
G.roadPoint=(level,road,t,offset=0)=>{const a=level.nodes.find(n=>n.id===road.a),b=level.nodes.find(n=>n.id===road.b);if(!a||!b)return{x:0,y:0,z:0,heading:0};let x,z,dx,dz;const u=1-t;if(road.control){const cx=road.control[0],cz=road.control[1];x=u*u*a.x+2*u*t*cx+t*t*b.x;z=u*u*a.z+2*u*t*cz+t*t*b.z;dx=2*u*(cx-a.x)+2*t*(b.x-cx);dz=2*u*(cz-a.z)+2*t*(b.z-cz);}else{x=a.x+(b.x-a.x)*t;z=a.z+(b.z-a.z)*t;dx=b.x-a.x;dz=b.z-a.z;}const len=Math.hypot(dx,dz)||1;return{x:x+dz/len*offset,y:(a.y||0)*u+(b.y||0)*t+(road.elevation||0)*Math.sin(Math.PI*t),z:z-dx/len*offset,heading:Math.atan2(dx,dz)};};
G.roadLength=(level,road)=>{let p=G.roadPoint(level,road,0),d=0;for(let i=1;i<=32;i++){const q=G.roadPoint(level,road,i/32);d+=Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z);p=q;}return d;};
// Optional directional allocation preserves the legacy per-direction `lanes` format.
G.roadLaneCounts=road=>{const n=Math.max(1,road.lanes||1),custom=road.directionalLanes;if(custom&&Number.isInteger(custom.forward)&&Number.isInteger(custom.reverse))return{forward:custom.forward,reverse:custom.reverse};if(road.oneWay)return road.oneWay===-1||road.reversed?{forward:0,reverse:n}:{forward:n,reverse:0};if(road.reversible)return{forward:n+(road._reversibleDirection!==-1?1:0),reverse:n+(road._reversibleDirection===-1?1:0)};return{forward:n,reverse:n};};
G.roadLaneCount=(road,dir)=>G.roadLaneCounts(road)[dir===-1?'reverse':'forward'];
G.roadCarriagewayWidth=(road,padding=.7)=>{const c=G.roadLaneCounts(road);return(c.forward+c.reverse)*3.1+padding;};
G.roadCenterOffset=(level,road)=>{const c=G.roadLaneCounts(road);if(!c.forward||!c.reverse||c.forward===c.reverse)return 0;const side=(level.trafficSide||level.drivingSide)==='right'?1:-1;return side*(c.forward-c.reverse)*1.55;};
G.roadLaneOffset=(level,road,dir,index)=>{const c=G.roadLaneCounts(road),n=dir===-1?c.reverse:c.forward,side=(level.trafficSide||level.drivingSide)==='right'?1:-1;return side*dir*(index+.5-(!c.forward||!c.reverse?n*.5:0))*3.1;};
G.roadLaneDirections=(road,dir)=>{const explicit=road.laneDirectionsByDirection?.[dir===-1?'reverse':'forward'];if(Array.isArray(explicit))return explicit.slice(0,G.roadLaneCount(road,dir));return road.directionalLanes&&Array.isArray(road.laneDirections)?road.laneDirections.slice(0,G.roadLaneCount(road,dir)):road.laneDirections;};
G.hash=(s)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0;};
G.clone=o=>JSON.parse(JSON.stringify(o));
})(globalThis.GRIDLOCK);
