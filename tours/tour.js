
let THREE,GLTFLoader,OrbitControls;
try{THREE=await import('three');({GLTFLoader}=await import('gltf'));({OrbitControls}=await import('orbit'))}
catch(e){fail('This browser could not start the viewer. Open this file in a current version of Chrome, Edge or Firefox.');throw e}
const $=id=>document.getElementById(id),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
// baked light already holds all diffuse light, so environment maps add reflections only
THREE.ShaderChunk.lights_fragment_maps=THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );','');
let R;try{R=new THREE.WebGLRenderer({canvas:$('c'),antialias:true,powerPreference:"high-performance"})}catch(e){fail('3D graphics are switched off in this browser. Turn on hardware acceleration in its settings, then reload.');throw e}
// Render extra detail on 1x screens and bound the framebuffer on large displays.
function quality(){
 const ratio=Math.min(2,Math.max(devicePixelRatio,1.5),Math.sqrt(4400000/(innerWidth*innerHeight)));
 R.setPixelRatio(ratio);
}
quality();
const S=new THREE.Scene(),DUSK=new THREE.Color('#a9a6c4'),PLAIN=new THREE.Color('#c9d3d2');S.background=DUSK;
const cam=new THREE.PerspectiveCamera(68,1,.03,80);
const P=(x,y,z)=>new THREE.Vector3(x,z,-y); // apartment metres (east, north, up) to scene
const studio=location.search.includes('studio');
$('place').textContent=studio?'Gurugram Studio':'Gurugram 1 BHK';
const ROOMS=studio?{Bedroom:[[3.55,.95],[.75,2.2,.85]],Kitchen:[[4.62,.72],[3.75,-1.3,1.1]],Bathroom:[[.72,-.16],[1.75,-1.6,1.05]],Balcony:[[-.75,-.75],[-1,2.4,.65]],Entrance:[[4.85,.36],[2.2,.95,1]]}:{Living:[[.35,1.1],[1.9,3.2,1.0]],Kitchen:[[2.72,2.55],[4.2,3.0,1.1]],Bedroom:[[3.55,1.5],[6,-.35,.95]],Bathroom:[[6.42,2.3],[5.7,4,1.05]],Balcony:[[7.6,1.9],[8.1,-1,1.05]]};
const EYE=1.5;
// walkable floor, rectangles in metres
const FREE=studio?[[.2,.32,4.9,1.06],[2.65,1,3.7,2.15],[.2,1,.45,2.65],[3.48,-1.48,4.6,.84],[.56,-1.45,1.62,.55],[-1.28,-1,-.36,2.75],[-.6,.48,.35,1.02]]:[[.2,.55,2.68,1.78],[.2,1.7,1.16,2.62],[2.28,1.6,2.72,2.86],[2.4,2.42,3.68,2.9],[2.4,1.28,3.95,1.76],[3.2,1.0,3.95,1.62],[3.82,-.3,4.56,1.62],[3.2,1.24,6.78,1.62],[6.32,1.4,6.72,2.7],[4.9,2.44,6.72,3.12],[6.3,1.46,7.6,1.92],[7.34,-.85,8.1,2.25]];
const ok=(x,y)=>FREE.some(r=>x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3]);
const tick=(v,m)=>{$('bar').value=v;if(m)$('msg').textContent=m;return new Promise(r=>setTimeout(r,16))};
let mode='walk',yaw=0,pitch=0,pos=P(.35,1.1,EYE),fly=null,orbit,parts={},keys={},vel=new THREE.Vector2(),dirty=8;
await tick(.1);
const lm={};const GR=studio?'shell ceiling entry slide furniture kitbath ward1 ward2 ward3 ward4 decor cage balcony cutaway'.split(' '):['Shell','Ceiling','Doors','Living','Kitchen','Bedroom','Bathroom','Balcony','Rugs'];
// Rishikesh packs linear irradiance as sqrt(light / 4). The 1 BHK uses sRGB / 8.
if(studio) THREE.ShaderChunk.lights_fragment_maps=THREE.ShaderChunk.lights_fragment_maps.replace(
 'lightMapTexel.rgb * lightMapIntensity','lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity'
);
async function loadGrade(){
 const image=new Image();
 image.src='../assets/model/lut.png';
 await image.decode();
 const canvas=document.createElement('canvas');
 canvas.width=2304; canvas.height=48;
 const ctx=canvas.getContext('2d');
 ctx.drawImage(image,0,0);
 const data=ctx.getImageData(0,0,2304,48).data;
 const lut=new THREE.Data3DTexture(new Uint8Array(data.buffer),48,48,48);
 lut.minFilter=lut.magFilter=THREE.LinearFilter;
 lut.needsUpdate=true;
 return lut;
}
let gl,grade;try{
 grade=await loadGrade();
 gl=await new GLTFLoader().loadAsync(studio?'studio/studio.glb':'bhk.glb');
 await tick(.5,'Turning the lights on');
 await Promise.all(GR.map(async g=>{
  const t=await new THREE.TextureLoader().loadAsync(studio?'studio/'+g+'.png':'lm-'+g+'.jpg');
  t.flipY=false;t.colorSpace=studio?THREE.NoColorSpace:THREE.SRGBColorSpace;t.channel=1;t.anisotropy=Math.min(16,R.capabilities.getMaxAnisotropy());lm[g]=t;
 }));
}catch(e){fail('The apartment could not load. Close the walk and try again.');throw e}
// Vertex-lit surfaces carry diffuse irradiance in COLOR_0. Keep the material's
// roughness and reflections, with unit irradiance to avoid lighting it twice.
const unitLight=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
unitLight.needsUpdate=true;
// Original fabric weights in the studio's Blender material definitions.
const fabricSheen={Comforter:.05,Towel:.3,Curtain:.2,Headboard:.35,Pillow:.15,Sheet:.15};
const aniso=Math.min(16,R.capabilities.getMaxAnisotropy()),mats=[];
gl.scene.traverse(o=>{if(!o.isMesh)return;if(o.material.map)o.material.map.anisotropy=aniso;if(studio){
 let group=o;while(group&&!/_(VC|LM|live)$/.test(group.name))group=group.parent;
 const [n,type]=(group?.name||o.name).split('_');
 (parts[n]??=[]).push(o);o.visible=n!=='cutaway';
 let m=o.material;
 const sheen=fabricSheen[m.name.split(' ')[0]];
 if(sheen){
  const cloth=new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(cloth,m);
  cloth.sheen=sheen;
  cloth.sheenColor.setRGB(1,1,1);
  cloth.sheenRoughness=.55;
  o.material=m=cloth;
 }
 m.side=THREE.DoubleSide;
 if(type==='LM'){m.lightMap=lm[n];m.lightMapIntensity=4*Math.PI}
 if(type==='VC'){
  m.lightMap=unitLight;
  m.lightMapIntensity=Math.PI;
  if(/Comforter|Towel|Curtain|Headboard|Pillow/.test(m.name)){
   m.envMapIntensity=.66;
   m.roughness=Math.max(.72,m.roughness);
  }
 }
 if(type==='live' && m.metalness>.5){
  m.roughness=Math.max(.28,m.roughness);
  m.envMapIntensity=1.15;
 }
 if(m.transmission>0){m.transmission=0;m.transparent=true;m.opacity=.13;m.depthWrite=false}
 mats.push([m,n==="kitbath" && new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).x<2.5?"bath":n]);return
}
let g=o;while(g&&!parts[g.name]&&!GR.includes(g.name)&&g.name!=='Backdrop')g=g.parent;const n=g?g.name:'';(parts[n]??=[]).push(o);
 const m=o.material;if(m.map)m.map.anisotropy=aniso;m.side=THREE.DoubleSide;
 if(n==='Backdrop'){o.material=new THREE.MeshBasicMaterial({map:m.emissiveMap||m.map,side:THREE.DoubleSide,color:m.emissiveMap?new THREE.Color(.55,.55,.55):new THREE.Color(.05,.05,.05)});return}
 m.lightMap=lm[n];m.lightMapIntensity=8*Math.PI;m.sheen=0;if(m.metalness>.5)m.envMapIntensity=1.1;
 if(m.transparent||m.opacity<1){m.depthWrite=false;m.transparent=true}
 mats.push([m,n])});
S.add(gl.scene);
// one reflection probe per room
await tick(.86,'Polishing the floor');
const pm=new THREE.PMREMGenerator(R),probe=(x,y,z)=>{const t=new THREE.WebGLCubeRenderTarget(512,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}),c=new THREE.CubeCamera(.05,60,t),tm=R.toneMapping;R.toneMapping=THREE.NoToneMapping;c.position.copy(P(x,y,z));c.update(R,S);const e=pm.fromCubemap(t.texture).texture;t.dispose();R.toneMapping=tm;return e};
const E=studio?{Living:probe(2.75,1,1.4),kitbath:probe(4.45,.24,1.45),bath:probe(.82,-.55,1.4)}:{Living:probe(1.4,1.5,1.4),Kitchen:probe(3.6,2.75,1.35),Bedroom:probe(5,1.2,1.4),Bathroom:probe(5.7,3,1.4),Balcony:probe(7.8,.7,1.5)};
E.Shell=E.Living;E.Ceiling=E.Living;E.Doors=E.Bedroom;E.Rugs=E.Bedroom;
for(const [m,n] of mats){m.envMap=E[n]||E.Living;m.needsUpdate=true}
// Apply the same log-domain display transform as home3d.js, once, after linear reflections.
pm.dispose();
gl.scene.traverse(o=>{
 if(!o.isMesh)return;
 const m=o.material;
 m.onBeforeCompile=shader=>{
  shader.uniforms.orvyaGrade={value:grade};
  shader.fragmentShader='uniform highp sampler3D orvyaGrade;\n'+shader.fragmentShader.replace(
   '#include <colorspace_fragment>',
   `vec3 coords=clamp((log2(max(gl_FragColor.rgb*1.2,vec3(1e-4)))+10.0)/16.0,0.0,1.0);
    gl_FragColor.rgb=texture(orvyaGrade,(coords*47.0+0.5)/48.0).rgb;`
  );
 };
 m.needsUpdate=true;
});
orbit=new OrbitControls(cam,$('c'));orbit.enabled=false;orbit.enableDamping=!still;orbit.maxPolarAngle=1.35;orbit.minDistance=4;orbit.maxDistance=55;orbit.addEventListener('change',()=>dirty=4);
const lookTo=(a,b)=>{const d=b.clone().sub(a).normalize();return[Math.atan2(-d.x,-d.z),Math.asin(d.y)]};
const near=(a,b)=>b+Math.PI*2*Math.round((a-b)/(Math.PI*2));
function press(n){
 const active=timer||n==='Tour'?'Tour':n==='Dollhouse'?'Model':n==='Floor plan'?'Plan':'Walk';
 for(const b of $('modes').children)b.setAttribute('aria-pressed',b.textContent===active);
 for(const b of $('nav').children)if(b.tagName==='BUTTON')b.setAttribute('aria-pressed',b.textContent===n)}
let hintT;function hint(t,ms=6000){$('hint').textContent=t;$('hint').classList.remove('off');clearTimeout(hintT);hintT=setTimeout(()=>$('hint').classList.add('off'),ms)}
const touch=matchMedia('(pointer:coarse)').matches;
function overhead(on){for(const n of (studio?['ceiling','exterior','cage']:['Ceiling','Backdrop']))for(const o of parts[n]||[])o.visible=!on;for(const o of parts.cutaway||[])o.visible=on;S.background=on?PLAIN:DUSK;orbit.enabled=on;dirty=4}
function room(n,cut){const [[x,y],[a,b,c]]=ROOMS[n],to=P(x,y,EYE),[Y,Q]=lookTo(to,P(a,b,c)),was=mode;mode='walk';overhead(false);cam.fov=innerWidth<innerHeight?82:68;cam.updateProjectionMatrix();press(n);vel.set(0,0);
 if(cut||still||was!=='walk'||pos.distanceTo(to)>2.4){pos.copy(to);yaw=Y;pitch=Q;fly=null}else fly={t:0,d:1.1,p0:pos.clone(),p1:to,y0:yaw,y1:near(yaw,Y),q0:pitch,q1:Q};
 if(was!=='walk')hint(touch?'Drag to look. Tap the floor to walk there.':'Drag to look. Click the floor, or use W A S D, to walk.')}
function above(n){mode='orbit';fly=null;overhead(true);press(n);const pl=n==='Floor plan',k=studio?Math.max(1.46,1.32/cam.aspect):Math.max(1.2,1.45/cam.aspect);cam.fov=36;cam.updateProjectionMatrix();orbit.target.copy(studio?P(1.7,.7,.2):P(4.15,1.35,.2));cam.position.copy(studio?(pl?P(1.7,.699,11*k):P(1.7+4*k,.7-6*k,10*k)):pl?P(4.15,1.349,14.2*k):P(4.1-3.6*k,1.35-6.6*k,10*k));orbit.enableRotate=!pl;orbit.update();hint(pl?'Scroll or pinch to zoom.':'Drag to turn the model. Scroll or pinch to zoom.')}

let timer;
function stopTour(){if(timer){clearInterval(timer);timer=null;press('')}}
function choose(n){
 stopTour();
 if(n==='Walk')room(Object.keys(ROOMS)[0]);
 else if(n==='Model'||n==='Plan')above(n==='Plan'?'Floor plan':'Dollhouse');
 else if(n==='Tour'){
  const stops=Object.keys(ROOMS);let i=0;
  const next=()=>{if(i===stops.length){stopTour();press(stops.at(-1));return}room(stops[i++],studio);press('Tour')};
  next();timer=setInterval(next,5000);
 }else room(n,studio)
}
for(const n of [...Object.keys(ROOMS),'Walk','Model','Plan','Tour']){
 const b=document.createElement('button');b.textContent=n;b.onclick=()=>choose(n);
 $(ROOMS[n]?'nav':'modes').append(b)
}
$('c').addEventListener('pointerdown',stopTour);
addEventListener('keydown',e=>{if(/^(Arrow|[wasd]$)/i.test(e.key))stopTour()});
const c=$('c');let down=null;const floor=new THREE.Plane(new THREE.Vector3(0,1,0),0),ray=new THREE.Raycaster();
c.addEventListener('pointerdown',e=>{if(mode!=='walk')return;down={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,m:0};c.setPointerCapture(e.pointerId);c.classList.add('drag')});
c.addEventListener('pointermove',e=>{if(!down||mode!=='walk')return;const k=cam.fov/innerHeight*Math.PI/180*1.15;yaw+=(e.clientX-down.x)*k;pitch=Math.max(-1.35,Math.min(1.35,pitch+(e.clientY-down.y)*k));down.x=e.clientX;down.y=e.clientY;down.m=Math.max(down.m,Math.hypot(e.clientX-down.sx,e.clientY-down.sy));if(down.m>5)fly=null;dirty=4});
c.addEventListener('pointerup',e=>{c.classList.remove('drag');const d=down;down=null;if(!d||d.m>5||mode!=='walk')return;ray.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),cam);const h=ray.ray.intersectPlane(floor,new THREE.Vector3());if(!h)return;
 // walk toward the clicked point until furniture or a wall is met
 let x=pos.x,y=-pos.z;const dx=h.x-x,dy=-h.z-y,L=Math.min(4,Math.hypot(dx,dy)),n=Math.ceil(L/.04),u=Math.hypot(dx,dy)||1;for(let i=0;i<n;i++){const a=x+dx/u*L/n,b=y+dy/u*L/n;if(ok(a,b)){x=a;y=b}else if(ok(a,y))x=a;else if(ok(x,b))y=b;else break}
 const to=P(x,y,EYE),q=pos.distanceTo(to);if(q>.05){if(still)pos.copy(to);else fly={t:0,d:.45+q*.45,p0:pos.clone(),p1:to};dirty=4;press('')}});
c.addEventListener('pointercancel',()=>{down=null;c.classList.remove('drag')});
c.addEventListener('wheel',e=>{if(mode==='walk'){e.preventDefault();cam.fov=Math.max(30,Math.min(90,cam.fov+e.deltaY*.03));cam.updateProjectionMatrix();dirty=4}},{passive:false});
const K={KeyW:'f',ArrowUp:'f',KeyS:'b',ArrowDown:'b',KeyA:'l',KeyD:'r',ArrowLeft:'tl',ArrowRight:'tr'};
addEventListener('keydown',e=>{if(K[e.code]&&!e.ctrlKey&&!e.metaKey&&mode==='walk'){keys[K[e.code]]=1;fly=null;e.preventDefault()}});addEventListener('keyup',e=>{if(K[e.code])keys[K[e.code]]=0});addEventListener('blur',()=>keys={});
function size(){quality();R.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();if(mode==='orbit')above(orbit.enableRotate?'Dollhouse':'Floor plan');dirty=4}addEventListener('resize',size);size();
let last=performance.now();
R.setAnimationLoop(now=>{const dt=Math.min(.05,(now-last)/1000);last=now;
 if(mode==='walk'){
  if(fly){fly.t=Math.min(1,fly.t+dt/fly.d);const e=fly.t<.5?4*fly.t**3:1-(-2*fly.t+2)**3/2;pos.lerpVectors(fly.p0,fly.p1,e);if(fly.y1!==undefined){yaw=fly.y0+(fly.y1-fly.y0)*e;pitch=fly.q0+(fly.q1-fly.q0)*e}if(fly.t>=1)fly=null;dirty=4}
  const tr=(keys.tl||0)-(keys.tr||0);if(tr){yaw+=tr*dt*1.6;dirty=4}
  const f=(keys.f||0)-(keys.b||0),s=(keys.r||0)-(keys.l||0),sp=1.5;vel.lerp(new THREE.Vector2((-Math.sin(yaw)*f+Math.cos(yaw)*s)*sp,(Math.cos(yaw)*f+Math.sin(yaw)*s)*sp),1-Math.exp(-dt*9));
  if(vel.length()>.01){const x=pos.x,y=-pos.z,a=x+vel.x*dt,b=y+vel.y*dt;if(ok(a,b)){pos.x=a;pos.z=-b}else if(ok(a,y))pos.x=a;else if(ok(x,b))pos.z=-b;dirty=4}
  cam.position.copy(pos);cam.rotation.set(pitch,yaw,0,'YXZ')
 }else orbit.update();
 if(dirty>0){R.render(S,cam);dirty--}});
const q=new URLSearchParams(location.search).get('view')||decodeURIComponent(location.hash.slice(1));if(q==='Dollhouse'||q==='Floor plan')above(q);else room(ROOMS[q]?q:Object.keys(ROOMS)[0],true);
hint(touch?'Drag to look. Tap the floor to walk there.':'Drag to look. Click the floor, or use W A S D, to walk.',8000);
await tick(1);$('load').classList.add('off');window.__ready=true;
