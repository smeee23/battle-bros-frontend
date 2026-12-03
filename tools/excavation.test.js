'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../vendor/three/three.r128.min.js');
const html=fs.readFileSync('index.html','utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const elements=new Map(),world=Array.from({length:20},()=>Array.from({length:20},()=>({terrain:'stone',terrainFloors:1})));
function element(id){
  if(!elements.has(id))elements.set(id,{id,hidden:true,children:[],dataset:{},attributes:{},
    addEventListener(){},setAttribute(name,value){this.attributes[name]=value;},
    appendChild(child){this.children.push(child);},
    querySelectorAll(selector){
      const buttons=id==='fp-tool-menu'?element('fp-tool-options').children:this.children;
      return selector.includes(':not(:disabled)')?buttons.filter(button=>!button.disabled):buttons;
    },
    querySelector(selector){
      const tool=selector.match(/data-tool="([^"]+)"/)?.[1];
      return this.querySelectorAll(selector).find(button=>tool?button.dataset.tool===tool:button.attributes['aria-pressed']==='true');
    }});
  return elements.get(id);
}
const palette=new THREE.MeshLambertMaterial({color:0x888888});
const fp={active:true,pos:new THREE.Vector3(.5,.48,1.6),grounded:true,yaw:0};
const camera=new THREE.PerspectiveCamera();camera.position.copy(fp.pos);
const mutations=[],sounds=[],locks=new Map();let cubeThrows=0;
const height=(x,z)=>((world[x]?.[z]?.terrainFloors??1)-1)*.2;
const terrain={getCell:(x,z)=>world[x]?.[z],
  setCell(x,z,opts){mutations.push({x,z,opts});world[x][z]={...opts};return true;},
  worldToCell:(x,z)=>({x:Math.floor(x+10),z:Math.floor(z+10)}),
  cellToWorld:(x,z)=>({x:x-9.5,z:z-9.5}),
  groundYAt:(x,z)=>height(Math.floor(x+10),Math.floor(z+10)),
  canExcavate(x,z){const cell=world[x]?.[z];return x>=1&&z>=1&&x<19&&z<19&&!(x===2&&z===2)
    &&!locks.has(x+','+z)&&!!cell&&!cell.kind&&!cell.buildingType&&!cell.extras?.length
    &&['grass','dirt','stone','rock','sand','snow','plant'].includes(cell.terrain);}};
let random=.5;
const math=Object.create(Math);math.random=()=>random;
const handlers={},fpKeys=new Set();
const dom={pointerLockElement:null,exitPointerLock(){this.pointerLockElement=null;},
  addEventListener(){},createElement:tagName=>({tagName,children:[],dataset:{},attributes:{},appendChild(child){this.children.push(child);},setAttribute(name,value){this.attributes[name]=value;},focus(){dom.activeElement=this;},blur(){dom.activeElement=null;},addEventListener(name,fn){this[name==='click'?'clickHandler':name]=fn;},click(){if(!this.disabled)this.clickHandler?.();}}),
  getElementById:element,querySelectorAll:()=>element('fp-tool-options').children};
const renderer={domElement:{addEventListener(name,fn){handlers['canvas'+name]=fn;},requestPointerLock(){dom.pointerLockElement=this;}}};
const thumbnails=[];
const context=vm.createContext({THREE,Math:math,setTimeout:fn=>fn(),buildToolThumb:(tool,canvas)=>thumbnails.push({tool,canvas}),world,GRID:20,TILE:1,TOP_H:.18,DIRT_H:.5,BUILDABLE_LAND_Y_OFFSET:-.18,
  baseBattleBroPrototype:new THREE.Group(),BATTLEBRO_COLORS:{violet:0x8b5cf6,black:0x000000},
  ROCK_BATTLEBRO_M:{lava:{core:{color:new THREE.Color(0xff3810)}},ice:{core:{color:new THREE.Color(0x4c9fba)}}},
  BASE_TERRAIN:'stone',MIN_HOME_TERRAIN_LEVEL:-2,MAX_TERRAIN_FLOORS:64,HOME_GRID_MAX:256,explorationActive:true,trainingAppearance:{active:false},throwTransportCube:()=>cubeThrows++,fp,FP_EYE_H:.3,fpEyeHeight:()=>context.FP_EYE_H,persCam:camera,scene:new THREE.Scene(),battleBroGroundHeight:height,
  terrainConsumeLocks:locks,lavaMonsterMovers:[],explorationTerrain:terrain,
  setCell:terrain.setCell,worldToCellCoord:v=>Math.floor(v+10),tilePos:terrain.cellToWorld,
  normalizeAppearance:value=>value?.bodyColor?{bodyColor:value.bodyColor}:null,
  stargateTerrainLevel:()=>0,trainingFacilityTerrainCell:(x,z)=>x===2&&z===2,
  canMutateActiveColony:()=>true,battleArenaView:{active:false},trainingFacilityOccupiesCell:(x,z)=>x===2&&z===2,markCameraMoving(){},
  getBoxGeometry:(...args)=>new THREE.BoxGeometry(...args),terrainVoxelMaterials:()=>({low:palette}),playSfx(group){sounds.push(group);},
  escapeFP(){context.api.toggleFPToolMenu(false);fp.active=false;dom.exitPointerLock();},
  fpKeys,renderer,document:dom,window:{battleBrosMessages:require('../assets/game-messages')(),addEventListener(name,fn){handlers[name]=fn;}}});
vm.runInContext(section('  function terrainRiseForLevel(', '  function materialHex(')
  +section('  function defaultCell()', '  function cloneExtras(')
  +section('  const sharedDefaultTerrainCell', '  function ensureWorldCell(')
  +section('  function serializeCell(', '  function isHomeBorderCell(')
  +section('  function validateWorld(', '  // Strip markdown fences')
  +section('  function cellPatchFromEntry(', '  function applyStatePatch(')
  +section('  const homeFPTerrain =', '  const fpJourney ='),context);
vm.runInContext(html.slice(html.indexOf('  // ---------- frontend excavation ----------'),html.indexOf('  // ---------- first-person walk ----------'))+
  '\nthis.api={excavation,validExcavationCell,createExcavationVisuals,equipExcavationTool,pickExcavationTarget,startExcavationSwing,tickExcavationSwing,tickExcavation,leaveExcavation,updateExcavationAxePose,rollExcavationCore,toggleFPToolMenu,syncFPTools};',context);
context.battleBrosMessages=context.window.battleBrosMessages;
const {excavation:e,validExcavationCell:valid,createExcavationVisuals:create,equipExcavationTool:equip,
  pickExcavationTarget:pick,startExcavationSwing:start,tickExcavationSwing:tick,
  leaveExcavation:leave,toggleFPToolMenu:menu}=context.api;
const aim=(x,z)=>{camera.lookAt(x-9.5,height(x,z),z-9.5);camera.updateMatrixWorld();};
const skyIslandId='0,0:sky';
function aimAtSkyIsland(){
  terrain.nearbyColumns=()=>[{x:10,z:10,islandId:skyIslandId,cell:world[10][10],wx:.5,wz:.5,y:height(10,10),minY:-.68}];
  aim(10,10);
}
create();assert(!e.tool,'No scanner is created');
const options=element('fp-tool-options').children;
assert.equal(options.length,5,'The menu includes a context-sensitive Core tool');
assert(element('fp-tool-menu').querySelector('button[data-tool="feed-core"]').hidden,'Core stays hidden without an active feeding');
assert.equal(options[2].dataset.tool,'transport-cube');
equip('transport-cube');assert.equal(e.equipped,'transport-cube');
equip('hands');
assert.equal(options[0].children[0].textContent,'None');
assert(!options[0].children.some(child=>child.tagName==='canvas'),'None has no thumbnail');
assert.equal(thumbnails.length,3);
assert.equal(thumbnails[0].tool.kind,'walking-axe');
assert.equal(thumbnails[0].canvas,options[1].children[0],'Axe uses the shared toolbar thumbnail renderer');
assert.equal(thumbnails[1].tool.kind,'transport-cube');
assert.equal(thumbnails[1].canvas,options[2].children[0],'Transport cube uses the shared toolbar thumbnail renderer');
assert.equal(thumbnails[2].tool.kind,'walking-raiser');
assert.equal(options[3].dataset.tool,'raiser');
menu(true);assert.equal(element('fp-tool-menu').hidden,false);menu(false);assert.equal(element('fp-tool-menu').hidden,true);
const press=(key,code='')=>handlers.keydown({key,code,preventDefault(){},stopImmediatePropagation(){}});
fpKeys.add('w');press('q');
assert.equal(element('fp-tool-menu').hidden,false,'Q opens menu even without a physical key code');
assert.equal(dom.pointerLockElement,null,'Menu releases mouse pointer');
assert.equal(fpKeys.size,0,'Opening menu stops held movement');
press('Tab');assert.equal(dom.activeElement.dataset.tool,'axe');
press('Enter');assert.equal(e.equipped,'axe');
assert.equal(element('fp-tool-menu').hidden,true,'Selecting tool closes menu');
assert.equal(dom.pointerLockElement,renderer.domElement,'Selection restores mouse look');
press('q','KeyQ');press('Escape');assert(element('fp-tool-menu').hidden && !fp.active,'Escape exits walk with menu open');assert.equal(dom.pointerLockElement,null);fp.active=true;
equip('hands');
world[10][10].terrainFloors=3;assert(valid(10,10));
for(const [x,z] of [[0,10],[19,10],[-1,2],[2,2]])assert(!valid(x,z));
for(const kind of ['water','lava','path']){world[10][10].terrain=kind;assert(!valid(10,10));}world[10][10].terrain='stone';
world[10][10].kind='house';assert(!valid(10,10));delete world[10][10].kind;
locks.set('10,10',{});assert(!valid(10,10));locks.clear();
aim(10,10);assert(!start(),'Hands cannot dig');equip('axe');assert.equal(e.active,true);assert.equal(pick().x,10);
context.api.tickExcavation(0);
assert.equal(context.battleBrosMessages.current.title,'Axe equipped · Dig on sky islands for Cores');
random=0;
assert(start());assert(!start(),'One swing at a time');tick(.29);assert.equal(world[10][10].terrainFloors,3);
tick(.02);assert.equal(world[10][10].terrainFloors,2);assert.equal(e.coreCount,0,'Regular islands never award Cores');
assert.equal(context.window.battleBrosMessages.current.text,'Layer broken');
tick(.5);assert.equal(mutations.length,1);
context.baseBattleBroPrototype.userData={visualVariant:'ice',colors:{core:'violet'}};
random=.249;aimAtSkyIsland();assert(start());tick(.31);
assert.equal(world[10][10].terrainFloors,1);assert.equal(e.coreCount,1,'A successful sky-island roll awards a Core immediately');
assert.equal(e.core.material.color.getHex(),0x8b5cf6,'The reward matches the selected BRO’s core color');
assert.equal(e.core.material.emissive.getHex(),0x8b5cf6);
assert.equal(element('excavation-core-count').textContent,'1','Inventory shows one Core total');
assert.match(context.window.battleBrosMessages.current.text,/Core collected · 1 this session/);
assert.equal(e.coreAge,0);tick(.5);
random=.25;world[10][10].terrainFloors=2;aim(10,10);assert(start());tick(.31);
assert.equal(e.coreCount,1,'A sky-island roll at the 25% boundary does not award a Core');
assert.match(context.battleBrosMessages.current.text,/Core collected · 1 this session/,'Another dig keeps the pickup visible');
context.battleBrosMessages.tick(3);
assert.equal(context.battleBrosMessages.current.text,'Layer broken · Keep digging for Cores');
tick(.5);delete terrain.nearbyColumns;
aim(10,10);assert(start(),'Base layer can be struck');tick(.7);
assert.equal(world[10][10].terrainFloors,1);assert.equal(sounds.at(-1),'ripple');
world[10][10].terrainFloors=3;aim(10,10);assert(start());world[10][10]={...world[10][10]};tick(.7);
assert.equal(world[10][10].terrainFloors,3,'Replaced cell cancels stale impact');
assert(start());locks.set('10,10',{});tick(.7);locks.clear();assert.equal(world[10][10].terrainFloors,3);
assert(start());equip('hands');tick(.7);assert.equal(world[10][10].terrainFloors,3,'Unequipping cancels a swing');
equip('axe');assert(start());leave();tick(.7);assert.equal(world[10][10].terrainFloors,3,'Leaving walk mode cancels a swing');
assert.equal(mutations.length,3,'Only three valid impacts changed terrain');
assert(!e.axe.visible);
random=.249;
const rewardPosition={islandId:skyIslandId,wx:.5,y:0,wz:.5};
context.baseBattleBroPrototype=new THREE.Group();
context.baseBattleBroPrototype.userData={visualVariant:'ice',colors:{core:'black'}};
assert(context.api.rollExcavationCore(rewardPosition));
assert.equal(e.core.material.color.getHex(),0x000000,'The next reward uses the newly selected BRO’s color, including black');
context.baseBattleBroPrototype.userData.colors.core='default';
assert(context.api.rollExcavationCore(rewardPosition));
assert.equal(e.core.material.color.getHex(),0x4c9fba,'Skin defaults use the BRO’s own core color');
assert.equal(element('excavation-core-count').textContent,'3');
context.isHomeBroUnhatched=()=>true;
let queuedCores=0;
context.window.battleBrosCoreInventory={collect(){queuedCores++;return {tokenId:'1',balance:'5'};}};
equip('axe');menu(true);options[2].click();
assert.equal(e.equipped,'axe','An unhatched BRO cannot equip the teleport cube from the tools menu');
assert.match(context.battleBrosMessages.current.text,/Your BRO is unhatched/);
press('2','Digit2');
assert.equal(e.equipped,'axe','The cube shortcut uses the same guard');
context.battleBrosMessages.clear('cube');
aimAtSkyIsland();assert(start());tick(.31);
assert.equal(queuedCores,1,'Mining before hatching sends the Core to the autosaved inventory');
assert.equal(context.battleBrosMessages.current.text,'Core collected for BRO #1 · 5 Core available');
assert.equal(e.core.material.color.getHex(),0xff3810,'An unhatched BRO uses the default Core color');
delete terrain.nearbyColumns;
delete context.window.battleBrosCoreInventory;
context.isHomeBroUnhatched=()=>false;
tick(.5);
random=.25;
console.log('excavation: tool menu, sky-island Core rewards and colors, protected layers and stale-hit cancellation passed');

// Home travel clears pending actions and leaves both terrain tools available.
fp.active=true;equip('axe');assert(start());context.explorationActive=false;context.api.syncFPTools(true);
assert(!element('fp-tools').hidden&&element('fp-tool-menu').hidden);
assert.equal(e.equipped,'hands');assert(!e.active&&!e.swing&&!e.axe.visible);
assert(element('excavation-hud').hidden&&element('excavation-reticle').hidden);
assert(options[2].disabled,'The Home menu displays a disabled cube button');
press('q','KeyQ');options[2].click();press('2','Digit2');equip('transport-cube');
assert.equal(e.equipped,'hands');assert(!element('fp-tool-menu').hidden,'The cube shortcut leaves the Home menu open');
press('Tab');assert.equal(dom.activeElement.dataset.tool,'axe');
press('Tab');assert.equal(dom.activeElement.dataset.tool,'raiser','Keyboard navigation skips the disabled cube');
press('Enter');assert.equal(e.equipped,'raiser');
const homeCores=e.coreCount;
world[10][10]={terrain:'stone',terrainFloors:1};aim(10,10);
assert(start());tick(.7);assert.equal(world[10][10].terrainFloors,2,'The raiser adds a Home terrain layer');
press('q','KeyQ');options[1].click();assert.equal(e.equipped,'axe');aim(10,10);
assert(start());tick(.7);assert.equal(world[10][10].terrainFloors,1,'The axe digs a Home terrain layer');
delete world[10][10]; // An untouched, sparse Home cell has no stored value yet.
fp.pos.set(.5,.48,1.1);camera.position.copy(fp.pos);
for(const level of [0,-1,-2]) {
  aim(10,10);assert(valid(10,10));assert(start());tick(.7);
  assert.equal(world[10][10].terrainFloors,level,'Each strike cuts one layer into the Home base');
  assert.equal(context.activeFPTerrain().groundYAt(.5,.5),height(10,10),'Walking ground follows the excavation');
}
aim(10,10);assert(!valid(10,10));assert(start());tick(.7);
assert.equal(world[10][10].terrainFloors,-2,'A fourth strike leaves the pit at its depth limit');
const savedPit=context.serializeCell(10,10,world[10][10]);
assert.equal(savedPit[6],1,'Saved base height remains valid in v4');
assert.equal(savedPit[10].terrainDepth,3);
assert.equal(context.validateWorld({v:4,cells:[savedPit]}),null);
assert.equal(context.cellPatchFromEntry(savedPit).terrainFloors,-2,'Loading the saved cell restores the full pit');
press('3','Digit3');fp.pos.set(.5,.48,.5);camera.position.copy(fp.pos);aim(10,10);
assert(start());tick(.7);assert.equal(world[10][10].terrainFloors,-1,'The raiser fills the pit one layer at a time');
press('1','Digit1');
world[10][10].terrainFloors=4;
fp.pos.set(.5,.9,2.5);camera.position.copy(fp.pos);aim(10,10);
assert.equal(pick(),null,'The Home axe has the same short reach as in Endless World');
fp.pos.z=1.6;camera.position.copy(fp.pos);camera.lookAt(.5,.9,.5);camera.updateMatrixWorld();
assert.equal(pick(),null,'Both worlds require aiming down with the axe');
aim(10,10);fp.grounded=false;assert.equal(pick(),null,'Both worlds require being grounded to dig');
fp.grounded=true;assert(pick());assert(start());camera.lookAt(.5,.9,4);camera.updateMatrixWorld();tick(.7);
assert.equal(world[10][10].terrainFloors,4,'The Home axe rechecks aim at impact like the Endless axe');
world[10][10].terrain='lava';aim(10,10);assert(start());tick(.7);
assert.equal(world[10][10].terrainFloors,3,'The axe can lower bare volcanic terrain as it can in Endless World');
context.window.unhatchedHomeOccupiesCell=(x,z)=>x===10&&z===10;
assert(!valid(10,10),'The hatch cube footprint is marked protected');
delete context.window.unhatchedHomeOccupiesCell;
assert.equal(e.coreCount,homeCores,'Home terrain edits do not award Cores');
press('3','Digit3');
fp.pos.set(.5,1,6.5);fp.grounded=false;camera.position.copy(fp.pos);aim(10,10);
assert(start());tick(.3);assert(e.shots.some(shot=>shot.active));
assert.equal(world[10][10].terrainFloors,3,'The ranged bolt takes time to travel in Home just as in Endless World');
tick(.4);assert.equal(world[10][10].terrainFloors,3,'The raiser leaves lava alone in both worlds');
world[10][10].terrain='stone';aim(10,10);assert(start());tick(.3);
camera.lookAt(0,10,0);camera.updateMatrixWorld();tick(.4);
assert.equal(world[10][10].terrainFloors,4,'An airborne Home shot still lands after looking away');
fp.grounded=true;world[10][10].terrainFloors=context.MAX_TERRAIN_FLOORS;
fp.pos.set(.5,height(10,10)+.3,.5);camera.position.copy(fp.pos);aim(10,10);
assert(start());tick(.7);assert.equal(world[10][10].terrainFloors,context.MAX_TERRAIN_FLOORS,'The raiser respects the Home height cap');
e.equipped='transport-cube';handlers.canvaspointerdown({button:0,preventDefault(){},stopImmediatePropagation(){}});
assert.equal(cubeThrows,0,'Home clicks cannot use a stale equipped cube');
context.api.syncFPTools();context.explorationActive=true;context.api.syncFPTools();
assert(!element('fp-tools').hidden&&!options[2].disabled,'Endless World re-enables the cube');
press('2','Digit2');assert.equal(e.equipped,'transport-cube');
handlers.canvaspointerdown({button:0,preventDefault(){},stopImmediatePropagation(){}});assert.equal(cubeThrows,1);
world[10][10]={terrain:'stone',terrainFloors:2};fp.pos.set(.5,.48,1.6);camera.position.copy(fp.pos);aim(10,10);
press('1','Digit1');assert.equal(e.equipped,'axe');assert(start(),'Digging resumes in the other world');leave();
console.log('World tool access: Home menu, working terrain tools, disabled Home cube, pending-action cleanup and Endless cube reactivation passed.');

// Construction uses a local swing and a swept ranged bolt, independent of mining reach.
fp.active=true;context.explorationActive=true;fp.grounded=true;
world[10][10]={terrain:'stone',terrainFloors:1};
fp.pos.set(.5,1,6.5);camera.position.copy(fp.pos);aim(10,10);
press('3','Digit3');assert.equal(e.equipped,'raiser');assert(e.active);
assert(e.raiser.visible&&!e.miningAxe.visible);
assert(e.raiser.getObjectByName('terrain-raiser-head'));
const cores=e.coreCount;
assert.equal(pick().x,10,'Can select land six squares away');
assert(start());tick(.3);
assert.equal(world[10][10].terrainFloors,1,'Swing launches a bolt without immediately editing land');
assert(e.shots.some(s=>s.active&&s.mesh.visible),'Construction bolt is visible in flight');
assert(e.raiser.position.distanceTo(camera.position)<1,'Swing stays near the player');
camera.lookAt(0,10,0);camera.updateMatrixWorld();
tick(.1);assert.equal(world[10][10].terrainFloors,1,'Terrain waits for projectile travel');
tick(.4);assert.equal(world[10][10].terrainFloors,2,'Shot lands even after looking away');
assert.equal(e.coreCount,cores,'Construction never awards Cores');
assert.equal(world[10][10].terrain,'stone');
assert(!e.shots.some(s=>s.active),'Shot is consumed on impact');
// Upward and airborne aiming works, while mining retains its short grounded reach.
world[10][10]={terrain:'stone',terrainFloors:8};
fp.pos.set(.5,.5,6.5);fp.grounded=false;camera.position.copy(fp.pos);
camera.lookAt(.5,1,.5);camera.updateMatrixWorld();
assert(pick(),'Airborne builder can aim upward at a column side');
assert(start());tick(.7);assert.equal(world[10][10].terrainFloors,9);
equip('axe');assert.equal(pick(),null,'Mining still requires the player to be nearby and grounded');
equip('raiser');fp.grounded=true;
fp.pos.set(.5,1,40);camera.position.copy(fp.pos);aim(10,10);
assert.equal(pick(),null,'Builder range is bounded');
// A shot hits the first land along its path, including newly inserted cover.
fp.pos.set(.5,1,6.5);camera.position.copy(fp.pos);
world[10][10]={terrain:'stone',terrainFloors:1};aim(10,10);assert(start());tick(.3);
world[10][13]={terrain:'stone',terrainFloors:8};tick(.5);
assert.equal(world[10][10].terrainFloors,1,'Cover prevents editing the farther aimed square');
assert.equal(world[10][13].terrainFloors,9,'First land hit grows exactly one layer');
world[10][13]={terrain:'stone',terrainFloors:1};
for(const patch of [{kind:'tree'},{buildingType:'tower'},{extras:[{kind:'tuft'}]},{terrain:'water'},{terrain:'lava'}]){
  world[10][10]={terrain:'stone',terrainFloors:1,...patch};aim(10,10);start();tick(.9);
  assert.equal(world[10][10].terrainFloors,1,'Occupied and unsuitable terrain stays protected');
}
world[10][10]={terrain:'stone',terrainFloors:1};aim(10,10);start();tick(.3);
locks.set('10,10',{});tick(.6);locks.clear();
assert.equal(world[10][10].terrainFloors,1,'Locks are checked when a shot arrives');
aim(10,10);start();tick(.3);equip('axe');tick(.9);
assert.equal(world[10][10].terrainFloors,1,'Changing tools clears in-flight shots');
assert(!e.shots.some(s=>s.active||s.mesh.visible));
equip('raiser');aim(10,10);start();tick(.3);leave();tick(.9);
assert.equal(world[10][10].terrainFloors,1,'Leaving cancels in-flight construction');
// Standing on a column still allows growth and observes ceiling/headroom guards.
equip('raiser');fp.pos.set(.5,.3,.5);
for(let i=0;i<150;i++){
  camera.position.copy(fp.pos);aim(10,10);assert(start());tick(.7);
  assert.equal(world[10][10].terrainFloors,i+2);
  fp.pos.y=height(10,10)+context.FP_EYE_H;
}
terrain.ceilingYAt=()=>fp.pos.y+.15;
camera.position.copy(fp.pos);aim(10,10);start();tick(.7);
assert.equal(world[10][10].terrainFloors,151,'Headroom prevents raising player into overhead rock');
delete terrain.ceilingYAt;
world[10][10]={terrain:'stone',terrainFloors:4096};fp.pos.y=height(10,10)+.3;
camera.position.copy(fp.pos);aim(10,10);start();tick(.7);
assert.equal(world[10][10].terrainFloors,4096,'Maximum height is enforced');
// Misses expire without modifying terrain and keep the projectile pool bounded.
camera.lookAt(.5,fp.pos.y+10,.5);camera.updateMatrixWorld();start();tick(.3);tick(2);
assert(!e.shots.some(s=>s.active||s.mesh.visible));assert.equal(e.shots.length,8);
context.explorationActive=false;context.api.syncFPTools(true);
assert.equal(e.equipped,'hands');assert(!e.raiser.visible&&!e.miningAxe.visible);
console.log('Terrain raiser: ranged shots, travel time, upward/airborne aim, cover, protections, cancellation, bounded pool, tall columns and headroom passed.');

{
  const group=new THREE.Group(),bro=new THREE.Group(),scene=new THREE.Scene();group.add(bro);
  const tile={terrain:'stone',terrainFloors:1},wall={...tile,kind:'fence'};
  const home={getCell:(x,z)=>Math.abs(x)>9||Math.abs(z)>9?null:x===3&&z===0?wall:tile,
    worldToCell:(x,z)=>({x:Math.round(x),z:Math.round(z)}),cellToWorld:(x,z)=>({x,z}),groundYAt:()=>0,
    canExcavate(x,z){const cell=this.getCell(x,z);return !!cell&&!cell.kind;}};
  const events=[],win={battleBrosCoreFeedingData:{available:()=>true,
    drop(){events.push('reserve');return 'feed';},cancel(){events.push('release');},eat:id=>events.push(id)}};
  vm.runInNewContext(section('  // Feeding uses the normal family-specific gaits.', '  // The breach is temporary Home damage.'),{
    window:win,THREE,scene,worldGroup:group,homeFPTerrain:home,baseBattleBroPrototype:bro,
    fpToolsAvailable:()=>true,explorationActive:false,selectedBroDefendsTerritory:()=>false,
    battleBroTerrain:require('../assets/battlebro-terrain.js'),excavation:{core:new THREE.Mesh(new THREE.OctahedronGeometry(),new THREE.MeshStandardMaterial())},
    excavationCoreColor:()=>0xacefff,syncFPTools(){},
  });
  const feeding=win.battleBrosCoreFeedingScene;
  const target=x=>({x,z:0,wx:x,wz:0,y:0,cell:tile});
  assert(!feeding.canAim(target(7)));
  assert(feeding.canAim(target(6)),'Six tiles at the lowest terrain level is valid');
  feeding.click(target(6));
  assert(bro.userData.coreFeeding);
  feeding.click(target(6));
  assert.deepEqual(events,['reserve','release']);
  feeding.click(target(6));
  let x=0,z=0;
  for(let steps=0;bro.userData.coreFeeding&&steps<15;steps++){
    const [dx,dz]=bro.userData.coreFeeding.direction({cellX:x,cellZ:z});
    x+=dx;z+=dz;
    assert(home.canExcavate(x,z),'The planned route goes around the fence');
    bro.position.set(x,0,z);feeding.tick(steps);
  }
  assert.equal(x,6);assert.equal(z,0);
  assert.deepEqual(events,['reserve','release','reserve','feed']);
  assert(!bro.userData.coreFeeding,'Normal navigation resumes after eating');
}
console.log('Feed Core: six-tile base-level placement, detour, pickup, reservation and consumption passed.');
