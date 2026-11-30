/* GRIDLOCK procedural miniature world. No images, imported models or animations. */
(function (G) {
  'use strict';
  const PI=Math.PI, TAU=PI*2, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const C={asphalt:[.275,.292,.305,1],edge:[.38,.42,.41,1],curb:[.69,.69,.62,1],line:[.89,.85,.66,1],white:[.85,.88,.87,1],steel:[.22,.29,.31,1],dark:[.025,.044,.052,1],glass:[.13,.25,.29,1],chrome:[.66,.71,.70,1],grass:[.32,.46,.30,1],light:[1,.84,.48,1],red:[.85,.055,.035,1],orange:[1,.39,.06,1]};
  class Mesh {
    constructor(){this.v=[];this.i=[];}
    vertex(x,y,z,nx,ny,nz){this.v.push(x,y,z,nx,ny,nz);return this.v.length/6-1;}
    tri(a,b,c){this.i.push(a,b,c);}
    quad(a,b,c,d){this.i.push(a,b,c,a,c,d);}
    face(a,b,c,d){let ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,l=Math.hypot(nx,ny,nz)||1;let q=this.v.length/6;for(let p of [a,b,c,d])this.vertex(p[0],p[1],p[2],nx/l,ny/l,nz/l);this.quad(q,q+1,q+2,q+3);}
    box(x,y,z,w,h,d){let a=x-w/2,b=x+w/2,c=y-h/2,e=y+h/2,f=z-d/2,g=z+d/2;this.face([a,c,g],[b,c,g],[b,e,g],[a,e,g]);this.face([b,c,f],[a,c,f],[a,e,f],[b,e,f]);this.face([a,c,f],[a,c,g],[a,e,g],[a,e,f]);this.face([b,c,g],[b,c,f],[b,e,f],[b,e,g]);this.face([a,e,g],[b,e,g],[b,e,f],[a,e,f]);this.face([a,c,f],[b,c,f],[b,c,g],[a,c,g]);return this;}
    roundedBox(x,y,z,w,h,d,r=.06,segments=4){
      r=Math.min(r,w*.49,h*.49,d*.49);
      const positions=[], norms=[];
      for(let side=0;side<6;side++){
        let axis=(side/2)|0,sign=side%2?1:-1,ua=(axis+1)%3,va=(axis+2)%3,half=[w/2,h/2,d/2],base=this.v.length/6;
        for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
          const p=[0,0,0];p[axis]=sign*half[axis];p[ua]=(i/segments*2-1)*half[ua];p[va]=(j/segments*2-1)*half[va];
          const n=p.map((v,k)=>v-clamp(v,-half[k]+r,half[k]-r)),len=Math.hypot(...n)||1;
          for(let k=0;k<3;k++)p[k]=clamp(p[k],-half[k]+r,half[k]-r)+n[k]/len*r;
          this.vertex(p[0]+x,p[1]+y,p[2]+z,n[0]/len,n[1]/len,n[2]/len);
        }
        for(let j=0;j<segments;j++)for(let i=0;i<segments;i++){let a=base+j*(segments+1)+i,b=a+1,c=b+segments+1,d=a+segments+1;if(sign===1)this.quad(a,b,c,d);else this.quad(a,d,c,b);}
      }return this;
    }
    ellipsoid(x,y,z,rx,ry,rz,segments=18,rings=12,noise=0,seed=0){let base=this.v.length/6;for(let j=0;j<=rings;j++){let v=j/rings*PI;for(let i=0;i<=segments;i++){let u=i/segments*TAU,s=Math.sin(v),nx=Math.cos(u)*s,ny=Math.cos(v),nz=Math.sin(u)*s,n=1+noise*(Math.sin(u*5+v*9+seed)*.45+Math.sin(u*3-v*7+seed)*.35);let l=Math.hypot(nx/rx,ny/ry,nz/rz)||1;this.vertex(x+nx*rx*n,y+ny*ry*n,z+nz*rz*n,nx/rx/l,ny/ry/l,nz/rz/l);}}for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){let a=base+j*(segments+1)+i,b=a+1,c=b+segments+1,d=a+segments+1;this.quad(a,b,c,d);}return this;}
    cylinder(x,y,z,r,h,sides=20,topR=r){let base=this.v.length/6;for(let j=0;j<=1;j++)for(let i=0;i<=sides;i++){let a=i/sides*TAU,rj=j?topR:r;this.vertex(x+Math.cos(a)*rj,y+(j-.5)*h,z+Math.sin(a)*rj,Math.cos(a),(r-topR)/h,Math.sin(a));}for(let i=0;i<sides;i++){let a=base+i,b=a+1,c=b+sides+1,d=a+sides+1;this.quad(a,d,c,b);}for(let j=0;j<2;j++){let center=this.vertex(x,y+(j-.5)*h,z,0,j?1:-1,0);for(let i=0;i<sides;i++){let a=base+j*(sides+1)+i;if(j)this.tri(center,a+1,a);else this.tri(center,a,a+1);}}return this;}
    tube(points,r,sides=8){for(let k=0;k<points.length-1;k++){let a=points[k],b=points[k+1],dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],l=Math.hypot(dx,dy,dz)||1;dx/=l;dy/=l;dz/=l;let ux=-dz,uy=0,uz=dx,ul=Math.hypot(ux,uz);if(ul<.001){ux=1;uz=0;ul=1;}ux/=ul;uz/=ul;let vx=dy*uz,vz=-dy*ux,vy=dz*ux-dx*uz,base=this.v.length/6;for(let end=0;end<2;end++)for(let j=0;j<=sides;j++){let t=j/sides*TAU,nx=Math.cos(t)*ux+Math.sin(t)*vx,ny=Math.sin(t)*vy,nz=Math.cos(t)*uz+Math.sin(t)*vz,p=end?b:a;this.vertex(p[0]+nx*r,p[1]+ny*r,p[2]+nz*r,nx,ny,nz);}for(let j=0;j<sides;j++){let a=base+j,b=a+1,c=b+sides+1,d=a+sides+1;this.quad(a,b,c,d);}}return this;}
    data(material){return{vertices:new Float32Array(this.v),indices:new Uint32Array(this.i),material:material||{roughness:.7}};}
  }
  function torusWheel(sides=32,cross=10){let m=new Mesh();for(let i=0;i<=sides;i++){let a=i/sides*TAU;for(let j=0;j<=cross;j++){let b=j/cross*TAU,r=.78+.22*Math.cos(b),nx=Math.sin(b),ny=Math.cos(b)*Math.cos(a),nz=Math.cos(b)*Math.sin(a);m.vertex(.31*Math.sin(b),r*Math.cos(a),r*Math.sin(a),nx,ny,nz);}}for(let i=0;i<sides;i++)for(let j=0;j<cross;j++){let a=i*(cross+1)+j,b=a+1,c=b+cross+1,d=a+cross+1;m.quad(a,d,c,b);}return m;}
  function rimMesh(spokes=7,steel=false){let m=new Mesh();for(let side of [-1,1]){const x=side*.255;for(let k=0;k<spokes;k++){let a=k/spokes*TAU,r=.38,ny=Math.cos(a),nz=Math.sin(a);m.tube([[x,.12*ny,.12*nz],[x,.68*ny,.68*nz]],steel?.10:.053,6);if(steel)m.ellipsoid(x+side*.03,.31*ny,.31*nz,.025,.035,.035,8,6);}m.ellipsoid(x,0,0,.085,steel?.29:.19,steel?.29:.19,12,8);let last;for(let j=0;j<=32;j++){let a=j/32*TAU,p=[x,.68*Math.cos(a),.68*Math.sin(a)];if(last)m.tube([last,p],.045,6);last=p;}}return m;}
  function treadMesh(){let m=new Mesh();for(let k=0;k<30;k++){let a=k/30*TAU,c=Math.cos(a),s=Math.sin(a);for(let side of [-1,1])m.tube([[side*.07,c*.999,s*.999],[side*.19,Math.cos(a+.045)*.973,Math.sin(a+.045)*.973]],.012,4);}return m;}
  function loft(m,fn,slices=28,rings=28){let base=m.v.length/6;for(let k=0;k<=slices;k++)for(let j=0;j<=rings;j++){let t=k/slices,a=j/rings*TAU,p=fn(t,a),eps=.0001,p1=fn(clamp(t+eps,0,1),a),p0=fn(clamp(t-eps,0,1),a),q=fn(t,a+eps),u=[p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]],v=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],nx=v[1]*u[2]-v[2]*u[1],ny=v[2]*u[0]-v[0]*u[2],nz=v[0]*u[1]-v[1]*u[0],len=Math.hypot(nx,ny,nz)||1;m.vertex(p[0],p[1],p[2],nx/len,ny/len,nz/len);}for(let k=0;k<slices;k++)for(let j=0;j<rings;j++){let a=base+k*(rings+1)+j,b=a+1,c=b+rings+1,d=a+rings+1;m.quad(a,b,c,d);}for(let end=0;end<=1;end++){let cx=0,cy=0,cz=0;for(let j=0;j<rings;j++){let q=fn(end,j/rings*TAU);cx+=q[0];cy+=q[1];cz+=q[2];}let center=m.vertex(cx/rings,cy/rings,cz/rings,0,0,end?1:-1),start=m.v.length/6;for(let j=0;j<=rings;j++){let q=fn(end,j/rings*TAU);m.vertex(q[0],q[1],q[2],0,0,end?1:-1);}for(let j=0;j<rings;j++){if(end)m.tri(center,start+j,start+j+1);else m.tri(center,start+j+1,start+j);}}return m;}
  const FAMILY={
    compact:{L:3.8,W:1.72,H:1.47,hood:.26,roof:.88,rear:.35,wr:.29},
    sedan:{L:4.55,W:1.82,H:1.47,hood:.31,roof:.75,rear:.28,wr:.31},
    coupe:{L:4.6,W:1.86,H:1.27,hood:.34,roof:.64,rear:.24,wr:.32},
    sport:{L:4.5,W:1.95,H:1.17,hood:.35,roof:.63,rear:.23,wr:.33},
    suv:{L:4.7,W:1.94,H:1.8,hood:.26,roof:.90,rear:.42,wr:.36},
    wagon:{L:4.7,W:1.83,H:1.53,hood:.30,roof:.86,rear:.41,wr:.32},
    pickup:{L:5.15,W:1.96,H:1.83,hood:.26,roof:.70,rear:.08,wr:.37,pickup:true},
    van:{L:5.15,W:2,H:2.28,hood:.12,roof:.93,rear:.46,wr:.34,van:true},
    bus:{L:10.4,W:2.48,H:3.15,wr:.48,bus:true},
    truck:{L:8.3,W:2.48,H:3.6,wr:.51,truck:true},
    semi:{L:15.7,W:2.55,H:3.95,wr:.51,truck:true,semi:true},
    tanker:{L:12.5,W:2.5,H:3.7,wr:.51,truck:true,tanker:true},
    mixer:{L:8.5,W:2.5,H:3.7,wr:.51,truck:true,mixer:true},
    dump:{L:8.2,W:2.5,H:3.5,wr:.51,truck:true,dump:true},
    fire:{L:8.5,W:2.5,H:3.2,wr:.49,truck:true,fire:true},
    tow:{L:6.8,W:2.25,H:2.55,wr:.40,truck:true,tow:true},
    tractor:{L:4.3,W:2.1,H:2.8,wr:.60,tractor:true},
    artCab:{L:3.6,W:2.5,H:3.8,wr:.51,artCab:true},
    artTrailer:{L:11.2,W:2.5,H:3.8,wr:.51,artTrailer:true},
    bike:{L:2.05,W:.7,H:1.35,wr:.30,bike:true},
    tuk:{L:2.9,W:1.3,H:1.85,wr:.29,tuk:true}
  };
  function vehicleGeometry(f,lod=false){
    const body=new Mesh(),glass=new Mesh(),trim=new Mesh(),chrome=new Mesh(),front=new Mesh(),back=new Mesh(),roof=new Mesh(),interior=new Mesh(),occupant=new Mesh(),L=f.L,W=f.W,H=f.H,wr=f.wr;
    if(f.tractor){
      body.roundedBox(0,.95,L*.20,W*.55,.72,L*.56,.16,6);body.roundedBox(0,.80,-L*.24,W*.80,.25,L*.40,.08,4);glass.roundedBox(0,1.89,-L*.19,W*.57,1.2,L*.33,.08,6);roof.roundedBox(0,2.55,-L*.19,W*.77,.17,L*.43,.07,4);trim.box(0,.94,L*.49,W*.43,.45,.035);for(let i=0;i<5;i++)chrome.box((i-2)*.12,.94,L*.50,.02,.41,.018);for(let side of[-1,1]){body.roundedBox(side*W*.38,1.38,-L*.29,W*.25,.16,L*.39,.07,4);front.ellipsoid(side*W*.19,1.23,L*.49,.10,.10,.035,14,8);back.box(side*W*.3,1.2,-L*.49,.12,.08,.03);}trim.cylinder(W*.22,1.8,L*.18,.045,1.65,12);
    }else if(f.artTrailer){
      body.roundedBox(0,H*.63,0,W*.98,H*.72,L,.075,5);trim.box(0,H*.25,0,W*.75,.22,L*.94);
      for(let side of[-1,1]){for(let k=0;k<Math.floor(L/.38);k++)chrome.box(side*W*.494,H*.63,-L/2+.25+k*.38,.022,H*.65,.027);chrome.box(side*W*.50,H*.27,0,.028,.07,L*.97);}
      chrome.box(0,H*.28,-L*.504,W*.94,.09,.035);trim.tube([[0,H*.28,-L*.505],[0,H*.96,-L*.505]],.014,6);for(let side of[-1,1]){back.roundedBox(side*W*.36,H*.25,-L*.509,.26,.14,.03,.01,4);chrome.box(side*W*.28,H*.61,-L*.507,.028,H*.55,.035);}chrome.roundedBox(0,H*.28,-L*.51,.32,.10,.02,.008,3);
    }else if(f.artCab){
      trim.roundedBox(0,.72,-.15,W*.76,.34,L*.96,.08,4);body.roundedBox(0,H*.43,L*.16,W,H*.64,L*.69,.17,8);roof.ellipsoid(0,H*.77,L*.10,W*.46,H*.20,L*.30,24,16);glass.roundedBox(0,H*.58,L*.509,W*.85,H*.22,.035,.012,5);
      for(let side of[-1,1]){glass.roundedBox(side*W*.502,H*.57,L*.18,.03,H*.26,L*.38,.01,4);trim.roundedBox(side*W*.56,H*.48,L*.38,.11,.39,.16,.04,4);chrome.box(side*W*.505,.58,L*.05,.12,.10,.75);front.roundedBox(side*W*.34,.64,L*.51,.42,.17,.035,.012,5);back.box(side*W*.30,.72,-L*.49,.16,.10,.03);}
      trim.roundedBox(0,H*.30,L*.51,W*.68,.34,.035,.012,4);for(let i=0;i<4;i++)chrome.box(0,H*.26+i*.08,L*.519,W*.62,.014,.015);chrome.box(0,.70,L*.525,.31,.10,.016);trim.cylinder(0,1.18,-L*.35,.50,.15,24);
    }else if(f.bike){body.ellipsoid(0,.75,0,.18,.16,.38,20,10);body.ellipsoid(0,.61,-.43,.18,.14,.4,20,10);trim.tube([[0,.5,-.67],[0,.65,.55],[0,.85,.7]],.045);trim.tube([[-.3,1.02,.61],[0,1.06,.65],[.3,1.02,.61]],.035);trim.roundedBox(0,.87,-.24,.32,.12,.65,.05,4);trim.ellipsoid(0,1.3,-.1,.18,.20,.18,16,12);body.ellipsoid(0,1.04,-.13,.22,.28,.18,16,12);front.ellipsoid(0,.86,.82,.12,.10,.045,14,10);back.box(0,.69,-.92,.14,.065,.035);}
    else if(f.bus||f.truck){
      if(f.bus){body.roundedBox(0,H*.53,0,W,H*.84,L,.21,8);glass.roundedBox(0,H*.69,L*.495,W*.86,H*.33,.07,.06,5);for(let side of [-1,1]){for(let k=0;k<8;k++){let z=-L*.39+k*L*.102;glass.roundedBox(side*(W*.501),H*.69,z,.035,H*.32,L*.08,.035,4);}chrome.box(side*W*.505,H*.49,0,.04,.035,L*.92);trim.box(side*W*.505,H*.24,-L*.31,.035,.37,.65);}roof.roundedBox(0,H+.04,-.3,W*.55,.16,2.2,.07,4);trim.box(0,.44,L*.505,W*.85,.18,.05);front.roundedBox(-W*.32,.60,L*.508,.41,.15,.07,.04);front.roundedBox(W*.32,.60,L*.508,.41,.15,.07,.04);back.box(-W*.38,.78,-L*.507,.15,.34,.04);back.box(W*.38,.78,-L*.507,.15,.34,.04);}
      else {let cabL=f.semi?3.8:2.6,cabZ=L/2-cabL/2;body.roundedBox(0,H*.40,cabZ,W,H*.64,cabL,.19,7);glass.roundedBox(0,H*.55,L/2+.02,W*.83,H*.25,.06,.04,4);for(let side of [-1,1]){glass.roundedBox(side*W*.505,H*.55,cabZ+cabL*.12,.05,H*.27,cabL*.5,.03,4);trim.box(side*W*.53,H*.43,cabZ+cabL*.4,.15,.36,.25);trim.box(side*W*.42,.54,cabZ-.7,.18,.11,.8);}let cargoL=L-cabL-.3,cargoZ=-L/2+cargoL/2;
        if(f.tanker||f.mixer){let rz=cargoL*.50,ry=H*(f.mixer?.32:.29),yy=H*.60;body.ellipsoid(0,yy,cargoZ,W*.48,ry,rz,32,24);for(let j=0;j<(f.mixer?3:4);j++){let zz=cargoZ+(j/((f.mixer?3:4)-1)-.5)*cargoL*.66,r=Math.sqrt(Math.max(.05,1-((zz-cargoZ)/rz)**2)),points=[];for(let k=0;k<=32;k++){let a=k/32*TAU;points.push([W*.483*r*Math.cos(a),yy+ry*r*Math.sin(a),zz]);}chrome.tube(points,.028,6);}trim.box(0,H*.27,cargoZ,W*.74,.22,cargoL*.96);if(f.mixer){trim.tube([[0,H*.45,-L*.39],[0,H*.25,-L*.53]],.12,12);body.roundedBox(0,H*.26,-L*.48,W*.28,.18,.65,.04,4);}}
        else if(f.dump){body.box(0,H*.40,cargoZ,W*.97,.18,cargoL);for(let side of[-1,1]){body.roundedBox(side*W*.46,H*.62,cargoZ,.15,H*.45,cargoL,.05,4);chrome.box(side*W*.48,H*.85,cargoZ,.08,.08,cargoL);for(let k=0;k<4;k++)chrome.box(side*W*.497,H*.62,cargoZ+(k-1.5)*cargoL*.23,.025,H*.40,.06);}body.box(0,H*.62,-L*.49,W*.96,H*.45,.13);trim.ellipsoid(0,H*.63,cargoZ,W*.40,H*.15,cargoL*.44,20,12,.09,3);}
        else if(f.tow){body.roundedBox(0,H*.32,cargoZ,W,.18,cargoL,.06,4);for(let side of[-1,1])chrome.box(side*W*.48,H*.40,cargoZ,.065,.11,cargoL);trim.cylinder(0,H*.52,cargoZ+cargoL*.35,.20,.45,16);chrome.box(0,H*.36,-L*.51,W*.86,.06,.45);}
        else {body.roundedBox(0,H*.58,cargoZ,W*.98,H*.79,cargoL,.09,4);for(let side of [-1,1])for(let k=0;k<Math.floor(cargoL/.45);k++)chrome.box(side*W*.494,H*.58,-L/2+.28+k*.45,.025,H*.72,.035);}
        if(f.fire){for(let side of[-1,1])chrome.box(side*W*.22,H*.995,-.4,.07,.12,L*.80);for(let k=0;k<15;k++)chrome.box(0,H*.995,-L*.42+k*L*.055,W*.44,.06,.055);for(let side of[-1,1])for(let k=0;k<3;k++)trim.roundedBox(side*W*.501,H*.53,cargoZ+(k-1)*cargoL*.29,.02,H*.40,cargoL*.24,.008,3);}
        chrome.box(0,H*.20,-L*.503,W*.95,.08,.05);trim.box(0,.47,L*.506,W*.80,.20,.04);for(let k=0;k<4;k++)chrome.box(0,.62+k*.09,L*.507,W*.70,.018,.03);front.roundedBox(-W*.34,.62,L*.51,.4,.18,.06,.035);front.roundedBox(W*.34,.62,L*.51,.4,.18,.06,.035);back.box(-W*.36,.63,-L*.507,.22,.13,.05);back.box(W*.36,.63,-L*.507,.22,.13,.05);}
      trim.box(0,H*.22,0,W*.74,.20,L*.88);
    } else if(f.tuk){
      body.roundedBox(0,.65,.4,W*.88,.62,L*.65,.16,6);body.roundedBox(0,.62,-.92,W*.92,.25,.55,.1,4);roof.roundedBox(0,H-.12,-.25,W*1.05,.18,L*.65,.08,5);glass.box(0,1.27,.76,W*.82,.67,.04);for(let x of [-W*.45,W*.45])trim.tube([[x,.5,-.98],[x,H-.1,-.98],[x,H-.1,.67],[x,.5,.67]],.035);trim.roundedBox(0,.89,-.57,W*.78,.2,.45,.05);front.ellipsoid(0,.73,L*.48,.16,.16,.04,16,10);back.box(-W*.38,.58,-L*.48,.12,.09,.05);back.box(W*.38,.58,-L*.48,.12,.09,.05);
    }else{
      // Analytic exterior panels with an open wheel-arch boundary; no collapsed or folded hull faces.
      function surface(mesh,fn,nu,nv,flip){const base=mesh.v.length/6;for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){let u=i/nu,v=j/nv,p=fn(u,v),e=.0001,pa=fn(clamp(u-e,0,1),v),pb=fn(clamp(u+e,0,1),v),qa=fn(u,clamp(v-e,0,1)),qb=fn(u,clamp(v+e,0,1)),ax=pb[0]-pa[0],ay=pb[1]-pa[1],az=pb[2]-pa[2],bx=qb[0]-qa[0],by=qb[1]-qa[1],bz=qb[2]-qa[2],nx=(ay*bz-az*by)*flip,ny=(az*bx-ax*bz)*flip,nz=(ax*by-ay*bx)*flip,l=Math.hypot(nx,ny,nz)||1;mesh.vertex(p[0],p[1],p[2],nx/l,ny/l,nz/l);}for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){let a=base+j*(nu+1)+i,b=a+1,c=b+nu+1,d=a+nu+1;if(flip>0)mesh.quad(a,b,c,d);else mesh.quad(a,d,c,b);}}
      const axleZ=[-L*.30,L*.29],archR=wr*1.13;
      const floorAt=z=>{let y=.26;for(let az of axleZ){let q=z-az;if(Math.abs(q)<archR)y=Math.max(y,wr+Math.sqrt(Math.max(0,archR*archR-q*q)));}return y;};
      const endZ=L*.46,widthAt=z=>W*.5*(.89+.11*Math.cos(z/L*PI)),ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
      const shoulderAt=z=>Math.max(H*(.545-.15*ease((z/L-.16)/.34)-(!f.pickup?.065:0)*ease((-z/L-.18)/.32)),floorAt(z)+.085);
      const flankWidth=v=>.925+.075*Math.sin(PI*(.10+.90*v));
      const capPoint=(q,v,end,lift=0)=>{let z=end*L*.5*(1-.08*Math.pow(Math.abs(q),6)),hi=shoulderAt(z)+(f.pickup&&end<0?0:H*.065*Math.sqrt(Math.max(0,1-q*q))),lo=.26;return[q*widthAt(z)*flankWidth(v),lo+(hi-lo)*v,z+end*(.035*Math.sin(PI*v)*(1-q*q)+lift)];};
      for(let side of[-1,1])surface(body,(u,v)=>{let z=(u-.5)*2*endZ,lo=floorAt(z),hi=shoulderAt(z);return[side*widthAt(z)*flankWidth(v),lo+(hi-lo)*v,z];},lod?32:144,lod?4:12,-side);
      surface(body,(u,v)=>{let a=(u-.5)*PI,q=Math.sin(a),z=(f.pickup?-.055+v*.555:v-.5)*L*(1-.08*Math.pow(Math.abs(q),6));return[q*widthAt(z)*.925,shoulderAt(z)+H*.065*Math.cos(a),z];},lod?16:36,lod?32:144,-1);
      for(let end of[-1,1])surface(body,(u,v)=>capPoint(Math.sin((u-.5)*PI),v,end),lod?16:40,16,end);
      trim.box(0,.265,0,W*.70,.05,L*.90);
      // Recessed liners follow the circular cutouts; the exterior panels remain analytic and fold-free.
      for(let side of[-1,1])for(let az of axleZ){surface(trim,(u,v)=>{let a=PI*u,z=az+Math.cos(a)*archR,y=wr+Math.sin(a)*archR,x=side*(widthAt(z)*flankWidth(0)-v*.15);return[x,y,z];},lod?16:48,2,side);}
      // Hood creases terminate before the lamps and follow the crown instead of sitting above a flat slab.
      if(!lod)for(let side of[-1,1]){const crease=[];for(let k=0;k<=24;k++){let z=L*(.17+k/24*.285),xx=side*W*(.235+.045*k/24),q=xx/(widthAt(z)*.925),yy=shoulderAt(z)+H*.065*Math.sqrt(Math.max(0,1-q*q));crease.push([xx,yy+.004,z]);}body.tube(crease,.006,6);}
      const z0=-L*(f.pickup?.03:f.rear),z1=L*(.5-f.hood),zr=z0+(z1-z0)*.23,zf=z0+(z1-z0)*.73,bot=H*.565,edge=H*.88,bw=W*.415,rw=W*.337,mid=(zr+zf)*.5;
      const roofY=(u,v)=>edge+H*.070*(1-(u*2-1)**2)+H*.026*Math.sin(PI*v),roofW=v=>rw*(.975+.025*Math.sin(PI*v));
      const sidePane=(side,u,v,extra=0)=>[side*(bw+(roofW(u)-bw)*v+W*.013*Math.sin(PI*v)+extra),bot+(edge-bot)*v+H*.026*Math.sin(PI*u)*v,(z0+(z1-z0)*u)*(1-v)+(zr+(zf-zr)*u)*v];
      const sideBand=(mesh,side,from,to,extra)=>surface(mesh,(u,v)=>sidePane(side,from+(to-from)*u,v,extra),3,lod?4:10,-side);
      // Compound-curved panes and crowned roof share their boundary; flush frame strips follow the same surface.
      surface(glass,(u,v)=>[(u*2-1)*(bw+(roofW(1)-bw)*v),bot+(edge-bot)*v+H*.070*(1-(u*2-1)**2)*v,z1+(zf-z1)*v+.070*(1-(u*2-1)**2)*Math.sin(PI*v)],lod?10:24,lod?5:12,1);
      surface(glass,(u,v)=>[(u*2-1)*(bw+(roofW(0)-bw)*v),bot+(edge-bot)*v+H*.070*(1-(u*2-1)**2)*v,z0+(zr-z0)*v-.055*(1-(u*2-1)**2)*Math.sin(PI*v)],lod?10:24,lod?5:12,-1);
      surface(roof,(u,v)=>[(u*2-1)*roofW(v),roofY(u,v),zr+(zf-zr)*v],lod?10:24,lod?6:18,-1);
      for(let side of[-1,1]){
        surface(glass,(u,v)=>sidePane(side,u,v),lod?8:20,lod?5:12,-side);
        sideBand(body,side,0,.035,.006);sideBand(body,side,.965,1,.006);if(!f.pickup)sideBand(trim,side,.49,.53,.008);
        const lower=[],upper=[];for(let k=0;k<=24;k++){let u=k/24,p0=sidePane(side,u,0,.009),p1=sidePane(side,u,1,.008);p0[1]+=.008;p1[1]+=.004;lower.push(p0);upper.push(p1);}chrome.tube(lower,.009,6);chrome.tube(upper,.008,6);
        const sideX=(z,y)=>{let v=clamp((y-floorAt(z))/(shoulderAt(z)-floorAt(z)),0,1);return side*(widthAt(z)*flankWidth(v)+.006);};
        const seam=[],seamZ=f.pickup?z0+.07:mid;for(let k=0;k<=7;k++){let yy=H*(.31+k/7*.23);seam.push([sideX(seamZ,yy),yy,seamZ]);}trim.tube(seam,.0035,5);
        const belt=[];for(let k=0;k<=16;k++){let zz=z0+(z1-z0)*k/16;belt.push([sideX(zz,H*.46),H*.46,zz]);}trim.tube(belt,.004,5);
        for(let handleZ of(f.pickup?[z0+.22]:[mid-.25,mid+.30]))chrome.roundedBox(sideX(handleZ,H*.50),H*.50,handleZ,.022,.032,.15,.008,3);
        body.ellipsoid(side*W*.51,H*.61,zf+.12,W*.072,H*.045,L*.024,20,12);
        trim.tube([[side*bw,H*.59,zf+.12],[side*W*.50,H*.61,zf+.12]],.021,7);
      }
      // Real cabin depth behind tinted glazing: seats, dashboard, driver and steering wheel.
      if(!lod){
        const seatZ=zr+(zf-zr)*.58,driverX=W*.21,dashZ=zf+.06;
        for(let side of[-1,1]){let xx=side*W*.21;interior.roundedBox(xx,H*.43,seatZ,W*.25,.13,L*.105,.06,5);interior.roundedBox(xx,H*.62,seatZ-L*.045,W*.24,H*.32,.13,.055,6);interior.roundedBox(xx,H*.81,seatZ-L*.045,W*.15,H*.11,.095,.035,6);if(!f.pickup){interior.roundedBox(xx,H*.43,zr+.05,W*.25,.12,L*.10,.045,5);interior.roundedBox(xx,H*.61,zr-.08,W*.24,H*.28,.12,.045,5);}}
        interior.roundedBox(0,H*.59,dashZ,W*.76,.12,.27,.04,6);
        interior.ellipsoid(driverX,H*.66,seatZ+.025,W*.10,H*.17,.12,20,14);
        occupant.ellipsoid(driverX,H*.82,seatZ+.055,.10,H*.105,.105,24,18);
        const wheelY=H*.65,wheelZ=dashZ-.19,ring=[];for(let i=0;i<=28;i++){let a=i/28*TAU;ring.push([driverX+Math.cos(a)*.135,wheelY+Math.sin(a)*.115,wheelZ+Math.sin(a)*.045]);}interior.tube(ring,.012,7);interior.tube([[driverX,wheelY,wheelZ],[driverX-.12,wheelY+.04,wheelZ]],.009,6);interior.tube([[driverX,wheelY,wheelZ],[driverX+.12,wheelY+.04,wheelZ]],.009,6);
        for(let side of[-1,1]){let shoulder=[driverX+side*.12,H*.72,seatZ+.045],elbow=[driverX+side*.15,H*.61,(seatZ+wheelZ)/2],hand=[driverX+side*.105,wheelY+.045,wheelZ];interior.tube([shoulder,elbow],.045,10);occupant.tube([elbow,hand],.030,10);occupant.ellipsoid(hand[0],hand[1],hand[2],.038,.035,.042,14,10);}
      }
      if(f.pickup){
        const bedStart=-L*.46,bedEnd=-L*.055,bedY=H*.345,inside=W*.395;
        trim.roundedBox(0,bedY-.025,(bedStart+bedEnd)/2,inside*2,.05,bedEnd-bedStart,.025,4);
        // The bed has a ribbed floor, thin sculpted rails and real inner wheel tubs, not stacked box walls.
        for(let k=-5;k<=5;k++)body.roundedBox(k*inside/5,bedY+.012,(bedStart+bedEnd)/2,.024,.026,bedEnd-bedStart-.08,.010,3);
        for(let side of[-1,1]){
          surface(body,(u,v)=>{let z=bedStart+(bedEnd-bedStart)*u,top=shoulderAt(z)+.012;return[side*(inside+.012*Math.sin(PI*v)),bedY+(top-bedY)*v,z];},lod?12:32,6,side);
          surface(body,(u,v)=>{let z=bedStart+(bedEnd-bedStart)*u,outer=widthAt(z)*.925;return[side*(inside+(outer-inside)*v),shoulderAt(z)+.012+.018*Math.sin(PI*v),z];},lod?12:32,6,-1);
          body.ellipsoid(side*inside,bedY+.06,-L*.30,W*.13,.18,L*.095,24,14);trim.tube([[side*inside,bedY+.02,bedStart+.06],[side*inside,bedY+.02,bedEnd-.05]],.014,6);
        }
        body.roundedBox(0,(bedY+shoulderAt(bedStart))/2,bedStart,inside*2,shoulderAt(bedStart)-bedY,.065,.025,5);
        body.roundedBox(0,(bedY+H*.59)/2,bedEnd,inside*2,H*.59-bedY,.075,.03,5);
        trim.roundedBox(0,H*.46,-L*.501,.30,.055,.018,.008,4);
      }
      if(f.van){body.roundedBox(0,H*.70,-L*.19,W*.96,H*.50,L*.52,.14,5);roof.roundedBox(0,H*.955,-L*.18,W*.83,.08,L*.51,.04,4);trim.tube([[0,H*.51,-L*.501],[0,H*.91,-L*.501]],.012,5);}
      // Modern fascias and flush lamp lenses follow the same compound curve as the nose and tail.
      surface(trim,(u,v)=>capPoint((u*2-1)*.66,.17+v*.25,1,.007),24,6,1);
      surface(trim,(u,v)=>capPoint((u*2-1)*.86,.08+v*.075,-1,.007),24,4,-1);
      for(let end of[-1,1])for(let side of[-1,1]){
        surface(trim,(u,v)=>capPoint(side*(.49+.46*u),.60+.18*v+.07*u,end,.009),lod?8:18,5,end);
        surface(end===1?front:back,(u,v)=>capPoint(side*(.52+.39*u),.635+.10*v+.07*u,end,.014),lod?8:18,5,end);
        if(!lod){surface(chrome,(u,v)=>capPoint(side*(.54+.35*u),.75+.012*v+.07*u,end,.016),18,2,end);}
      }
      for(let end of[-1,1]){
        let plate=capPoint(0,end===1?.46:.38,end,.018);chrome.roundedBox(plate[0],plate[1],plate[2],.30,.075,.012,.006,3);
        for(let k=0;k<5;k++)trim.box((k-2)*.041,plate[1],plate[2]+end*.008,.012,.035,.006);
      }
      for(let k=0;k<3;k++){const line=[];for(let j=0;j<=24;j++)line.push(capPoint((j/24*2-1)*.60,.21+k*.067,1,.014));chrome.tube(line,.0045,5);}
      if(!lod){const lip=[];for(let j=0;j<=32;j++)lip.push(capPoint((j/32*2-1)*.88,.11,1,.008));body.tube(lip,.018,7);chrome.tube([[-W*.27,.275,-L*.482],[-W*.27,.275,-L*.522]],.035,12);}


    }
    if(!lod&&(f.truck||f.bus||f.artCab)){
      const dx=W*.23,dz=f.artCab?L*.25:L*.40,hy=H*(f.bus?.71:f.artCab?.62:.60),seatY=hy-H*.18;
      interior.roundedBox(dx,seatY,dz-.17,W*.24,H*.28,.14,.05,5);interior.ellipsoid(dx,hy-H*.10,dz,.14,H*.14,.13,18,12);occupant.ellipsoid(dx,hy,dz+.035,.11,.14,.11,22,16);for(let side of[-1,1])interior.tube([[dx+side*.11,hy-.11,dz],[dx+side*.10,hy-.23,dz+.30]],.04,9);
      const ring=[];for(let k=0;k<=24;k++){let a=k/24*TAU;ring.push([dx+Math.cos(a)*.14,hy-.23+Math.sin(a)*.12,dz+.30]);}interior.tube(ring,.013,7);
    }
    return {body,glass,trim,chrome,front,back,roof,interior,occupant};
  }
  function headingMatrix(arr,o,x,y,z,sx,sy,sz,h,p,r,color){let ch=Math.cos(h),sh=Math.sin(h),cp=Math.cos(p),sp=Math.sin(p),cr=Math.cos(r),sr=Math.sin(r);arr[o]=(ch*cr+sh*sp*sr)*sx;arr[o+1]=cp*sr*sx;arr[o+2]=(-sh*cr+ch*sp*sr)*sx;arr[o+3]=0;arr[o+4]=(-ch*sr+sh*sp*cr)*sy;arr[o+5]=cp*cr*sy;arr[o+6]=(sh*sr+ch*sp*cr)*sy;arr[o+7]=0;arr[o+8]=sh*cp*sz;arr[o+9]=-sp*sz;arr[o+10]=ch*cp*sz;arr[o+11]=0;arr[o+12]=x;arr[o+13]=y;arr[o+14]=z;arr[o+15]=1;arr[o+16]=color[0];arr[o+17]=color[1];arr[o+18]=color[2];arr[o+19]=color[3]===undefined?1:color[3];}
  function sightBox(camera,focus,x,y,z,ex,ey,ez){let near=.015,far=.98;for(let axis=0;axis<3;axis++){let center=axis===0?x:axis===1?y:z,extent=axis===0?ex:axis===1?ey:ez,origin=camera[axis],direction=focus[axis]-origin;if(Math.abs(direction)<1e-7){if(origin<center-extent||origin>center+extent)return false;}else{let a=(center-extent-origin)/direction,b=(center+extent-origin)/direction;if(a>b){let tmp=a;a=b;b=tmp;}near=Math.max(near,a);far=Math.min(far,b);if(near>far)return false;}}return true;}
  class Batcher{
    constructor(capacity=4096){this.map=new Map();this.list=[];this.capacity=capacity;}
    get(mesh){let b=this.map.get(mesh);if(!b){let capacity=this.capacity;if(capacity===8192&&mesh.startsWith('car_'))capacity=2048;else if(capacity===8192&&mesh.startsWith('person'))capacity=1024;b={mesh,instances:new Float32Array(capacity*20),count:0};this.map.set(mesh,b);this.list.push(b);}return b;}
    add(mesh,x,y,z,sx,sy,sz,h,color,p=0,r=0){const b=this.get(mesh);if((b.count+1)*20>b.instances.length){let a=new Float32Array(b.instances.length*2);a.set(b.instances);b.instances=a;}headingMatrix(b.instances,b.count++*20,x,y,z,sx,sy,sz,h,p,r,color);}
    reset(){for(let b of this.list)b.count=0;}
    finish(){return this.list.filter(b=>b.count);}
  }
  class Scene {
    constructor(renderer,level,options={}){this.renderer=renderer;this.options=options;this.static=new Batcher(2048);this.dynamic=new Batcher(8192);this.roadMeshes=[];this.windowLights=[];this.streetLights=[];this.vehicleLightPool=Array.from({length:4096},()=>({x:0,y:0,z:0,color:null,radius:1,intensity:1}));this.vehicleLightCount=0;this.signalHeads=[];this.preview=null;this.palette=[[.84,.77,.61,1],[.49,.66,.67,1],[.76,.51,.36,1],[.88,.86,.75,1],[.59,.69,.55,1],[.70,.73,.70,1]];this.meshNames=new Set();this._setup();this.rebuild(level);}
    register(name,mesh,material){this.renderer.registerMesh(name,mesh.data?mesh.data(material):mesh);this.meshNames.add(name);}
    _setup(){
      this.register('box',new Mesh().box(0,0,0,1,1,1),{roughness:.83,kind:5});
      this.register('softbox',new Mesh().roundedBox(0,0,0,1,1,1,.10,6),{roughness:.65,kind:5});
      this.register('asphaltBox',new Mesh().box(0,0,0,1,1,1),{roughness:.94,kind:1});
      let patch=new Mesh(),pc=patch.vertex(0,0,0,0,1,0),outline=[[-.48,-.40],[-.31,-.51],[.40,-.46],[.51,-.28],[.43,.44],[.16,.51],[-.44,.42],[-.52,.12]];for(let q of outline)patch.vertex(q[0],0,q[1],0,1,0);for(let i=0;i<outline.length;i++)patch.tri(pc,1+(i+1)%outline.length,1+i);this.register('asphaltPatch',patch,{roughness:.98,kind:1,castShadow:false});
      this.register('puddle',patch,{roughness:.035,metallic:.16,kind:3,opacity:.76,castShadow:false});
      this.register('rainStreak',new Mesh().box(0,0,0,1,1,1),{roughness:.6,opacity:.48,emissive:.22,alwaysEmissive:true,castShadow:false});
      this.register('wheelSpray',new Mesh().ellipsoid(0,0,0,1,1,1,12,8),{roughness:.8,opacity:.18,castShadow:false});
      this.register('paintBox',new Mesh().box(0,0,0,1,1,1),{roughness:.62,kind:0});
      let arrow=new Mesh();arrow.face([-.10,0,-1],[.10,0,-1],[.10,0,.25],[-.10,0,.25]);let ta=arrow.vertex(-.43,0,.18,0,1,0),tb=arrow.vertex(.43,0,.18,0,1,0),tc=arrow.vertex(0,0,.82,0,1,0);arrow.tri(ta,tc,tb);this.register('roadArrow',arrow,{roughness:.82});
      let sign=new Mesh();for(let face of [-1,1]){let c=sign.vertex(0,0,face*.02,0,0,face),s=sign.v.length/6;for(let i=0;i<=8;i++){let a=(i+.5)/8*TAU;sign.vertex(Math.cos(a)*.5,Math.sin(a)*.5,face*.02,0,0,face);}for(let i=0;i<8;i++)face>0?sign.tri(c,s+i,s+i+1):sign.tri(c,s+i+1,s+i);}this.register('stopSign',sign,{roughness:.5});
      this.register('glassBox',new Mesh().box(0,0,0,1,1,1),{roughness:.16,metallic:.35,kind:3});
      this.register('metalBox',new Mesh().box(0,0,0,1,1,1),{roughness:.33,metallic:.75});
      this.register('lampBox',new Mesh().roundedBox(0,0,0,1,1,1,.10,3),{roughness:.3,emissive:2.3});
      this.register('litBox',new Mesh().box(0,0,0,1,1,1),{roughness:.3,emissive:2.1,alwaysEmissive:true,castShadow:false});
      this.register('signalLens',new Mesh().ellipsoid(0,0,0,1,1,.25,14,10),{roughness:.23,emissive:3,alwaysEmissive:true,castShadow:false});
      this.register('sphere',new Mesh().ellipsoid(0,0,0,1,1,1,20,12),{roughness:.9});
      this.register('snowflake',new Mesh().ellipsoid(0,0,0,1,1,1,8,5),{roughness:1,castShadow:false});
      this.register('rock',new Mesh().ellipsoid(0,0,0,1,1,1,20,14,.13,8),{roughness:1,kind:2});
      for(let i=0;i<3;i++)this.register('foliage'+i,new Mesh().ellipsoid(0,0,0,1,1,1,32,24,.065,i*13),{roughness:.94,kind:6});
      this.register('trunk',new Mesh().cylinder(0,0,0,.5,1,12,.38),{roughness:1,kind:2});
      this.register('pole',new Mesh().cylinder(0,0,0,.5,1,16),{roughness:.4,metallic:.55});
      this.register('cone',new Mesh().cylinder(0,.5,0,.4,1,16,.07),{roughness:.7});
      this.register('wheel',torusWheel(),{roughness:.96});
      this.register('wheelLow',torusWheel(16,6),{roughness:.96});
      this.register('rim',rimMesh(),{roughness:.3,metallic:.85});
      this.register('rim5',rimMesh(5),{roughness:.25,metallic:.9});
      this.register('rim8',rimMesh(8),{roughness:.35,metallic:.8});
      this.register('rimSteel',rimMesh(8,true),{roughness:.43,metallic:.7});
      this.register('tread',treadMesh(),{roughness:.98});
      let roof=new Mesh();roof.face([-.5,0,-.5],[.5,0,-.5],[.5,.4,0],[-.5,.4,0]);roof.face([-.5,.4,0],[.5,.4,0],[.5,0,.5],[-.5,0,.5]);roof.face([-.5,0,.5],[-.5,0,-.5],[-.5,.4,0],[-.5,.4,0]);roof.face([.5,0,-.5],[.5,0,.5],[.5,.4,0],[.5,.4,0]);this.register('roof',roof,{roughness:.88,kind:5});
      this.register('water',new Mesh().box(0,0,0,1,1,1),{roughness:.09,metallic:.45,kind:3});
      this.register('ground',new Mesh().box(0,0,0,1,1,1),{roughness:.99,kind:2});
      for(let name in FAMILY){let pieces=vehicleGeometry(FAMILY[name]),low=vehicleGeometry(FAMILY[name],true);for(let part in pieces){let material=part==='body'||part==='roof'?{roughness:.30,metallic:.43,kind:4}:part==='glass'?{roughness:.09,metallic:.18,kind:3,opacity:.52,castShadow:false}:part==='chrome'?{roughness:.24,metallic:.86}:part==='front'?{roughness:.2,emissive:2.1}:part==='back'?{roughness:.25,emissive:.4}:{roughness:.83};this.register('car_'+name+'_'+part,pieces[part],material);if(part==='body'||part==='roof'||part==='glass')this.register('car_'+name+'_'+part+'_low',low[part],material);}}
      this.register('personShoe',new Mesh().roundedBox(0,0,.035,.145,.075,.245,.025,4),{roughness:.9});
      this.register('personBody',new Mesh().ellipsoid(0,.9,0,.21,.39,.15,12,8),{roughness:.9});
      this.register('personHead',new Mesh().ellipsoid(0,1.42,0,.145,.18,.145,12,8),{roughness:.75});
      this.register('personLeg',new Mesh().cylinder(0,-.24,0,.065,.48,8),{roughness:.95});this.register('personArm',new Mesh().cylinder(0,-.21,0,.052,.43,10),{roughness:.85});
    }
    add(mesh,x,y,z,sx,sy,sz,h,color,p=0,r=0){const batch=this.static.get(mesh),index=batch.count;this.static.add(mesh,x,y,z,sx,sy,sz,h,color,p,r);batch.buildingIds ||= [];batch.buildingIds[index]=this._activeBuildingId===undefined?-1:this._activeBuildingId;}
    roadWidth(road){return G.roadCarriagewayWidth(road);}
    roadCenter(road){return G.roadCenterOffset(this.level,road);}
    _point(road,t,offset=0){return G.roadPoint(this.level,road,t,offset+this.roadCenter(road));}
    blocked(x,z,pad=0,placement=false){let l=placement?this.placementLevel:this.level;for(let road of l.roads){if(road.closed)continue;let w=this.roadWidth(road)/2+pad+1.3+(placement&&(road.busBay||road.taxiBay||road.loadingBay||road.turnPocket||road.parkingCapacity)?2.8:0);for(let k=0;k<=24;k++){let p=G.roadPoint(l,road,k/24,this.roadCenter(road));if(Math.hypot(p.x-x,p.z-z)<w)return true;}}return false;}
    _footprintBlocked(x,z,width,depth){const level=this.placementLevel;for(let road of level.roads){if(road.closed)continue;let clearance=this.roadWidth(road)/2+1.1+((road.busBay||road.taxiBay||road.loadingBay||road.turnPocket||road.parkingCapacity)?2.8:0);for(let k=0;k<=48;k++){let p=G.roadPoint(level,road,k/48,this.roadCenter(road)),dx=Math.max(0,Math.abs(p.x-x)-width/2),dz=Math.max(0,Math.abs(p.z-z)-depth/2);if(dx*dx+dz*dz<clearance*clearance)return true;}}return false;}
    nearWater(x,z,pad=0){let w=this.level.environment&&this.level.environment.water;if(!w)return false;return Math.abs((w.axis==='z'?x:z)-(w.position||0))<w.width/2+pad;}
    rebuild(level,options){
      if(options)this.options=Object.assign({},this.options,options);
      this.level=level;this.static.reset();this.windowLights.length=0;this.streetLights.length=0;this.signalHeads.length=0;this.roadMeshes.length=0;this.wetPuddles=[];this.roadAggregates=new Map();this.buildingFootprints=[];this.renderBuildings=[];this._activeBuildingId=-1;
      const env=level.environment||{},rng=new G.RNG((level.seed||1)+2037),width=env.width||128,depth=env.depth||108;
      this.width=width;this.depth=depth;this.rng=rng;
      const original=G.LEVELS&&G.LEVELS.find(l=>l.id===level.id&&l.seed===level.seed)||level;this.placementLevel={nodes:original.nodes,roads:original.roads.concat((original.environment&&original.environment.reservedRoads)||[])};
      // Layered physical plinth, bevelled rim, soil section and a polished lower reveal.
      this.add('softbox',0,-4.2,0,width+1.6,4.8,depth+1.6,0,[.075,.115,.123,1]);
      this.add('box',0,-2.4,0,width+.4,1.25,depth+.4,0,[.37,.28,.18,1]);
      this.add('box',0,-1.55,0,width+.12,.55,depth+.12,0,[.52,.38,.24,1]);
      this.add('ground',0,-.68,0,width,1.34,depth,0,level.theme==='coastal'?[.61,.64,.43,1]:[.34,.47,.29,1]);
      this.add('metalBox',0,-6.62,0,width-3,.18,depth-3,0,[.38,.46,.45,1]);
      for(let side of [-1,1])for(let k=0;k<32;k++){let x=(k/31-.5)*width;this.add('rock',x,-2.6+rng.range(-.45,.45),side*(depth*.5+.01),rng.range(.3,1),rng.range(.1,.3),.07,0,[.63,.47,.30,1]);}
      if(env.water){let w=env.water,along=w.axis==='z';this.add('water',along?(w.position||0):0,-.06,along?0:(w.position||0),along?w.width:width,.15,along?depth:w.width,0,[.095,.37,.38,1]);for(let side of [-1,1])this.add('rock',along?(w.position||0)+side*(w.width/2+.1):0,-.06,along?0:(w.position||0)+side*(w.width/2+.1),along?.65:width/2,.35,along?depth/2:.65,0,[.52,.55,.39,1]);}
      // Continuous material grain supplies terrain variation without hovering decal meshes.
      for(let road of level.roads)this._road(road);
      for(let node of level.nodes)this._junction(node);
      let groupIndex=0;for(let group of this.roadAggregates.values()){let name='worldRoad_'+groupIndex++;this.register(name,group.mesh,group.material);this.add(name,0,0,0,1,1,1,0,group.color);}
      // Respect explicit buildings, then fill remaining plots with coherent regional architecture.
      const buildRng=new G.RNG((level.seed||1)+6039);this.rng=buildRng;
      const lots=[];for(let landmark of env.landmarks||[]){let extra=landmark.type==='stadium'?4.5:1.5;if(!this._footprintBlocked(landmark.x,landmark.z,(landmark.width||7)+extra,(landmark.depth||7)+extra)&&!this.nearWater(landmark.x,landmark.z,6)){this._building(landmark.x,landmark.z,landmark.width||10,landmark.depth||9,landmark.type,landmark.height);lots.push({x:landmark.x,z:landmark.z,r:Math.max(landmark.width||10,landmark.depth||9)/2+2});}}
      const density=env.buildingDensity===undefined?.65:env.buildingDensity;
      for(let z=-depth*.40;z<=depth*.40;z+=14)for(let x=-width*.41;x<=width*.41;x+=14){if(buildRng.next()>density+.08)continue;let px=x+buildRng.range(-1.6,1.6),pz=z+buildRng.range(-1.3,1.3),bw=buildRng.range(6.7,10.3),bd=buildRng.range(6,10),rad=Math.max(bw,bd)/2+1.4;if(this._footprintBlocked(px,pz,bw+1.5,bd+2.5)||this.nearWater(px,pz,rad)||lots.some(b=>Math.hypot(b.x-px,b.z-pz)<b.r+rad))continue;let kind=level.theme;if(kind==='highway'||kind==='interchange'||kind==='airport')kind=buildRng.next()<.5?'office':'warehouse';else if(kind==='stadium')kind=buildRng.next()<.45?'commercial':'residential';else if(kind==='school')kind='residential';else if(kind==='port')kind='warehouse';this._building(px,pz,bw,bd,kind);lots.push({x:px,z:pz,r:rad});}
      this.rng=rng;
      // Fine vegetation clustered at plot edges and around parks, never through navigation.
      let veg=(env.vegetation===undefined?.7:env.vegetation)*(this.options.vegetation===undefined?1:this.options.vegetation);
      for(let i=0;i<Math.floor(190*veg);i++){let x=rng.range(-width*.475,width*.475),z=rng.range(-depth*.475,depth*.475);if(this.blocked(x,z,2.4)||this.nearWater(x,z,1.3)||lots.some(b=>Math.hypot(b.x-x,b.z-z)<b.r+1.1))continue;let s=rng.range(.6,1.15);this._tree(x,z,s,level.theme==='coastal'||level.theme==='airport');}
      if(level.theme==='mountain'||env.terrain==='mountain')for(let i=0;i<15;i++){let x=rng.range(-width*.45,width*.45),z=rng.range(-depth*.44,depth*.44);if(this.blocked(x,z,7)||lots.some(b=>Math.hypot(b.x-x,b.z-z)<b.r+6))continue;this.add('rock',x,-.3,z,rng.range(4,9),rng.range(2.5,7),rng.range(3,7),rng.range(0,TAU),[.45,.48,.38,1]);}
      this.staticBatches=this.static.finish();this.buildingFade=new Float32Array(this.renderBuildings.length).fill(1);this.cullSources=[];this.cullBatches=[];this.cullFadedBatches=[];const fixed=[];for(let batch of this.staticBatches){if(batch.mesh.startsWith('worldRoad_')||batch.mesh==='ground'||batch.mesh==='water'){fixed.push(batch);}else{if(batch.mesh==='pole')batch.focusFade=new Float32Array(batch.count).fill(1);this.cullSources.push(batch);this.cullBatches.push({mesh:batch.mesh,count:0,instances:new Float32Array(batch.count*20)});this.cullFadedBatches.push({mesh:batch.mesh,count:0,instances:new Float32Array(batch.count*20),transparent:true});}}this.renderer.setStatic(fixed);
      this.dynamic.reset();this.dynamic.get('litBox');this.dynamic.get('lampBox');this.dynamic.get('signalLens');this.dynamic.get('cone');this.dynamic.get('box');this.dynamic.get('rock');this.dynamic.get('roadArrow');this.dynamic.get('puddle');this.dynamic.get('rainStreak');this.dynamic.get('wheelSpray');this.dynamic.get('snowflake');this.dynamic.get('personBody');this.dynamic.get('personHead');this.dynamic.get('personLeg');this.dynamic.get('personArm');this.dynamic.get('personShoe');this.dynamic.get('paintBox');this.dynamic.get('wheel');this.dynamic.get('wheelLow');this.dynamic.get('rim');this.dynamic.get('rim5');this.dynamic.get('rim8');this.dynamic.get('rimSteel');this.dynamic.get('tread');for(let f in FAMILY)for(let p of ['body','glass','trim','chrome','front','back','roof','interior','occupant','body_low','glass_low','roof_low'])this.dynamic.get('car_'+f+'_'+p);
      this.dynamicBatches=this.cullBatches.concat(this.cullFadedBatches,this.dynamic.list);this.fixedStreetLightCount=this.streetLights.length;
    }
    _strip(road,offset,width,y,color,name,from=0,to=1){let asphalt=name.includes('asphalt'),key=(asphalt?'a':'p')+color.join(','),group=this.roadAggregates.get(key);if(!group){group={mesh:new Mesh(),color,material:{roughness:asphalt?.96:.75,kind:asphalt?1:0}};this.roadAggregates.set(key,group);}let m=group.mesh,base=m.v.length/6,steps=Math.max(8,Math.ceil(G.roadLength(this.level,road)/2));for(let k=0;k<=steps;k++){let t=from+(to-from)*k/steps,a=this._point(road,t,offset-width/2),b=this._point(road,t,offset+width/2);m.vertex(a.x,a.y+y,a.z,0,1,0);m.vertex(b.x,b.y+y,b.z,0,1,0);}for(let k=0;k<steps;k++)m.quad(base+k*2,base+k*2+2,base+k*2+3,base+k*2+1);return name;}
    _roadProfile(road,offset,profile,color,key,from=0,to=1){let groupKey='structure_'+key+color.join(','),group=this.roadAggregates.get(groupKey);if(!group){group={mesh:new Mesh(),color,material:{roughness:.78,kind:5}};this.roadAggregates.set(groupKey,group);}const mesh=group.mesh,steps=Math.max(6,Math.ceil(G.roadLength(this.level,road)*(to-from)/2.3)),sample=t=>profile.map(q=>{let p=this._point(road,t,offset+q[0]);return[p.x,p.y+q[1],p.z];});let a=sample(from);for(let k=1;k<=steps;k++){let b=sample(from+(to-from)*k/steps);for(let j=0;j<profile.length;j++){let next=(j+1)%profile.length;mesh.face(a[j],b[j],b[next],a[next]);}a=b;}}
    _road(road){
      let width=this.roadWidth(road),len=G.roadLength(this.level,road),name='road_'+road.id;
      const approach=nodeId=>{let linked=this.level.roads.filter(r=>r.a===nodeId||r.b===nodeId),node=this.level.nodes.find(n=>n.id===nodeId);return node&&node.roundabout?12:linked.length>1?Math.max(...linked.map(r=>this.roadWidth(r)))*.5+1.3:0;},start=approach(road.a),end=approach(road.b),from=clamp(start/len,0,.39),to=clamp(1-end/len,.61,1);
      this._strip(road,0,width+.6,.005,C.edge,name+'_shoulder');
      this._strip(road,0,width,.055,road.closed?[.16,.15,.12,1]:C.asphalt,name+'_asphalt');
      this.roadMeshes.push({road,mesh:name+'_asphalt',width,length:len,samples:Array.from({length:19},(_,k)=>this._point(road,(k+1)/20))});
      const elevated=(road.elevation||0)>1||this.level.nodes.some(n=>(n.id===road.a||n.id===road.b)&&(n.y||0)>1);
      if(!elevated&&!road.turnPocket){this._strip(road,-width/2-.72,1.12,.13,[.63,.63,.55,1],name+'_walk0',from,to);this._strip(road,width/2+.72,1.12,.13,[.63,.63,.55,1],name+'_walk1',from,to);}
      for(let side of [-1,1])this._strip(road,side*(width/2-.25),.10,.071,[.83,.84,.75,1],name+'_edge'+side,from,to);
      let counts=G.roadLaneCounts(road),laneCount=counts.forward+counts.reverse,centerLane=(this.level.trafficSide||this.level.drivingSide)==='right'?counts.reverse:counts.forward;
      for(let lane=1;lane<laneCount;lane++){let off=-width/2+.35+lane*3.1,center=counts.forward>0&&counts.reverse>0&&lane===centerLane;if(center){for(let side of [-1,1])this._strip(road,off+side*.10,.08,.073,C.line,name+'_center'+side,from,to);}else{for(let d=start+3;d<len-end-2;d+=6){let p=this._point(road,d/len,off);this.add('paintBox',p.x,p.y+.079,p.z,.10,.012,2.8,p.heading,C.white);}}}
      if(!elevated&&!road.turnPocket)for(let d=start+.8;d<len-end-.4;d+=1.6)for(let side of[-1,1]){let p=this._point(road,d/len,side*(width/2+.10));this.add('box',p.x,p.y+.09,p.z,.24,.20,1.66,p.heading,[.66,.66,.58,1]);}
      for(let d=start+1;d<len-end-1;d+=8){for(let side of [-1,1]){let p=this._point(road,d/len,side*(width/2+.1));this.add('paintBox',p.x,p.y+.095,p.z,.252,.21,1.1,p.heading,(Math.round(d/8)%2)?[.88,.85,.73,1]:[.52,.23,.20,1]);}}
      for(let dir of[1,-1]){let n=G.roadLaneCount(road,dir),directions=G.roadLaneDirections(road,dir);for(let lane=0;lane<n;lane++){let offset=G.roadLaneOffset(this.level,road,dir,lane);for(let t of[.34,.72]){let p=G.roadPoint(this.level,road,t,offset),h=p.heading+(dir<0?PI:0),turn=directions&&directions[lane];this.add('roadArrow',p.x,p.y+.084,p.z,1,1,1,h+(turn==='left'?-PI/2:turn==='right'?PI/2:0),road.busLane&&lane===n-1?[.51,.80,.76,1]:[.73,.76,.69,1]);}}}
      // Surface repairs, drain covers and pavement seams retain the real lane geometry.
      const rng=new G.RNG((road.id+19)*(this.level.seed||1));
      for(let k=0;k<Math.min(12,Math.ceil(len/12));k++){let p=this._point(road,rng.range(.12,.88),rng.range(-width*.35,width*.35));this.add('asphaltPatch',p.x,p.y+.062,p.z,rng.range(.4,.9),1,rng.range(.8,1.6),p.heading,[.25,.268,.280,1]);}
      for(let k=0;k<Math.ceil(len/12);k++){let side=k%2?1:-1,p=this._point(road,clamp((k+.4)/Math.ceil(len/12),from+.015,to-.015),side*(width*.31+rng.range(-.15,.25)));this.wetPuddles.push({x:p.x,y:p.y+.067,z:p.z,h:p.heading,width:rng.range(.8,1.8),length:rng.range(1.3,3.4),seed:rng.next()});}
      for(let d=8;d<len-7;d+=23){for(let side of [-1,1]){let p=this._point(road,d/len,side*(width/2+1.17));this._streetlight(p.x,p.y,p.z,p.heading+side*PI/2);let q=this._point(road,(d+1.6)/len,side*(width/2+.38));this.add('metalBox',q.x,q.y+.145,q.z,.25,.025,.6,q.heading,[.25,.29,.26,1]);}}
      if(elevated){
        this._roadProfile(road,0,[[-width/2-.32,-.12],[width/2+.32,-.12],[width/2+.32,-.65],[-width/2-.32,-.65]],[.54,.56,.51,1],'deck');
        for(let side of[-1,1]){this._roadProfile(road,side*(width/2+.12),[[-.22,.02],[.22,.02],[.14,.30],[.075,.76],[-.075,.76],[-.14,.30]],[.66,.67,.59,1],'barrier',from,to);this._roadProfile(road,side*width*.30,[[-.24,-.60],[.24,-.60],[.18,-1.12],[-.18,-1.12]],[.40,.46,.43,1],'girder');}
        for(let d=3;d<len-2;d+=2){for(let side of [-1,1]){let p=this._point(road,d/len,side*(width/2+.1));this.add('pole',p.x,p.y+.65,p.z,.07,1.2,.07,0,[.57,.62,.61,1]);this.add('metalBox',p.x,p.y+1.07,p.z,.10,.19,2.1,p.heading,[.66,.71,.70,1]);}}for(let t=.16;t<.95;t+=.22){let p=this._point(road,t);if(p.y>1){this.add('softbox',p.x,p.y/2-.4,p.z,1.8,p.y+.8,2.2,p.heading,[.58,.57,.49,1]);this.add('box',p.x,p.y-.18,p.z,width,.35,2.4,p.heading,[.60,.61,.55,1]);}}}
      if(road.tunnel||road.type==='tunnel'||road.type==='underpass'){for(let t of [.08,.92]){let p=this._point(road,t);this.add('softbox',p.x,p.y+2,p.z,width+2,4,2,p.heading,[.39,.43,.38,1]);this.add('box',p.x,p.y+1.5,p.z,width-.3,3.2,2.2,p.heading,[.045,.06,.06,1]);}}
      if(road.turnPocket){for(let side of [-1,1]){let a=side<0?.50:.05,b=side<0?.95:.50;this._strip(road,side*(width/2+1.5),3.1,.058,C.asphalt,name+'_pocket_asphalt'+side,a,b);this._strip(road,side*(width/2+3),.10,.079,C.white,name+'_pocket_edge'+side,a,b);for(let t=a+.06;t<b;t+=.12){let p=this._point(road,t,side*(width/2+1.5));this.add('paintBox',p.x,p.y+.083,p.z,.10,.015,1.5,p.heading,C.line);}}}
      if(road.busStop!==false&&(road.busBay||road.busStop!==undefined||road.id%5===1))this._busStop(road,road.busBay);
      if(road.taxiBay||road.loadingBay||road.parking||road.parkingCapacity)this._bay(road,road.loadingBay?'loading':road.parking||road.parkingCapacity?'parking':'taxi');
      if(road.stop||road.yield||road.weightLimit||road.speed)this._sign(road);
      if(road.toll||road.electronicToll){let p=this._point(road,.5);for(let side of [-1,1]){let x=p.x+Math.cos(p.heading)*side*(width/2+.5),z=p.z-Math.sin(p.heading)*side*(width/2+.5);this.add('pole',x,p.y+2.1,z,.13,4.2,.13,0,C.steel);}this.add('box',p.x,p.y+4.1,p.z,width+1.5,.45,2.2,p.heading,[.27,.49,.48,1]);if(!road.electronicToll)this.add('softbox',p.x,p.y+1.15,p.z,.8,2.3,1.8,p.heading,[.65,.76,.68,1]);}
      if(road.closed){for(let t of [.08,.92]){let p=this._point(road,t);this.add('paintBox',p.x,p.y+.7,p.z,width,.2,.25,p.heading,[.94,.66,.23,1]);for(let side of [-1,1]){let q=this._point(road,t,side*width*.36);this.add('cone',q.x,q.y+.08,q.z,.6,.75,.6,0,C.orange);}}}
    }
    _junction(node){
      let connected=this.level.roads.filter(r=>r.a===node.id||r.b===node.id);if(connected.length<2)return;let radius=node.roundabout?10.5:Math.max(...connected.map(r=>this.roadWidth(r)))*.52;
      if(node.roundabout||node.kind==='roundabout'){this.add('pole',node.x,(node.y||0)+.08,node.z,radius*2,.10,radius*2,0,C.asphalt);this.add('pole',node.x,(node.y||0)+.2,node.z,8.4,.32,8.4,0,[.65,.65,.54,1]);this.add('sphere',node.x,(node.y||0)+.4,node.z,4,.3,4,0,[.27,.45,.30,1]);this._tree(node.x,node.z,.55,false,node.y||0);for(let k=0;k<36;k++){let a=k/36*TAU;for(let r of [4.4,10.1])this.add('paintBox',node.x+Math.sin(a)*r,(node.y||0)+.145,node.z+Math.cos(a)*r,.08,.018,.9,a+PI/2,C.white);}}
      else this.add('asphaltBox',node.x,(node.y||0)+.058,node.z,radius*1.92,.02,radius*1.92,0,C.asphalt);
      for(let road of connected){let atA=road.a===node.id,len=G.roadLength(this.level,road),t=atA?Math.min(.23,(radius+1.2)/len):Math.max(.77,1-(radius+1.2)/len),w=this.roadWidth(road),p=this._point(road,t);if(node.crossing||node.signal||this.level.theme==='school'||this.level.theme==='commercial'){for(let x=-w*.42;x<=w*.42;x+=.65){let q=this._point(road,t,x);this.add('paintBox',q.x,q.y+.087,q.z,.34,.012,1.8,p.heading,[.88,.88,.76,1]);}}
        if(node.signal){let side=atA?-1:1,q=this._point(road,t,side*(w/2+.7)),h=p.heading+(atA?PI:0);this.add('pole',q.x,q.y+2.2,q.z,.12,4.4,.12,0,C.steel);this.add('softbox',q.x,q.y+3.85,q.z,.32,.95,.28,h,[.035,.05,.05,1]);this.signalHeads.push({x:q.x,y:q.y+3.85,z:q.z,h,node:node.id,road:road.id});}
      }
    }
    _sign(road){let p=this._point(road,.22,this.roadWidth(road)/2+.8),h=p.heading;this.add('pole',p.x,p.y+1.25,p.z,.065,2.5,.065,0,[.50,.55,.53,1]);let color=road.stop?[.76,.13,.11,1]:road.yield?[.90,.76,.37,1]:road.weightLimit?[.30,.47,.63,1]:[.84,.85,.76,1];if(road.stop){this.add('stopSign',p.x,p.y+2.35,p.z,.72,.72,1,h,C.white);this.add('stopSign',p.x+Math.sin(h)*.025,p.y+2.35,p.z+Math.cos(h)*.025,.62,.62,1,h,color);}else this.add('softbox',p.x,p.y+2.35,p.z,.6,.6,.08,h,color);this.add('paintBox',p.x+Math.sin(h)*.055,p.y+2.35,p.z+Math.cos(h)*.055,.27,.06,.012,h,road.stop?C.white:C.dark);}
    _streetlight(x,y,z,h){this.add('softbox',x,y+.08,z,.30,.18,.30,0,[.45,.48,.43,1]);this.add('pole',x,y+.28,z,.18,.45,.18,0,[.29,.36,.34,1]);this.add('pole',x,y+3.8,z,.10,7.6,.10,0,[.35,.42,.40,1]);let lx=x+Math.sin(h)*.7,lz=z+Math.cos(h)*.7;this.add('metalBox',lx,y+7.6,lz,.12,.10,1.4,h,[.45,.52,.49,1]);this.add('lampBox',x+Math.sin(h)*1.3,y+7.49,z+Math.cos(h)*1.3,.37,.12,.60,h,[1,.85,.55,1]);this.streetLights.push({x:x+Math.sin(h)*1.3,y:y+7.45,z:z+Math.cos(h)*1.3,h});}
    _busStop(road,bay){let w=this.roadWidth(road),fraction=typeof road.busStop==='number'?road.busStop:.64,p=this._point(road,fraction,-w/2-2.2),h=p.heading;if(bay){this.add('asphaltBox',p.x,p.y+.07,p.z,3,.1,10,h,C.asphalt);for(let dz=-4;dz<4;dz+=2)this.add('paintBox',p.x+Math.sin(h)*dz,p.y+.14,p.z+Math.cos(h)*dz,.12,.02,.9,h,C.line);}let q=this._point(road,fraction,-w/2-4.1);for(let dz of [-2,2]){let x=q.x+Math.sin(h)*dz,z=q.z+Math.cos(h)*dz;this.add('pole',x,q.y+1.4,z,.08,2.8,.08,0,C.steel);}this.add('softbox',q.x,q.y+2.8,q.z,1.7,.12,5,h,[.27,.44,.46,1]);this.add('glassBox',q.x,q.y+1.5,q.z,.06,2.4,4.4,h,[.37,.55,.56,1]);this.add('softbox',q.x,q.y+.65,q.z,.65,.12,3.7,h,[.40,.28,.15,1]);for(let end of[-1,1]){let xx=q.x+Math.sin(h)*end*1.35,zz=q.z+Math.cos(h)*end*1.35;this.add('metalBox',xx,q.y+.35,zz,.48,.60,.09,h,C.steel);this.add('metalBox',xx,q.y+.09,zz,.58,.06,.20,h,C.steel);}this.add('softbox',q.x+Math.cos(h)*.27,q.y+1.0,q.z-Math.sin(h)*.27,.09,.48,3.7,h,[.40,.28,.15,1]);}
    _bay(road,type){let fraction=type==='taxi'?(typeof road.taxiStop==='number'?road.taxiStop:.58):.72,p=this._point(road,fraction,this.roadWidth(road)/2+1.8),h=p.heading;this.add('asphaltBox',p.x,p.y+.06,p.z,3,.10,9,h,[.18,.22,.22,1]);for(let dz=-3;dz<=3;dz+=3){let x=p.x+Math.sin(h)*dz,z=p.z+Math.cos(h)*dz;this.add('paintBox',x,p.y+.12,z,2.6,.02,.09,h,type==='loading'?C.line:[.57,.75,.75,1]);}}
    _tree(x,z,s,palm=false,y=0){
      const rng=this.rng;
      if(palm){
        this.add('trunk',x,y+3.1*s,z,.26*s,6.2*s,.26*s,.15,[.43,.36,.22,1],0,.025);
        for(let k=0;k<9;k++){let a=k/9*TAU;this.add('foliage1',x+Math.sin(a)*1.25*s,y+6.0*s,z+Math.cos(a)*1.25*s,.40*s,.18*s,2.0*s,a,[.24,.44,.26,1],.18);}
      }else{
        let shape=rng.int(3),tall=shape===1?1.25:1,broad=shape===2?1.28:1,top=4.6*s*tall;
        this.add('trunk',x,y+1.9*s*tall,z,.32*s,3.8*s*tall,.32*s,0,[.34,.27,.16,1]);
        for(let k=0;k<3;k++){let a=k/3*TAU,xx=x+Math.sin(a)*.42*s,zz=z+Math.cos(a)*.42*s;this.add('trunk',xx,y+3.0*s*tall,zz,.13*s,2.2*s,.13*s,a,[.37,.30,.18,1],-.34);}
        // Interlocking asymmetric branch crowns, with no detached spherical leaf balls.
        for(let k=0;k<7;k++){let a=k/6*TAU+.31,q=k===6?0:(.8+rng.next()*.30)*s*broad,yy=k===6?top+.8*s:top+rng.range(-.2,.45)*s;
          this.add('foliage'+(k%3),x+Math.sin(a)*q, y+yy,z+Math.cos(a)*q,(1.25+rng.next()*.27)*s*broad,(shape===1?1.65:1.17)*s,(1.20+rng.next()*.28)*s*broad,a,[.25+rng.next()*.07,.42+rng.next()*.12,.22+rng.next()*.08,1]);
        }
      }
    }
    _building(x,z,w,d,kind,height){const id=this.renderBuildings.length,previous=this._activeBuildingId;this.renderBuildings.push(null);this._activeBuildingId=id;try{this._buildingGeometry(x,z,w,d,kind,height);}finally{this._activeBuildingId=previous;}this.renderBuildings[id]=this.buildingFootprints.find(b=>b.renderId===id)||null;}
    _buildingGeometry(x,z,w,d,kind,height){
      if(kind==='housing'){for(let dx of [-1,1])for(let dz of [-1,1])this._building(x+dx*w*.25,z+dz*d*.25,w*.37,d*.36,'residential',dz>0?3.2:6.0);return;}if(kind==='lodge')kind='mountain';if(kind==='retail')kind='commercial';
      if(kind==='lighthouse'){
        this.buildingFootprints.push({renderId:this._activeBuildingId,x,z,width:w*.65,depth:w*.65,height:12,y:0,rotation:0,type:kind});
        this.add('pole',x,.3,z,w*.65,.6,w*.65,0,[.66,.65,.55,1]);this.add('trunk',x,5,z,w*.26,10,w*.26,0,[.85,.83,.70,1]);this.add('pole',x,6.5,z,w*.265,1.2,w*.265,0,[.72,.23,.18,1]);this.add('pole',x,10.1,z,w*.36,.3,w*.36,0,[.26,.32,.30,1]);this.add('glassBox',x,10.8,z,w*.22,1.1,w*.22,0,[.43,.62,.60,1]);this.add('lampBox',x,10.8,z,w*.16,.6,w*.16,0,[1,.89,.56,1]);this.add('cone',x,11.3,z,w*.55,.9,w*.55,0,[.60,.22,.18,1]);return;
      }
      if(kind==='stadium'){
        this.buildingFootprints.push({renderId:this._activeBuildingId,x,z,width:w+4.5,depth:d+4.5,height:9,y:0,rotation:0,type:kind});
        this.add('ground',x,.10,z,w*.66,.2,d*.65,0,[.23,.43,.27,1]);for(let i=0;i<7;i++)this.add('ground',x,.21,z-d*.29+i*d*.085,w*.60,.012,d*.04,0,i%2?[.29,.49,.29,1]:[.24,.44,.26,1]);
        for(let side of [-1,1]){this.add('paintBox',x+side*w*.30,.23,z,.09,.01,d*.59,0,C.white);this.add('paintBox',x,.23,z+side*d*.30,w*.60,.01,.09,0,C.white);}this.add('paintBox',x,.23,z,w*.60,.01,.07,0,C.white);
        for(let k=0;k<36;k++){let a=k/36*TAU,xx=x+Math.sin(a)*w*.46,zz=z+Math.cos(a)*d*.46;for(let tier=0;tier<3;tier++)this.add('box',xx+Math.sin(a)*tier*.55,.45+tier*.58,zz+Math.cos(a)*tier*.55,w*.10,.38,.70,a,[.70,.72,.63,1]);this.add('softbox',xx+Math.sin(a)*2.0,2.2,zz+Math.cos(a)*2.0,w*.11,.25,1.1,a,[.55,.28,.23,1]);}
        for(let side of [-1,1])for(let end of [-1,1]){let xx=x+side*w*.45,zz=z+end*d*.46;this.add('pole',xx,4.5,zz,.13,9,.13,0,[.58,.62,.58,1]);this.add('lampBox',xx,8.8,zz,1.6,.65,.24,0,[1,.90,.68,1]);}return;
      }
      const rng=this.rng,house=['residential','coastal','historic','mountain','house'].includes(kind),industrial=['industrial','port','warehouse','factory','logistics'].includes(kind),school=kind==='school',office=['office','commercial','interchange','airport'].includes(kind);
      let floors=height?Math.max(1,Math.round(height/3)):house?1+rng.int(2):industrial?1:school?2:office?3+rng.int(6):2+rng.int(3),h=height||floors*(industrial?6:3.0),color=this.palette[rng.int(this.palette.length)],roofColor=kind==='coastal'?[.60,.29,.18,1]:[[.51,.26,.16,1],[.28,.36,.38,1],[.58,.35,.23,1],[.36,.39,.30,1]][rng.int(4)];
      // Coordinate-derived styles never consume placement RNG: buildings remain fixed after edits.
      const tower=office&&kind!=='airport',style=(G.hash(kind+':'+Math.round(x*100)+':'+Math.round(z*100))>>>0)%3;
      const lower=Math.max(1,Math.min(floors,style===2?floors-2:Math.round(floors*.35))),upper=Math.min(floors,Math.max(lower+1,floors-1));
      const floorShape=f=>{if(!tower||f<lower)return{x,z,w,d};if(f<upper)return style===0?{x:x+w*.075,z:z-d*.04,w:w*.80,d:d*.84}:style===1?{x:x-w*.10,z:z+d*.015,w:w*.72,d:d*.94}:{x:x+w*.025,z:z-d*.12,w:w*.90,d:d*.70};return style===0?{x:x+w*.075,z:z-d*.04,w:w*.59,d:d*.65}:style===1?{x:x-w*.10,z:z-d*.06,w:w*.72,d:d*.66}:{x:x+w*.025,z:z-d*.12,w:w*.72,d:d*.58};};
      this.buildingFootprints.push({renderId:this._activeBuildingId,x,z:house?z+.6:z,width:w+1.2,depth:d+(house?2.4:1.2),height:h+(house?Math.min(w,d)*.22:1),y:0,rotation:0,type:kind});
      this.add('box',x,.10,z,w+1.6,.20,d+1.6,0,[.65,.64,.54,1]);
      if(tower){const cuts=[...new Set([0,lower,upper,floors])].sort((a,b)=>a-b);for(let i=0;i<cuts.length-1;i++){const from=cuts[i],to=cuts[i+1],shape=floorShape(from),height=(to-from)*h/floors;this.add('box',shape.x,.2+(from+to)*h/floors*.5,shape.z,shape.w,height,shape.d,0,color);if(to<floors){const yy=.2+to*h/floors;this.add('box',shape.x,yy+.04,shape.z,shape.w+.18,.16,shape.d+.18,0,[.69,.69,.60,1]);for(const side of[-1,1]){this.add('paintBox',shape.x+side*(shape.w*.5-.10),yy+.16,shape.z,.12,.24,shape.d,0,[.57,.61,.55,1]);this.add('paintBox',shape.x,yy+.16,shape.z+side*(shape.d*.5-.10),shape.w,.24,.12,0,[.57,.61,.55,1]);}}}}
      else this.add('box',x,h/2+.2,z,w,h,d,0,color);
      this.add('box',x,.47,z,w+.12,.45,d+.12,0,[color[0]*.82,color[1]*.82,color[2]*.82,1]);
      if(house){
        const rw=w+1.2,rd=d+1.2,peak=Math.min(w,d)*.22,baseY=h+.23,pitch=Math.atan2(peak,rd/2),slope=Math.hypot(rd/2,peak),tile=[roofColor[0]*.78,roofColor[1]*.78,roofColor[2]*.78,1];
        this.add('roof',x,baseY,z,rw,Math.min(w,d)*.55,rd,0,roofColor);
        this.add('softbox',x,baseY+peak+.035,z,rw+.1,.11,.17,0,tile);
        for(let side of [-1,1]){
          this.add('box',x,baseY-.04,z+side*rd/2,rw,.16,.12,0,[.32,.34,.28,1]);
          for(let q=.55;q<rd/2;q+=.55)this.add('paintBox',x,baseY+peak*(1-q/(rd/2))+.025,z+side*q,rw,.035,.035,0,tile);
          for(let xx=-rw/2+.25;xx<rw/2;xx+=.48)this.add('paintBox',x+xx,baseY+peak/2+.025,z+side*rd/4,.022,.026,slope,0,tile,side*pitch);
        }
        this.add('box',x+w*.23,h+.7,z-d*.2,.7,1.7,.8,0,color);this.add('box',x+w*.23,h+1.58,z-d*.2,.9,.12,1,0,[.41,.41,.35,1]);
        // A recessed veranda and light timber rails give each residence a lived-in frontage.
        this.add('box',x,2.15,z+d/2+.8,w*.60,.13,1.9,0,roofColor);for(let side of [-1,1])this.add('pole',x+side*w*.27,1.1,z+d/2+1.5,.075,2.1,.075,0,[.76,.73,.60,1]);
        if(floors>1){this.add('box',x,3.15,z+d/2+.55,w*.61,.16,1.3,0,[.70,.70,.61,1]);this.add('box',x,3.90,z+d/2+1.12,w*.61,.055,.055,0,[.30,.38,.35,1]);for(let xx=-w*.29;xx<w*.3;xx+=.45)this.add('pole',x+xx,3.55,z+d/2+1.12,.028,.70,.028,0,[.35,.41,.36,1]);}
      }
      else {const roof=floorShape(floors-1);this.add('box',roof.x,h+.25,roof.z,roof.w+.4,.25,roof.d+.4,0,[.56,.57,.51,1]);for(let side of [-1,1]){this.add('box',roof.x+side*roof.w*.49,h+.55,roof.z,.15,.45,roof.d,0,color);this.add('box',roof.x,h+.55,roof.z+side*roof.d*.49,roof.w,.45,.15,0,color);}for(let k=0;k<2;k++){let xx=roof.x+rng.range(-roof.w*.28,roof.w*.28),zz=roof.z+rng.range(-roof.d*.28,roof.d*.28);this.add('softbox',xx,h+(tower?.60:.65),zz,1.2,tower?.55:.7,1.7,0,[.59,.64,.61,1]);this.add('pole',xx,h+(tower?.92:1.02),zz,.6,.08,.6,0,[.32,.40,.39,1]);}if(tower&&roof.w>4&&roof.d>4){const panelY=h+.56;for(let k=0;k<3;k++)this.add('glassBox',roof.x-roof.w*.24+k*roof.w*.23,panelY,roof.z+roof.d*.24,roof.w*.19,.055,Math.min(1.4,roof.d*.25),0,[.17,.30,.34,1],-.12);}}
      // Facade grammar: recessed glazing, mullions, slabs, sills, occasional balconies.
      for(let face=0;face<4;face++){const along=face<2,sign=face%2?1:-1,span=along?w:d;for(let f=0;f<floors;f++){const shape=floorShape(f),wall=along?shape.d:shape.w,actualSpan=along?shape.w:shape.d;let yy=.2+(f+.55)*(h/floors);for(let k=-span/2+1.3;k<span/2-.7;k+=industrial?2.5:2.1){const lit=rng.next()<.65,seed=lit?rng.next():0;let xx=along?shape.x+k:shape.x+sign*(wall/2+.015),zz=along?shape.z+sign*(wall/2+.015):shape.z+k,ww=industrial?1.5:tower?(style===1?.98:style===2?1.52:1.30):office?1.35:.92,hh=industrial?1.0:tower?(style===1?1.95:style===2?1.35:1.70):office?1.65:1.15;if(Math.abs(k)+ww*.5>actualSpan*.5-.25)continue;this.add('glassBox',xx,yy,zz,along?ww:.045,hh,along?.045:ww,0,[.18,.32,.34,1]);this.add('paintBox',xx,yy-hh/2-.06,zz,along?ww+.16:.15,.10,along?.15:ww+.16,0,[.80,.78,.66,1]);if(!industrial)this.add('paintBox',xx,yy,zz,along?.04:.08,hh+.07,along?.08:.04,0,[.69,.71,.64,1]);if(tower&&style===1)this.add('paintBox',xx+(along?ww*.58:0),yy,zz+(along?0:ww*.58),along?.12:.20,h/floors,along?.20:.12,0,[.67,.68,.59,1]);if(lit)this.windowLights.push({buildingId:this._activeBuildingId,x:xx+(along?0:sign*.03),y:yy,z:zz+(along?sign*.03:0),sx:along?ww*.84:.025,sy:hh*.81,sz:along?.025:ww*.84,seed});}if(office)this.add('paintBox',shape.x+(along?0:sign*shape.w*.5),yy-1.25,shape.z+(along?sign*shape.d*.5:0),along?shape.w+.1:.09,.12,along?.09:shape.d+.1,0,[.72,.72,.64,1]);}}
      // Entry, awning, path and a little entrance landscaping.
      this.add('glassBox',x,.95,z+d/2+.035,1.3,1.8,.08,0,[.13,.24,.27,1]);this.add('box',x,2.05,z+d/2+.5,2.1,.12,1.25,0,school?[.85,.55,.18,1]:[.28,.46,.44,1]);this.add('box',x,.11,z+d/2+1.4,1.8,.15,2,0,[.73,.70,.58,1]);
      if(industrial){this.add('asphaltBox',x,.05,z+d/2+3,w,.08,4.4,0,[.26,.28,.25,1]);this.add('box',x-w*.25,1.4,z+d/2+.04,2.8,2.5,.08,0,[.38,.43,.41,1]);for(let k=0;k<7;k++)this.add('paintBox',x-w*.25,.35+k*.34,z+d/2+.10,2.8,.03,.03,0,[.52,.56,.52,1]);}
      if(kind==='hospital'||kind==='fire'||kind==='police'){let c=kind==='hospital'?[.80,.15,.13,1]:[.16,.36,.61,1];this.add('box',x,h*.74,z+d/2+.08,.4,1.4,.08,0,c);this.add('box',x,h*.74,z+d/2+.10,1.3,.4,.08,0,c);}
      if(school){for(let k=0;k<3;k++)this.add('paintBox',x-w*.3+k*.35,1.4,z+d/2+.08,.18,.5,.05,0,[[.81,.34,.21,1],[.85,.68,.25,1],[.23,.48,.62,1]][k]);this.add('pole',x+w*.48,3,z+d*.55,.06,6,.06,0,[.67,.69,.65,1]);this.add('box',x+w*.48+.45,5.6,z+d*.55,.85,.45,.03,0,[.72,.22,.23,1]);}
      if(kind==='port'||kind==='crane'){this.add('box',x,h+4,z,.5,8,.5,0,[.73,.45,.15,1]);this.add('box',x+2,h+7.8,z,7,.4,.5,0,[.78,.50,.18,1]);this.add('pole',x+5,h+5,z,.045,5.5,.045,0,C.steel);}
      if(kind==='airport'){this.add('softbox',x-w*.24,h+3.5,z,1.9,7,1.9,0,[.66,.69,.62,1]);this.add('glassBox',x-w*.24,h+7.4,z,4.1,1.8,3.6,0,[.18,.32,.35,1]);this.add('box',x-w*.24,h+8.4,z,4.5,.2,4,0,[.57,.63,.59,1]);this.add('pole',x-w*.24,h+9.6,z,.07,2.5,.07,0,C.steel);}
      if(kind==='transit'){this.add('softbox',x,h+.4,z+d*.45,w*1.2,.18,d*.30,0,[.25,.45,.45,1]);for(let k=-1;k<=1;k++)this.add('glassBox',x+k*w*.28,1.6,z+d/2+.08,w*.22,2.6,.04,0,[.18,.35,.39,1]);}
      for(let side of [-1,1])this.add('foliage0',x+side*(w*.5-.7),.6,z+d*.5+1,.65,.55,.65,0,[.24,.41,.25,1]);
    }
    _rigPart(D,name,x,y,z,width,height,length,heading,grade,color,braking,night,coarse){const f=FAMILY[name],sx=width/f.W,sy=height/f.H,sz=length/f.L;for(let part of['body','roof','glass','trim','chrome','front','back','interior','occupant']){if(coarse&&(part==='trim'||part==='chrome'||part==='interior'||part==='occupant'))continue;let suffix=coarse&&['body','roof','glass'].includes(part)?'_low':'',c=part==='body'||part==='roof'?color:part==='glass'?C.glass:part==='trim'?C.dark:part==='chrome'?C.chrome:part==='interior'?[.13,.16,.16,1]:part==='occupant'?[.67,.46,.30,1]:part==='front'?night?[1,.94,.76,1]:[.80,.84,.77,1]:braking?[1,.09,.025,1]:[.43,.035,.023,1];D.add('car_'+name+'_'+part+suffix,x,y,z,sx,sy,sz,heading,c,grade);}}
    _articulated(D,v,y,coarse,night,color){
      const cabL=v.cabLength||3.6,trailL=v.trailerLength||v.length-cabL,grade=v.grade||0,h=v.heading||0,th=v.trailerHeading,wr=.51*(v.height||3.8)/3.8,trailY=y-Math.sin(grade)*((v.trailerX-v.x)*Math.sin(h)+(v.trailerZ-v.z)*Math.cos(h)),cabY=y-Math.sin(grade)*((v.cabX-v.x)*Math.sin(h)+(v.cabZ-v.z)*Math.cos(h));
      this._rigPart(D,'artCab',v.cabX,cabY,v.cabZ,v.width,v.height,cabL,h,grade,color,v.braking,night,coarse);this._rigPart(D,'artTrailer',v.trailerX,trailY,v.trailerZ,v.width,v.height,trailL,th,grade,color,v.braking,night,coarse);
      for(let rig of[{x:v.cabX,y:cabY,z:v.cabZ,h,length:cabL,axles:[-.31,.31]},{x:v.trailerX,y:trailY,z:v.trailerZ,h:th,length:trailL,axles:[-.34,-.25]}])for(let axle of rig.axles)for(let side of[-1,1]){let lx=side*v.width*.47,lz=axle*rig.length,wx=rig.x+Math.cos(rig.h)*lx+Math.sin(rig.h)*lz,wz=rig.z-Math.sin(rig.h)*lx+Math.cos(rig.h)*lz,wy=rig.y+wr-Math.sin(grade)*lz,steer=rig.length===cabL&&axle>0?(v.steer||0):0;D.add(coarse?'wheelLow':'wheel',wx,wy,wz,wr,wr,wr,rig.h+steer,[.028,.032,.031,1],(Number.isFinite(v.distance)?v.distance/wr:(v.wheelRotation||0))+grade);if(!coarse)D.add('rimSteel',wx,wy,wz,wr,wr,wr,rig.h+steer,C.chrome,(Number.isFinite(v.distance)?v.distance/wr:(v.wheelRotation||0))+grade);}
      if(Number.isFinite(v.hitchX))D.add('box',v.hitchX,y+1.10,v.hitchZ,.65,.16,.65,h,C.dark);
    }
    setPreview(preview){this.preview=preview;this._nodePreviewCache=null;}
    _drawNodePreview(D,sim,p){
      const q=p.node,c=p.valid?[.20,.82,.65,1]:[.95,.29,.19,1],radius=p.radius||4,steps=64;
      for(let k=0;k<steps;k++){let a=(k+.5)/steps*TAU;D.add('paintBox',q[0]+Math.sin(a)*radius,(q[1]||0)+.17,q[2]+Math.cos(a)*radius,.14,.025,TAU*radius/steps+.035,a+PI/2,c);}
      if(!sim.lanes||typeof sim._connector!=='function'||typeof sim._connectorPoint!=='function')return;
      let cached=this._nodePreviewCache;if(!cached||cached.version!==sim.networkVersion){const incoming=sim.lanes.filter(l=>l.to===p.nodeId&&!l.closing&&!l.road.closed),outgoing=sim.lanes.filter(l=>l.from===p.nodeId&&!l.closing&&!l.road.closed),paths=[];
        for(let from of incoming){const roads=new Set(outgoing.map(l=>l.roadId));for(let roadId of roads){if(roadId===from.roadId)continue;const candidates=outgoing.filter(l=>l.roadId===roadId),to=candidates.reduce((best,l)=>!best||Math.abs(l.index-from.index)<Math.abs(best.index-from.index)?l:best,null);if(!to)continue;if(typeof sim._allowed==='function'&&!sim._allowed(to.road,1,p.nodeId,from.roadId))continue;
          let delta=((to.start.heading-from.end.heading+PI*3)%TAU)-PI,turn=Math.abs(delta)<.5?'through':delta>0?'right':'left',directions=G.roadLaneDirections(from.road,from.dir),allowed=directions&&directions[from.index];if(allowed&&allowed!=='all'&&!String(allowed).includes(turn))continue;
          let connector={...sim._connector(from,to)};
          if(radius>=6){const a=sim._point(from,Math.max(0,from.length-Math.max(0,12-from.endTrim))),b=sim._point(to,Math.min(to.length,Math.max(0,12-to.startTrim))),side=(this.level.trafficSide||this.level.drivingSide)==='right'?1:-1,entry=Math.atan2(a.z-q[2],a.x-q[0]),exit=Math.atan2(b.z-q[2],b.x-q[0]);let arc=exit-entry;if(side<0){while(arc>=-.05)arc-=TAU;}else while(arc<=.05)arc+=TAU;Object.assign(connector,{x0:a.x,y0:a.y,z0:a.z,x3:b.x,y3:b.y,z3:b.z,circular:{x:q[0],z:q[2],radius,entry,arc,side}});
          }else if(connector.circular)delete connector.circular;
          const samples=[];for(let k=0;k<=32;k++)samples.push(sim._connectorPoint(connector,k/32));paths.push(samples);
        }}this._nodePreviewCache=cached={version:sim.networkVersion,paths};
      }
      for(let path of cached.paths){for(let k=1;k<path.length;k++){let a=path[k-1],b=path[k],dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y;D.add('paintBox',(a.x+b.x)/2,(a.y+b.y)/2+.19,(a.z+b.z)/2,.075,.018,Math.hypot(dx,dz,dy)+.025,Math.atan2(dx,dz),c,-Math.atan2(dy,Math.hypot(dx,dz)));}let a=path[path.length-4];D.add('roadArrow',a.x,a.y+.21,a.z,.36,1,.36,a.heading,c);}
    }
    _light(x,y,z,color,radius,intensity){if(this.vehicleLightCount>=this.vehicleLightPool.length)return;let light=this.vehicleLightPool[this.vehicleLightCount++];light.x=x;light.y=y;light.z=z;light.color=color;light.radius=radius;light.intensity=intensity;this.streetLights.push(light);}
    _overlayValue(kind,stats,road){
      let value;switch(kind){
        case'density':value=stats.density/150;break;
        case'speed':value=1-stats.avgSpeed/Math.max(1,(road.speed||30)/3.6);break;
        case'occupancy':value=stats.occupancy;break;
        case'queue':value=stats.queue/Math.max(8,stats.capacity*.7);break;
        case'delay':value=stats.delay/90;break;
        case'flow':value=stats.flow/1800;break;
        case'popularity':value=stats.routePopularity;break;
        case'demand':value=stats.demand/40;break;
        case'accidents':value=stats.incidents/3;break;
        case'pedestrians':value=stats.pedestrianConflicts/8;break;
        case'emergency':value=stats.emergencyTime/120;break;
        case'coverage':value=stats.emergencyCoverage/180;break;
        case'weight':value=road.weightLimit?1-clamp(road.weightLimit/60,0,1):0;break;
        case'capacity':value=stats.capacity/80;break;
        case'noise':value=stats.noise/20;break;
        case'emissions':value=stats.emissions/20;break;
        default:return null;
      }return Number.isFinite(value)?clamp(value,0,1):null;
    }
    _family(v){let t=String(v.type||'sedan').toLowerCase();if(t==='tanker')return'tanker';if(t==='mixer')return'mixer';if(t==='dump')return'dump';if(t==='fire')return'fire';if(t==='tow')return'tow';if(t==='tractor')return'tractor';if(/motor|scooter|bicycle|bike/.test(t))return'bike';if(/semi|container|tanker|trailer/.test(t))return'semi';if(/bus|coach/.test(t)&&!/mini/.test(t))return'bus';if(/truck|lorry|dump|mixer|garbage|fire|maintenance|construction|tractor/.test(t))return'truck';if(/van|ambulance|minibus/.test(t))return'van';if(/tuk/.test(t))return'tuk';if(/pickup|tow/.test(t))return'pickup';if(/sport/.test(t))return'sport';if(/coupe/.test(t))return'coupe';if(/suv/.test(t))return'suv';if(/wagon/.test(t))return'wagon';if(/compact|hatch/.test(t))return'compact';return'sedan';}
    update(sim,options={}){
      if(options.vegetation!==undefined&&options.vegetation!==this.options.vegetation){this.options.vegetation=options.vegetation;this.rebuild(this.level);}
      const D=this.dynamic;D.reset();let time=sim.time||0,hour=sim.hour===undefined?12:sim.hour,night=hour<6||hour>18.3,vehicles=sim.getRenderVehicles(),quality=options.quality||'high',detail=quality!=='low',selected=options.selectedVehicle,camera=options.camera,vp=options.viewProj;
      const drawDistance=Math.max(50,options.drawDistance||500);this.visibleInstances=0;this.streetLights.length=this.fixedStreetLightCount||0;this.vehicleLightCount=0;
      let focus=null;if(camera){if(selected!==undefined&&selected!==null){const v=vehicles.find(v=>v.id===selected);if(v)focus=[v.x,(v.y||0)+.9,v.z];}else if(options.selectedRoad!==null&&options.selectedRoad!==undefined){const r=this.level.roads.find(r=>r.id===options.selectedRoad);if(r){let p=this._point(r,.5);focus=[p.x,p.y+.6,p.z];}}else if(this.preview){focus=this.preview.node?[this.preview.node[0],(this.preview.node[1]||0)+.6,this.preview.node[2]]:[(this.preview.a[0]+this.preview.b[0])/2,1+(this.preview.elevation||0),(this.preview.a[2]+this.preview.b[2])/2];}}
      const localFocus=focus&&Math.hypot(camera[0]-focus[0],camera[1]-focus[1],camera[2]-focus[2])<100;
      for(let i=0;i<this.renderBuildings.length;i++){let b=this.renderBuildings[i],blocked=false;if(b&&localFocus){let near=.02,far=.97;for(let axis=0;axis<3;axis++){let center=axis===0?b.x:axis===1?(b.height||6)/2:b.z,extent=(axis===0?b.width:axis===1?b.height:b.depth)/2+.3,origin=camera[axis],direction=focus[axis]-origin;if(Math.abs(direction)<1e-7){if(origin<center-extent||origin>center+extent){far=-1;break;}}else{let a=(center-extent-origin)/direction,c=(center+extent-origin)/direction;if(a>c){let tmp=a;a=c;c=tmp;}near=Math.max(near,a);far=Math.min(far,c);if(near>far)break;}}blocked=near<=far&&far>.02&&near<.97;}const target=blocked?.18:1;this.buildingFade[i]+=(target-this.buildingFade[i])*.22;}
      for(let b=0;b<this.cullSources.length;b++){let source=this.cullSources[b],out=this.cullBatches[b],faded=this.cullFadedBatches[b],data=source.instances;out.count=0;faded.count=0;for(let k=0;k<source.count;k++){let o=k*20,x=data[o+12],y=data[o+13],z=data[o+14],radius=Math.sqrt(data[o]**2+data[o+1]**2+data[o+2]**2+data[o+4]**2+data[o+5]**2+data[o+6]**2+data[o+8]**2+data[o+9]**2+data[o+10]**2)*.65;if(camera&&Math.hypot(x-camera[0],y-camera[1],z-camera[2])-radius>drawDistance)continue;if(vp){let cx=vp[0]*x+vp[4]*y+vp[8]*z+vp[12],cy=vp[1]*x+vp[5]*y+vp[9]*z+vp[13],cw=vp[3]*x+vp[7]*y+vp[11]*z+vp[15],margin=radius*Math.max(Math.abs(vp[0]),Math.abs(vp[5]));if(cw+radius<0||Math.abs(cx)>cw+margin||Math.abs(cy)>cw+margin)continue;}let buildingId=source.buildingIds&&source.buildingIds[k],alpha=buildingId>=0?this.buildingFade[buildingId]:1;if(source.focusFade){let height=Math.hypot(data[o+4],data[o+5],data[o+6]),blocked=localFocus&&height>2&&sightBox(camera,focus,x,y,z,.23,height*.5,.23),target=blocked?.12:1;source.focusFade[k]+=(target-source.focusFade[k])*.24;alpha*=source.focusFade[k];}let destination=alpha<.995?faded:out,target=destination.count++*20;for(let j=0;j<20;j++)destination.instances[target+j]=data[o+j];destination.instances[target+19]*=alpha;}this.visibleInstances+=out.count+faded.count;}
      const raining=sim.weather==='rain'||sim.weather==='heavyRain';this.wetness=this.wetness===undefined?(raining?1:0):this.wetness+((raining?1:0)-this.wetness)*.012;
      if(this.wetness>.025)for(let puddle of this.wetPuddles)D.add('puddle',puddle.x,puddle.y,puddle.z,puddle.width,1,puddle.length,puddle.h,[.14,.23,.26,this.wetness*.82]);
      this.visibleVehicles=0;
      for(let v of vehicles){
        if(!v||!Number.isFinite(v.x))continue;const fName=v._sceneFamilyType===v.type?v._sceneFamily:(v._sceneFamilyType=v.type,v._sceneFamily=this._family(v)),f=FAMILY[fName],sx=(v.width||f.W)/f.W,sy=(v.height||f.H)/f.H,sz=(v.length||f.L)/f.L,h=v.heading||0,x=v.x,y=(v.y||0)+.08,z=v.z,color=f.fire?[.76,.12,.075,1]:f.tow||f.dump?[.83,.57,.16,1]:Array.isArray(v.color)||ArrayBuffer.isView(v.color)?v.color:[.67,.76,.74,1],grade=v.grade||0,p=grade+(v.pitch===undefined?clamp(-(v.acceleration||0)*.006,-.025,.025):v.pitch),roll=clamp(-(v.steer||0)*(v.speed||0)*.004,-.03,.03),distance=camera?Math.hypot(x-camera[0],y-camera[1],z-camera[2]):0,coarse=!detail||distance>90,modelLod=coarse?'_low':'';
        if(distance>drawDistance&&selected!==v.id)continue;if(vp){let cx=vp[0]*x+vp[4]*y+vp[8]*z+vp[12],cy=vp[1]*x+vp[5]*y+vp[9]*z+vp[13],cw=vp[3]*x+vp[7]*y+vp[11]*z+vp[15],margin=Math.max(v.length||4,v.height||2)*Math.max(Math.abs(vp[0]),Math.abs(vp[5]));if(cw<0||Math.abs(cx)>cw+margin||Math.abs(cy)>cw+margin)continue;}
        this.visibleVehicles++;
        const articulated=f.semi&&Number.isFinite(v.trailerHeading)&&Number.isFinite(v.cabX);if(articulated){this._articulated(D,v,y,coarse,night,color);}else{
        D.add('car_'+fName+'_body'+modelLod,x,y,z,sx,sy,sz,h,v.disabled?[.50,.41,.34,1]:color,p,roll);D.add('car_'+fName+'_roof'+modelLod,x,y,z,sx,sy,sz,h,color,p,roll);D.add('car_'+fName+'_glass'+modelLod,x,y,z,sx,sy,sz,h,C.glass,p,roll);if(!coarse){let cabinSx=(this.level.trafficSide||this.level.drivingSide)==='right'?-sx:sx;D.add('car_'+fName+'_interior',x,y,z,cabinSx,sy,sz,h,[.13,.16,.16,1],p,roll);D.add('car_'+fName+'_occupant',x,y,z,cabinSx,sy,sz,h,[.67,.46,.30,1],p,roll);D.add('car_'+fName+'_trim',x,y,z,sx,sy,sz,h,C.dark,p,roll);D.add('car_'+fName+'_chrome',x,y,z,sx,sy,sz,h,C.chrome,p,roll);}D.add('car_'+fName+'_front',x,y,z,sx,sy,sz,h,night?[1,.94,.72,1]:[.80,.84,.77,1],p,roll);D.add('car_'+fName+'_back',x,y,z,sx,sy,sz,h,v.braking?[1,.09,.025,1]:[.43,.035,.023,1],p,roll);
        let axle=f.bus?[-f.L*.31,f.L*.31]:f.truck?(f.semi?[-f.L*.38,-f.L*.31,f.L*.18,f.L*.35]:[-f.L*.31,-f.L*.19,f.L*.32]):f.bike?[-f.L*.35,f.L*.35]:f.tuk?[-f.L*.30,f.L*.34]:[-f.L*.30,f.L*.29];let wr=f.wr*sy,rotation=v.wheelRotation||0;
        for(let az of axle){let sides=f.bike||f.tuk&&az>0?[0]:[-1,1];for(let side of sides){let wheelR=f.tractor?(az>0?wr*.68:wr*1.12):wr,wheelRot=Number.isFinite(v.distance)?v.distance/wheelR:rotation,lx=side*f.W*(f.truck?.47:.44)*sx,lz=az*sz,wx=x+Math.cos(h)*lx+Math.sin(h)*lz*Math.cos(grade),wz=z-Math.sin(h)*lx+Math.cos(h)*lz*Math.cos(grade),wy=y+wheelR-Math.sin(grade)*lz,wh=h+(az>0?(v.steer||0):0);D.add(coarse?'wheelLow':'wheel',wx,wy,wz,wheelR,wheelR,wheelR,wh,[.028,.032,.031,1],wheelRot+grade);if(!coarse)D.add(f.truck||f.bus?'rimSteel':v.id%3===0?'rim5':v.id%3===1?'rim8':'rim',wx,wy,wz,wheelR,wheelR,wheelR,wh,[.63,.67,.65,1],wheelRot+grade);if(detail&&distance<55)D.add('tread',wx,wy,wz,wheelR,wheelR,wheelR,wh,[.07,.075,.071,1],wheelRot+grade);}}
        }
        if(f.tow&&v.carriedVehicles&&v.carriedVehicles.length){const load=v.carriedVehicles[0];if(load.length<=5.7){const model=this._family(load),lf=FAMILY[model],cx=x-Math.sin(h)*1.25,cz=z-Math.cos(h)*1.25,cy=y+f.H*.36;this._rigPart(D,model,cx,cy,cz,load.width,load.height,load.length,h,grade,load.color||C.chrome,false,night,coarse);let lr=lf.wr*load.height/lf.H;for(let az of[-.30,.29])for(let side of[-1,1]){let lx=side*load.width*.44,lz=az*load.length,wx=cx+Math.cos(h)*lx+Math.sin(h)*lz,wz=cz-Math.sin(h)*lx+Math.cos(h)*lz;D.add('wheel',wx,cy+lr,wz,lr,lr,lr,h,[.028,.032,.031,1]);if(!coarse)D.add('rim',wx,cy+lr,wz,lr,lr,lr,h,C.chrome);}}}
        const type=String(v.type||'');if(/taxi/i.test(type)){D.add('lampBox',x,y+(v.height||f.H)+.10,z,.48,.19,.23,h,[1,.79,.30,1]);}
        // Coherent service liveries share the vehicle transform and follow planar body panels.
        if(!articulated&&!f.tanker&&!f.mixer&&!f.dump&&!f.tow&&(f.bus||f.truck||f.van||v.emergency)){let stripe=v.emergency?[.83,.15,.10,1]:f.bus?[.14,.48,.52,1]:[.78,.63,.28,1],stripeY=y+(v.height||f.H)*.37,stripeL=(v.length||f.L)*(f.truck?.54:.82),stripeZ=f.truck?-(v.length||f.L)*.13:0;for(let side of [-1,1]){let lx=side*(v.width||f.W)*.504,xx=x+Math.cos(h)*lx+Math.sin(h)*stripeZ,zz=z-Math.sin(h)*lx+Math.cos(h)*stripeZ;D.add('paintBox',xx,stripeY,zz,.018,.17,stripeL,h,stripe);if(!coarse){D.add('paintBox',xx,stripeY+.30,zz,.022,.10,stripeL*.38,h,stripe);let lz=stripeZ+.3;D.add('paintBox',x+Math.cos(h)*lx+Math.sin(h)*lz,stripeY+.39,z-Math.sin(h)*lx+Math.cos(h)*lz,.022,.43,.12,h,stripe);}}}
        if(v.emergency){let pulse=Math.sin(time*13+(v.id||0))>0;for(let side of [-1,1]){let lx=side*.25,xx=x+Math.cos(h)*lx,zz=z-Math.sin(h)*lx;D.add('litBox',xx,y+(v.height||f.H)+.11,zz,.42,.16,.26,h,pulse===(side>0)?[.08,.39,1,1]:[1,.08,.025,1]);if(night)this._light(xx,y+(v.height||f.H)+.25,zz,pulse===(side>0)?[.08,.39,1]:[1,.08,.025],6,2.0);}}
        if((v.disabled||v.indicator)&&Math.floor(time*2.8)%2===0){let sides=v.disabled?[-1,1]:[v.indicator===-1||v.indicator==='left'?-1:1];for(let side of sides)for(let end of [-1,1]){let lx=side*(v.width||f.W)*.43,lz=end*(v.length||f.L)*.46;D.add('litBox',x+Math.cos(h)*lx+Math.sin(h)*lz,y+f.H*.48*sy,z-Math.sin(h)*lx+Math.cos(h)*lz,.12,.08,.12,h,[1,.45,.035,1]);}}
        if(night){let forward=(articulated?v.cabLength:(v.length||f.L))/2+2,lightX=articulated?v.cabX:x,lightZ=articulated?v.cabZ:z;this._light(lightX+Math.sin(h)*forward,y+.58-Math.sin(grade)*forward,lightZ+Math.cos(h)*forward,[1,.94,.76],7,3.5);if(v.braking)this._light(x-Math.sin(h)*(v.length||f.L)*.52,y+.6,z-Math.cos(h)*(v.length||f.L)*.52,[1,.06,.025],4,1.4);}
        if(v.speed<-.15){for(let side of[-1,1]){let lx=side*(v.width||f.W)*.23,lz=-(v.length||f.L)*.51;D.add('litBox',x+Math.cos(h)*lx+Math.sin(h)*lz,y+.5,z-Math.sin(h)*lx+Math.cos(h)*lz,.14,.075,.03,h,[.95,.97,.88,1]);}}
        if(raining&&v.speed>1.5&&detail){for(let side of[-1,1])for(let k=0;k<3;k++){let age=(time*3.5+k/3+(v.id%9)*.07)%1,lx=side*(v.width||f.W)*.44,lz=-(v.length||f.L)*.30-age*Math.min(2.8,v.speed*.18),wx=x+Math.cos(h)*lx+Math.sin(h)*lz,wz=z-Math.sin(h)*lx+Math.cos(h)*lz;D.add('wheelSpray',wx,y+.10+age*.20-Math.sin(grade)*lz,wz,.12+age*.22,.08+age*.18,.18+age*.45,h,[.58,.70,.73,(1-age)*.9]);}}
        if(selected===v.id){D.add('paintBox',x,y+.03,z,(v.width||f.W)+.6,.025,(v.length||f.L)+.8,h,[.29,.80,.75,1]);}
      }
      for(let head of this.signalHeads){let state;if(typeof sim.signalState==='function')state=sim.signalState(head.node,head.road);else if(typeof sim.getSignalState==='function')state=sim.getSignalState(head.node,head.road);if(typeof state==='object'&&state)state=state.state||state.color;const green=state===true||state==='green'||state===1,amber=state==='amber'||state==='yellow'||state===2;for(let k=0;k<3;k++){let active=k===0?!green&&!amber:k===1?amber:green,col=active?(k===0?[1,.07,.025,1]:k===1?[1,.64,.03,1]:[.15,1,.49,1]):[.025,.040,.033,1];D.add('signalLens',head.x+Math.sin(head.h)*.17,head.y+.28-k*.28,head.z+Math.cos(head.h)*.17,.10,.10,.10,head.h,col);}}
      if(night){for(let w of this.windowLights){if(w.buildingId>=0&&this.buildingFade[w.buildingId]<.75)continue;if(w.seed>.9&&hour>23)continue;D.add('litBox',w.x,w.y,w.z,w.sx,w.sy,w.sz,0,w.seed<.35?[.96,.67,.32,1]:[.87,.83,.60,1]);}}
      if(sim.pedestrians)for(let p of sim.pedestrians){
        if(!Number.isFinite(p.x))continue;let h=p.heading||0,walk=p.state==='waiting'||p.state==='boarding'?0:Math.sin(time*6+(p.id||0))*.35,col=p.color||[.25,.43,.49,1],surface=-.01;
        const lane=sim.lanes&&sim.lanes[p.lane];if(lane){let center=this._point(lane.road,clamp(lane.dir===-1?1-p.s/Math.max(1,lane.length):p.s/Math.max(1,lane.length),0,1)),offset=Math.abs((p.x-center.x)*Math.cos(center.heading)-(p.z-center.z)*Math.sin(center.heading)),half=this.roadWidth(lane.road)/2;surface=offset<half?.06:offset<half+1.3?.13:-.01;}else if(p.state==='crossing')surface=.06;
        const footY=(p.y||0)+surface,py=footY+.48*Math.cos(walk)+.065*Math.abs(Math.sin(walk))-.53;
        D.add('personBody',p.x,py,p.z,1,1,1,h,col);D.add('personHead',p.x,py,p.z,1,1,1,h,[.66,.44,.28,1]);
        for(let side of[-1,1]){let legX=p.x+Math.cos(h)*side*.08,legZ=p.z-Math.sin(h)*side*.08,angle=walk*side,advance=.48*Math.sin(angle);D.add('personLeg',legX,py+.53,legZ,1,1,1,h,[.16,.21,.22,1],angle);D.add('personShoe',legX+Math.sin(h)*advance,footY+.035,legZ+Math.cos(h)*advance,1,1,1,h,[.10,.12,.12,1]);D.add('personArm',p.x+Math.cos(h)*side*.20,py+1.20,p.z-Math.sin(h)*side*.20,1,1,1,h,col,-angle);}
      }
      if(sim.incidents)for(let incident of sim.incidents){if(incident.state==='cleared'||incident.state==='recovering')continue;let x=incident.x,z=incident.z,y=incident.y||0,h=incident.heading||0;if(!Number.isFinite(x)||!Number.isFinite(z))continue;if(incident.obstacle){let o=incident.obstacle;if(incident.type==='fallenCargo'){D.add('box',x,y+.06+o.height/2,z,o.width,o.height,o.length,h,[.46,.29,.14,1]);for(let side of[-1,1]){let lx=side*o.width*.505;D.add('paintBox',x+Math.cos(h)*lx,y+.06+o.height*.50,z-Math.sin(h)*lx,.025,.08,o.length*.98,h,[.73,.59,.35,1]);}for(let lz of[-o.length*.30,o.length*.30])D.add('paintBox',x+Math.sin(h)*lz,y+.065+o.height,z+Math.cos(h)*lz,o.width*.99,.025,.08,h,[.73,.59,.35,1]);}else{for(let k=0;k<6;k++){let lx=((k%3)-1)*o.width*.30,lz=(Math.floor(k/3)-.5)*o.length*.48,scale=.65+(k%3)*.12;D.add('rock',x+Math.cos(h)*lx+Math.sin(h)*lz,y+.06+o.height*.33,z-Math.sin(h)*lx+Math.cos(h)*lz,o.width*.22*scale,o.height*.33*scale,o.length*.23*scale,h+k*.7,[.31,.32,.27,1]);}}}for(let side of [-1,1])for(let i=0;i<3;i++){let lx=side*1.5,lz=(i-1)*2;D.add('cone',x+Math.cos(h)*lx+Math.sin(h)*lz,y+.06,z-Math.sin(h)*lx+Math.cos(h)*lz,.55,.72,.55,h,C.orange);}}
      this.overlayAvailable=true;if(options.overlay==='od'){
        if(typeof sim.getODFlows!=='function')this.overlayAvailable=false;else for(let flow of sim.getODFlows()){let a=this.level.nodes.find(n=>n.id===flow.from),b=this.level.nodes.find(n=>n.id===flow.to);if(!a||!b||!(flow.rate>0))continue;let dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz)||1,bend=7,color=flow.pending>0?[.95,.61,.22,1]:[.25,.84,.77,1],weight=clamp(.08+flow.rate*.025,.10,1);for(let k=0;k<24;k++){let t=(k+.5)/24,s=Math.sin(PI*t),x=a.x+dx*t+dz/length*bend*s,z=a.z+dz*t-dx/length*bend*s,y=2.2+Math.max(a.y||0,b.y||0)+s*5,tx=dx+dz/length*bend*PI*Math.cos(PI*t),tz=dz-dx/length*bend*PI*Math.cos(PI*t),ty=5*PI*Math.cos(PI*t);D.add('paintBox',x,y,z,weight,.045,Math.hypot(tx,tz,ty)/24+.05,Math.atan2(tx,tz),color,-Math.atan2(ty,Math.hypot(tx,tz)));}D.add('cone',b.x,(b.y||0)+.12,b.z,.75,1.3,.75,0,color);}
      }else if(options.overlay&&options.overlay!=='none'){for(let item of this.roadMeshes){let stats=sim.getRoadStats(item.road.id)||{},value=options.overlay==='coverage'&&typeof sim.getEmergencyCoverage==='function'?clamp(sim.getEmergencyCoverage(item.road.id)/180,0,1):this._overlayValue(options.overlay,stats,item.road);if(value===null){this.overlayAvailable=false;continue;}let c=[.15+value*.80,.74-value*.55,.65-value*.50,1];for(let p of item.samples)D.add('paintBox',p.x,p.y+.10,p.z,item.width*.24,.025,item.length/21,p.heading,c);}}
      if(options.selectedRoad!==null&&options.selectedRoad!==undefined){let road=this.level.roads.find(r=>r.id===options.selectedRoad);if(road){let len=G.roadLength(this.level,road),w=this.roadWidth(road);for(let k=0;k<=24;k++)for(let side of [-1,1]){let p=this._point(road,k/24,side*(w*.5+.3));D.add('paintBox',p.x,p.y+.20,p.z,.13,.07,len/24+.1,p.heading,[.30,.88,.75,1]);}}}
      if(this.preview&&this.preview.node)this._drawNodePreview(D,sim,this.preview);
      else if(this.preview){let p=this.preview,c=p.valid?[.20,.82,.65,1]:[.95,.29,.19,1],a=p.a,b=p.b,steps=24;for(let k=0;k<=steps;k++){let t=k/steps,inv=1-t,xx=p.control?inv*inv*a[0]+2*inv*t*p.control[0]+t*t*b[0]:a[0]+(b[0]-a[0])*t,zz=p.control?inv*inv*a[2]+2*inv*t*p.control[1]+t*t*b[2]:a[2]+(b[2]-a[2])*t,yy=(a[1]||0)+((b[1]||0)-(a[1]||0))*t+(p.elevation||0)*Math.sin(t*PI),dx=p.control?2*inv*(p.control[0]-a[0])+2*t*(b[0]-p.control[0]):b[0]-a[0],dz=p.control?2*inv*(p.control[1]-a[2])+2*t*(b[2]-p.control[1]):b[2]-a[2],dy=(b[1]||0)-(a[1]||0)+(p.elevation||0)*PI*Math.cos(t*PI),segLength=Math.hypot(dx,dz)/steps+.1,off=G.roadCenterOffset(this.level,p),dl=Math.hypot(dx,dz)||1;D.add('paintBox',xx+dz/dl*off,yy+.18,zz-dx/dl*off,G.roadCarriagewayWidth(p),.08,segLength,Math.atan2(dx,dz),c,-Math.atan2(dy,Math.hypot(dx,dz)));}for(let q of [a,b])D.add('cone',q[0],(q[1]||0)+.1,q[2],1.1,1.4,1.1,0,c);}
      if(raining){const drops=quality==='low'?90:sim.weather==='heavyRain'?420:280;for(let i=0;i<drops;i++){let x=((i*17.32+time*2.7)%this.width)-this.width/2,z=((i*11.79+time*.9)%this.depth)-this.depth/2,y=16-((time*18+i*.619)%16);D.add('rainStreak',x,y,z,.038,.80,.025,0,[.64,.78,.83,.70],.13,.18);}}
      if(sim.weather==='snow'){if(quality!=='low')for(let i=0;i<150;i++){let x=((i*17.32+time*.7)%this.width)-this.width/2+Math.sin(time+i)*.6,z=((i*11.79+time*.3)%this.depth)-this.depth/2,y=12-((time*2.2+i*.419)%12);D.add('snowflake',x,y,z,.085,.055,.085,time,[.88,.93,.94,1]);}for(let item of this.roadMeshes)for(let k=0;k<item.samples.length;k+=3){let q=item.samples[k];for(let side of [-1,1])D.add('snowflake',q.x+Math.cos(q.heading)*side*(item.width/2+.4),q.y+.13,q.z-Math.sin(q.heading)*side*(item.width/2+.4),.8,.12,item.length/20,q.heading,[.77,.84,.86,1]);}}
      return this.dynamicBatches;
    }
  }
  G.Scene=Scene;G.ProceduralMesh=Mesh;G.VehicleFamilies=FAMILY;
})(globalThis.GRIDLOCK ||= {});
