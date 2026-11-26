'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../vendor/three/three.r128.min.js');
const html=fs.readFileSync('index.html','utf8');
const source=html.slice(html.indexOf('  // ---------- exploration terrain ----------'),html.indexOf('  const homeFPTerrain ='));
function setup(){
 const scene=new THREE.Scene(),xrWorldRoot=new THREE.Group();scene.add(xrWorldRoot);
 const context=vm.createContext({THREE,persCam:new THREE.PerspectiveCamera(55,16/9,.02,1100),createBattleArena:require('../assets/battle-arena.js'),scene,xrWorldRoot,TILE:1,DIRT_H:.5,TOP_H:.18,BUILDABLE_LAND_Y_OFFSET:-.18,currentSkyBgHex:0,
 explorationActive:false,terrainRiseForLevel:n=>Math.max(0,(Math.min(64,n||1)-1)*.2),terrainLevelForCell:c=>c?.terrainFloors||1,
 applyDistanceMistSettings(){}});
 require('../tools/terrain-render-fixture')(context,html);
 // Inspect the actual solver without adding a production mutation/debug API.
 vm.runInContext(source.replace('return {group,getCell,','return {test:{islands,contact,simulate,celestialHeight,CELESTIAL},group,getCell,')+'\nthis.terrain=explorationTerrain;',context);
 return {terrain:context.terrain,scene,xrWorldRoot,context};
}
function settleStreaming(terrain,player){
 for(let i=0;i<1000&&terrain.diagnostics().pending;i++)terrain.tick(0,player,.6,null);
 assert.equal(terrain.diagnostics().pending,0,'All streaming work completes on the existing tick');
}
const {terrain,scene,xrWorldRoot,context}=setup();
terrain.activate();assert(!xrWorldRoot.visible && terrain.group.visible);
let stats=terrain.diagnostics();
assert(stats.islands>10&&stats.islands<=100,'Stream a bounded field of whole fragments');
assert(new Set(stats.fragments.map(b=>b.style)).size===4,'Dunes, jagged rocks, plateaus and mixed shapes');
const sizes=stats.fragments.map(b=>b.count);assert(Math.max(...sizes)>Math.min(...sizes)*4,'Substantial landmass size variation');
assert.equal(terrain.residentSpawns,undefined,'Native islands do not plan ordinary NPCs');
assert(terrain.group.getObjectByName('endless-space-stars'));
const ringSystem=terrain.group.getObjectByName('endless-ethereum-rings');
const ringLogo=ringSystem.getObjectByName('ethereumMonument');
const lanes=ringSystem.getObjectByName('endless-ring-lanes');
const originalLogoRotation=ringLogo.quaternion.clone();
const originalStarRotation=terrain.group.getObjectByName('endless-space-stars').quaternion.clone();
assert(ringLogo.getObjectByName('ethereumUpper')&&ringLogo.getObjectByName('ethereumLower'),'Same split crystal as arena');
const ringPositions=lanes.geometry.attributes.position;
const originalDebrisPositions=ringPositions.array.slice();
assert(ringPositions.count>10000,'Detailed ring lanes are batched in one mesh');
for(let i=0;i<ringPositions.count;i++)assert.equal(ringPositions.getY(i),-2.5,'Rings share the horizontal terrain plane');
assert.equal(lanes.material.depthWrite,false,'Distant transparent rings do not mask islands');
assert.equal(ringLogo.getObjectByName('ethereumUpper').material.fog,false,'Logo remains visible past terrain mist');

for(const root of terrain.group.children.filter(c=>c.name.startsWith('floating-fragment-'))) {
 assert(root.getObjectByName('explorationTerrainWindow').isInstancedMesh);
 const hull=root.getObjectByName('fractured-rock-underside');assert(hull.geometry.attributes.position.count>0);
 hull.geometry.computeBoundingBox();assert(hull.geometry.boundingBox.min.y < -3,'Tapered depth below the shared plane');
}
const view=new THREE.PerspectiveCamera(55,16/9,.02,1100);
view.position.set(0,3,0);view.lookAt(0,3,-1);
const southern=[...terrain.test.islands.values()].find(body=>body.site.sx===0&&body.site.sz===-2&&!body.site.sky);
const southernPoint=terrain.cellToWorld(southern.entries[0].x,southern.entries[0].z);
const groundBefore=terrain.groundYAt(southernPoint.x,southernPoint.z);
const marker=new THREE.Group();southern.root.add(marker);
terrain.updateRenderVisibility(view);
assert(southern.scenery.visible,'Scenery in the main camera view is submitted');
const shown=[...terrain.test.islands.values()].filter(body=>body.scenery.visible).length;
assert(shown>0&&shown<terrain.test.islands.size,'The render cull skips offscreen islands');
view.lookAt(0,3,1);terrain.updateRenderVisibility(view);
assert(!southern.scenery.visible,'Turning around hides the offscreen scenery group');
assert(southern.root.visible&&marker.visible&&marker.parent===southern.root,'Territory markers stay available independently of terrain rendering');
assert.equal(terrain.groundYAt(southernPoint.x,southernPoint.z),groundBefore,'Culling leaves collision in place');
terrain.updateRenderVisibility(view,true);
assert(southern.scenery.visible,'XR can render scenery for both eye cameras');
const original=terrain.getCell(0,0);assert(original && !original.kind);assert(terrain.canExcavate(0,0));
let solid=0,voids=0;const shores=[];
for(let x=-24;x<24;x++)for(let z=-24;z<24;z++){
 const c=terrain.getCell(x,z);
 if(c)solid++;else {voids++;assert.equal(terrain.groundYAt(x+.5,z+.5),-Infinity);assert(!terrain.canExcavate(x,z));}
 if(c&&(!terrain.getCell(x+1,z)||!terrain.getCell(x,z+1)))shores.push(c.terrainFloors);
}
assert(solid>600&&voids>100,'Real gaps fracture the landscape');
assert(shores.filter(n=>n<=5).length/shores.length>.8,'Most shoreline tops share an easy jumping elevation');
terrain.setCell(0,0,{terrainFloors:2,userEdited:true});assert.equal(terrain.getCell(0,0).terrainFloors,2);
const before=terrain.cellToWorld(0,0),player={pos:new THREE.Vector3(before.x,terrain.groundYAt(before.x,before.z,.6),before.z),grounded:true,vy:0};
const pet=new THREE.Group();
pet.position.set(before.x,terrain.groundYAt(before.x,before.z),before.z);
for(let i=0;i<300;i++)terrain.tick(1/30,player,.6,pet);
assert.deepEqual(ringPositions.array,originalDebrisPositions,'Distant debris stays still');
assert(ringLogo.quaternion.equals(originalLogoRotation),'The central crystal keeps a fixed orientation');
assert(terrain.group.getObjectByName('endless-space-stars').quaternion.equals(originalStarRotation),'Stars keep their orientation');
const after=terrain.cellToWorld(0,0);
assert(Math.hypot(after.x-before.x,after.z-before.z)>.02,'Slow physical drift is observable');
assert(Math.hypot(after.x-before.x,after.z-before.z)<.46,'Motion stays subtle');
assert(Math.abs(player.pos.x-after.x)<1e-8&&Math.abs(player.pos.z-after.z)<1e-8,'Standing player rides the island');
assert(Math.abs(pet.position.x-after.x)<1e-8,'Companion rides the same rock');
assert.equal(terrain.getCell(0,0).terrainFloors,2,'Edits stay attached during drift');
assert.deepEqual(JSON.parse(JSON.stringify(terrain.worldToCell(after.x,after.z))),{x:0,z:0});
assert.equal(terrain.groundYAt(after.x,after.z),.2,'Collision agrees with edited moving surface');
player.pos.y=-30;player.grounded=false;terrain.tick(1/30,player,.6,pet);
assert(player.grounded && Number.isFinite(player.pos.y)&&player.pos.y>0,'Void fall recovers onto last safe island');

// The next strip is queued before crossing, and a slow frame can leave a build unfinished.
const nearBoundary={pos:new THREE.Vector3(6.5,20,0),grounded:false};
const ahead=()=>[...terrain.test.islands.values()].find(body=>body.site.sx===3&&body.site.sz===0&&!body.site.sky);
terrain.ensureAround(nearBoundary.pos.x,nearBoundary.pos.z);
assert(!ahead()&&terrain.diagnostics().pending>0,'Approaching the edge queues the next strip without building it synchronously');
let elapsed=0;context.performance={now:()=>++elapsed};
terrain.tick(0,nearBoundary,.6,null);
assert(!ahead()&&terrain.diagnostics().pending>0,'A small frame budget leaves island work queued');
assert.equal(terrain.groundYAt(72.5,.5),-Infinity,'Unfinished islands do not provide invisible ground');
delete context.performance;
settleStreaming(terrain,nearBoundary);
const prefetched=ahead();assert(prefetched);
const {x:aheadX,z:aheadZ}=prefetched.entries[0];
const aheadPoint=terrain.cellToWorld(aheadX,aheadZ,prefetched.site.id);
assert(Number.isFinite(terrain.groundYAt(aheadPoint.x,aheadPoint.z))&&prefetched.root.parent===terrain.group,'Ground collision and rendering become available together');
terrain.ensureAround(12.5,0);assert.equal(ahead(),prefetched,'Crossing keeps the already streamed island');
const old=terrain.group.getObjectByName('fractured-rock-underside'),oldRoot=old.parent.parent;
let disposed=false;old.geometry.addEventListener('dispose',()=>disposed=true);
terrain.ensureAround(1000,1000);assert(!oldRoot.parent&&!disposed,'Eviction detaches the island before GPU cleanup');
assert(terrain.diagnostics().islands<=100);
assert(terrain.diagnostics().pending>0,'Distant arrivals build progressively');
const remote={pos:new THREE.Vector3(1000,20,1000),grounded:false};
settleStreaming(terrain,remote);assert(disposed,'Streaming releases detached GPU geometry');
assert.equal(ringSystem.position.x,remote.pos.x);
assert.equal(ringSystem.position.z,remote.pos.z);
assert(ringSystem.position.y>0&&ringSystem.position.y<remote.pos.y*.35,'Partial compensation preserves real altitude change');
assert.equal(ringLogo.position.z,-1680,'Endless walking retains a scaled distant center');
const retainedRingGeometry=lanes.geometry;
terrain.deactivate();assert(!terrain.group.visible,'Home hides the entire celestial backdrop');
terrain.activate();
assert.equal(terrain.group.getObjectByName('endless-ring-lanes').geometry,retainedRingGeometry,'Re-entry reuses backdrop GPU resources');

terrain.ensureAround(0,0);assert.equal(terrain.getCell(0,0).terrainFloors,2,'Edits survive eviction and reload');
for(let i=1;i<=8;i++)terrain.ensureAround(i*1000,-i*1000);
stats=terrain.diagnostics();assert(stats.islands<=100&&stats.sites<200&&stats.cells<50000&&stats.sleeping<=128,'Streaming and dormant motion stay bounded');
terrain.deactivate();assert(xrWorldRoot.visible&&!terrain.group.visible);
terrain.activate();assert.equal(terrain.getCell(0,0).terrainFloors,2,'Mode switches preserve edits');
const returned={pos:new THREE.Vector3(0,20,0),grounded:false};
settleStreaming(terrain,returned);
const other=setup().terrain;
for(const [x,z] of [[10,10],[47,-50],[1004,1001],[-505,912]])assert.equal(JSON.stringify(terrain.getCell(x,z)),JSON.stringify(other.getCell(x,z)),'Deterministic fragments at arbitrary coordinates');
// Force two real polygon bodies into gentle approach, then exercise the solver.
const bodies=[...terrain.test.islands.values()];let pair=null;
for(let i=0;i<bodies.length&&!pair;i++)for(let j=i+1;j<bodies.length&&!pair;j++){
 const a=bodies[i],b=bodies[j],dx=b.site.x-a.site.x,dz=b.site.z-a.site.z,len=Math.hypot(dx,dz),nx=dx/len,nz=dz/len;
 const save=[a.ox,a.oz,b.ox,b.oz];
 for(let d=0;d<2.1;d+=.05){a.ox=nx*d;a.oz=nz*d;b.ox=-nx*d;b.oz=-nz*d;if(terrain.test.contact(a,b)){pair={a,b,nx,nz};break;}}
 if(!pair)[a.ox,a.oz,b.ox,b.oz]=save;
}
assert(pair,'Some neighboring rocks can meet within the slow drift envelope');
const {a,b,nx,nz}=pair;a.vx=nx*.02;a.vz=nz*.02;b.vx=-nx*.02;b.vz=-nz*.02;
terrain.test.simulate(1/30);
assert((b.vx-a.vx)*nx+(b.vz-a.vz)*nz>-.039,'Mass-weighted contact slows an approaching pair');
console.log('floating world: deterministic varied fragments, real void, shared shores, tapered hulls, drift/contact, riders, mining, rescue and bounded streaming OK');
// Regional themes are coordinate-based, independent of random island shape.
const regional=setup().terrain;regional.activate();
const vegetationCounts=new Map();
const regions=[[0,0,'EARTH',['grass','dirt']],[192,0,'LAVA',['stone','lava']],
 [0,-192,'DESERT',['sand']],[192,-192,'ICE',['snow']]];
for(const [cx,cz,biome,expected] of regions) {
 regional.ensureAround(cx,cz);
 const types=new Set(),owners=new Set(),plants=new Map();let landCells=0;
 for(let x=cx-32;x<cx+32;x++)for(let z=cz-32;z<cz+32;z++) {
  const cell=regional.getCell(x,z);if(!cell)continue;
  assert.equal(cell.biome,biome,'A broad section shares one theme across island boundaries');
  types.add(cell.terrain);owners.add(cell.islandId);landCells++;
  if(cell.vegetation){plants.set(cell.vegetation,(plants.get(cell.vegetation)||0)+1);assert.equal(cell.kind,null,'Scenery preserves walking and mining');}
 }
 assert(owners.size>4,'Regions span many islands, rather than coloring individual fragments');
 assert.deepEqual([...types].sort(),expected.sort());
 for(const fragment of regional.diagnostics().fragments)assert.equal(fragment.biome,biome,'Sky and lower fragments inherit the region');
 vegetationCounts.set(biome,{plants,density:[...plants.values()].reduce((a,b)=>a+b,0)/landCells});
}
const plantWorld=vegetationCounts.get('EARTH'),sandWorld=vegetationCounts.get('DESERT');
for(const kind of ['tuft','bush','flower','crop','corn','wheat','pumpkin','carrot','sunflower'])assert(plantWorld.plants.has(kind),'Plant region contains '+kind);
assert(plantWorld.density>.1&&plantWorld.density<.2,'Varied planting leaves open ground');
assert(sandWorld.density>0&&sandWorld.density<plantWorld.density/4,'Desert has much sparser planting');
assert([...sandWorld.plants.keys()].every(kind=>['bush','tuft','flower'].includes(kind)),'Desert has only small plants and no trees or crops');
for(const biome of ['LAVA','ICE'])assert.equal(vegetationCounts.get(biome).plants.size,0,'Other biomes preserve their scenery');
regional.ensureAround(0,0);
const standing={pos:new THREE.Vector3(0,20,0),grounded:false};
settleStreaming(regional,standing);
let land=regional.test.islands.get(regional.getCell(0,0).islandId);
const vegetationBody=[...regional.test.islands.values()].find(b=>b.vegetation.size),plantEntry=vegetationBody.entries.find(({x,z})=>regional.getCell(x,z).vegetation);
const plantedCell=regional.getCell(plantEntry.x,plantEntry.z),plantKind=plantedCell.vegetation,batch=vegetationBody.vegetation.get(plantKind);
assert(batch.isInstancedMesh&&batch.parent===vegetationBody.scenery&&vegetationBody.scenery.parent===vegetationBody.root,'Plants share the drifting island transform');
assert(batch.material.vertexColors&&batch.geometry.attributes.color,'Alien colors share one batched material');
assert(vegetationBody.vegetation.size<=9,'At most one draw batch per plant kind');
assert(regional.canExcavate(plantEntry.x,plantEntry.z),'Decorative vegetation keeps mining available');
const matrix=new THREE.Matrix4();batch.getMatrixAt(0,matrix);
const firstPlant=vegetationBody.entries.find(({x,z})=>regional.getCell(x,z).vegetation===plantKind);
assert(Math.abs(matrix.elements[13]-(regional.getCell(firstPlant.x,firstPlant.z).terrainFloors-1)*.2)<1e-6,'Plants sit on actual terrain tops');
const oldCount=batch.count,sharedGeometry=batch.geometry;let sharedGeometryDisposed=false;
sharedGeometry.addEventListener('dispose',()=>sharedGeometryDisposed=true);
regional.setCell(plantEntry.x,plantEntry.z,{terrainFloors:plantedCell.terrainFloors+1});
assert.equal(regional.getCell(plantEntry.x,plantEntry.z).vegetation,null,'Terrain edits clear the affected plant');
assert.equal(vegetationBody.vegetation.get(plantKind)?.count||0,oldCount-1,'Editing refreshes the scenery batch');
assert([...vegetationBody.vegetation.values()].every(m=>m.geometry.attributes.position),'Other plants remain rendered');
const savedPlant=JSON.stringify(regional.getCell(plantEntry.x,plantEntry.z));
regional.ensureAround(1000,1000);regional.ensureAround(0,0);
assert.equal(JSON.stringify(regional.getCell(plantEntry.x,plantEntry.z)),savedPlant,'Cleared plants stay cleared after streaming');
assert.equal(sharedGeometryDisposed,false,'Eviction preserves shared vegetation geometry');
console.log('Endless planting: grass/dirt only, all crops, sparse treeless desert, visual-only instancing, terrain edits and streaming persistence passed');

land=regional.test.islands.get(regional.getCell(0,0).islandId);
regional.setCell(0,0,{terrain:'lava',terrainFloors:4});
const cap=land.surfaces.get('lava'),capMatrix=new THREE.Matrix4();
cap.mesh.getMatrixAt(cap.indices.get('0,0'),capMatrix);
assert(Math.abs(capMatrix.elements[13]+.18-.6)<1e-6,'Surface cap matches edited collision top');
let capDisposed=false;cap.mesh.addEventListener('dispose',()=>capDisposed=true);
regional.ensureAround(1000,1000);
settleStreaming(regional,{pos:new THREE.Vector3(1000,20,1000),grounded:false});
assert(capDisposed,'Streaming disposes regional surface instances');
console.log('endless biomes: broad coherent regions, all four palettes, sky inheritance, edited surfaces and GPU cleanup OK');

const styled=setup(),styledTerrain=styled.terrain;styledTerrain.activate();
const styledBody=styledTerrain.test.islands.get(styledTerrain.getCell(0,0).islandId);
for(const terrain of ['grass','water','lava','sand','snow','stone']) {
 styledTerrain.setCell(0,0,{terrain,terrainFloors:12});
 const surface=styledBody.surfaces.get(terrain),shared=styled.context.terrainTileMaterials(terrain);
 assert.equal(surface.riser.material,shared.riserMat,'Endless sides use the exact shared material');
 assert.equal(surface.mesh.material.color.getHex(),shared.topMat.color.getHex());
 assert(surface.mesh.geometry.attributes.capRequiredEdges,'Use shared detailed cap geometry');
 assert.equal(surface.mesh.geometry.attributes.capExposedEdges,surface.edges);
 const shader={uniforms:{},vertexShader:THREE.ShaderLib.lambert.vertexShader,fragmentShader:THREE.ShaderLib.lambert.fragmentShader};
 surface.mesh.material.onBeforeCompile(shader);
 assert(shader.fragmentShader.includes('diffuseColor.rgb *= capPatternTint;'),'Shared QR-like sub-tile pattern is present');
 assert(shader.fragmentShader.includes('totalEmissiveRadiance *= capPatternTint;'),'Lava pattern preserves shared emissive shading');
 const riser=new THREE.Matrix4();surface.riser.getMatrixAt(surface.indices.get('0,0'),riser);
 assert(Math.abs(riser.elements[13]+riser.elements[5]/2-(2.2-.18))<1e-6,'Sides meet the shared cap base');
}
const shaderMaterial=styledBody.surfaces.get('stone').mesh.material;
styledTerrain.setCell(1,0,{terrain:'path'});
styledTerrain.setCell(0,0,{terrain:'path'});
const pathSurface=styledBody.surfaces.get('path');
const pathLinkOffset=pathSurface.indices.get('0,0')*4;
assert.equal(pathSurface.mesh.geometry.attributes.capPathLinks,pathSurface.pathLinks);
assert.deepEqual(Array.from(pathSurface.pathLinks.array.slice(pathLinkOffset,pathLinkOffset+4)),[0,0,0,1]);
styled.context.renderVoxelTerrain=false;styled.context.renderTerrainVoxelResolution='12';
styledTerrain.tick(0,{pos:new THREE.Vector3(0,20,0),grounded:false},.6,null);
assert.equal(shaderMaterial.userData.capPattern.capPatternEnabled.value,0);
assert.equal(shaderMaterial.userData.capPattern.capPatternCells.value,12);
console.log('Endless styling: shared patterned caps, exact terrain side materials, mining alignment and live pattern settings passed');
// The same altitude/random rule and exact snow palette as Territory, batched
// with instance colors so ice variety does not add draw calls per island.
styledTerrain.ensureAround(192,-192);
const iceBody=[...styledTerrain.test.islands.values()].find(b=>b.site.biome==='ICE'&&b.surfaces.has('snow'));
assert(iceBody,'Ice region is streamed');
const iceSurface=iceBody.surfaces.get('snow'),iceColors=new Set();let blueCell;
for(const {x,z} of iceBody.entries) {
 const cell=styledTerrain.getCell(x,z,iceBody.site.sky?iceBody.site.id:undefined);
 const variant=styled.context.terrainSnowShadeVariant(styled.context.cellRand(x,z,4107),cell.terrainFloors);
 const tint=new THREE.Color();iceSurface.mesh.getColorAt(iceSurface.indices.get(x+','+z),tint);
 const actual=iceSurface.mesh.material.color.clone().multiply(tint);
 const expected=styled.context.terrainTileMaterials('snow',variant).topMat.color;
 assert(actual.toArray().every((v,i)=>Math.abs(v-expected.toArray()[i])<1e-6),'Endless ice matches the shared Territory shade');
 iceColors.add(variant);if(variant===1)blueCell={x,z};
}
assert.equal(iceColors.size,2,'Both Territory snow/ice shades appear within the ice region');
assert(blueCell);
const iceId=iceBody.site.sky?iceBody.site.id:undefined,iceIndex=iceSurface.indices.get(blueCell.x+','+blueCell.z);
styledTerrain.setCell(blueCell.x,blueCell.z,{terrainFloors:30},iceId);
const tint=new THREE.Color();iceSurface.mesh.getColorAt(iceIndex,tint);
assert.deepEqual(tint.toArray(),[1,1,1],'High peaks use the shared snow shade');
styledTerrain.setCell(blueCell.x,blueCell.z,{terrainFloors:5},iceId);
iceSurface.mesh.getColorAt(iceIndex,tint);assert(tint.b>tint.r,'Lowered ice regains its blue shade');
console.log('Endless ice: exact shared Territory snow/blue palette, altitude selection, stable variation and mining updates passed');
