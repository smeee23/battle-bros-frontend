'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const THREE=require('../vendor/three/three.r128.min.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const context=vm.createContext({THREE,Math,Float32Array,TILE:1,TOP_H:.2,DIRT_H:.55,BUILDABLE_LAND_Y_OFFSET:-.18,GRID:50,renderVoxelTerrain:true,terrainVoxelCellCount:()=>6,
 M:{grass:new THREE.MeshLambertMaterial({color:0x669933}),grassHi:new THREE.MeshLambertMaterial({color:0x88bb55}),path:new THREE.MeshStandardMaterial()},
 geomCache:new Map(),tileLevelForCell:c=>c.terrainFloors,getWorldCell:(x,z)=>({terrainFloors:x===25&&z===25?64:63})});
vm.runInContext(section('  function getBoxGeometry(', '  function getVoxelBoxGeometry(')
 +section('  function getOpenBoxGeometry(', '  // A rounded extruded slab')
 +section('  function applyPathDeckShader(', '  function terrainRiseForLevel(')
 +section('  function makeInstancedTerrainCapGeometry(', '  function ensureHomeTileGeoms()')
 +section('  function getPathNeighbors(', '  function getTerrainNeighbors(')
 +section('  function _writeHomeTileInstance(', '  function setHomeTileInstance(')
 +section('  function _removeFromHomeTileBucket(', '  function initHomeTileInstancing('),context);
for(const terrain of ['grass','path','water','dirt','sand','snow','stone','lava']){
 const geo=context.makeInstancedTerrainCapGeometry(terrain);geo.computeBoundingBox();
 const expected=['grass','path','water'].includes(terrain)?1.04:.98;
 assert(Math.abs(geo.boundingBox.max.x-(expected/2 + .0025))<.001);
 assert(Math.abs(geo.boundingBox.max.y-.212)<.001,'Original highlight height');
 assert(geo.attributes.position.count/3<=110,'Bounded shared geometry');
 assert.equal(geo.groups.length,0,'One material draw per cap batch');
 for(const name of ['normal','color','capRequiredEdges'])assert.equal(geo.attributes[name].count,geo.attributes.position.count);
 geo.dispose();
}
const capEdges=new THREE.InstancedBufferAttribute(new Float32Array(8),4);
context.updateHomeCapEdges({capEdges},0,25,25);
assert.deepEqual([...capEdges.array.slice(0,4)],[1,1,1,1],'Raised tile exposes every edge');
context.updateHomeCapEdges({capEdges},1,24,25);
assert.deepEqual([...capEdges.array.slice(4)],[0,0,0,0],'Equal and higher neighbors hide trim');
context.updateHomeCapEdges({capEdges},1,0,0);
assert.deepEqual([...capEdges.array.slice(4)],[1,0,1,0],'Map boundary exposes edges');
context.terrainVoxelMaterials=()=>({base:context.M.grass,hi:context.M.grassHi,low:context.M.grass,scuff:context.M.grass});
const mat=context.makeInstancedTerrainCapMaterial(context.M.grass);
const shader={uniforms:{},vertexShader:THREE.ShaderLib.lambert.vertexShader,fragmentShader:THREE.ShaderLib.lambert.fragmentShader};mat.onBeforeCompile(shader);
assert(shader.vertexShader.includes('attribute vec4 capExposedEdges;'));
assert(shader.vertexShader.includes('transformed *= capVisible;'));
assert(shader.fragmentShader.includes('diffuseColor.rgb *= capPatternTint;'));
assert(shader.fragmentShader.includes('totalEmissiveRadiance *= capPatternTint;'));
assert.equal(shader.uniforms.capPatternCells.value,6);
assert(mat.vertexColors);assert.notEqual(mat,context.M.grass);

const makePathShader=material=>{
 const {vertexShader,fragmentShader}=THREE.ShaderLib.standard;
 const result={uniforms:{},vertexShader,fragmentShader};
 material.onBeforeCompile(result);
 assert(result.fragmentShader.includes('totalEmissiveRadiance += deckLight;'));
 return result;
};
const corner=context.pathDeckMaterial({n:true,e:true});
assert.equal(corner,context.pathDeckMaterial({n:true,e:true}));
const cornerShader=makePathShader(corner);
assert.deepEqual(cornerShader.uniforms.pathLinks.value.toArray(),[1,0,0,1]);
assert(cornerShader.vertexShader.includes('uniform vec4 pathLinks;'));
const pathMat=context.makeInstancedTerrainCapMaterial(context.M.path,'path');
assert(makePathShader(pathMat).vertexShader.includes('attribute vec4 capPathLinks;'));

const roads=new Set(['25,24','26,25','28,25']);
context.getWorldCell=(x,z)=>({terrainFloors:1,terrain:roads.has(`${x},${z}`)?'path':'grass'});
const pathLinks=new THREE.InstancedBufferAttribute(new Float32Array(8),4);
const group={capEdges,pathLinks,slots:new Map([['25,25',0],['27,25',1]]),keyAt:['25,25','27,25'],count:2};
group.dirtMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),pathMat,2);
group.topMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),pathMat,2);
context.updateHomeCapEdges(group,0,25,25);
context.updateHomeCapEdges(group,1,27,25);
assert.deepEqual([...pathLinks.array],[1,0,0,1,0,0,1,1]);
roads.delete('25,24');
context.updateHomeCapEdges(group,0,25,25);
assert.deepEqual([...pathLinks.array.slice(0,4)],[0,0,0,1]);
context._removeFromHomeTileBucket(group,'25,25');
assert.deepEqual([...pathLinks.array.slice(0,4)],[0,0,1,1],'Slot compaction keeps the moved path’s links');
context._writeHomeTileInstance(group,0,0,0,-.6);
const transformed=new THREE.Matrix4(), position=new THREE.Vector3(), scale=new THREE.Vector3(), rotation=new THREE.Quaternion();
group.dirtMesh.getMatrixAt(0,transformed);transformed.decompose(position,rotation,scale);
assert(scale.y>0,'Dirt below the deepest pit has positive thickness');
const dirtTop=position.y+context.DIRT_H*scale.y;
group.topMesh.getMatrixAt(0,transformed);transformed.decompose(position,rotation,scale);
assert(Math.abs(position.y-(context.BUILDABLE_LAND_Y_OFFSET-.6))<1e-6,'The cap renders three layers below the surface');
assert(Math.abs(position.y-dirtTop)<1e-6,'The pit cap meets the dirt underneath');
console.log('terrain-caps: cap dimensions, batching, exposed edges, pit depth, and path light connections passed');
