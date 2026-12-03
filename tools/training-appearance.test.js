'use strict';
(async()=>{
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../vendor/three/three.r128.min.js');
const html=fs.readFileSync('index.html','utf8');
function element(){return {hidden:true,value:'',children:[],get options(){return this.children;},style:{},textContent:'',append(...items){this.children.push(...items);},add(item){this.children.push(item);},setAttribute(){},getAttribute(){},focus(){},querySelectorAll(){return [];},classList:{values:new Set(),contains(k){return this.values.has(k);},add(k){this.values.add(k);},remove(k){this.values.delete(k);},toggle(k,on){if(on)this.add(k);else this.remove(k);}}};}
const nodes=new Map();const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
const trainingEvents=[];
const document={body:element(),getElementById:get,createElement:element,createTextNode:text=>({textContent:text}),pointerLockElement:{},exitPointerLock(){this.pointerLockElement=null;},dispatchEvent(event){trainingEvents.push(event.type);if(event.type==='battlebros:training-save-appearance')event.detail.promise=Promise.resolve();}};
const materials=Object.fromEntries(['habitatShell','habitatTrim','habitatBand','habitatWindow'].map(k=>[k,new THREE.MeshBasicMaterial()]));
const facility=new THREE.Group();facility.scale.setScalar(4.5);facility.rotation.y=Math.PI/4;
const building=new THREE.Group();building.name='Training Center';facility.add(building);
const shell=new THREE.Mesh(new THREE.BoxGeometry(4.23,1.8,4.4),materials.habitatShell);building.add(shell);
const hatch=new THREE.Mesh(new THREE.BoxGeometry(2,1.48,.08),materials.habitatBand);building.add(hatch);
for(const side of [-1,1]){const panel=new THREE.Mesh(new THREE.BoxGeometry(.96,1.42,.04),materials.habitatTrim);panel.position.set(side*.5,.76,2.3);panel.userData.trainingDoorSide=side;building.add(panel);
 const handle=new THREE.Mesh(new THREE.BoxGeometry(.04,1.25,.03),materials.habitatWindow);handle.position.set(side*.09,.78,2.335);handle.userData.trainingDoorSide=side;building.add(handle);}
const worldGroup=new THREE.Group();worldGroup.add(facility);
const make=appearance=>{const root=new THREE.Group();root.add(new THREE.Mesh(new THREE.BoxGeometry(2,3,1),materials.habitatTrim));root.userData={form:appearance.form,visualVariant:appearance.variant,characterFamily:appearance.character,colors:appearance.colors};return root;};
const source=make({character:'juggernaut',form:4,variant:'lava',colors:{core:'blue',glow:'default',eye:'green'}});source.position.set(20,1,20);worldGroup.add(source);
const camera=new THREE.PerspectiveCamera(70,1,.03,1100);camera.position.set(10,3,10);
const noop=()=>{};let resumed=0,pointerLocks=0,discard=true,warnings=0;
const previewEvents=new Map(),captures=new Set();
const previewCanvas={requestPointerLock:()=>pointerLocks++,addEventListener:(name,handler)=>previewEvents.set(name,handler),setPointerCapture:id=>captures.add(id),hasPointerCapture:id=>captures.has(id),releasePointerCapture:id=>captures.delete(id)};
const context={THREE,document,CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail;}},window:{addEventListener:noop,confirm:()=>{warnings++;return discard;}},Option:function(title,value){this.value=value;this.text=title;},
 M:materials,worldGroup,trainingFacility:facility,baseBattleBroPrototype:source,persCam:camera,
 fp:{active:true,grounded:true,pos:new THREE.Vector3(),yaw:0,pitch:0},explorationActive:false,fpKeys:new Set(['w']),
 fpToolMenu:element(),renderer:{domElement:previewCanvas},BATTLEBRO_COLORS:{blue:0,green:0,black:0},
 battleBroCharacterPreviewPanel:null,lavaMonsterMovers:new Set([{root:source}]),specterMovers:new Set(),minotaurMovers:new Set(),
 createBattleBroCharacter:make,applyBattleBroColors:(root,colors)=>{root.userData.colors=colors;},
 getBoxGeometry:(...args)=>new THREE.BoxGeometry(...args),geomCache:new Map(),disposeGroup:noop,
 tickLooseRockAttachments:noop,resetTransportCube:()=>resumed++,leaveExcavation:noop,
 tickFP:noop,fpGroundYAt:()=>2.5,markCameraMoving:noop,worldToCellCoord:Math.floor,finishTerrainConsume:noop,cancelTelekineticRockThrow:noop,
 registerLavaMonsterMover:(root)=>context.lavaMonsterMovers.add({root}),registerSpecterMover:noop,registerMinotaurMover:noop};
vm.createContext(context);
vm.runInContext(html.slice(html.indexOf('  // Training-center appearance mode'),html.indexOf('  function applyLightingSettings()')),context);
const run=code=>vm.runInContext(code,context);
function point(x,y,z){facility.updateMatrixWorld(true);return facility.localToWorld(new THREE.Vector3(x,y,z));}
context.fp.pos.copy(point(0,.5,2.6));
assert(run('trainingDoorApproach(fp.pos,trainingFacility)'));
context.fp.pos.copy(point(1.5,.5,2.6));assert(!run('trainingDoorApproach(fp.pos,trainingFacility)'),'Side walls do not trigger entry');
context.fp.pos.copy(point(0,.5,2.6));context.explorationActive=true;run('tickTrainingAppearance(.05,0)');assert(!run('trainingAppearance.active'),'Endless world never enters');
context.explorationActive=false;run('tickTrainingAppearance(.05,0)');assert(run('trainingAppearance.active'));
assert.equal(document.pointerLockElement,null);assert.equal(shell.visible,true);assert.equal(context.fpKeys.size,0);
assert.equal(get('training-appearance-controls').hidden,false);assert(facility.getObjectByName('appearancePedestal'));
assert.equal(run('trainingAppearance.controls.skin.value'),'lava');
assert.equal(run('trainingAppearance.room.children.filter(mesh=>mesh.material===M.habitatShell).length'),1,'Only the floor is added; original exterior stays visible');
assert.deepEqual(Object.keys(run('trainingAppearance.controls')),['skin','core','glow','eye'],'Only skins and colors are editable');
for(let i=0;i<30;i++)run('tickTrainingAppearance(.05,1)');
assert(camera.position.distanceTo(run('trainingAppearance.end'))<1e-8,'Camera settles just inside doorway');
for(const side of [-1,1]) {
 const leaf=building.children.find(mesh=>mesh.userData.trainingDoorSide===side && mesh.geometry.parameters.width===.96);
 const handle=building.children.find(mesh=>mesh.userData.trainingDoorSide===side && mesh.geometry.parameters.width===.04);
 assert(Math.abs((leaf.position.x-handle.position.x)-side*.41)<1e-8,'Handle stays attached to sliding leaf despite cached geometry rounding');
}
const fire=(name,extra={})=>previewEvents.get(name)({pointerId:1,button:0,clientX:0,deltaY:0,deltaMode:0,preventDefault:noop,stopImmediatePropagation:noop,...extra});
const originalYaw=run('trainingAppearance.display.rotation.y');
fire('pointerdown',{clientX:100});fire('pointermove',{clientX:150});
assert.equal(run('trainingAppearance.display.rotation.y'),originalYaw+.5,'Dragging rotates the preview');
assert.equal(context.baseBattleBroPrototype.rotation.y,0,'Preview rotation preserves the world character');
fire('pointerup');assert.equal(captures.size,0,'Release clears pointer capture');
const originalDistance=camera.position.distanceTo(run('trainingAppearance.look'));
fire('wheel',{deltaY:-300});run('tickTrainingAppearance(.05,1)');
assert(camera.position.distanceTo(run('trainingAppearance.look'))<originalDistance,'Scroll up zooms in');
for(let i=0;i<20;i++)fire('wheel',{deltaY:1000});assert.equal(run('trainingAppearance.zoom'),1.05);
run('tickTrainingAppearance(.05,1)');
const zoomedOutLocal=facility.worldToLocal(camera.position.clone());
assert(zoomedOutLocal.z<2.1,'Maximum zoom stays inside the doorway with clearance');
assert(zoomedOutLocal.z>1.95,'A little zoom-out remains available');
for(let i=0;i<20;i++)fire('wheel',{deltaY:-1000});assert.equal(run('trainingAppearance.zoom'),.35);
assert(get('training-appearance-done').disabled,'Unchanged appearance cannot be saved');
const savesBefore=trainingEvents.filter(event=>event==='battlebros:training-save-appearance').length;
await get('training-appearance-done').onclick();assert.equal(trainingEvents.filter(event=>event==='battlebros:training-save-appearance').length,savesBefore,'Unchanged direct save does not request a wallet signature');
run("trainingAppearance.controls.skin.value='ice';changeTrainingAppearance()");assert(!get('training-appearance-done').disabled,'An appearance edit enables save');
run("trainingAppearance.controls.skin.value='lava';changeTrainingAppearance()");assert(get('training-appearance-done').disabled,'Reverting to the saved appearance disables save');
run("trainingAppearance.controls.skin.value='ice';changeTrainingAppearance()");
assert.equal(context.baseBattleBroPrototype.userData.characterFamily,'juggernaut');assert.equal(context.baseBattleBroPrototype.userData.form,4);
assert.equal(run('trainingAppearance.display.rotation.y'),originalYaw+.5,'Appearance changes preserve preview rotation');
assert.equal(context.baseBattleBroPrototype,source,'Skin changes preserve the existing world actor');
assert.equal(context.baseBattleBroPrototype.userData.visualVariant,'ice');assert.deepEqual(context.baseBattleBroPrototype.position,source.position,'Changing skin preserves home location');
run("trainingAppearance.controls.eye.value='blue';changeTrainingAppearance()");assert.equal(context.baseBattleBroPrototype.userData.colors.eye,'blue');
await get('training-appearance-done').onclick();assert(run('trainingAppearance.active'),'Save appearance keeps the facility open');assert(get('training-appearance-done').disabled,'A successful save disables the button again');
const savedSkin=source.userData.visualVariant;run("trainingAppearance.controls.skin.value='gem';changeTrainingAppearance()");
discard=false;get('training-appearance-cancel').onclick();assert(run('trainingAppearance.active'),'Declining the warning keeps edits open');
discard=true;get('training-appearance-cancel').onclick();assert.equal(source.userData.visualVariant,savedSkin,'Only changes after the last save are discarded');assert.equal(warnings,2);assert.equal(shell.visible,true);assert.equal(get('training-appearance-controls').hidden,true);assert.equal(resumed,2,'Training entry and exit clear any transport deployment');
assert.equal(trainingEvents[0],'battlebros:training-entered');
assert(trainingEvents.includes('battlebros:appearance-edited'));
assert.equal(trainingEvents.at(-1),'battlebros:training-exited');
assert.equal(pointerLocks,1,'Returning outside restores mouse capture after saves finish');
assert.equal(facility.getObjectByName('appearancePedestal'),undefined);
for(const mesh of building.children.filter(mesh=>mesh.userData.trainingDoorSide))
 assert(Math.abs(mesh.position.x-mesh.userData.trainingDoorSide*(mesh.geometry.parameters.width===.96?.5:.09))<1e-8,'Door and handle return to closed positions');assert(!run('trainingDoorApproach(fp.pos,trainingFacility)'),'Exit lands outside trigger');
for(let i=0;i<60;i++)run('tickTrainingAppearance(.05,3)');assert(!run('trainingAppearance.active'),'Standing outside does not re-enter');
console.log('training appearance: doorway-only home entry, smooth camera, pedestal, fixed type/form, live skin/colors, cleanup and safe exit passed');

// Real companion lifecycle on training exit must not spawn a home-world copy.
Object.assign(context,{createTransportCube:require('../assets/transport-cube'),scene:new THREE.Scene(),excavation:{equipped:'hands'}});
const toolAccess=html.indexOf('  function fpToolsAvailable()');vm.runInContext(html.slice(toolAccess,html.indexOf('  const EXCAVATION_TUNING',toolAccess)),context);
const companionStart=html.indexOf('  // ---------- transport cube ----------');
vm.runInContext(html.slice(companionStart,html.indexOf('  function fpGroundYAt(',companionStart)),context);
run('enterTrainingAppearance()');
run("trainingAppearance.controls.skin.value='lava';changeTrainingAppearance()");
run('leaveTrainingAppearance()');
assert.equal(context.baseBattleBroPrototype,source,'Training exit retains the same BattleBro');
assert.equal(run('transportCube.root'),source,'Training retains the original active home instance');
assert.equal(run('trainingAppearance.display'),null,'Training preview is removed on exit');
assert.equal(worldGroup.children.filter(child=>child.userData.characterFamily==='juggernaut').length,1,'Only the original BattleBro remains at home');

// Cancel rolls back both skin and colors without signing or replacing the live rig.
run('enterTrainingAppearance()');
const entrySkin=source.userData.visualVariant,entryColors=JSON.stringify(source.userData.colors),eventsBefore=trainingEvents.length;
run("trainingAppearance.controls.skin.value='gem';trainingAppearance.controls.eye.value='green';changeTrainingAppearance()");
get('training-appearance-cancel').onclick();
assert.equal(source.userData.visualVariant,entrySkin);assert.equal(JSON.stringify(source.userData.colors),entryColors);
assert.equal(context.baseBattleBroPrototype,source);assert(!run('trainingAppearance.active'));
assert.equal(trainingEvents.slice(eventsBefore).filter(e=>e==='battlebros:appearance-edited').length,1,'Rollback does not emit a second edit');
assert(pointerLocks>0,'Cancel immediately returns mouse capture without a wallet prompt');

// Use the real weights editor with the facility buttons and late confirmed data.
const createWeightsEditor=require('../assets/training-weights');
context.window.__battleBrosReadModel=null;context.window.__battleBrosWeightScope=null;
context.window.battleBrosTrainingWeights=createWeightsEditor({document,
 getSelection:()=>({model:context.window.__battleBrosReadModel,scope:context.window.__battleBrosWeightScope}),
 onValidity:valid=>get('training-weights-save').disabled=!valid});
run('enterTrainingAppearance()');assert(get('training-weights-save').disabled,'Save waits for a confirmed BRO');
context.window.__battleBrosReadModel={identity:{tokenId:1n,hatched:true},training:{weightsBps:{attack:3334n,defend:3333n,counter:3333n}}};
context.window.__battleBrosWeightScope={chainId:'31337',deploymentId:'0xabc'};
context.window.battleBrosTrainingWeights.refreshEligibility(context.window.__battleBrosReadModel);
assert(!get('training-weights-save').disabled,'Save weights activates when confirmed data arrives');
assert(!get('battlebro-training-editor').hidden);assert(get('battlebro-defense-section').hidden);
const trainingInputs=get('battlebro-training-editor').children.filter(el=>el.children.length).map(el=>el.children[0]);
trainingInputs[0].value='40';trainingInputs[0].oninput();assert(get('training-appearance-done').disabled,'Training weights alone do not enable appearance save');
const weightSaves=[];context.window.battleBrosSaveWeights=async request=>{weightSaves.push(request);};
const appearanceSaves=trainingEvents.filter(event=>event==='battlebros:training-save-appearance').length;
await get('training-weights-save').onclick();
assert.equal(weightSaves.length,1);assert.deepEqual(weightSaves[0].groups,['training']);assert.deepEqual(Object.keys(weightSaves[0].values),['training']);
assert.equal(weightSaves[0].values.training.attack,'4000');assert.equal(weightSaves[0].values.training.counter,'2667');
assert.equal(trainingEvents.filter(event=>event==='battlebros:training-save-appearance').length,appearanceSaves,'Saving weights does not save appearance');
assert(run('trainingAppearance.active'),'Saving weights keeps the facility open');
assert(!get('training-weights-save').disabled,'Save is available again after submission');
context.window.battleBrosTrainingWeights.request=()=>({groups:['defense'],values:{defense:{}}});
await get('training-weights-save').onclick();assert.equal(weightSaves.length,1,'Facility save handler rejects defense requests');
get('training-appearance-cancel').onclick();assert(get('battlebro-training-editor').hidden);
console.log('Training facility weights: late data recovery, enabled save button, training-only payload and defense rejection passed');

const recoveredSkin=source.userData.visualVariant;
const acceptedSkin=recoveredSkin==='lava'?'ice':'lava';
const {eye='default',core='default',glow='default'}=source.userData.colors??{};
context.window.battleBrosAcceptedAppearance=()=>({v:1,skin:acceptedSkin,colors:{eye,core,glow}});
run('enterTrainingAppearance()');
assert(!get('training-appearance-done').disabled,'A previously recovered draft can be saved without making another edit');
run('leaveTrainingAppearance(false)');
assert.equal(source.userData.visualVariant,recoveredSkin,'Interrupting training keeps the draft');
run('enterTrainingAppearance()');
get('training-appearance-cancel').onclick();
assert.equal(source.userData.visualVariant,acceptedSkin,'Explicitly discarding the recovered draft restores the accepted appearance');
run('enterTrainingAppearance()');
assert(get('training-appearance-done').disabled,'Matching appearance values are clean regardless of key order');
get('training-appearance-cancel').onclick();
})().catch(error=>{console.error(error);process.exitCode=1;});
