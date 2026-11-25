(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.BattleBrosHatchHome=api;
})(globalThis,function(){
  'use strict';
  const MIN_AREA=36, MAX_AREA=500;
  const plants=new Set(['tree','bush','flower','tuft']);
  const crops=new Set(['crop','corn','wheat','pumpkin','carrot','sunflower']);
  const steps=[
    ['Gather Core','Your BRO will want a home with some personality. Open View modes and choose Walk (first-person other). Press Q to equip the Axe, then jump onto a sky island and click to dig up Core. Gather two Cores for a basic setup, then press H to return Home.'],
    ['Shape the terrain','Give Home a little character. Back in a building view, open Terrain and pick Path, Sand, or Snow. Click an open tile to repaint it, or click a tile with the same terrain to raise it one layer.','terrain'],
    ['Plant something green','Even researchers need a nice view. Open Terraform, choose a Tree, Bush, Flower, or Tuft, and click an open tile.','plants'],
    ['Close the perimeter',`Your BRO gets a little enthusiastic. Protect the researchers with a Plasma Fence from Infra. Hold Shift and drag a straight run, then start each new run on the same corner tile. Close every gap, enclose ${MIN_AREA}–${MAX_AREA} squares, and keep the center cube outside. Try a square with six tile widths between opposite fence lines.`,'infra'],
    ['Build housing','The researchers need somewhere to sleep. Open Build, choose House, then select Tower or Habitat. Click a clear tile fully inside your fence.','build'],
    ['Plant a garden','The researchers are getting hungry. Open Farm, choose a food crop such as Carrot, Corn, or Wheat, and plant it on a clear tile inside the same fence as the housing.','farm'],
    ['Save Home','The researchers want a backup before they open that cube. In the toolbar, open Home world and choose Save world. Approve the save in your wallet, then come back to choose your BRO’s details.','world'],
    ['Choose BRO type, name, and weights','Time to name the resident. Enter a name, choose a character type, and set training weights that add up to 100%.'],
    ['Wait for hatch yield','The incubator needs a little more time. Once your BRO has enough available yield, Hatch will unlock. Use Refresh hatch status to check the latest confirmed yield.'],
  ];
  const saveStep=steps.length-3;

  function progressStore(storage){
    const memory=new Map();
    let key=null;
    const empty=()=>({core:false,terrain:false});
    function save(){
      const current=memory.get(key);
      if(!current||!storage)return false;
      try{storage.setItem(key,JSON.stringify(current));return true;}catch(_){return false;}
    }
    return {
      select(next){
        key=next;
        if(!key||memory.has(key))return;
        let saved;
        try{saved=JSON.parse(storage?.getItem(key));}catch(_){}
        memory.set(key,{core:saved?.core===true,terrain:saved?.terrain===true});
      },
      mark(step){
        const current=memory.get(key);
        if(!current||current[step])return false;
        current[step]=true;
        save();
        return true;
      },
      save,
      read:()=>memory.get(key)??empty(),
    };
  }

  function evaluate({size,getCell,blocksSpawn,core,terrain}){
    if(!core)return 0;
    if(!terrain)return 1;
    const cells=[];
    let hasPlant=false;
    for(let z=0;z<size;z++)for(let x=0;x<size;x++){
      const cell=getCell(x,z);
      cells.push(cell);
      if(plants.has(cell?.kind)||cell?.extras?.some(extra=>plants.has(extra.kind)))hasPlant=true;
    }
    if(!hasPlant)return 2;

    // A half-tile grid represents centered runs and tile-edge fences together.
    // The outer padding lets exterior air reach every unsealed board edge.
    const width=2*size+2, count=width*width;
    const horizontal=new Uint8Array(count), vertical=new Uint8Array(count);
    const at=(x,z)=>z*width+x;
    function hasCenteredFence(x,z,side){
      if(x<0||z<0||x>=size||z>=size)return false;
      const cell=cells[z*size+x];
      const matches=f=>f?.kind==='fence'&&f.fenceSide===side;
      return matches(cell)||!!cell?.extras?.some(matches);
    }
    function fence(x,z,side){
      const start=at(2*x+1,2*z+1);
      switch(side){
        case 'e': vertical[start+2]=vertical[start+2+width]=1;break;
        case 'w': vertical[start]=vertical[start+width]=1;break;
        case 'center-z': {
          const corner=hasCenteredFence(x,z,'center-x');
          if(!corner||hasCenteredFence(x,z-1,side))vertical[start+1]=1;
          if(!corner||hasCenteredFence(x,z+1,side))vertical[start+1+width]=1;
          break;
        }
        case 's': horizontal[start+2*width]=horizontal[start+2*width+1]=1;break;
        case 'center-x': {
          const corner=hasCenteredFence(x,z,'center-z');
          if(!corner||hasCenteredFence(x-1,z,side))horizontal[start+width]=1;
          if(!corner||hasCenteredFence(x+1,z,side))horizontal[start+width+1]=1;
          break;
        }
        default: horizontal[start]=horizontal[start+1]=1;
      }
    }
    let hasFence=false;
    for(let z=0;z<size;z++)for(let x=0;x<size;x++){
      const cell=cells[z*size+x];
      // A road gate has a pass-through opening. Shifted legacy fence pieces
      // cannot be assumed to close the logical tile boundary.
      if(cell?.kind==='fence'&&cell.terrain!=='path'&&!cell.rotationY&&!cell.offsetX&&!cell.offsetZ){
        fence(x,z,cell.fenceSide);hasFence=true;
      }
      for(const extra of cell?.extras??[])if(extra.kind==='fence'){
        fence(x,z,extra.fenceSide);hasFence=true;
      }
    }
    if(!hasFence)return 3;

    const region=new Int32Array(count).fill(-1), queue=new Int32Array(count), rooms=[];
    for(let start=0;start<count;start++){
      if(region[start]!==-1)continue;
      const id=rooms.length;
      let tail=0;
      function visit(i){if(region[i]===-1){region[i]=id;queue[tail++]=i;}}
      visit(start);
      for(let head=0;head<tail;head++){
        const i=queue[head],x=i%width;
        if(x>0&&!vertical[i])visit(i-1);
        if(x<width-1&&!vertical[i+1])visit(i+1);
        if(i>=width&&!horizontal[i])visit(i-width);
        if(i<count-width&&!horizontal[i+width])visit(i+width);
      }
      rooms.push({area:tail/4,spawn:false,housing:false,food:false});
    }

    for(let z=0;z<size;z++)for(let x=0;x<size;x++){
      const i=at(2*x+1,2*z+1);
      const sections=[region[i],region[i+1],region[i+width],region[i+width+1]];
      if(blocksSpawn(x,z))for(const id of sections)rooms[id].spawn=true;
      if(!sections.every(id=>id===sections[0]))continue;
      const room=rooms[sections[0]],cell=cells[z*size+x];
      if(cell?.kind==='house'&&['tower','habitat'].includes(cell.buildingType??'tower'))room.housing=true;
      if(crops.has(cell?.kind))room.food=true;
    }
    let stage=3;
    for(const room of rooms.slice(1)){
      if(room.spawn||room.area<MIN_AREA||room.area>MAX_AREA)continue;
      if(room.housing&&room.food)return saveStep;
      stage=Math.max(stage,room.housing?5:4);
    }
    return stage;
  }
  return {steps,saveStep,evaluate,progressStore};
});
