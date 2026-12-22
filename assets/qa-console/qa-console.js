import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import * as validatorModule from 'gltf-validator';

const validator = validatorModule.default || validatorModule;
const $ = (id) => document.getElementById(id);
const state = { renderer: null, scene: null, camera: null, controls: null, gltfScene: null, meshes: [], file: null, bytes: null, spec: null, report: null, selected: null, highlighted: [] };
const STATUS = { pass: 'PASS', fail: 'FAIL', warning: 'WARNING', not: 'NOT_TESTED' };

function setStatus(message) { $('status').textContent = message; }
function addCheck(report, status, id, title, detail = '', severity = '') {
  report.checks.push({ status, id, title, detail, severity });
}
function safeName(obj) { return obj.name || obj.userData?.name || obj.type || obj.uuid.slice(0, 8); }
function componentKey(obj) { return obj.userData?.pilasComponentId || obj.userData?.componentId || obj.userData?.assetComponentId || safeName(obj); }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function initViewer() {
  const host = $('viewport');
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#151a21');
  const camera = new THREE.PerspectiveCamera(42, 1, 0.001, 10000); camera.position.set(2.8, 2.2, 3.6);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15; host.appendChild(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x35404e, 2.0));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(4, 7, 5); scene.add(key);
  const fill = new THREE.DirectionalLight(0xb7d1ff, 0.8); fill.position.set(-5, 3, -4); scene.add(fill);
  const grid = new THREE.GridHelper(10, 20, 0x596575, 0x303844); grid.position.y = 0; scene.add(grid);
  state.renderer = renderer; state.scene = scene; state.camera = camera; state.controls = controls;
  const resize = () => { const w = host.clientWidth, h = host.clientHeight; camera.aspect = w / Math.max(h, 1); camera.updateProjectionMatrix(); renderer.setSize(w, h, false); };
  new ResizeObserver(resize).observe(host); resize();
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
}
initViewer();

function frameObject(object) {
  const box = new THREE.Box3().setFromObject(object, true); if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3()); const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.1); state.controls.target.copy(center);
  state.camera.position.copy(center).add(new THREE.Vector3(maxDim * 1.8, maxDim * 1.2, maxDim * 2.1));
  state.camera.near = Math.max(maxDim / 1000, 0.0001); state.camera.far = maxDim * 100; state.camera.updateProjectionMatrix();
}

function resetOldModel() {
  if (state.gltfScene) state.scene.remove(state.gltfScene);
  state.gltfScene = null; state.meshes = []; state.selected = null;
}

function loadGLB(file) {
  if (!file || !file.name.toLowerCase().endsWith('.glb')) throw new Error('Select a .glb file.');
  setStatus(`Lendo ${file.name}…`);
  const reader = new FileReader();
  reader.onerror = () => setStatus('Failed to read the file.');
  reader.onload = () => {
    const bytes = reader.result;
    new GLTFLoader().parse(bytes, '', (gltf) => {
      resetOldModel(); state.file = file; state.bytes = bytes; state.gltfScene = gltf.scene;
      state.scene.add(gltf.scene); gltf.scene.updateMatrixWorld(true); frameObject(gltf.scene);
      state.meshes = [];
      let nodeCount = 0; const materials = new Set(); const textures = new Set(); let triangleCount = 0;
      gltf.scene.traverse((obj) => {
        nodeCount++;
        if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
        state.meshes.push(obj);
        const pos = obj.geometry.attributes.position;
        const count = obj.geometry.index ? obj.geometry.index.count : pos.count;
        triangleCount += Math.floor(count / 3);
        for (const mat of (Array.isArray(obj.material) ? obj.material : [obj.material])) {
          if (!mat) continue; materials.add(mat);
          for (const k of ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','bumpMap','displacementMap']) if (mat[k]) textures.add(mat[k]);
        }
      });
      const box = new THREE.Box3().setFromObject(gltf.scene, true); const size = box.getSize(new THREE.Vector3());
      $('modelName').textContent = file.name; $('meshCount').textContent = state.meshes.length;
      $('triCount').textContent = triangleCount.toLocaleString('en-US'); $('matCount').textContent = materials.size;
      $('texCount').textContent = textures.size; $('nodeCount').textContent = nodeCount;
      $('dimensions').textContent = `${size.x.toFixed(3)} × ${size.y.toFixed(3)} × ${size.z.toFixed(3)}`;
      $('empty').classList.add('hidden'); $('runBtn').disabled = false; $('shotBtn').disabled = false;
      renderTree(gltf.scene); setStatus(`Modelo carregado: ${state.meshes.length} meshes, ${triangleCount.toLocaleString('en-US')} triangles.`);
      state.report = null; $('reportBtn').disabled = true; $('overall').textContent = 'WAITING'; $('overall').className = 'pill';
      $('checks').innerHTML = '<div class="sub">Model loaded. Run QA to validate the file.</div>';
    }, (err) => { console.error(err); setStatus(`Erro ao interpretar GLB: ${err?.message || err}`); });
  };
  reader.readAsArrayBuffer(file);
}

function renderTree(root) {
  const tree = $('tree'); tree.innerHTML = '';
  root.traverse((obj) => {
    if (obj === root && !obj.name) return;
    const div = document.createElement('div'); div.className = 'node';
    div.style.paddingLeft = `${8 + Math.min(obj.parent ? depthOf(obj) * 10 : 0, 80)}px`;
    div.innerHTML = `<span>${escapeHtml(safeName(obj))}</span><small>${escapeHtml(obj.type)}${obj.isMesh ? ' · mesh' : ''}</small>`;
    div.addEventListener('click', () => selectObject(obj)); tree.appendChild(div);
  });
}
function depthOf(obj) { let d=0; while (obj.parent) { d++; obj=obj.parent; } return d; }
function selectObject(obj) {
  for (const mesh of state.highlighted) restoreMaterial(mesh);
  state.highlighted = [];
  state.selected = obj;
  const meshes=[]; obj.traverse((child) => { if(child.isMesh) meshes.push(child); });
  for (const mesh of meshes) { highlightMaterial(mesh); state.highlighted.push(mesh); }
  setStatus(`Selecionado: ${safeName(obj)} · ${meshes.length} mesh(es).`);
}
function highlightMaterial(mesh) {
  if (!mesh.userData.__qaOriginalMaterial) mesh.userData.__qaOriginalMaterial = mesh.material;
  const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(m => new THREE.MeshStandardMaterial({color:0xffc85b, roughness:0.45, metalness:0.05, side:m.side}));
  mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
}
function restoreMaterial(mesh) { if (mesh.userData.__qaOriginalMaterial) { mesh.material = mesh.userData.__qaOriginalMaterial; delete mesh.userData.__qaOriginalMaterial; } }

function isFiniteGeometry(geometry) {
  const pos = geometry.attributes.position; if (!pos) return false;
  const a = pos.array;
  for (let i=0; i<a.length; i++) if (!Number.isFinite(a[i])) return false;
  return true;
}
function countDegenerateTriangles(geometry, sampleLimit=250000) {
  const pos = geometry.attributes.position; const index = geometry.index;
  const triTotal = Math.floor((index ? index.count : pos.count)/3); const stride = Math.max(1, Math.ceil(triTotal/sampleLimit));
  const a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3(); let degenerate=0, sampled=0;
  const getIndex=(n)=>index ? index.getX(n) : n;
  for(let t=0;t<triTotal;t+=stride){
    const i=t*3; a.fromBufferAttribute(pos,getIndex(i)); b.fromBufferAttribute(pos,getIndex(i+1)); c.fromBufferAttribute(pos,getIndex(i+2));
    const area2=b.sub(a).cross(c.sub(a)).lengthSq(); if(!Number.isFinite(area2)||area2<1e-24) degenerate++; sampled++;
  }
  return {triTotal,degenerate,sampled,stride};
}
function hasTextureWithoutUV(mesh) {
  const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  const usesTexture=mats.some(m=>m && ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap','bumpMap','displacementMap'].some(k=>!!m[k]));
  return usesTexture && !mesh.geometry.attributes.uv;
}
function boxGap(a,b) {
  const dx=Math.max(a.min.x-b.max.x,b.min.x-a.max.x,0);
  const dy=Math.max(a.min.y-b.max.y,b.min.y-a.max.y,0);
  const dz=Math.max(a.min.z-b.max.z,b.min.z-a.max.z,0);
  return Math.hypot(dx,dy,dz);
}
function makeWorldMesh(mesh) {
  const geometry=mesh.geometry.clone(); geometry.applyMatrix4(mesh.matrixWorld); geometry.computeBoundingBox();
  return {geometry,bounds:geometry.boundingBox,bvh:new MeshBVH(geometry,{indirect:true,verbose:false})};
}
function getComponents(scene,spec) {
  const found=new Map();
  for(const comp of (spec?.components||[])) {
    const ids=new Set([comp.id,...(comp.nodeNames||[]),...(comp.aliases||[])].filter(Boolean));
    const roots=[]; const meshes=new Set();
    scene.traverse(obj=>{ if(ids.has(componentKey(obj)) || ids.has(safeName(obj))) roots.push(obj); });
    for(const root of roots) root.traverse(obj=>{ if(obj.isMesh) meshes.add(obj); });
    found.set(comp.id,{spec:comp,meshes:[...meshes]});
  }
  return found;
}
function componentBox(comp) {
  const box=new THREE.Box3(); let any=false;
  for(const mesh of comp.meshes){mesh.updateMatrixWorld(true);box.expandByObject(mesh,true);any=true;}
  return any?box:null;
}
function minDistanceBetween(a,b,maxGap) {
  let min=Infinity, intersects=false, tested=0;
  const worldA=a.map(makeWorldMesh), worldB=b.map(makeWorldMesh), identity=new THREE.Matrix4();
  for(const ma of worldA) for(const mb of worldB) {
    if(boxGap(ma.bounds,mb.bounds)>maxGap) continue;
    tested++;
    if(ma.bvh.intersectsGeometry(mb.geometry,identity)) intersects=true;
    const hit=ma.bvh.closestPointToGeometry(mb.geometry,identity,{}, {},0,maxGap);
    if(hit && Number.isFinite(hit.distance)) min=Math.min(min,hit.distance);
  }
  for(const item of [...worldA,...worldB]) item.geometry.dispose();
  return {distance:min,intersects,tested};
}

async function runQA() {
  if(!state.file || !state.bytes || !state.gltfScene) return;
  $('runBtn').disabled=true; setStatus('Running local validation…');
  const report={tool:'Pilas 3D Forge Browser QA',version:'0.1.0',file:state.file.name,fileBytes:state.file.size,createdAt:new Date().toISOString(),overall_status:'INCOMPLETE',checks:[],limitations:[],summary:{meshCount:state.meshes.length}};
  try {
    addCheck(report,'PASS','gltf.three_parse','Three.js loading','GLTFLoader parsed the file and built the scene.');
    const gltfReport=await validator.validateBytes(new Uint8Array(state.bytes),{uri:state.file.name,maxIssues:200});
    const errors=gltfReport.issues?.numErrors||0, warnings=gltfReport.issues?.numWarnings||0;
    addCheck(report,errors===0?'PASS':'FAIL','gltf.structural','Khronos glTF Validator',`${errors} erro(s), ${warnings} aviso(s).`,errors?'BLOCKER':'');
    report.gltfValidator={version:gltfReport.info?.version||null,stats:gltfReport.info?.stats||null,issues:gltfReport.issues||null,messages:gltfReport.issues?.messages||[]};
  } catch(err) { addCheck(report,'NOT_TESTED','gltf.structural','Khronos glTF Validator',String(err)); report.limitations.push('Khronos Validator could not run in this session.'); }

  let badFloats=0, degenerate=0, sampled=0, noUV=0, missingNormals=0;
  for(const mesh of state.meshes) {
    const g=mesh.geometry;
    if(!isFiniteGeometry(g)) badFloats++;
    const d=countDegenerateTriangles(g); degenerate+=d.degenerate; sampled+=d.sampled;
    if(hasTextureWithoutUV(mesh)) noUV++;
    if(!g.attributes.normal) missingNormals++;
  }
  addCheck(report,badFloats===0?'PASS':'FAIL','mesh.finite','Finite coordinates',`${badFloats} mesh(es) have non-finite coordinates.`,badFloats?'BLOCKER':'');
  addCheck(report,degenerate===0?'PASS':'WARNING','mesh.degenerate','Degenerate triangles',`${degenerate} detected in ${sampled} sampled triangle(s).`,'WARNING');
  addCheck(report,noUV===0?'PASS':'FAIL','material.uv','UV para texturas',`${noUV} mesh(es) usam textura sem atributo UV.`,noUV?'BLOCKER':'');
  addCheck(report,missingNormals===0?'PASS':'WARNING','mesh.normals','Normal attributes',`${missingNormals} mesh(es) without explicit normals.`,'WARNING');

  const spec=state.spec;
  if(!spec || !Array.isArray(spec.components)) {
    addCheck(report,'NOT_TESTED','spec.components','Required components','No valid Asset Specification was loaded.');
    addCheck(report,'NOT_TESTED','assembly.relationships','Assembly relationships','Load an Asset Specification to check attachments, supports, and clearances.');
  } else {
    const comps=getComponents(state.gltfScene,spec); const missing=[];
    for(const component of (spec.components||[])) {
      const item=comps.get(component.id);
      if(component.required!==false && (!item || item.meshes.length===0)) missing.push(component.id);
    }
    addCheck(report,missing.length?'FAIL':'PASS','spec.components','Required components',missing.length?`Missing: ${missing.join(', ')}.`:`All ${spec.components.filter(c=>c.required!==false).length} required components were found.`,missing.length?'BLOCKER':'');
    let relationFailures=0, relationWarnings=0, relationPasses=0, relationUntested=0;
    const relations=spec.relationships||[];
    for(const rel of relations) {
      const source=comps.get(rel.source), target=rel.target?comps.get(rel.target):null;
      if(!source || !source.meshes.length || (rel.target && (!target || !target.meshes.length))) { relationUntested++; addCheck(report,'NOT_TESTED',`assembly.${rel.source}.${rel.type}`,`${rel.source}: ${rel.type}`,'Source or target component was not mapped.'); continue; }
      const tolerance=Number.isFinite(rel.tolerance)?rel.tolerance:(Number.isFinite(spec.tolerance)?spec.tolerance:0.005);
      if(rel.type==='ground_contact') {
        const box=componentBox(source); const groundY=Number.isFinite(rel.groundY)?rel.groundY:0; const gap=box?box.min.y-groundY:Infinity;
        const ok=Number.isFinite(gap)&&Math.abs(gap)<=tolerance;
        addCheck(report,ok?'PASS':'FAIL',`assembly.${rel.source}.ground_contact`,`${rel.source}: ground contact`,`Vertical difference: ${gap.toFixed(5)}; tolerance: ${tolerance}.`,ok?'':(rel.severity||'BLOCKER'));
        ok?relationPasses++:relationFailures++; continue;
      }
      if(rel.type==='supports') {
        const a=componentBox(source), b=componentBox(target); const verticalGap=b.min.y-a.max.y;
        const overlapX=Math.min(a.max.x,b.max.x)-Math.max(a.min.x,b.min.x); const overlapZ=Math.min(a.max.z,b.max.z)-Math.max(a.min.z,b.min.z);
        const ok=verticalGap>=-tolerance && verticalGap<=(rel.maxGap??tolerance) && overlapX>0 && overlapZ>0;
        addCheck(report,ok?'PASS':'FAIL',`assembly.${rel.source}.supports.${rel.target}`,`${rel.source} supports ${rel.target}`,`Vertical gap: ${verticalGap.toFixed(5)}; X/Z overlap: ${overlapX.toFixed(5)} / ${overlapZ.toFixed(5)}.`,ok?'':(rel.severity||'BLOCKER'));
        ok?relationPasses++:relationFailures++; continue;
      }
      const maxGap=Number.isFinite(rel.maxGap)?rel.maxGap:(Number.isFinite(rel.tolerance)?rel.tolerance:0.01);
      const proximity=minDistanceBetween(source.meshes,target.meshes,Math.max(maxGap,rel.maxGap||0.01));
      let ok=false, status='FAIL', detail=`Minimum distance: ${Number.isFinite(proximity.distance)?proximity.distance.toFixed(5):'above the query limit'}; consultas: ${proximity.tested}.`;
      if(rel.type==='clearance_from') { const min=rel.minGap??0; ok=Number.isFinite(proximity.distance)&&proximity.distance>=min&&proximity.distance<=maxGap; }
      else if(['attached_to','hinged_to','rests_on'].includes(rel.type)) ok=Number.isFinite(proximity.distance)&&proximity.distance<=maxGap;
      else if(rel.type==='no_intersection') ok=!proximity.intersects;
      else { relationUntested++; addCheck(report,'NOT_TESTED',`assembly.${rel.source}.${rel.type}`,`${rel.source}: ${rel.type}`,'This relationship type is not yet implemented in the console.'); continue; }
      status=ok?'PASS':(rel.severity==='WARNING'?'WARNING':'FAIL');
      addCheck(report,status,`assembly.${rel.source}.${rel.type}.${rel.target}`,`${rel.source} → ${rel.target}: ${rel.type}`,detail,ok?'':(rel.severity||'BLOCKER'));
      if(ok) relationPasses++; else if(status==='WARNING') relationWarnings++; else relationFailures++;
    }
    report.summary.relationships={passed:relationPasses,failed:relationFailures,warnings:relationWarnings,notTested:relationUntested};
  }
  report.overall_status=report.checks.some(c=>c.status==='FAIL'&&c.severity==='BLOCKER')?'FAIL':report.checks.some(c=>c.status==='NOT_TESTED')?'INCOMPLETE':report.checks.some(c=>c.status==='WARNING')?'WARNING':'PASS';
  state.report=report; renderReport(report); $('reportBtn').disabled=false; $('runBtn').disabled=false;
  setStatus(`QA complete: ${report.overall_status}. The GLB data remained in your browser.`);
}

function renderReport(report) {
  const overall=$('overall'); overall.textContent=report.overall_status; overall.className=`pill ${report.overall_status==='PASS'?'pass':report.overall_status==='FAIL'?'fail':report.overall_status==='WARNING'?'warning':'incomplete'}`;
  const el=$('checks'); el.innerHTML='';
  for(const c of report.checks) {
    const row=document.createElement('div'); row.className='check';
    row.innerHTML=`<div class="tag ${c.status}">${c.status}</div><div><b>${escapeHtml(c.title)}</b><small>${escapeHtml(c.detail||c.id)}</small></div>`; el.appendChild(row);
  }
  const counts=Object.fromEntries(['PASS','FAIL','WARNING','NOT_TESTED'].map(s=>[s,report.checks.filter(c=>c.status===s).length]));
  const summary=document.createElement('div'); summary.className='notice'; summary.textContent=`PASS ${counts.PASS} · FAIL ${counts.FAIL} · WARNING ${counts.WARNING} · NOT TESTED ${counts.NOT_TESTED}`; el.appendChild(summary);
}

function downloadBlob(name,blob) { const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1500); }
$('glbInput').addEventListener('change',e=>{try{loadGLB(e.target.files?.[0]);}catch(err){setStatus(err.message);}});
$('specInput').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{state.spec=JSON.parse(await file.text());setStatus(`Asset Specification loaded: ${(state.spec.components||[]).length} components.`);}catch(err){state.spec=null;setStatus(`Invalid specification JSON: ${err.message}`);}});
$('runBtn').addEventListener('click',()=>runQA().catch(err=>{console.error(err);setStatus(`Falha no QA: ${err.message}`);$('runBtn').disabled=false;}));
$('reportBtn').addEventListener('click',()=>{if(state.report)downloadBlob('pilas-qa-report.json',new Blob([JSON.stringify(state.report,null,2)],{type:'application/json'}));});
$('shotBtn').addEventListener('click',()=>state.renderer.domElement.toBlob(blob=>blob&&downloadBlob('pilas-qa-preview.png',blob),'image/png'));
const host=$('viewport');host.addEventListener('dragover',e=>{e.preventDefault();host.style.outline='2px dashed #70a9ff';});host.addEventListener('dragleave',()=>host.style.outline='');host.addEventListener('drop',e=>{e.preventDefault();host.style.outline='';const file=e.dataTransfer.files?.[0];try{loadGLB(file);}catch(err){setStatus(err.message);}});
