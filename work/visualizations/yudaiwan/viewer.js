import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const el = id => document.getElementById(id);
const stage = el('stage');
const canvas = el('display');
const buildings = new Map();
const extras = [];
const vegetation = [];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const projected = new THREE.Vector3();
const buildingBounds = new THREE.Box3();
const estateBounds = new THREE.Box3();
const materialCache = new Map();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.4, 2400);
let renderer, controls, animation, active = 17, mode = 'estate', view = 'model';
let dragStart, activePointers = 0, running = false, lastFrame = 0;
const nameOf = id => id ? id + ' 栋' : '右侧楼栋 · 待核';

function setOrbit(enabled) {
  controls.autoRotate = enabled;
  el('orbit').setAttribute('aria-pressed', String(enabled));
}
function frame(time) {
  if (view !== 'model') { running = false; return; }
  const dt = Math.min((time - lastFrame) / 1000, .06);
  lastFrame = time;
  if (animation) {
    const t = Math.min(1, (time - animation.start) / 620);
    const ease = t*t*(3-2*t);
    controls.target.lerpVectors(animation.fromTarget, animation.toTarget, ease);
    camera.position.lerpVectors(animation.fromCamera, animation.toCamera, ease);
    if (t === 1) animation = null;
  }
  const changed = controls.update(dt);
  camera.updateMatrixWorld();
  projected.copy(buildings.get(active).userData.roof).project(camera);
  const label = el('marker');
  label.hidden = projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > .94 || Math.abs(projected.y) > .91;
  label.style.transform = 'translate(' + Math.round((projected.x+1)*canvas.clientWidth/2) + 'px,' +
    Math.round((1-projected.y)*canvas.clientHeight/2) + 'px) translate(-50%,-107%)';
  renderer.render(scene, camera);
  if (animation || controls.autoRotate || changed) requestAnimationFrame(frame);
  else running = false;
}
function redraw() {
  if (!running && view === 'model') { running = true; lastFrame = performance.now(); requestAnimationFrame(frame); }
}
function resize() {
  if (!renderer || !stage.clientWidth || !buildings.size) return;
  camera.aspect = stage.clientWidth/stage.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  redraw();
}
function flight(target, offset, instant) {
  const position = target.clone().add(offset);
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    animation = null;
    controls.target.copy(target); camera.position.copy(position); controls.update();
  } else {
    animation = {start: performance.now(), fromCamera: camera.position.clone(), fromTarget: controls.target.clone(),
      toCamera: position, toTarget: target.clone()};
  }
  redraw();
}
function fittedOffset(bounds, target, direction, padding) {
  const aim = direction.clone().normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),aim).normalize();
  const up = new THREE.Vector3().crossVectors(aim,right);
  const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov)/2);
  let distance = 0;
  for(const x of [bounds.min.x,bounds.max.x]) for(const y of [bounds.min.y,bounds.max.y]) for(const z of [bounds.min.z,bounds.max.z]) {
    const d = new THREE.Vector3(x,y,z).sub(target);
    distance = Math.max(distance, d.dot(aim) + Math.max(Math.abs(d.dot(right))/(tangent*camera.aspect),Math.abs(d.dot(up))/tangent)*padding);
  }
  return aim.multiplyScalar(distance);
}
function orient(kind, instant = false) {
  if (!buildings.size) return;
  mode = ['front','rear'].includes(kind) ? 'building':'estate';
  for (const [id,obj] of buildings) obj.visible = mode === 'estate' || id === active;
  for(const obj of [...extras,...vegetation]) obj.visible = mode === 'estate';
  renderer.shadowMap.needsUpdate = true;
  const bounds = mode === 'estate'?estateBounds:buildingBounds.setFromObject(buildings.get(active));
  const center = bounds.getCenter(new THREE.Vector3());
  const direction = {estate:[.34,.89,1.52],top:[0,1,.004],front:[.65,.33,1],rear:[-.62,.17,-1]}[kind];
  flight(center, fittedOffset(bounds,center,new THREE.Vector3(...direction),mode==='estate'?1.05:1.12),instant);
  stage.dataset.view=kind;
}
function saveSelection(id) {
  const previous = buildings.get(active);
  previous?.traverse(item => {if(item.isMesh && item.userData.plainMaterial) item.material=item.userData.plainMaterial;});
  active=id;
  buildings.get(id).traverse(item => {
    if (!item.isMesh) return;
    const mat = item.userData.plainMaterial ?? item.material;
    item.userData.plainMaterial=mat;
    if (!materialCache.has(mat)) {
      const tinted=mat.clone();
      tinted.color.lerp(new THREE.Color(0x79a38d),.28);
      materialCache.set(mat,tinted);
    }
    item.material=materialCache.get(mat);
  });
  el('building').value=String(id);
  el('buildingName').textContent=nameOf(id);
  el('marker').textContent=nameOf(id);
  el('identity').textContent=id?'原图楼号可辨认':'原图楼号被标记遮挡';
  for(const pin of el('pins').children) pin.setAttribute('aria-pressed',String(Number(pin.dataset.id)===id));
  if(mode==='building') orient(stage.dataset.view==='rear'?'rear':'front');
  else redraw();
}
function switchView(show) {
  view=show;
  stage.hidden=show!=='model';el('tools').hidden=show!=='model';el('ref').hidden=show!=='photo';
  el('modelTab').setAttribute('aria-pressed',String(show==='model'));
  el('photoTab').setAttribute('aria-pressed',String(show==='photo'));
  el('hint').textContent=show==='model'?'拖动旋转和俯仰，滚轮或双指缩放，右键拖动平移。点楼栋即可选中。':'点击原图楼号，切回 3D 或选择“近看所选楼栋”。';
  if(show==='model') resize();
}
function pick(event) {
  if (!dragStart || !dragStart.tap || Math.hypot(dragStart.x-event.clientX,dragStart.y-event.clientY)>5) return;
  const rect=canvas.getBoundingClientRect();
  pointer.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
  raycaster.setFromCamera(pointer,camera);
  const hit=raycaster.intersectObjects([...buildings.values()].filter(obj=>obj.visible),true)[0];
  for(let obj=hit?.object;obj;obj=obj.parent) {
    if(Object.hasOwn(obj.userData,'buildingLabel')) {saveSelection(obj.userData.buildingLabel??0);break;}
  }
}
function batchTrees(root) {
  const trees=root.children.filter(obj=>obj.name.startsWith('Tree_'));
  if(!trees.length)return;
  root.updateMatrixWorld(true);
  const groups=new Map();
  for(const tree of trees) tree.traverse(item=>{
    if(!item.isMesh)return;
    const key=item.geometry.uuid+item.material.uuid;
    if(!groups.has(key))groups.set(key,{geometry:item.geometry,material:item.material,matrices:[]});
    groups.get(key).matrices.push(item.matrixWorld.clone());
  });
  for(const tree of trees)root.remove(tree);
  for(const {geometry,material,matrices} of groups.values()){
    const batch=new THREE.InstancedMesh(geometry,material,matrices.length);
    matrices.forEach((matrix,i)=>batch.setMatrixAt(i,matrix));
    batch.castShadow=true;batch.receiveShadow=true;batch.computeBoundingSphere();
    vegetation.push(batch);scene.add(batch);
  }
}
async function load() {
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  scene.background=new THREE.Color(0xe7ece4);
  scene.add(new THREE.HemisphereLight(0xfffcf1,0xc1cbbe,2.01));
  const sun=new THREE.DirectionalLight(0xfff1dc,2.25);
  sun.position.set(-164,233,143);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-212,right:212,top:215,bottom:-215,near:1,far:750});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.075;sun.shadow.bias=-.00018;scene.add(sun);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(3600,3600),new THREE.MeshStandardMaterial({color:0xe3e8dd,roughness:1}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-1.8;ground.receiveShadow=true;scene.add(ground);
  const bytes=Uint8Array.from(atob(window.yudaiwanModelGzip),c=>c.charCodeAt(0));
  const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const {scene:root}=await new GLTFLoader().parseAsync(data,'');scene.add(root);
  batchTrees(root);
  for(const node of root.children){
    node.traverse(c=>{if(c.isMesh){c.castShadow=!node.name.startsWith('Ground');c.receiveShadow=true;}});
    if(!Object.hasOwn(node.userData,'buildingLabel')){extras.push(node);continue;}
    const id=node.userData.buildingLabel??0;
    buildings.set(id,node);
    const box=new THREE.Box3().setFromObject(node),roof=box.getCenter(new THREE.Vector3());roof.y=box.max.y+1.5;node.userData.roof=roof;
    el('building').add(new Option(nameOf(id),String(id)));
    const [x,y]=node.userData.sourceMarkerPx;
    const pin=document.createElement('button');pin.className='pin';pin.dataset.id=id;pin.style.left=x/14.4+'%';pin.style.top=y/10.11+'%';
    pin.setAttribute('aria-label',nameOf(id));pin.onclick=()=>saveSelection(id);el('pins').append(pin);
  }
  estateBounds.setFromObject(root);
  controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true;controls.dampingFactor=.14;controls.minDistance=7;controls.maxDistance=1260;
  controls.maxPolarAngle=Math.PI*.492;controls.minPolarAngle=.002;controls.autoRotateSpeed=1.35;
  controls.addEventListener('change',redraw);
  controls.addEventListener('start',()=>{animation=null;setOrbit(false);});
  canvas.addEventListener('pointerdown',e=>{activePointers++;if(activePointers===1)dragStart={x:e.clientX,y:e.clientY,tap:e.button===0};else if(dragStart)dragStart.tap=false;});
  canvas.addEventListener('pointerup',e=>{activePointers=Math.max(0,activePointers-1);if(!activePointers){pick(e);dragStart=null;}});
  canvas.addEventListener('pointercancel',()=>{activePointers=0;dragStart=null;});
  el('building').onchange=e=>saveSelection(Number(e.target.value));
  el('focus').onclick=()=>{switchView('model');orient('front');};
  el('all').onclick=()=>orient('estate');el('overhead').onclick=()=>orient('top');el('back').onclick=()=>orient('rear');
  el('orbit').onclick=()=>{setOrbit(!controls.autoRotate);redraw();};
  el('modelTab').onclick=()=>switchView('model');el('photoTab').onclick=()=>switchView('photo');
  el('notice').hidden=true;resize();saveSelection(17);orient('estate',true);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)setOrbit(true);
  stage.dataset.renderer='webgl2';new ResizeObserver(resize).observe(stage);
}
load().catch(err=>{
  console.error(err);
  el('notice').textContent='当前浏览器未能启动三维视图。你可以直接打开下方的 USDZ 模型。';
  el('notice').hidden=false;
});
