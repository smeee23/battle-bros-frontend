const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const THREE = require('../vendor/three/three.r128.min.js');
const html = fs.readFileSync('index.html', 'utf8');
const source = html.slice(html.indexOf('  const astronautCapacity ='), html.indexOf('  function persistCrowdSettings()'));
const material = new THREE.MeshLambertMaterial();
const vehicle = { visualScale: .4, x: 0, z: 0, angle: 0, speed: 0, path: [], activityDwellDuration: 8, activityDwellRemaining: 6 };
const context = vm.createContext({ THREE, Math, Number,
  M: { habitatShell: material, habitatBand: material, habitatPanel: material, habitatTrim: material, habitatWindow: material },
  getBoxGeometry: (w, h, d) => new THREE.BoxGeometry(w, h, d), worldGroup: new THREE.Group(),
  vehicleFleet: new Map([['test', vehicle]]), buildingWindowObjects: new Set(),
  fp: { active: false }, explorationActive: false, crowdPaused: false, crowdCount: 20, crowdSpeedMul: 1,
  GRID: 8, trainingFacilityOccupiesCell: () => false, activityVehiclesAllowed: () => true,
  isActivityVehicle: () => true, vehicleCellFromWorld: () => ({ inside: true, cellX: 1, cellZ: 1 }),
  isVehicleTraversableCell: () => true, isCellInHomeRenderWindow: () => true,
  vehicleRoadHeightAtCell: () => 0, getWorldCell: () => ({ kind: 'house', buildingType: 'habitat' }),
  terrainRiseAt: () => 0, tilePos: (x, z) => ({ x, z }), cellRand: () => 0,
  vehicleVisualScaleForGrid: () => .4,
});
vm.runInContext(html.slice(html.indexOf('  function addSlidingBuildingDoor('), html.indexOf('  // Space habitat —')), context);
vm.runInContext(html.slice(html.indexOf('  function isCrowdWalkableCell('), html.indexOf('  function crowdRouteAround(')), context);
vm.runInContext(source, context);
const run = code => vm.runInContext(code, context);
run('tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 2, 'two crew outside during dwell');
assert.equal(context.worldGroup.children.length, 8, 'shared instancing bounds draw calls');
assert.ok(run('astronautParts[1].mesh.instanceMatrix.array[0]') < .06, 'helmet stays tiny relative to car');
vehicle.activityDwellRemaining = 0;
run('tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 0, 'crew board before departure');
vehicle.activityDwellRemaining = 6;
vehicle.path = [{}];
run('tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 0, 'no crew while driving');
vehicle.path = [];
context.isCellInHomeRenderWindow = () => false;
run('tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 0, 'render window culls crew');
context.isCellInHomeRenderWindow = () => true;
context.vehicleFleet.clear();
for (let i = 0; i < 60; i++) {
  const building = new THREE.Group();
  building.userData = { gx: i, gz: 0, baseY: 0 };
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(.2, .24, .035), material);
  hatch.position.set(.6, .2, .12);
  hatch.rotation.y = Math.PI / 2;
  const pane = new THREE.Mesh(hatch.geometry, material);
  building.add(hatch, pane);
  context.building = building;
  context.hatch = hatch;
  context.pane = pane;
  run('addSlidingBuildingDoor(building, hatch, pane)');
  context.worldGroup.add(building);
  context.buildingWindowObjects.add(building);
}
run('astronautClock = .6; tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 0, 'door opens before workers emerge');
const firstDoor = [...context.buildingWindowObjects][0].userData.slidingDoor;
assert.ok(firstDoor.leaves[1].position.x > .14, 'panels slide apart');
run('astronautClock = 5; tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 48, 'building activity respects pool cap');
assert.ok(run('astronautParts[0].mesh.instanceMatrix.array[12]') > 1.2, 'habitat crew follow east-facing door transform');
assert.equal(firstDoor.leaves[1].position.x, .05, 'door closes while crew work');
run('astronautClock = 18; tickAstronauts(0)');
assert.ok(firstDoor.leaves[1].position.x > .14, 'door reopens for returning crew');
run('astronautClock = 22; tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 0, 'workers disappear inside after return');
assert.equal(firstDoor.leaves[1].position.x, .05, 'door closes after return');
context.buildingWindowObjects.clear();
run('tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 0, 'removed buildings leave no crew');

const paths = new Map([['1,1', 1], ['2,1', 1], ['2,2', 2], ['2,3', 2], ['2,4', 17], ['2,5', 33], ['2,6', 33], ['6,2', 1], ['6,3', 1]]);
const highPath = 3.2;
context.getWorldCell = (x, z) => {
  const level = paths.get(`${x},${z}`);
  return { terrain: level ? 'path' : 'stone', terrainFloors: level ?? 1 };
};
context.tileLevelForCell = cell => cell.terrainFloors;
context.vehicleRoadHeightAtCell = (x, z) => (context.getWorldCell(x, z).terrainFloors - 1) * .2;
context.vehicleCellFromWorld = (x, z) => ({ inside: true, cellX: Math.round(x), cellZ: Math.round(z) });
const position = () => run('[astronautPose.position.x, astronautPose.position.y, astronautPose.position.z]');
const advance = frames => run(`for (let i = 0; i < ${frames}; i++) tickAstronauts(.1)`);
const advanceUntil = condition => {
  let frames = 0;
  while (!condition() && frames++ < 240) advance(1);
  assert.ok(condition(), 'walker reaches the expected point on its route');
};
run('astronautPathWalkers = null; tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 3, 'a 16-level step splits the path');
assert.equal(run('astronautPathWalkers[0].from.x'), 1, 'start at a path end');
assert.deepEqual([...run('astronautPathWalkers[1].from.neighbors.map(node => node.z)')], [6], 'the upper route cannot jump down 16 levels');
context.crowdCount = 1;
advance(10);
assert.ok(Math.abs(position()[0] - 1.46) < 1e-6, 'flat walking covers .46 tiles per second');
context.fp.active = true;
advance(12);
assert.equal(run('astronautParts[0].mesh.count'), 0, 'path walkers are hidden in first person');
assert.equal(run('astronautPathWalkers[0].to.z'), 2, 'walker keeps following the route while hidden');
context.fp.active = false;
advance(11);
assert.equal(run('astronautParts[0].mesh.count'), 1, 'path walkers reappear when leaving first person');
assert.ok(position()[1] >= .2, 'walker lifts onto the raised path');
const beforePause = [...position()];
context.crowdPaused = true;
advance(5);
assert.deepEqual([...position()], beforePause, 'crowd pause freezes the path walk');
context.crowdPaused = false;
advanceUntil(() => position()[2] >= 3.43);
assert.ok(position()[1] > highPath, 'upward jump clears the wall before crossing');
assert.ok(run('astronautPose.rotation.x') > 0, 'jump has a separate airborne pose');
advanceUntil(() => run('astronautPathWalkers[0].from.z === 4'));
assert.equal(run('astronautPathWalkers[0].to.z'), 3, 'walker turns back before a 16-level climb');
assert.ok(Math.abs(position()[1] - highPath) < .01, 'walker lands on top of the tall path');
advanceUntil(() => position()[2] <= 3.56);
assert.ok(position()[1] > highPath, 'downward jump clears the rim before descending');
advanceUntil(() => run('astronautPathWalkers[0].from.z === 3'));
assert.ok(Math.abs(position()[1] - .2) < .01, 'walker lands on the lower path');
context.explorationActive = true;
advance(1);
assert.equal(run('astronautParts[0].mesh.count'), 0, 'Home path walkers stay out of Endless');
context.explorationActive = false;
paths.set('3,2', 2);
run('astronautPathWalkers = null');
advanceUntil(() => run('astronautPathWalkers?.[0]?.from.x === 3'));
assert.equal(run('astronautPathWalkers[0].from.x'), 3, 'walker takes the new branch on the return trip');
paths.clear();
run('astronautPathWalkers = null; tickAstronauts(0)');
assert.equal(run('astronautParts[0].mesh.count'), 0, 'removing paths removes their walkers');
console.log('astronaut activity: crew, render window, pool cap, and end-to-end path walks passed');
