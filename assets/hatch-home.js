(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('../../battle-bros-backend/packages/shared/src/home-layout.cjs'));
  else root.BattleBrosHatchHome=factory(root.BattleBrosHomeLayout);
})(globalThis,function(layout){
  'use strict';
  const {enclosures,evaluateNeedHome}=layout;
  const MIN_AREA=36, MAX_AREA=500;
  const plants=new Set(['tree','bush','flower','tuft']);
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
    for(let z=0;z<size;z++)for(let x=0;x<size;x++)cells.push(getCell(x,z));
    if(!cells.some(cell=>plants.has(cell?.kind)||cell?.extras?.some(extra=>plants.has(extra.kind))))return 2;
    let stage=3;
    for(const room of enclosures(size,cells,blocksSpawn)){
      if(room.spawn||room.area<MIN_AREA||room.area>MAX_AREA)continue;
      if(room.housing&&room.food)return saveStep;
      stage=Math.max(stage,room.housing?5:4);
    }
    return stage;
  }

  return {steps,saveStep,evaluate,evaluateNeedHome,progressStore};
});
