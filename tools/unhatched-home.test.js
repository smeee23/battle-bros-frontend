'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../vendor/three/three.r128.min.js');
const hatch=require('../assets/unhatched-home.js'),transport=require('../assets/transport-cube.js');
const checklist=require('../assets/hatch-home.js');
const element=()=>({hidden:true,value:'',textContent:'',listeners:{},children:[],dataset:{},classList:new Set(),
 append(...children){this.children.push(...children);},setAttribute(){},addEventListener(name,fn){this.listeners[name]=fn;},
 focus(){this.focused=true;},scrollIntoView(){}});
const controls={section:element(),name:element(),character:element(),weights:[element(),element(),element()],status:element()};
const values=new Map(),group=new THREE.Group(),modes=[];
let home=true,ground=2,created=0;
const boxCache=new Map();
const box=(...args)=>{const key=args.join(',');if(!boxCache.has(key))boxCache.set(key,new THREE.BoxGeometry(...args));return boxCache.get(key);};
const controller=hatch.create(THREE,{controls,group,storage:{getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)},
 makeCube:()=>{created++;return transport.createModel(THREE,box);},characterSize:()=>5,
 isHome:()=>home,center:()=>({x:0,z:0,cellX:24.5,cellZ:24.5}),ground:()=>ground,onModeChange:active=>modes.push(active)});
const scope={chainId:'31337',deploymentId:'0x'+'a'.repeat(40)};
const model={identity:{tokenId:7n,hatched:false,active:true}};
controller.update(null,scope);assert(!controller.active);assert.equal(created,0);
controller.update(model,scope);
assert(controller.active);assert(!controls.section.hidden);assert.equal(created,1);
const cube=controller.cube,bounds=new THREE.Box3().setFromObject(cube),size=bounds.getSize(new THREE.Vector3());
assert(size.x>=5-1e-6&&size.y>=4.8,'Cube contains a full-sized character');
assert(Math.abs(bounds.min.y-ground)<1e-6,'Cube rests above existing terrain without modifying it');
assert.equal(cube.position.x,0);assert.equal(cube.position.z,0);
assert.equal(cube.children[0].material.color.getHex(),0x582d80,'Distinct violet shell');
assert.equal(cube.children[2].material.color.getHex(),0xff3030,'Red seam');
assert.equal(cube.children[2].material.emissive.getHex(),0xff0808,'Red glow');
controller.tick(.5);const bright=cube.children[2].material.emissiveIntensity;
controller.tick(1.5);assert(cube.children[2].material.emissiveIntensity<bright,'Light fades smoothly');
controller.tick(2.5);assert.equal(cube.children[2].material.emissiveIntensity,bright,'Pulse repeats every two seconds');
assert(controller.occupies(24,24));assert(!controller.occupies(10,10),'Building outside cube remains available');
assert.match(controls.status.textContent,/Enter a name/);
controls.name.value='Nova 🌙';controls.character.value='specter';
controls.weights.forEach((input,i)=>input.value=['40','35','25'][i]);controls.name.listeners.input();
assert.deepEqual(hatch.weights(controller.getDraft().weights),[4000,3500,2500]);
assert.equal(controller.getDraft().character,'specter');assert.match(controls.status.textContent,/ready/);
assert(controller.active,'Entering choices never hatches locally');
controls.weights[0].value='90';controls.weights[0].listeners.input();assert.match(controls.status.textContent,/total 100%/);
assert.equal(hatch.weights(['33.333','33.33','33.34']),null);
assert.equal(hatch.weights(['-1','51','50']),null);
assert.equal(hatch.weights(['1e2','0','0']),null);
assert.match(hatch.validate({name:'🌙'.repeat(33),character:'specter',weights:['100','0','0']}),/128/);
controls.weights[0].value='40';controls.weights[0].listeners.input();
controller.update(model,scope);assert.equal(created,1);assert.deepEqual(modes,[true],'Repeated publications do not recreate the actor/cube');
controller.update(null,scope);assert(controller.active,'Read errors do not unlock travel');
home=false;controller.refresh();assert(!cube.visible);assert(!controller.occupies(24,24));
home=true;ground=3;controller.refresh();assert(cube.visible);assert.equal(created,1);
assert(Math.abs(new THREE.Box3().setFromObject(cube).min.y-ground)<1e-6,'World rebuilds reposition the same cube');
controller.update({identity:{...model.identity,tokenId:8n}},scope);assert.equal(controls.name.value,'','Separate NFT drafts');
controller.update(model,scope);assert.equal(controls.name.value,'Nova 🌙');assert.equal(controls.character.value,'specter');
controller.update({...model,identity:{...model.identity,hatched:true}},scope);
assert(!controller.active);assert(controls.section.hidden);assert(!cube.visible);assert.deepEqual(modes,[true,false]);

// Execute production entry guards, collision and safe walk spawning.
const html=fs.readFileSync('index.html','utf8');
assert.match(html,/<details[^>]+id="bro-needs-controls"[^>]*>\s*<summary>Needs<\/summary>\s*<article[^>]+id="unhatched-home-controls"/);
assert.match(html,/<section id="need-review-popup"[^>]+role="dialog"/);
const section=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const context=vm.createContext({THREE,unhatchedHome:controller,explorationActive:false,
 homeFPTerrain:{worldToCell:(x,z)=>({x:Math.floor(x),z:Math.floor(z)}),groundYAt:()=>3.6},
 trainingFacilityOccupiesCell:(x,z)=>x===-10&&z===-10,
 fp:{active:true,pos:new THREE.Vector3(0,3.6,0),vy:0},fpEyeHeight:()=>.6});
vm.runInContext(section('  function isHomeBroUnhatched()', '  function setupUnhatchedHome()'),context);
controller.update(model,scope);
assert(context.unhatchedHomeBlocksBody(0,0,3,4));assert(context.unhatchedHomeBlocksBody(-10,-10,3,4));
assert(!context.unhatchedHomeBlocksBody(10,10,3,4));
context.placeOutsideUnhatchedCube();assert(context.fp.pos.length()>5,'Walk mode never spawns trapped inside the cube');
for(const [start,end,name,args] of [
 ['  function enterTrainingAppearance()', '  function leaveTrainingAppearance(', 'enterTrainingAppearance',[]],
 ['  function throwTransportCube()', '  function tickTransportCube(', 'throwTransportCube',[]],
 ['  function enterFlightMode(', '  function exitFlightMode(', 'enterFlightMode',[]],
 ['  function enterBattleArena()', '  function exitBattleArena()', 'enterBattleArena',[]],
]){
 vm.runInContext(section(start,end),context);
 const result=context[name](...args);
 if(result?.then)result.then(value=>assert.equal(value,false));else assert.equal(result,false,name+' is blocked');
}
let destination;
Object.assign(context,{cameraMode:'perspective',flight:{active:false},persCam:{},
 perspBtn:{classList:{toggle(){},remove(){}},setAttribute(){}},
 enterFP:opts=>{destination=opts.world;},syncImmersiveReadOnlyState(){},onResize(){}});
vm.runInContext(section('  function setCameraMode(', '  // ---------- exploration terrain ----------'),context);
context.setCameraMode('fp',{world:'other'});
assert.equal(destination,'other','The view menu can start Endless Walk before hatching');
assert.equal(context.setCameraMode('flight'),false,'The view menu still gates flight');
controller.update({identity:{...model.identity,hatched:true}},scope);
assert(!context.unhatchedHomeBlocksBody(0,0,3,4));
assert(!context.unhatchedHomeBlocksBody(-10,-10,3,4),'Training collision unlocks on a confirmed hatch');

// Exercise the production scene bridge: the existing actor is parked, not cloned.
const nodes=new Map(),node=id=>{
 if(!nodes.has(id)){const item=element();item.classList.remove=name=>item.classList.delete(name);nodes.set(id,item);}
 return nodes.get(id);
};
const sceneGroup=new THREE.Group(),actor=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.MeshBasicMaterial());
actor.userData.looseRocks={orbitField:new THREE.Group()};sceneGroup.add(actor,actor.userData.looseRocks.orbitField);
let paused=0,bound=0;
const homeCells=new Map();
const homeDrafts=new Map();
const homeCell=(x,z)=>homeCells.get(`${x},${z}`)??{terrain:'stone',kind:null};
Object.assign(context,{window:{battleBrosWorldBridge:{currentTarget:()=>({kind:'home',id:'7'}),matches:target=>target.id==='7'&&!context.explorationActive}},
 document:{getElementById:node,querySelector:node,createElement:element,body:{classList:{toggle(){}}},addEventListener(){},dispatchEvent(){}},
 requestAnimationFrame:fn=>fn(),CustomEvent:class{},isOutsideHomeGrid:(x,z)=>x<0||z<0||x>=50||z>=50,
 localStorage:{getItem:key=>homeDrafts.get(key),setItem:(key,value)=>homeDrafts.set(key,value)},BattleBrosHatchHome:checklist,BattleBrosUnhatchedHome:hatch,createTransportCube:transport,
 worldGroup:sceneGroup,baseBattleBroPrototype:actor,getBoxGeometry:box,GRID:50,
 tilePos:(x,z)=>({x:x-24.5,z:z-24.5}),getWorldCell:homeCell,battleBroGroundHeight:()=>2,
 battleArenaView:{active:false},trainingAppearance:{active:false},flight:{active:false},fpKeys:new Set(),
 transportHomePlacement:null,activeFPTerrain:()=>context.homeFPTerrain,
 selectedBroDefendsTerritory:()=>false,battleBroFamily:()=> 'monsters',
 resetTransportCube(){},pauseTransportBattleBro(){paused++;},bindTransportBattleBro(){bound++;}});
vm.runInContext(section('  function restoreHomeTransportBattleBro()', '  function pauseTransportBattleBro('),context);
vm.runInContext(section('  function setupUnhatchedHome()', '  // -------- boot --------'),context);
vm.runInContext(fs.readFileSync('assets/astronaut-guide.js','utf8'),context);
let portraits=0;
node('need-review-astronaut').getContext=()=>({drawImage(){portraits++;}});
Object.assign(context,{THUMB_SIZE:96,ensureThumbRenderer:()=>({
 domElement:{width:96,height:96},setSize(){},render(scene){assert.equal(scene.children[0].children.length,8);},
})});
context.setupUnhatchedHome();context.window.updateUnhatchedHome(model,scope);
const reviewButton=node('hatch-review-open'),popup=node('need-review-popup');
reviewButton.listeners.click();
assert(!popup.hidden);assert(!node('hatch-review-details').hidden);assert.equal(portraits,1);
const highlight='tutorial-toolbar-target',tutorialRows=node('hatch-home-steps').children;
for(const [index,id] of [[1,'terrain'],[2,'plants'],[3,'infra'],[4,'build'],[5,'farm'],[6,'world']]){
 const target=node(id==='world'?'world-menu-btn':'#toolbar .tool-group-btn[data-group="'+id+'"]');
 tutorialRows[index].listeners.pointerenter();
 assert(target.classList.has(highlight));assert.equal(node('hatch-home-instruction').textContent,checklist.steps[index][1]);
 tutorialRows[index].listeners.pointerleave();assert(!target.classList.has(highlight));
}
tutorialRows[6].children[0].listeners.focus();assert(node('world-menu-btn').classList.has(highlight));
popup.listeners.keydown({key:'Escape',stopPropagation(){}});
assert(popup.hidden);assert(reviewButton.focused);assert(!node('world-menu-btn').classList.has(highlight));
reviewButton.listeners.click();assert.equal(portraits,1,'Reopening reuses the portrait');
assert.equal(actor.parent,null);assert(!actor.visible);assert(!actor.userData.looseRocks.orbitField.visible);assert.equal(paused,1);
context.window.updateUnhatchedHome(model,scope);assert.equal(paused,1,'Refresh does not repeatedly reset animations');
context.window.updateUnhatchedHome({identity:{...model.identity,hatched:true}},scope);
assert.equal(actor.parent,sceneGroup);assert(actor.visible);assert(actor.userData.looseRocks.orbitField.visible);assert.equal(bound,1);
assert(node('unhatched-home-controls').hidden);
assert(popup.hidden,'A confirmed hatch closes the tutorial');

context.explorationActive=true;
context.transportHomePlacement={root:actor,position:new THREE.Vector3(2,3,4),yaw:.5};
actor.position.set(200,20,100);
context.window.updateUnhatchedHome(model,scope);
assert(context.explorationActive,'An unhatched selection keeps the player in Endless');
assert(!context.window.unhatchedHomeOccupiesCell(24,24),'The incubation cube protects cells at Home');
context.window.updateUnhatchedHome({identity:{...model.identity,hatched:true}},scope);
assert.equal(actor.parent,null,'An update confirming hatch while away defers Home placement');
assert.equal(bound,1);
context.explorationActive=false;context.restoreHomeTransportBattleBro();
assert.equal(actor.parent,sceneGroup);
assert.deepEqual(actor.position.toArray(),[2,3.6,4]);
assert.equal(actor.rotation.y,.5);
assert.equal(bound,2);

function place(x,z,kind,options={}){homeCells.set(`${x},${z}`,{kind,terrain:'stone',...options});}
function fenceRun([x,z],[endX,endZ]){
 const side=x===endX?'center-z':'center-x';
 const dx=Math.sign(endX-x),dz=Math.sign(endZ-z);
 while(true){
  const cell=homeCell(x,z);
  if(cell.kind)place(x,z,cell.kind,{...cell,extras:[...(cell.extras??[]),{kind:'fence',fenceSide:side}]});
  else place(x,z,'fence',{fenceSide:side});
  if(x===endX&&z===endZ)break;
  x+=dx;z+=dz;
 }
}
function loop(corners){corners.forEach((corner,i)=>fenceRun(corner,corners[(i+1)%corners.length]));}
const stage=(extra={})=>checklist.evaluate({size:50,getCell:homeCell,blocksSpawn:()=>false,core:true,terrain:true,...extra});
assert.equal(stage({core:false}),0);assert.equal(stage({terrain:false}),1);assert.equal(stage(),2);
place(9,9,'tree');
fenceRun([1,1],[7,1]);fenceRun([7,1],[7,7]);fenceRun([7,7],[1,7]);
assert.equal(stage(),3,'Three sides leave an opening');
fenceRun([1,7],[1,1]);
assert.equal(stage(),4,'Centered fences and corner extras enclose the 36-square minimum');
assert.equal(stage({blocksSpawn:(x,z)=>x===2&&z===2}),3,'The incubation footprint stays outside');
place(2,2,'house',{buildingType:'transporter'});assert.equal(stage(),4);
place(2,2,'house',{buildingType:'habitat'});assert.equal(stage(),5);
place(8,8,'corn');assert.equal(stage(),5,'Food outside the fence does not feed the researchers');
place(3,3,'carrot');assert.equal(stage(),6);
place(2,1,'fence',{fenceSide:'center-x',terrain:'path'});
assert.equal(stage(),3,'A road gate leaves an opening');
place(2,1,'fence',{fenceSide:'center-x'});

context.window.updateUnhatchedHome(model,scope);
const briefing=context.window.battleBrosHatchHome;
assert.equal(briefing.readyDraft('7',true),null);
briefing.updateCore({tokenId:'8',hasCore:true});assert.match(node('hatch-home-instruction').textContent,/sky island/);
briefing.updateCore({tokenId:'7',hasCore:true});assert.match(node('hatch-home-instruction').textContent,/Back in a building view/);
briefing.recordTerrain(2,5);
assert.match(node('hatch-home-instruction').textContent,/Home world and choose Save world/);
context.window.battleBrosHatchHomeSaved=tokenId=>tokenId==='7';
briefing.refreshChecklist();assert.match(node('hatch-home-instruction').textContent,/Enter a name/);
node('hatch-name').value='Nova';node('hatch-name').listeners.input();
context.window.battleBrosHatchYield=()=>({available:'0.001',required:'0.0019',enough:false});
briefing.refreshChecklist();assert.match(node('hatch-home-instruction').textContent,/incubator needs a little more time/);
assert.equal(node('hatch-yield-status').textContent,'Available yield 0.001 stETH · Required 0.0019 stETH');
context.window.battleBrosSaveHatchHomeDraft=tokenId=>tokenId==='7';
node('hatch-save-draft').listeners.click();
assert.match(node('hatch-local-save-status').textContent,/Draft saved on this device/);
assert([...homeDrafts.values()].some(value=>JSON.parse(value).name==='Nova'));
assert([...homeDrafts.values()].some(value=>JSON.parse(value).terrain===true));
context.window.battleBrosHatchYield=()=>({available:'0.0019',required:'0.0019',enough:true});
briefing.refreshChecklist();assert.match(node('hatch-home-instruction').textContent,/Choose Hatch/);
assert.equal(briefing.readyDraft('7',true).name,'Nova');
assert.equal(briefing.readyDraft('8',true),null,'The checklist belongs to the open BRO');
homeCells.delete('2,1');assert.equal(briefing.readyDraft('7',true),null,'Submission rechecks a just-removed fence segment');

function checkNeedHome(level){
 const cells=[...homeCells].map(([key,cell])=>[
  ...key.split(',').map(Number),cell.terrain,cell.kind,1,cell.buildingType??null,1,cell.fenceSide??null,
  cell.extras?.map(extra=>({k:extra.kind,s:extra.fenceSide,f:1}))??null,null,cell.appearance??null
 ]);
 return checklist.evaluateNeedHome({gridSize:50,cells},level);
}
homeCells.clear();
loop([[1,1],[7,1],[7,7],[1,7]]);
place(2,2,'house',{buildingType:'habitat'});place(3,2,'wheat');
assert.equal(checkNeedHome('1').ready,true,'Level 1 shares the hatch enclosure and structure checks');
assert.equal(checkNeedHome('2').ready,false,'Requirements increase at the confirmed BRO level');
homeCells.clear();
loop([[1,1],[11,1],[11,11],[1,11]]);
for(let x=2;x<=4;x++)place(x,2,'house',{buildingType:'tower'});
for(let x=2;x<=6;x++)place(x,3,'carrot');
place(2,4,'house',{buildingType:'air-command'});
place(12,3,'voxel-build',{appearance:{voxelBuildId:'crystal-mining-rig'}});
assert.equal(checkNeedHome('3').ready,true,'Air Command counts inside the enclosure');
assert.equal(checkNeedHome('5').ready,false,'A weapons platform outside the enclosure does not satisfy Level 5');
place(3,4,'voxel-build',{appearance:{voxelBuildId:'crystal-mining-rig'}});
assert.equal(checkNeedHome('5').ready,true);
homeCells.delete('2,1');
assert.equal(checkNeedHome('5').ready,false,'An opening fails the same perimeter check as hatching');

homeCells.clear();place(9,9,'flower');
loop([[1,1],[9,1],[9,5],[5,5],[5,9],[1,9]]);
place(2,2,'house',{buildingType:'tower'});place(2,6,'wheat');assert.equal(stage(),6,'An irregular enclosure can contain both required placements');
for(const [area,corners,expected] of [
 [35,[[1,1],[6,1],[6,8],[1,8]],3],
 [500,[[1,1],[26,1],[26,21],[1,21]],4],
 [501,[[1,1],[26,1],[26,21],[2,21],[2,22],[1,22]],3],
]){
 homeCells.clear();place(9,9,'bush');loop(corners);assert.equal(stage(),expected,`Enclosure of ${area} squares`);
}
homeCells.clear();place(9,9,'tuft');loop([[1,1],[7,1],[7,7],[1,7]]);loop([[9,1],[15,1],[15,7],[9,7]]);
place(2,2,'house',{buildingType:'tower'});place(10,2,'crop');assert.equal(stage(),5,'Housing and crop must share an enclosure');

// The testing button can preview without S3, while publications remain authoritative on exit.
const preview=hatch.create(THREE,{group:new THREE.Group(),makeCube:()=>transport.createModel(THREE,box),
 isHome:()=>true,center:()=>({x:0,z:0,cellX:0,cellZ:0}),ground:()=>0,onModeChange(){}});
preview.setPreview(true);assert(preview.active&&preview.previewing,'Preview needs no publication or wallet');
preview.setPreview(false);assert(!preview.active&&!preview.previewing,'Exit restores the original no-publication state');
preview.update(model,scope);preview.setPreview(true);
preview.update({identity:{...model.identity,hatched:true}},scope);
assert(preview.active,'A refresh cannot unexpectedly dismiss an active preview');
preview.setPreview(false);assert(!preview.active,'Exit uses the latest confirmed publication');
preview.setPreview(true);preview.update(model,scope);preview.setPreview(false);
assert(preview.active&&!preview.previewing,'Exiting preview never bypasses a real unhatched record');
assert.equal(model.identity.hatched,false,'Preview never mutates published data');
console.log('Unhatched Home: cube lifecycle, drafts, Endless access, safe Home return, and flight/training guards passed.');
