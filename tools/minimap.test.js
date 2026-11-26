'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const frames=[],wrap={hidden:true},label={textContent:''};
const settings=new Map(),localStorage={getItem:key=>settings.get(key),setItem:(key,value)=>settings.set(key,value)};
const terrainToggle={hidden:true,attributes:{},setAttribute(name,value){this.attributes[name]=value;},addEventListener(name,handler){this[name]=handler;}};
let snapshots=0,paints=0,terrainTiles=0,playerArrows=0;
const dots=[];let ink;
const drawCalls={clearRect:()=>paints++,fillRect:()=>terrainTiles++,arc:(x,y,r)=>dots.push({x,y,r,ink}),
 moveTo:(x,y)=>{if(x===0&&y===-7&&ink==='#fff')playerArrows++;}};
const draw=new Proxy({}, {get:(_,name)=>drawCalls[name]??(()=>{}),set:(_,name,value)=>{if(name==='fillStyle')ink=value;return true;}});
const canvas={width:240,height:240,getContext:()=>draw};
const pos={x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z});}};
const context=vm.createContext({window:{},localStorage,document:{getElementById:id=>({'minimap-wrap':wrap,'minimap-canvas':canvas,'minimap-size':label,'fp-minimap-terrain':terrainToggle}[id])},
 requestAnimationFrame:callback=>frames.push(callback),GRID:50,HOME_GRID_MAX:256,renderVisibleSize:50,MAX_TERRAIN_FLOORS:64,
 explorationActive:false,fp:{active:true,pos,yaw:0,pitch:0},target:pos,fpJourney:{previous:null},fpKeys:new Set(),transportCube:{root:null},explorationResidents:new Map(),
 explorationTerrain:{activate(){context.explorationActive=true;return {x:0,y:.6,z:0,yaw:0};},deactivate(){context.explorationActive=false;},
 minimapCells(){snapshots++;return new Map([['0,0',{terrain:'snow',terrainFloors:1}]]);}},
 ghostCellAt(){throw Error('Minimap must never read Home/Territory terrain');},
 minimapTerrainHex:()=>0xffffff,minimapMixHex:x=>x,minimapHexToCss:hex=>'#'+hex.toString(16).padStart(6,'0'),minimapThemeHex:x=>x,
 leaveExcavation(){},resetTransportCube(){},fpEyeHeight:()=>.6,fpGroundYAt:()=>.6});
vm.runInContext(section('  let minimapRepaintQueued =','  function hoveredStatusWorldCell(')
 +section('  function redrawMinimap()','  function drawMinimapProp(')
 +section('  function switchFPWorld(','  function cancelFPWarp()'),context);
const flush=()=>{while(frames.length)frames.shift()();};
context.requestMinimapRepaint();assert(wrap.hidden);assert.equal(frames.length,0);assert.equal(snapshots,0);
assert(terrainToggle.hidden);assert.equal(terrainToggle.attributes['aria-pressed'],'true','Terrain starts enabled');
for(const board of ['Home','Territory','Home']) {
 context.switchFPWorld(true);assert(!wrap.hidden,board+' departure shows Endless minimap');flush();
 assert(!terrainToggle.hidden,'Endless walking tools show the terrain switch');
 assert(label.textContent.startsWith('Endless · '));
 const before=snapshots;assert(before>0);assert(paints>0);
 assert(context.minimapWorldFromCanvasPoint(120,120));
 // Leave with an Endless paint still queued: its callback cannot paint a
 // board or resurrect the hidden widget after H / Escape / return travel.
 context.requestMinimapRepaint();assert.equal(frames.length,1);
 context.switchFPWorld(false);assert(wrap.hidden,'Hide immediately on return to '+board);
 assert(terrainToggle.hidden,'Home hides the Endless minimap setting');
 assert.equal(context.minimapWorldFromCanvasPoint(120,120),null,'Clear stale map interaction');
 flush();assert(wrap.hidden);assert.equal(snapshots,before,'Queued repaint does not sample another world');
 context.redrawMinimap();assert.equal(snapshots,before);
}
context.switchFPWorld(true);context.switchFPWorld(false);context.switchFPWorld(true);flush();
assert(!wrap.hidden,'Rapid re-entry displays Endless again');
assert.equal(context.minimapGlobalCell(25,25,new Map([['0,0',{terrain:'lava'}]])).terrain,'lava');
assert.equal(context.minimapGlobalCell(25,25,new Map()),null,'Void has no board fallback');
assert(/id="minimap-wrap" hidden/.test(html),'Hidden before JavaScript starts');
assert(/\.minimap-wrap\[hidden\]\s*\{\s*display:\s*none/.test(html),'Hidden overrides flex display');
// A packed cube must not gate periodic refreshes or heading updates.
const before=snapshots;context.tickMinimap(1);flush();assert.equal(snapshots,before+1);
context.tickMinimap(1.05);flush();assert.equal(snapshots,before+1,'Refresh is capped at ten per second');
pos.x=6;pos.z=-8;context.tickMinimap(1.11);flush();
assert.equal(snapshots,before+2,'Walking with a packed BRO still refreshes the map');
const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
// Forward is always screen-up, including all four cardinal headings and diagonals.
for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2,.71]) {
 context.fp.yaw=yaw;context.redrawMinimap();
 const point=context.minimapCanvasPoint(pos.x-10*Math.sin(yaw),pos.z-10*Math.cos(yaw));
 near(point.x,120);near(point.y,72);
 for(const [x,z] of [[pos.x,pos.z],[pos.x+9,pos.z-7],[pos.x-13,pos.z+15]]) {
  const screen=context.minimapCanvasPoint(x,z),world=context.minimapWorldFromCanvasPoint(screen.x,screen.y);
  near(world.x,x);near(world.z,z);
 }
}
context.fp.yaw=0;
context.explorationResidents.set('territory:1',{broTokenId:'3',territoryLocationId:'1',root:{parent:{},visible:true,position:{x:pos.x+10,z:pos.z}}});
context.explorationResidents.set('hidden',{broTokenId:'4',territoryLocationId:'2',root:{parent:{},visible:false,position:{x:pos.x,z:pos.z}}});
context.explorationResidents.set('removed',{broTokenId:'4',territoryLocationId:'2',root:{parent:null,visible:true,position:{x:pos.x,z:pos.z}}});
context.explorationResidents.set('outside',{broTokenId:'4',territoryLocationId:'2',root:{parent:{},visible:true,position:{x:pos.x+100,z:pos.z}}});
context.explorationResidents.set('ordinary',{root:{parent:{},visible:true,position:{x:pos.x,z:pos.z}}});
dots.length=0;context.redrawMinimap();
let red=dots.filter(p=>p.ink==='#ef4444');assert.equal(red.length,1,'Only live, visible NFT defenders inside the map get red dots');
near(red[0].x,168);near(red[0].y,120);
context.fp.yaw=Math.PI/2;dots.length=0;context.redrawMinimap();
red=dots.filter(p=>p.ink==='#ef4444');near(red[0].x,120);near(red[0].y,168);
context.explorationResidents.get('territory:1').root.position.z-=5;dots.length=0;context.redrawMinimap();
red=dots.filter(p=>p.ink==='#ef4444');near(red[0].x,144);near(red[0].y,168);
const territoryColors=new Map([['1',0x86edff],['2',0x55ee88],['3',0x252733]]);
context.endlessTerritories={publication:{},minimapMarker:id=>territoryColors.has(id)?{fill:territoryColors.get(id),outline:0x101522}:null};
context.explorationTerrain.minimapTerritories=(x,z,radius)=>{
 assert.deepEqual([x,z,radius],[pos.x,pos.z,96]);
 return [{id:'1',x:x+10,z},{id:'2',x:x+40,z},{id:'3',x:x+80,z},{id:'removed',x:x-40,z}];
};
context.fp.yaw=0;dots.length=0;context.redrawMinimap();
const onMap=dots.find(p=>p.ink==='#86edff'),edge=dots.find(p=>p.ink==='#55ee88'),sameBearing=dots.find(p=>p.ink==='#252733');
near(onMap.x,168);near(onMap.y,120);
near(edge.x,231);near(edge.y,120);
near(sameBearing.x,220);near(sameBearing.y,120);
assert.equal(dots.filter(dot=>dot.r===5).length,3,'Only confirmed territory badges are painted');
context.fp.yaw=Math.PI/2;dots.length=0;context.redrawMinimap();
const rotatedEdge=dots.find(p=>p.ink==='#55ee88');near(rotatedEdge.x,120);near(rotatedEdge.y,231);
const beforeToggle={snapshots,terrainTiles,playerArrows};
context.transportCube.root={parent:{},visible:true,position:{x:pos.x-5,z:pos.z}};
dots.length=0;terrainToggle.click();flush();
assert.equal(terrainToggle.attributes['aria-pressed'],'false');
assert.equal(settings.get('battlebros:minimap-terrain'),'off');
assert.equal(snapshots,beforeToggle.snapshots,'Off skips the terrain snapshot');
assert.equal(terrainTiles,beforeToggle.terrainTiles,'Off skips drawing terrain cells');
assert.equal(playerArrows,beforeToggle.playerArrows+1,'The player arrow still draws');
assert(dots.some(p=>p.ink==='#55ee88')&&dots.some(p=>p.ink==='#ef4444')&&dots.some(p=>p.ink==='#ffdf57'),
 'Territory, defender, and deployed BRO markers still draw');
dots.length=0;context.fp.yaw=0;context.tickMinimap(2);flush();
near(dots.find(p=>p.ink==='#55ee88').x,231);
assert.equal(snapshots,beforeToggle.snapshots,'Periodic marker refreshes also skip the terrain snapshot');
context.switchFPWorld(false);context.switchFPWorld(true);flush();
assert.equal(snapshots,beforeToggle.snapshots,'The setting survives leaving and re-entering Endless World');
terrainToggle.click();flush();
assert.equal(terrainToggle.attributes['aria-pressed'],'true');
assert.equal(snapshots,beforeToggle.snapshots+1,'On resumes terrain snapshots');
assert(terrainTiles>beforeToggle.terrainTiles,'On restores the terrain image');
context.endlessTerritories.publication=null;dots.length=0;context.redrawMinimap();
assert(!dots.some(dot=>dot.r===5),'Unavailable publication hides territory badges');
context.switchFPWorld(false);const hiddenSnapshots=snapshots;context.tickMinimap(3);flush();assert.equal(snapshots,hiddenSnapshots);
assert(html.includes('    tickMinimap(t);'),'The existing main render loop owns refreshes');
assert(!html.includes('transportMinimapHadBro'),'Refreshes are independent of BRO release');
const diagnostics=section('    // Sample frame intervals and the renderer', '    // Repaint on grid-size change.');
assert(diagnostics.includes('renderer.info.render')&&!diagnostics.includes('scene.'),'The minimap HUD reads draw counters without visiting the scene');
console.log('Minimap: Endless-only visibility, throttled refresh, terrain toggle, heading rotation, and player, BRO and territory markers passed');
