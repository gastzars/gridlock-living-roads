/* GRIDLOCK native graphics. Shared geometry and instancing across WebGPU and WebGL2. */
(function (G) {
  'use strict';
  const STRIDE = 80;
  const DEFAULT_MATERIAL = { roughness: .65, metallic: 0, emissive: 0, kind: 0, opacity: 1, receiveShadow: true, castShadow: true };
  const GL_VERTEX = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPosition;
  layout(location=1) in vec3 aNormal;
  layout(location=2) in vec4 i0;
  layout(location=3) in vec4 i1;
  layout(location=4) in vec4 i2;
  layout(location=5) in vec4 i3;
  layout(location=6) in vec4 iColor;
  uniform mat4 uVP, uLightVP;
  out vec3 vWorld, vNormal;
  out vec4 vColor, vShadow;
  void main(){
    mat4 model=mat4(i0,i1,i2,i3);
    vec4 w=model*vec4(aPosition,1.0);
    vWorld=w.xyz;
    vNormal=normalize(i0.xyz*aNormal.x/max(dot(i0.xyz,i0.xyz),.00001)+i1.xyz*aNormal.y/max(dot(i1.xyz,i1.xyz),.00001)+i2.xyz*aNormal.z/max(dot(i2.xyz,i2.xyz),.00001));
    vColor=iColor;vShadow=uLightVP*w;gl_Position=uVP*w;
  }`;
  const GL_SHADOW_VERTEX = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 aPosition;
  layout(location=2) in vec4 i0;layout(location=3) in vec4 i1;
  layout(location=4) in vec4 i2;layout(location=5) in vec4 i3;
  uniform mat4 uLightVP;
  void main(){gl_Position=uLightVP*mat4(i0,i1,i2,i3)*vec4(aPosition,1.0);}`;
  const GL_SHADOW_FRAGMENT = `#version 300 es
  precision highp float;void main(){}`;
  const GL_FRAGMENT = `#version 300 es
  precision highp float;
  in vec3 vWorld,vNormal;in vec4 vColor,vShadow;
  uniform vec4 uCamera,uSun,uAmbient,uExtra,uMaterial,uMaterial2;
  uniform highp sampler2DShadow uShadow;
  uniform vec4 uLightPos[12],uLightColor[12];
  uniform float uExposure;
  out vec4 outColor;
  float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
  float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
  float visibility(vec3 n){
    if(uExtra.w<1.5||uMaterial2.y<.5)return 1.;
    vec3 p=vShadow.xyz/vShadow.w*.5+.5;
    if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||p.z>1.||p.z<0.)return 1.;
    float bias=.0004+.0012*(1.-max(dot(n,uSun.xyz),0.));
    float sum=0.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)sum+=texture(uShadow,vec3(p.xy+vec2(x,y)*uExtra.z*2.0,p.z-bias));
    return sum/9.;
  }
  void main(){
    vec3 n=normalize(vNormal);
    vec3 view=normalize(uCamera.xyz-vWorld),l=normalize(uSun.xyz),h=normalize(l+view);if(dot(n,view)<0.)n=-n;
    float day=uAmbient.w,wet=uExtra.y,kind=uMaterial.w,reflections=mod(uExtra.w,2.);
    float rough=clamp(uMaterial.x, .06,1.),metal=clamp(uMaterial.y,0.,1.);
    vec3 base=pow(max(vColor.rgb,vec3(.002)),vec3(2.2));
    vec3 footprint=fwidth(vWorld);float pixelSpan=max(footprint.x,footprint.z);
    float grainWeight=1.-smoothstep(.018,.065,pixelSpan);
    float grain=0.;if(grainWeight>.001&&((kind>.5&&kind<2.5)||(kind>4.5&&kind<5.5)))grain=(noise(vWorld*19.3)-.5)*grainWeight;
    float coarse=0.;if(kind>.5&&kind<2.5)coarse=(noise(vWorld*.31)-.5)*(1.-smoothstep(1.,3.,pixelSpan));
    if(kind>0.5&&kind<1.5){base*=1.+grain*.13+coarse*.10;rough=mix(rough,.19,wet*.85);base*=1.-wet*.23;}
    else if(kind>1.5&&kind<2.5){base*=1.+coarse*.16+grain*.06;}
    else if(kind>4.5){base*=1.+grain*.035;}
    float wetFilm=(kind>.5&&kind<1.5)?wet*max(n.y,0.)*(.38+.62*smoothstep(-.18,.22,coarse)):0.;
    float ndl=kind>5.5?max((dot(n,l)+.22)/1.22,0.):max(dot(n,l),0.),ndv=max(dot(n,view),.001);
    float sh=visibility(n);
    float hemi=.5+.5*n.y;
    vec3 sky=mix(vec3(.20,.22,.24),vec3(.52,.64,.75),hemi);
    vec3 ambient=sky*(.075+.29*day+.055*pow(1.-day,2.))*(kind>5.5?1.18:1.);
    vec3 sunColor=mix(vec3(.45,.56,.81),vec3(1.,.89,.72),day);
    float exponent=mix(180.,3.,rough*rough);
    float spec=pow(max(dot(n,h),0.),exponent)*(exponent+2.)/18.;
    vec3 f0=mix(vec3(.04),base,metal);
    vec3 fresnel=f0+(1.-f0)*pow(1.-max(dot(view,h),0.),5.);
    vec3 diffuse=base*(ambient+sunColor*ndl*sh*(.025+1.65*day))*(1.-metal*.65);
    vec3 color=diffuse+fresnel*spec*sh*(.025+1.25*day);
    float rim=pow(1.-ndv,4.);
    color+=sky*f0*(.07+rim*.45)*(.3+day*.5)*reflections;
    if(wetFilm>.001){
      vec3 reflected=reflect(-view,n);
      vec3 rainSky=mix(vec3(.22,.28,.32),vec3(.48,.55,.60),clamp(reflected.y,0.,1.))*(.12+.88*day);
      float filmFresnel=.065+.52*pow(1.-ndv,3.);
      color+=rainSky*filmFresnel*wetFilm*reflections;
    }
    if(kind>3.5&&kind<4.5){
      float skyHeight=clamp(reflect(-view,n).y,0.,1.);
      vec3 coatSky=mix(vec3(.11,.17,.20),vec3(.29,.43,.57),sqrt(skyHeight))*(.08+.92*day);
      color+=coatSky*(.035+.22*rim)*(.35+.65*(1.-rough))*reflections;
    }
    if(kind>2.5&&kind<3.5){
      vec3 reflected=reflect(-view,n);float skyHeight=clamp(reflected.y,0.,1.);
      vec3 horizon=vec3(.19,.28,.34),zenith=vec3(.28,.46,.65),earth=vec3(.045,.065,.055);
      vec3 environment=mix(earth,mix(horizon,zenith,sqrt(skyHeight)),smoothstep(-.12,.16,reflected.y))*(.08+.92*day);
      float cloud=smoothstep(.57,.77,noise(reflected*4.5+vec3(8.,3.,6.)))*smoothstep(.08,.45,reflected.y);
      environment=mix(environment,vec3(.56,.60,.62)*(.08+.92*day),cloud*.32);
      environment+=vec3(1.,.82,.58)*pow(max(dot(reflected,l),0.),96.)*(1.-rough)*day*.25;
      float glassFresnel=.045+.955*pow(1.-ndv,5.);
      color=mix(color*.55,environment,glassFresnel*reflections);
    }
    float emission=uMaterial.z*mix(1.-day*.93,1.,uMaterial2.z);
    color+=base*emission;
    float night=pow(1.-day,2.);
    for(int i=0;i<12;i++){if(float(i)>=uSun.w)break;vec3 delta=uLightPos[i].xyz-vWorld;float d=length(delta);vec3 direction=delta/max(d,.01);float attenuation=pow(max(1.-d/uLightPos[i].w,0.),2.)*uLightColor[i].w*night;float lambert=max(dot(n,direction),0.);vec3 halfLight=normalize(direction+view);float glint=pow(max(dot(n,halfLight),0.),exponent)*(.2+metal+wetFilm*.8);color+=(base*lambert+f0*glint)*uLightColor[i].rgb*attenuation;}
    float distanceToEye=length(uCamera.xyz-vWorld);
    float fog=clamp(1.-exp(-distanceToEye*(.000025+wet*.00012+uCamera.w*.004)),0.,.45);
    color=mix(color,pow(uAmbient.rgb,vec3(2.2)),fog);
    color*=uExposure;
    color=clamp((color*(2.51*color+.03))/(color*(2.43*color+.59)+.14),0.,1.);
    color=pow(max(color,vec3(0.)),vec3(1./2.2));
    outColor=vec4(color,clamp(vColor.a*uMaterial2.x,0.,1.));
  }`;
  const WGSL = `
  struct Frame { vp:mat4x4f, lightVP:mat4x4f, camera:vec4f, sun:vec4f, ambient:vec4f, extra:vec4f, lights:array<vec4f,24>, adaptation:vec4f };
  struct Material { values:vec4f, flags:vec4f };
  @group(0) @binding(0) var<uniform> frame:Frame;
  @group(0) @binding(1) var shadowMap:texture_depth_2d;
  @group(0) @binding(2) var shadowSampler:sampler_comparison;
  @group(1) @binding(0) var<uniform> material:Material;
  struct Input { @location(0) position:vec3f,@location(1) normal:vec3f,@location(2) m0:vec4f,@location(3) m1:vec4f,@location(4) m2:vec4f,@location(5) m3:vec4f,@location(6) color:vec4f };
  struct Output { @builtin(position) position:vec4f,@location(0) world:vec3f,@location(1) normal:vec3f,@location(2) color:vec4f,@location(3) shadow:vec4f };
  @vertex fn vs(v:Input)->Output {
    var o:Output;let model=mat4x4f(v.m0,v.m1,v.m2,v.m3);let w=model*vec4f(v.position,1.);
    let p=frame.vp*w;o.position=vec4f(p.xy,(p.z+p.w)*.5,p.w);o.world=w.xyz;
    o.normal=normalize(v.m0.xyz*v.normal.x/max(dot(v.m0.xyz,v.m0.xyz),.00001)+v.m1.xyz*v.normal.y/max(dot(v.m1.xyz,v.m1.xyz),.00001)+v.m2.xyz*v.normal.z/max(dot(v.m2.xyz,v.m2.xyz),.00001));
    o.color=v.color;o.shadow=frame.lightVP*w;return o;
  }
  @vertex fn shadowVS(v:Input)->@builtin(position) vec4f {let p=frame.lightVP*mat4x4f(v.m0,v.m1,v.m2,v.m3)*vec4f(v.position,1.);return vec4f(p.xy,(p.z+p.w)*.5,p.w);}
  fn hash(p0:vec3f)->f32 {var p=fract(p0*.1031);p+=vec3f(dot(p,p.yzx+vec3f(33.33)));return fract((p.x+p.y)*p.z);}
  fn noise(p:vec3f)->f32 {let i=floor(p);var f=fract(p);f=f*f*(vec3f(3.)-2.*f);return mix(mix(mix(hash(i),hash(i+vec3f(1,0,0)),f.x),mix(hash(i+vec3f(0,1,0)),hash(i+vec3f(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3f(0,0,1)),hash(i+vec3f(1,0,1)),f.x),mix(hash(i+vec3f(0,1,1)),hash(i+vec3f(1,1,1)),f.x),f.y),f.z);}
  fn visibility(v:Output,n:vec3f)->f32 {
    if(frame.extra.w<1.5||material.flags.y<.5){return 1.;}
    let q=v.shadow.xyz/v.shadow.w;let p=vec3f(q.x*.5+.5,.5-q.y*.5,q.z*.5+.5);
    if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||p.z>1.||p.z<0.){return 1.;}
    let bias=.0004+.0012*(1.-max(dot(n,frame.sun.xyz),0.));var sum=0.;
    for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){sum+=textureSampleCompareLevel(shadowMap,shadowSampler,p.xy+vec2f(f32(x),f32(y))*frame.extra.z*2.0,p.z-bias);}}
    return sum/9.;
  }
  @fragment fn fs(v:Output,@builtin(front_facing) front:bool)->@location(0) vec4f {
    var n=normalize(v.normal);
    let view=normalize(frame.camera.xyz-v.world);let l=normalize(frame.sun.xyz);let h=normalize(l+view);if(dot(n,view)<0.){n=-n;}
    let day=frame.ambient.w;let wet=frame.extra.y;let kind=material.values.w;let reflections=frame.extra.w-2.*floor(frame.extra.w/2.);
    var rough=clamp(material.values.x,.06,1.);let metal=clamp(material.values.y,0.,1.);var base=pow(max(v.color.rgb,vec3f(.002)),vec3f(2.2));
    let footprint=fwidth(v.world);let pixelSpan=max(footprint.x,footprint.z);let grainWeight=1.-smoothstep(.018,.065,pixelSpan);
    var grain=0.;if(grainWeight>.001&&((kind>.5&&kind<2.5)||(kind>4.5&&kind<5.5))){grain=(noise(v.world*19.3)-.5)*grainWeight;}var coarse=0.;if(kind>.5&&kind<2.5){coarse=(noise(v.world*.31)-.5)*(1.-smoothstep(1.,3.,pixelSpan));}
    if(kind>.5&&kind<1.5){base*=1.+grain*.13+coarse*.10;rough=mix(rough,.19,wet*.85);base*=1.-wet*.23;}
    else if(kind>1.5&&kind<2.5){base*=1.+coarse*.16+grain*.06;}else if(kind>4.5){base*=1.+grain*.035;}
    let wetFilm=select(0.,wet*max(n.y,0.)*(.38+.62*smoothstep(-.18,.22,coarse)),kind>.5&&kind<1.5);
    let ndl=select(max(dot(n,l),0.),max((dot(n,l)+.22)/1.22,0.),kind>5.5);let ndv=max(dot(n,view),.001);let sh=visibility(v,n);let hemi=.5+.5*n.y;
    let sky=mix(vec3f(.20,.22,.24),vec3f(.52,.64,.75),hemi);let ambient=sky*(.075+.29*day+.055*pow(1.-day,2.))*select(1.,1.18,kind>5.5);
    let sunColor=mix(vec3f(.45,.56,.81),vec3f(1.,.89,.72),day);let exponent=mix(180.,3.,rough*rough);
    let spec=pow(max(dot(n,h),0.),exponent)*(exponent+2.)/18.;let f0=mix(vec3f(.04),base,metal);
    let fresnel=f0+(vec3f(1.)-f0)*pow(1.-max(dot(view,h),0.),5.);
    let diffuse=base*(ambient+sunColor*ndl*sh*(.025+1.65*day))*(1.-metal*.65);
    var color=diffuse+fresnel*spec*sh*(.025+1.25*day);let rim=pow(1.-ndv,4.);
    color+=sky*f0*(.07+rim*.45)*(.3+day*.5)*reflections;
    if(wetFilm>.001){
      let reflected=reflect(-view,n);
      let rainSky=mix(vec3f(.22,.28,.32),vec3f(.48,.55,.60),clamp(reflected.y,0.,1.))*(.12+.88*day);
      let filmFresnel=.065+.52*pow(1.-ndv,3.);
      color+=rainSky*filmFresnel*wetFilm*reflections;
    }
    if(kind>3.5&&kind<4.5){
      let skyHeight=clamp(reflect(-view,n).y,0.,1.);
      let coatSky=mix(vec3f(.11,.17,.20),vec3f(.29,.43,.57),sqrt(skyHeight))*(.08+.92*day);
      color+=coatSky*(.035+.22*rim)*(.35+.65*(1.-rough))*reflections;
    }
    if(kind>2.5&&kind<3.5){
      let reflected=reflect(-view,n);let skyHeight=clamp(reflected.y,0.,1.);
      let horizon=vec3f(.19,.28,.34);let zenith=vec3f(.28,.46,.65);let earth=vec3f(.045,.065,.055);
      var environment=mix(earth,mix(horizon,zenith,sqrt(skyHeight)),smoothstep(-.12,.16,reflected.y))*(.08+.92*day);
      let cloud=smoothstep(.57,.77,noise(reflected*4.5+vec3f(8.,3.,6.)))*smoothstep(.08,.45,reflected.y);
      environment=mix(environment,vec3f(.56,.60,.62)*(.08+.92*day),cloud*.32);
      environment+=vec3f(1.,.82,.58)*pow(max(dot(reflected,l),0.),96.)*(1.-rough)*day*.25;
      let glassFresnel=.045+.955*pow(1.-ndv,5.);
      color=mix(color*.55,environment,glassFresnel*reflections);
    }
    let emission=material.values.z*mix(1.-day*.93,1.,material.flags.z);color+=base*emission;
    let night=pow(1.-day,2.);
    for(var i=0u;i<12u;i++){if(f32(i)>=frame.sun.w){break;}let position=frame.lights[i*2u];let lightColor=frame.lights[i*2u+1u];let delta=position.xyz-v.world;let d=length(delta);let direction=delta/max(d,.01);let attenuation=pow(max(1.-d/position.w,0.),2.)*lightColor.w*night;let lambert=max(dot(n,direction),0.);let halfLight=normalize(direction+view);let glint=pow(max(dot(n,halfLight),0.),exponent)*(.2+metal+wetFilm*.8);color+=(base*lambert+f0*glint)*lightColor.rgb*attenuation;}
    let dist=length(frame.camera.xyz-v.world);let fog=clamp(1.-exp(-dist*(.000025+wet*.00012+frame.camera.w*.004)),0.,.45);
    color=mix(color,pow(frame.ambient.rgb,vec3f(2.2)),fog);color*=frame.adaptation.x;color=clamp((color*(2.51*color+vec3f(.03)))/(color*(2.43*color+vec3f(.59))+vec3f(.14)),vec3f(0.),vec3f(1.));color=pow(max(color,vec3f(0.)),vec3f(1./2.2));
    return vec4f(color,clamp(v.color.a*material.flags.x,0.,1.));
  }`;

  function materialData(m) {
    return new Float32Array([m.roughness, m.metallic, m.emissive, m.kind, m.opacity, m.receiveShadow === false ? 0 : 1, m.alwaysEmissive ? 1 : 0, 0]);
  }
  function material(input) { return Object.assign({}, DEFAULT_MATERIAL, input || {}); }
  function lightMatrix(sun,out) {
    // Orthographic directional-light transform, written in place to avoid hot-path matrices.
    let x=sun[0],y=Math.max(.2,sun[1]),z=sun[2],len=Math.hypot(x,y,z)||1;
    x/=len;y/=len;z/=len;
    const rlen=Math.hypot(x,z)||1,rx=z/rlen,rz=-x/rlen;
    const ux=y*rz,uy=z*rx-x*rz,uz=-y*rx;
    out[0]=rx*.01;out[1]=ux/90;out[2]=-x*2/399;out[3]=0;
    out[4]=0;out[5]=uy/90;out[6]=-y*2/399;out[7]=0;
    out[8]=rz*.01;out[9]=uz/90;out[10]=-z*2/399;out[11]=0;
    out[12]=0;out[13]=0;out[14]=-41/399;out[15]=1;
    return out;
  }
  function shadowSize(quality) {return quality==='low'?512:quality==='medium'?1024:2048;}
  function shadowEnabled(frame) {return frame.shadows!==false&&frame.shadows!=='off'&&(frame.shadows!==undefined||frame.quality!=='low');}
  function reflectionLevel(frame) {return frame.reflections==='off'?0:frame.reflections==='low'?.35:1;}
  function validBatch(batch) { return batch && batch.count>0 && batch.instances && batch.instances.length>=batch.count*20; }
  function nextCapacity(n) {let cap=256;while(cap<n)cap*=2;return cap;}
  function updateExposure(renderer,frame,now) {
    const daylight=Math.max(0,Math.min(1,frame.daylight??1));
    const target=1+Math.pow(1-daylight,1.6)*.8;
    if(renderer.exposure===undefined)renderer.exposure=target;
    else {const dt=Math.min(.1,Math.max(0,(now-(renderer.exposureTime??now))/1000));const rate=target>renderer.exposure?1.3:.5;renderer.exposure+=(target-renderer.exposure)*(1-Math.exp(-dt/rate));}
    renderer.exposureTime=now;renderer.stats.exposure=renderer.exposure;
  }
  function updateLights(renderer,frame) {
    const lights=frame.pointLights||[],vp=frame.viewProj,indices=renderer.lightIndexes,scores=renderer.lightDistances;let count=0;
    renderer.lightData.fill(0);renderer.lightPositions.fill(0);renderer.lightColors.fill(0);
    renderer.stats.visiblePointLights=0;renderer.stats.activePointLights=0;
    if((frame.daylight??1)>.90)return 0;
    // Tile visible lamps across the board. Nearest-camera selection left the far
    // half of an overview unlit, although those lamps occupied visible pixels.
    if(!renderer.lightCandidates||renderer.lightCandidates.length<lights.length*4)renderer.lightCandidates=new Float32Array(nextCapacity(lights.length)*4);
    const candidates=renderer.lightCandidates,scaleX=Math.hypot(vp[0],vp[4],vp[8]),scaleY=Math.hypot(vp[1],vp[5],vp[9]);
    let visible=0,minX=1,minY=1,maxX=-1,maxY=-1;
    for(let i=0;i<lights.length;i++){
      const light=lights[i],x=light.x,y=light.y,z=light.z,w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];if(w<=.01)continue;
      const sx=(vp[0]*x+vp[4]*y+vp[8]*z+vp[12])/w,sy=(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])/w,radius=light.radius||17,rx=radius*scaleX/w,ry=radius*scaleY/w;
      if(sx+rx<-1||sx-rx>1||sy+ry<-1||sy-ry>1)continue;
      const px=Math.max(-1,Math.min(1,sx)),py=Math.max(-1,Math.min(1,sy)),coverage=Math.max(.1,1-Math.abs(sx-px)/Math.max(rx,.001))*Math.max(.1,1-Math.abs(sy-py)/Math.max(ry,.001));
      let score=Math.min(1,rx*ry)*(light.intensity??3.1)*coverage;
      for(let j=0;j<12;j++)if(indices[j]===i){score*=1.12;break;}
      const k=visible++*4;candidates[k]=i;candidates[k+1]=px;candidates[k+2]=py;candidates[k+3]=score;
      minX=Math.min(minX,px);maxX=Math.max(maxX,px);minY=Math.min(minY,py);maxY=Math.max(maxY,py);
    }
    indices.fill(-1);scores.fill(-Infinity);
    const spanX=Math.max(.05,maxX-minX),spanY=Math.max(.05,maxY-minY);
    for(let i=0;i<visible;i++){
      const k=i*4,column=Math.min(3,Math.floor((candidates[k+1]-minX)/spanX*4)),row=Math.min(2,Math.floor((candidates[k+2]-minY)/spanY*3)),cell=row*4+column;
      if(candidates[k+3]>scores[cell]){scores[cell]=candidates[k+3];indices[cell]=i;}
    }
    for(let i=0;i<12;i++)if(indices[i]>=0)indices[count++]=indices[i];
    while(count<12&&count<visible){
      let best=-1,bestScore=-1;
      for(let i=0;i<visible;i++){
        const k=i*4;let separation=1,selected=false;
        for(let j=0;j<count;j++){if(indices[j]===i){selected=true;break;}const p=indices[j]*4,dx=(candidates[k+1]-candidates[p+1])/spanX,dy=(candidates[k+2]-candidates[p+2])/spanY;separation=Math.min(separation,(dx*dx+dy*dy)*12);}
        if(selected)continue;const score=candidates[k+3]*(.08+separation);if(score>bestScore){best=i;bestScore=score;}
      }
      if(best<0)break;indices[count++]=best;
    }
    for(let i=0;i<count;i++)indices[i]=candidates[indices[i]*4];
    for(let i=count;i<12;i++)indices[i]=-1;
    renderer.stats.visiblePointLights=visible;renderer.stats.activePointLights=count;
    for(let i=0;i<count;i++){const light=lights[indices[i]],p=i*4,k=i*8,color=light.color;renderer.lightPositions[p]=renderer.lightData[k]=light.x;renderer.lightPositions[p+1]=renderer.lightData[k+1]=light.y;renderer.lightPositions[p+2]=renderer.lightData[k+2]=light.z;renderer.lightPositions[p+3]=renderer.lightData[k+3]=light.radius||17;renderer.lightColors[p]=renderer.lightData[k+4]=color?.[0]??1;renderer.lightColors[p+1]=renderer.lightData[k+5]=color?.[1]??.72;renderer.lightColors[p+2]=renderer.lightData[k+6]=color?.[2]??.38;renderer.lightColors[p+3]=renderer.lightData[k+7]=light.intensity??3.1;}
    return count;
  }
  function meshRadius(vertices) {let r=0;for(let i=0;i<vertices.length;i+=6)r=Math.max(r,Math.hypot(vertices[i],vertices[i+1],vertices[i+2]));return r;}
  function updateFrustum(m,out) {for(let axis=0;axis<3;axis++)for(let sign=0;sign<2;sign++){const k=(axis*2+sign)*4,s=sign===0?1:-1;for(let i=0;i<4;i++)out[k+i]=m[i*4+3]+s*m[i*4+axis];const len=Math.hypot(out[k],out[k+1],out[k+2])||1;for(let i=0;i<4;i++)out[k+i]/=len;}}
  function visibleSphere(planes,x,y,z,r) {for(let i=0;i<24;i+=4)if(planes[i]*x+planes[i+1]*y+planes[i+2]*z+planes[i+3]<-r)return false;return true;}
  function prepareDynamic(renderer,batch,index,camera) {
    let record=renderer.filtered[index];if(!record)record=renderer.filtered[index]={mesh:batch.mesh,instances:null,count:0,capacity:0,stack:new Int32Array(64)};
    if(record.capacity<batch.count){record.capacity=nextCapacity(batch.count);record.scratch=new Float32Array(record.capacity*20);record.sorted=new Float32Array(record.capacity*20);record.order=new Int32Array(record.capacity);record.distance=new Float32Array(record.capacity);}
    const mesh=renderer.meshes.get(batch.mesh),radius=mesh?.radius||1,src=batch.instances,dst=record.scratch,planes=renderer.frustum;let count=0;
    for(let i=0;i<batch.count;i++){const k=i*20,x=src[k+12],y=src[k+13],z=src[k+14],scale=Math.max(Math.hypot(src[k],src[k+1],src[k+2]),Math.hypot(src[k+4],src[k+5],src[k+6]),Math.hypot(src[k+8],src[k+9],src[k+10]));
      if(!visibleSphere(planes,x,y,z,radius*scale+8))continue;const to=count*20;for(let j=0;j<20;j++)dst[to+j]=src[k+j];record.order[count]=count;record.distance[count]=(x-camera[0])**2+(y-camera[1])**2+(z-camera[2])**2;count++;}
    record.mesh=batch.mesh;record.count=count;record.transparent=!!batch.transparent;record.instances=dst;
    if((mesh?.material.opacity<.99||batch.transparent)&&count>1){
      const order=record.order,dist=record.distance,stack=record.stack;let top=0;stack[top++]=0;stack[top++]=count-1;
      while(top){let high=stack[--top],low=stack[--top],i=low,j=high;const pivot=dist[order[(low+high)>>1]];while(i<=j){while(dist[order[i]]>pivot)i++;while(dist[order[j]]<pivot)j--;if(i<=j){const temp=order[i];order[i]=order[j];order[j]=temp;i++;j--;}}if(low<j){stack[top++]=low;stack[top++]=j;}if(i<high){stack[top++]=i;stack[top++]=high;}}
      const sorted=record.sorted;for(let i=0;i<count;i++){const from=order[i]*20,to=i*20;for(let j=0;j<20;j++)sorted[to+j]=dst[from+j];}record.instances=sorted;
    }
    return record;
  }
  function makeStats(backend) {return {backend,drawCalls:0,shadowDrawCalls:0,instances:0,visibleVehicles:0,triangles:0,cpuRenderMs:0,gpuFrameMs:null,gpuTimingAvailable:false,memoryBytes:0,resolution:[0,0],device:'',lastError:null};}

  class GLRenderer {
    constructor(canvas,options) {
      this.canvas=canvas;this.options=options;this.backend='webgl2';this.stats=makeStats(this.backend);this.meshes=new Map();this.staticBatches=[];this.dynamicCache=[];this.filtered=[];this.frustum=new Float32Array(24);this.width=1;this.height=1;this.lost=false;this.disposed=false;
      this.onContextLost=e=>{e.preventDefault();this.lost=true;this.stats.lastError='WebGL context lost; waiting for restoration.';if(options.onLost)options.onLost({backend:this.backend,recoverable:true,reason:'context-lost',canvas:this.canvas});};
      this.onContextRestored=()=>{try{const raw=[...this.meshes.entries()].map(([name,m])=>[name,m.source]);const batches=this.staticBatches.map(b=>b.source);this.meshes.clear();this.dynamicCache.length=0;this.filtered.length=0;this.staticBatches=[];this.stats.memoryBytes=0;this.initialize();for(const [n,m]of raw)this.registerMesh(n,m);this.setStatic(batches);this.lost=false;this.stats.lastError=null;if(options.onRestored)options.onRestored({backend:this.backend,canvas:this.canvas});}catch(error){this.stats.lastError=String(error);if(options.onLost)options.onLost({backend:this.backend,recoverable:false,reason:String(error),canvas:this.canvas});}};
      canvas.addEventListener('webglcontextlost',this.onContextLost);canvas.addEventListener('webglcontextrestored',this.onContextRestored);this.initialize();
    }
    initialize() {
      const gl=this.canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
      if(!gl)throw new Error('WebGL2 is unavailable. Enable browser hardware acceleration or use a supported browser.');
      this.gl=gl;this.program=this.programFrom(GL_VERTEX,GL_FRAGMENT);this.shadowProgram=this.programFrom(GL_SHADOW_VERTEX,GL_SHADOW_FRAGMENT);
      this.uniforms={};for(const n of ['uVP','uLightVP','uCamera','uSun','uAmbient','uExtra','uMaterial','uMaterial2','uShadow','uLightPos[0]','uLightColor[0]','uExposure'])this.uniforms[n]=gl.getUniformLocation(this.program,n);
      this.shadowUniform=gl.getUniformLocation(this.shadowProgram,'uLightVP');this.shadowResolution=shadowSize(this.options.quality);this.createShadow();
      this.lossExt=gl.getExtension('WEBGL_lose_context');this.timerExt=gl.getExtension('EXT_disjoint_timer_query_webgl2');this.pendingQueries=[];this.stats.gpuTimingAvailable=!!this.timerExt;
      const debug=gl.getExtension('WEBGL_debug_renderer_info');this.stats.device=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
      gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);gl.clearDepth(1);this.frameData=new Float32Array(148);this.lightData=new Float32Array(96);this.lightPositions=new Float32Array(48);this.lightColors=new Float32Array(48);this.lightIndexes=new Int32Array(12);this.lightDistances=new Float32Array(12);this.lightVP=new Float32Array(16);this.extraData=new Float32Array(4);this.materialScratch=new Float32Array(8);
    }
    programFrom(vertex,fragment) {
      const gl=this.gl,shaders=[];for(const[type,source]of[[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const log=gl.getShaderInfoLog(s);gl.deleteShader(s);throw new Error('GLSL shader: '+log);}shaders.push(s);}
      const p=gl.createProgram();for(const s of shaders)gl.attachShader(p,s);gl.linkProgram(p);for(const s of shaders)gl.deleteShader(s);if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const log=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw new Error('GLSL program: '+log);}return p;
    }
    createShadow() {
      const g=this.gl;if(this.shadowTexture)g.deleteTexture(this.shadowTexture);if(this.shadowFramebuffer)g.deleteFramebuffer(this.shadowFramebuffer);
      this.shadowTexture=g.createTexture();g.bindTexture(g.TEXTURE_2D,this.shadowTexture);g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,this.shadowResolution,this.shadowResolution,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
      g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_COMPARE_FUNC,g.LEQUAL);
      this.shadowFramebuffer=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,this.shadowFramebuffer);g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,this.shadowTexture,0);g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw new Error('Shadow framebuffer is incomplete.');g.bindFramebuffer(g.FRAMEBUFFER,null);
    }
    resize(width,height,dpr=1) {const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}this.width=w;this.height=h;this.stats.resolution[0]=w;this.stats.resolution[1]=h;}
    registerMesh(name,source) {
      const g=this.gl,old=this.meshes.get(name);if(old){g.deleteBuffer(old.vertex);g.deleteBuffer(old.index);this.stats.memoryBytes-=old.bytes;}
      const vertices=source.vertices instanceof Float32Array?source.vertices:new Float32Array(source.vertices),indices=source.indices instanceof Uint32Array?source.indices:new Uint32Array(source.indices);
      const vertex=g.createBuffer(),index=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,vertex);g.bufferData(g.ARRAY_BUFFER,vertices,g.STATIC_DRAW);g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,index);g.bufferData(g.ELEMENT_ARRAY_BUFFER,indices,g.STATIC_DRAW);
      const m={vertex,index,radius:meshRadius(vertices),count:indices.length,material:material(source.material),source,bytes:vertices.byteLength+indices.byteLength};this.stats.memoryBytes+=m.bytes;this.meshes.set(name,m);
    }
    deleteMesh(name) {const m=this.meshes.get(name);if(!m)return;this.gl.deleteBuffer(m.vertex);this.gl.deleteBuffer(m.index);this.stats.memoryBytes-=m.bytes;this.meshes.delete(name);}
    uploadBatch(batch,record,dynamic) {
      const g=this.gl,bytes=batch.count*STRIDE;if(!record)record={buffer:g.createBuffer(),capacity:0,mesh:batch.mesh,count:0,source:batch};g.bindBuffer(g.ARRAY_BUFFER,record.buffer);
      if(record.capacity<bytes){this.stats.memoryBytes-=record.capacity;record.capacity=nextCapacity(bytes);g.bufferData(g.ARRAY_BUFFER,record.capacity,dynamic?g.DYNAMIC_DRAW:g.STATIC_DRAW);this.stats.memoryBytes+=record.capacity;}
      g.bufferSubData(g.ARRAY_BUFFER,0,batch.instances,0,batch.count*20);record.mesh=batch.mesh;record.count=batch.count;record.source=batch;return record;
    }
    setStatic(batches) {const g=this.gl;for(const b of this.dynamicCache)if(b){g.deleteBuffer(b.buffer);this.stats.memoryBytes-=b.capacity;}this.dynamicCache.length=0;this.filtered.length=0;for(const b of this.staticBatches){g.deleteBuffer(b.buffer);this.stats.memoryBytes-=b.capacity;}this.staticBatches=[];for(const b of batches||[])if(validBatch(b))this.staticBatches.push(this.uploadBatch(b,null,false));}
    bind(record,mesh) {
      const g=this.gl;g.bindBuffer(g.ARRAY_BUFFER,mesh.vertex);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,3,g.FLOAT,false,24,0);g.vertexAttribDivisor(0,0);g.enableVertexAttribArray(1);g.vertexAttribPointer(1,3,g.FLOAT,false,24,12);g.vertexAttribDivisor(1,0);
      g.bindBuffer(g.ARRAY_BUFFER,record.buffer);for(let i=0;i<5;i++){g.enableVertexAttribArray(i+2);g.vertexAttribPointer(i+2,4,g.FLOAT,false,STRIDE,i*16);g.vertexAttribDivisor(i+2,1);}g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,mesh.index);
    }
    draw(record,shadow,transparent) {
      if(!record||!record.count)return;const m=this.meshes.get(record.mesh);if(!m)return;const isTransparent=m.material.opacity<.99||!!record.source.transparent;
      if(shadow){if(m.material.castShadow===false||isTransparent)return;}else if(isTransparent!==transparent)return;
      const g=this.gl;this.bind(record,m);if(!shadow){const mat=m.material;g.uniform4f(this.uniforms.uMaterial,mat.roughness,mat.metallic,mat.emissive,mat.kind);g.uniform4f(this.uniforms.uMaterial2,mat.opacity,mat.receiveShadow===false?0:1,mat.alwaysEmissive?1:0,0);}
      g.drawElementsInstanced(g.TRIANGLES,m.count,g.UNSIGNED_INT,0,record.count);if(shadow)this.stats.shadowDrawCalls++;else{this.stats.drawCalls++;this.stats.instances+=record.count;this.stats.triangles+=m.count/3*record.count;}
    }
    render(frame) {
      if(this.lost||this.disposed)return;const begin=performance.now(),g=this.gl;updateExposure(this,frame,begin);this.stats.drawCalls=0;this.stats.shadowDrawCalls=0;this.stats.instances=0;this.stats.triangles=0;
      if(this.timerExt){while(this.pendingQueries.length){const q=this.pendingQueries[0];if(!g.getQueryParameter(q,g.QUERY_RESULT_AVAILABLE))break;this.pendingQueries.shift();if(!g.getParameter(this.timerExt.GPU_DISJOINT_EXT))this.stats.gpuFrameMs=g.getQueryParameter(q,g.QUERY_RESULT)/1e6;g.deleteQuery(q);}}
      const query=this.timerExt&&this.pendingQueries.length<4?g.createQuery():null;if(query)g.beginQuery(this.timerExt.TIME_ELAPSED_EXT,query);
      updateFrustum(frame.viewProj,this.frustum);const dynamic=frame.dynamic||[];for(let i=0;i<dynamic.length;i++){const b=dynamic[i];if(validBatch(b)){const filtered=prepareDynamic(this,b,i,frame.camera);if(filtered.count)this.dynamicCache[i]=this.uploadBatch(filtered,this.dynamicCache[i],true);else if(this.dynamicCache[i])this.dynamicCache[i].count=0;}}
      const sun=frame.sun||[.5,.8,.3],lvp=lightMatrix(sun,this.lightVP),sunLength=Math.hypot(...sun)||1,shadows=shadowEnabled(frame);
      const desiredSize=shadowSize(frame.shadows==='low'?'low':frame.shadows==='high'?'high':frame.quality||this.options.quality);if(desiredSize!==this.shadowResolution){this.shadowResolution=desiredSize;this.createShadow();}
      if(shadows){g.bindFramebuffer(g.FRAMEBUFFER,this.shadowFramebuffer);g.viewport(0,0,this.shadowResolution,this.shadowResolution);g.colorMask(false,false,false,false);g.depthMask(true);g.disable(g.BLEND);g.clear(g.DEPTH_BUFFER_BIT);g.useProgram(this.shadowProgram);g.uniformMatrix4fv(this.shadowUniform,false,lvp);g.enable(g.POLYGON_OFFSET_FILL);g.polygonOffset(1.5,2);
        for(const b of this.staticBatches)this.draw(b,true,false);for(let i=0;i<dynamic.length;i++)if(validBatch(dynamic[i]))this.draw(this.dynamicCache[i],true,false);g.disable(g.POLYGON_OFFSET_FILL);}
      g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.width,this.height);g.colorMask(true,true,true,true);g.depthMask(true);g.disable(g.BLEND);const bg=frame.background||[.76,.83,.83];g.clearColor(bg[0],bg[1],bg[2],1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);g.useProgram(this.program);
      const u=this.uniforms;g.uniformMatrix4fv(u.uVP,false,frame.viewProj);g.uniformMatrix4fv(u.uLightVP,false,lvp);const c=frame.camera;const lightCount=updateLights(this,frame);g.uniform4f(u.uCamera,c[0],c[1],c[2],frame.fog||0);g.uniform4f(u.uSun,sun[0]/sunLength,sun[1]/sunLength,sun[2]/sunLength,lightCount);g.uniform4fv(u['uLightPos[0]'],this.lightPositions);g.uniform4fv(u['uLightColor[0]'],this.lightColors);g.uniform1f(u.uExposure,this.exposure);g.uniform4f(u.uAmbient,bg[0],bg[1],bg[2],frame.daylight??1);g.uniform4f(u.uExtra,frame.time||0,frame.weather||0,1/this.shadowResolution,(shadows?2:0)+reflectionLevel(frame));g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.shadowTexture);g.uniform1i(u.uShadow,0);
      for(const b of this.staticBatches)this.draw(b,false,false);for(let i=0;i<dynamic.length;i++)if(validBatch(dynamic[i]))this.draw(this.dynamicCache[i],false,false);
      g.enable(g.BLEND);g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA);g.depthMask(false);for(const b of this.staticBatches)this.draw(b,false,true);for(let i=0;i<dynamic.length;i++)if(validBatch(dynamic[i]))this.draw(this.dynamicCache[i],false,true);g.depthMask(true);g.disable(g.BLEND);
      if(query){g.endQuery(this.timerExt.TIME_ELAPSED_EXT);this.pendingQueries.push(query);}this.stats.cpuRenderMs=performance.now()-begin;this.stats.visibleVehicles=frame.visibleVehicles||0;
    }
    dispose() {this.disposed=true;this.canvas.removeEventListener('webglcontextlost',this.onContextLost);this.canvas.removeEventListener('webglcontextrestored',this.onContextRestored);const g=this.gl;for(const m of this.meshes.values()){g.deleteBuffer(m.vertex);g.deleteBuffer(m.index);}for(const b of this.staticBatches)g.deleteBuffer(b.buffer);for(const b of this.dynamicCache)if(b)g.deleteBuffer(b.buffer);for(const q of this.pendingQueries)g.deleteQuery(q);g.deleteTexture(this.shadowTexture);g.deleteFramebuffer(this.shadowFramebuffer);g.deleteProgram(this.program);g.deleteProgram(this.shadowProgram);}
  }

  class GPURenderer {
    constructor(canvas,options,adapter,device) {this.canvas=canvas;this.options=options;this.adapter=adapter;this.device=device;this.backend='webgpu';this.stats=makeStats(this.backend);this.meshes=new Map();this.staticBatches=[];this.dynamicCache=[];this.filtered=[];this.frustum=new Float32Array(24);this.disposed=false;this.lost=false;this.width=1;this.height=1;this.frameData=new Float32Array(148);this.lightData=new Float32Array(96);this.lightPositions=new Float32Array(48);this.lightColors=new Float32Array(48);this.lightIndexes=new Int32Array(12);this.lightDistances=new Float32Array(12);this.lightVP=new Float32Array(16);}
    async initialize() {
      const d=this.device;this.format=navigator.gpu.getPreferredCanvasFormat();this.shadowResolution=shadowSize(this.options.quality);this.frameBuffer=d.createBuffer({size:592,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
      const module=d.createShaderModule({label:'GRIDLOCK shared native lighting',code:WGSL});const info=await module.getCompilationInfo();const errors=info.messages.filter(m=>m.type==='error');if(errors.length)throw new Error('WGSL shader: '+errors.map(m=>m.lineNum+': '+m.message).join('\n'));
      const buffers=[{arrayStride:24,stepMode:'vertex',attributes:[{shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'}]},{arrayStride:80,stepMode:'instance',attributes:[0,1,2,3,4].map((i)=>({shaderLocation:i+2,offset:i*16,format:'float32x4'}))}];
      this.frameLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:'uniform'}},{binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:'depth'}},{binding:2,visibility:GPUShaderStage.FRAGMENT,sampler:{type:'comparison'}}]});
      this.materialLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,buffer:{type:'uniform'}}]});
      const layout=d.createPipelineLayout({bindGroupLayouts:[this.frameLayout,this.materialLayout]});
      const base={layout,vertex:{module,entryPoint:'vs',buffers},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less-equal'},multisample:{count:1},fragment:{module,entryPoint:'fs',targets:[{format:this.format}]}};
      const transparentBase={...base,depthStencil:{...base.depthStencil,depthWriteEnabled:false},fragment:{...base.fragment,targets:[{format:this.format,blend:{color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha',operation:'add'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}}}]}};
      this.pipelines={};for(const samples of [1,4])this.pipelines[samples]={opaque:await d.createRenderPipelineAsync({...base,multisample:{count:samples}}),transparent:await d.createRenderPipelineAsync({...transparentBase,multisample:{count:samples}})};
      this.sampleCount=this.options.quality==='low'?1:4;this.pipeline=this.pipelines[this.sampleCount].opaque;this.transparentPipeline=this.pipelines[this.sampleCount].transparent;
      this.shadowLayout=d.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:'uniform'}}]});
      this.shadowPipeline=await d.createRenderPipelineAsync({layout:d.createPipelineLayout({bindGroupLayouts:[this.shadowLayout]}),vertex:{module,entryPoint:'shadowVS',buffers},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less-equal',depthBias:2,depthBiasSlopeScale:1.5}});
      this.shadowBind=d.createBindGroup({layout:this.shadowLayout,entries:[{binding:0,resource:{buffer:this.frameBuffer}}]});
      this.shadowSampler=d.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'});this.createShadow();
      this.context=this.canvas.getContext('webgpu');if(!this.context)throw new Error('WebGPU canvas context unavailable.');this.context.configure({device:d,format:this.format,alphaMode:'opaque'});this.createDepth();
      this.stats.device=[this.adapter.info?.vendor,this.adapter.info?.architecture,this.adapter.info?.description].filter(Boolean).join(' ')||'WebGPU adapter';
      this.stats.gpuTimingAvailable=d.features.has('timestamp-query');this.timers=[];
      if(this.stats.gpuTimingAvailable){for(let i=0;i<3;i++)this.timers.push({query:d.createQuerySet({type:'timestamp',count:2}),resolve:d.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}),read:d.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),busy:false});}
      d.lost.then(info=>{if(this.disposed)return;this.lost=true;this.stats.lastError='WebGPU device lost: '+info.reason;this.options.handleDeviceLoss?.(info);});
      d.addEventListener('uncapturederror',event=>{this.stats.lastError=event.error.message;console.error('GRIDLOCK WebGPU',event.error);});
    }
    createShadow() {const d=this.device;if(this.shadowTexture)this.shadowTexture.destroy();this.shadowTexture=d.createTexture({size:[this.shadowResolution,this.shadowResolution],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});this.shadowView=this.shadowTexture.createView();this.frameBind=d.createBindGroup({layout:this.frameLayout,entries:[{binding:0,resource:{buffer:this.frameBuffer}},{binding:1,resource:this.shadowView},{binding:2,resource:this.shadowSampler}]});}
    createDepth() {if(this.depthTexture)this.depthTexture.destroy();if(this.colorTexture)this.colorTexture.destroy();this.depthTexture=this.device.createTexture({size:[this.width,this.height],sampleCount:this.sampleCount,format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});this.depthView=this.depthTexture.createView();this.colorTexture=null;this.colorView=null;if(this.sampleCount>1){this.colorTexture=this.device.createTexture({size:[this.width,this.height],sampleCount:this.sampleCount,format:this.format,usage:GPUTextureUsage.RENDER_ATTACHMENT});this.colorView=this.colorTexture.createView();}}
    resize(width,height,dpr=1) {const limit=this.device.limits.maxTextureDimension2D,w=Math.max(1,Math.min(limit,Math.round(width*dpr))),h=Math.max(1,Math.min(limit,Math.round(height*dpr)));if(w!==this.width||h!==this.height){this.canvas.width=w;this.canvas.height=h;this.width=w;this.height=h;this.createDepth();}this.stats.resolution[0]=w;this.stats.resolution[1]=h;}
    registerMesh(name,source) {const d=this.device,old=this.meshes.get(name);if(old){old.vertex.destroy();old.index.destroy();old.materialBuffer.destroy();this.stats.memoryBytes-=old.bytes;}
      const vertices=source.vertices instanceof Float32Array?source.vertices:new Float32Array(source.vertices),indices=source.indices instanceof Uint32Array?source.indices:new Uint32Array(source.indices);
      const vertex=d.createBuffer({size:Math.max(4,vertices.byteLength),usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST}),index=d.createBuffer({size:Math.max(4,indices.byteLength),usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});d.queue.writeBuffer(vertex,0,vertices);d.queue.writeBuffer(index,0,indices);
      const mat=material(source.material),materialBuffer=d.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});d.queue.writeBuffer(materialBuffer,0,materialData(mat));const materialBind=d.createBindGroup({layout:this.materialLayout,entries:[{binding:0,resource:{buffer:materialBuffer}}]});const bytes=vertices.byteLength+indices.byteLength+32;this.stats.memoryBytes+=bytes;this.meshes.set(name,{vertex,index,radius:meshRadius(vertices),count:indices.length,material:mat,materialBuffer,materialBind,bytes,source});}
    deleteMesh(name) {const m=this.meshes.get(name);if(!m)return;m.vertex.destroy();m.index.destroy();m.materialBuffer.destroy();this.stats.memoryBytes-=m.bytes;this.meshes.delete(name);}
    uploadBatch(batch,record,dynamic) {const d=this.device,bytes=batch.count*STRIDE;if(!record)record={buffer:null,capacity:0};if(record.capacity<bytes){if(record.buffer)record.buffer.destroy();this.stats.memoryBytes-=record.capacity;record.capacity=nextCapacity(bytes);record.buffer=d.createBuffer({size:record.capacity,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});this.stats.memoryBytes+=record.capacity;}d.queue.writeBuffer(record.buffer,0,batch.instances.buffer,batch.instances.byteOffset,bytes);record.mesh=batch.mesh;record.count=batch.count;record.source=batch;return record;}
    setStatic(batches) {for(const b of this.dynamicCache)if(b){b.buffer.destroy();this.stats.memoryBytes-=b.capacity;}this.dynamicCache.length=0;this.filtered.length=0;for(const b of this.staticBatches){b.buffer.destroy();this.stats.memoryBytes-=b.capacity;}this.staticBatches=[];for(const b of batches||[])if(validBatch(b))this.staticBatches.push(this.uploadBatch(b,null,false));}
    draw(pass,record,shadow,transparent) {if(!record||!record.count)return;const m=this.meshes.get(record.mesh);if(!m)return;const isTransparent=m.material.opacity<.99||!!record.source.transparent;if(shadow){if(m.material.castShadow===false||isTransparent)return;}else if(isTransparent!==transparent)return;pass.setVertexBuffer(0,m.vertex);pass.setVertexBuffer(1,record.buffer);pass.setIndexBuffer(m.index,'uint32');if(!shadow)pass.setBindGroup(1,m.materialBind);pass.drawIndexed(m.count,record.count);if(shadow)this.stats.shadowDrawCalls++;else{this.stats.drawCalls++;this.stats.instances+=record.count;this.stats.triangles+=m.count/3*record.count;}}
    render(frame) {
      if(this.lost||this.disposed)return;const begin=performance.now(),d=this.device;updateExposure(this,frame,begin);this.stats.drawCalls=0;this.stats.shadowDrawCalls=0;this.stats.instances=0;this.stats.triangles=0;
      updateFrustum(frame.viewProj,this.frustum);const dynamic=frame.dynamic||[];for(let i=0;i<dynamic.length;i++){const b=dynamic[i];if(validBatch(b)){const filtered=prepareDynamic(this,b,i,frame.camera);if(filtered.count)this.dynamicCache[i]=this.uploadBatch(filtered,this.dynamicCache[i],true);else if(this.dynamicCache[i])this.dynamicCache[i].count=0;}}
      const sun=frame.sun||[.5,.8,.3],lvp=lightMatrix(sun,this.lightVP),sunLength=Math.hypot(...sun)||1,bg=frame.background||[.76,.83,.83],c=frame.camera,shadows=shadowEnabled(frame);
      const desiredSize=shadowSize(frame.shadows==='low'?'low':frame.shadows==='high'?'high':frame.quality||this.options.quality);if(desiredSize!==this.shadowResolution){this.shadowResolution=desiredSize;this.createShadow();}
      const u=this.frameData;u.set(frame.viewProj,0);u.set(lvp,16);u[32]=c[0];u[33]=c[1];u[34]=c[2];u[35]=frame.fog||0;u[36]=sun[0]/sunLength;u[37]=sun[1]/sunLength;u[38]=sun[2]/sunLength;u[39]=updateLights(this,frame);u[40]=bg[0];u[41]=bg[1];u[42]=bg[2];u[43]=frame.daylight??1;u[44]=frame.time||0;u[45]=frame.weather||0;u[46]=1/this.shadowResolution;u[47]=(shadows?2:0)+reflectionLevel(frame);u.set(this.lightData,48);u[144]=this.exposure;d.queue.writeBuffer(this.frameBuffer,0,u);
      const samples=frame.quality==='low'?1:4;if(samples!==this.sampleCount){this.sampleCount=samples;this.pipeline=this.pipelines[samples].opaque;this.transparentPipeline=this.pipelines[samples].transparent;this.createDepth();}const encoder=d.createCommandEncoder({label:'GRIDLOCK frame'}),timer=this.timers.find(t=>!t.busy);if(timer)timer.busy=true;
      // Clear the depth map even when shadows are off, keeping sampled texture initialized.
      const shadowDescriptor={label:'directional shadows',colorAttachments:[],depthStencilAttachment:{view:this.shadowView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}};if(timer)shadowDescriptor.timestampWrites={querySet:timer.query,beginningOfPassWriteIndex:0};const shadow=encoder.beginRenderPass(shadowDescriptor);
      if(shadows){shadow.setPipeline(this.shadowPipeline);shadow.setBindGroup(0,this.shadowBind);for(const b of this.staticBatches)this.draw(shadow,b,true,false);for(let i=0;i<dynamic.length;i++)if(validBatch(dynamic[i]))this.draw(shadow,this.dynamicCache[i],true,false);}shadow.end();
      const surface=this.context.getCurrentTexture().createView();const descriptor={label:'diorama lighting',colorAttachments:[{view:this.colorView||surface,resolveTarget:this.colorView?surface:undefined,clearValue:{r:bg[0],g:bg[1],b:bg[2],a:1},loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:this.depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}};
      if(timer)descriptor.timestampWrites={querySet:timer.query,endOfPassWriteIndex:1};
      const pass=encoder.beginRenderPass(descriptor);pass.setPipeline(this.pipeline);pass.setBindGroup(0,this.frameBind);for(const b of this.staticBatches)this.draw(pass,b,false,false);for(let i=0;i<dynamic.length;i++)if(validBatch(dynamic[i]))this.draw(pass,this.dynamicCache[i],false,false);
      pass.setPipeline(this.transparentPipeline);for(const b of this.staticBatches)this.draw(pass,b,false,true);for(let i=0;i<dynamic.length;i++)if(validBatch(dynamic[i]))this.draw(pass,this.dynamicCache[i],false,true);pass.end();
      if(timer){encoder.resolveQuerySet(timer.query,0,2,timer.resolve,0);encoder.copyBufferToBuffer(timer.resolve,0,timer.read,0,16);}d.queue.submit([encoder.finish()]);
      if(timer)timer.read.mapAsync(GPUMapMode.READ).then(()=>{if(!this.disposed){const stamp=new BigUint64Array(timer.read.getMappedRange());this.stats.gpuFrameMs=Number(stamp[1]-stamp[0])/1e6;}timer.read.unmap();timer.busy=false;}).catch(()=>{timer.busy=false;});this.stats.cpuRenderMs=performance.now()-begin;this.stats.visibleVehicles=frame.visibleVehicles||0;
    }
    dispose() {this.disposed=true;for(const m of this.meshes.values()){m.vertex.destroy();m.index.destroy();m.materialBuffer.destroy();}for(const b of this.staticBatches)b.buffer.destroy();for(const b of this.dynamicCache)if(b)b.buffer.destroy();for(const t of this.timers){t.query.destroy();t.resolve.destroy();t.read.destroy();}this.frameBuffer.destroy();this.shadowTexture.destroy();this.depthTexture.destroy();if(this.colorTexture)this.colorTexture.destroy();try{this.context.unconfigure();}catch(_){}this.device.destroy();}
  }

  function gpuTimeout(promise,label) {return new Promise((resolve,reject)=>{let expired=false;const timer=setTimeout(()=>{expired=true;reject(new Error(label+' timed out after 15 seconds'));},15000);promise.then(value=>{clearTimeout(timer);if(expired){value?.destroy?.();return;}resolve(value);},error=>{clearTimeout(timer);if(!expired)reject(error);});});}
  class RendererFacade {
    constructor(canvas,options) {this.canvas=canvas;this.options=options;this.impl=null;this.sources=new Map();this.staticSources=[];this.size=[canvas.clientWidth||1,canvas.clientHeight||1,1];this.diagnostics=[];this.recovering=false;this.disposed=false;}
    get backend(){return this.impl?.backend||'initializing';}get stats(){return this.impl?.stats||makeStats('initializing');}
    async initialize() {
      const preference=this.options.backend||'auto';
      if(preference!=='webgl2'){
        try{if(!navigator.gpu)throw new Error('WebGPU API unavailable');const adapter=this.options.testNoAdapter?null:await gpuTimeout(navigator.gpu.requestAdapter({powerPreference:'high-performance'}),'WebGPU adapter request');if(!adapter)throw new Error('No WebGPU adapter available');const features=adapter.features.has('timestamp-query')?['timestamp-query']:[];const device=await gpuTimeout(adapter.requestDevice({requiredFeatures:features}),'WebGPU device request');const impl=new GPURenderer(this.canvas,{...this.options,handleDeviceLoss:info=>this.recover(info)},adapter,device);try{await impl.initialize();}catch(e){device.destroy();throw e;}this.impl=impl;}
        catch(error){this.diagnostics.push({backend:'webgpu',message:String(error)});console.info('GRIDLOCK: WebGPU initialization did not succeed; falling back to WebGL2.',String(error));this.prepareFreshCanvas();}
      }
      if(!this.impl)this.impl=new GLRenderer(this.canvas,this.options);this.resize(...this.size);return this;
    }
    prepareFreshCanvas() {
      // Canvas context types are exclusive. Replacing a bound WebGPU canvas is essential for a real WebGL fallback.
      let alreadyBound=false;try{alreadyBound=!!this.canvas.getContext('webgpu');}catch(_){}
      if(alreadyBound){const old=this.canvas,next=old.cloneNode(false);next.width=old.width;next.height=old.height;old.replaceWith(next);this.canvas=next;this.options.onCanvasReplacement?.(next,old);}
    }
    async recover(info) {if(this.recovering||this.disposed)return;this.recovering=true;this.options.onLost?.({backend:'webgpu',recoverable:true,reason:info.reason||'device-lost',canvas:this.canvas});if(this.disposed){this.recovering=false;return;}try{const old=this.impl;this.prepareFreshCanvas();this.impl=new GLRenderer(this.canvas,this.options);for(const[n,source]of this.sources)this.impl.registerMesh(n,source);this.impl.setStatic(this.staticSources);this.impl.resize(...this.size);old.dispose();this.diagnostics.push({backend:'webgpu',message:'Device loss recovered with WebGL2'});this.options.onRestored?.({backend:'webgl2',canvas:this.canvas});}catch(error){this.diagnostics.push({backend:'webgl2',message:String(error)});this.options.onLost?.({backend:'webgpu',recoverable:false,reason:String(error),canvas:this.canvas});}this.recovering=false;}
    registerMesh(name,mesh){this.sources.set(name,mesh);this.impl.registerMesh(name,mesh);}
    setStatic(batches){this.staticSources=batches||[];const retained=new Set(this.staticSources.map(b=>b.mesh));for(const name of this.sources.keys())if(name.startsWith('worldRoad_')&&!retained.has(name))this.deleteMesh(name);this.impl.setStatic(this.staticSources);}
    deleteMesh(name){this.sources.delete(name);this.impl.deleteMesh(name);}
    resize(w,h,dpr=1){this.size[0]=w;this.size[1]=h;this.size[2]=dpr;this.impl?.resize(w,h,dpr);}
    render(frame){if(!this.recovering&&!this.disposed)this.impl.render(frame);}
    dispose(){this.disposed=true;this.impl?.dispose();this.sources.clear();this.staticSources=[];}
    simulateDeviceLoss(){if(this.backend==='webgpu')this.impl.device.destroy();else this.impl.lossExt?.loseContext();}
    restoreContext(){if(this.backend==='webgl2')this.impl.lossExt?.restoreContext();}
  }
  G.createRenderer=async(canvas,options={})=>new RendererFacade(canvas,options).initialize();
  G.RendererShaders={glVertex:GL_VERTEX,glFragment:GL_FRAGMENT,wgsl:WGSL};
})(globalThis.GRIDLOCK ||= {});
