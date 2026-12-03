import homeLayout from '../../battle-bros-backend/packages/shared/src/home-layout.cjs';
import {fenceRepairCells,repairUnitCoreCost} from '../../battle-bros-backend/packages/shared/src/core-costs.mjs';

const crops=new Set(['crop','corn','wheat','pumpkin','carrot','sunflower']);
const buildings={'air-command':'Air Command',habitat:'Habitat',tower:'Tower',transporter:'Transporter'};

function rebuildLabel(cell){
  const kind=cell[3];
  if(crops.has(kind))return 'Replant '+kind;
  if(kind==='voxel-build'&&cell[10]?.voxelBuildId==='crystal-mining-rig')return 'Rebuild Crystal Weapons Platform';
  if(kind==='house')return 'Rebuild '+(buildings[cell[5]??'tower']??'structure');
  return 'Rebuild structure';
}

export function createFenceBreachNeed({worlds,storage,scope,scene,changed,requireCore}){
  const target=bro=>({kind:'home',id:bro.tokenId});
  const key=bro=>'battlebros.fence-breach.v1:'+scope+':'+bro.owner.toLowerCase()+':'+bro.tokenId;
  let mounted=null;

  function load({bro,assignment}){
    try{
      const value=JSON.parse(storage?.getItem(key(bro))??'null');
      if(value?.id===assignment.id&&value.plan?.gap&&Array.isArray(value.plan.inside)&&
        Array.isArray(value.plan.repairs)&&value.plan.repairs.length<=3&&
        Number.isInteger(value.phase)&&value.phase>=0&&value.phase<=3&&
        (value.phase===0||Number.isInteger(value.landing?.x)&&Number.isInteger(value.landing?.z))&&
        Number.isInteger(value.repaired)&&value.repaired>=0&&value.repaired<=value.plan.repairs.length)return value;
    }catch{/* An incomplete record is rebuilt from the Home. */}
    return null;
  }

  function progress(need){
    return mounted?.need.assignment.id===need.assignment.id?mounted.state:load(need);
  }

  function update(state){
    mounted.state=state;
    try{storage?.setItem(key(mounted.need.bro),JSON.stringify(state));}catch{/* The activity can still be played in this tab. */}
    scene()?.update(state);
    changed();
  }

  const paid=need=>worlds?.fenceRepair(target(need.bro))?.id===need.assignment.id;

  function readProgress(need){
    if(paid(need))return {started:true,ready:true,message:'Repairs saved.'};
    const state=progress(need);
    if(!state)return null;
    const message=[
      'Walk at Home, equip the teleport cube (Q), recall your BRO, then deploy it on clear ground outside the fence.',
      'BRO moved out. Repair the Plasma Fence at the marked breach.',
      'Fence repaired. Rebuild or replant the marked tiles.',
      'Repairs finished. Meet your BRO’s Home requirements and save the world.',
    ][state.phase];
    return {started:true,ready:false,message};
  }

  function pendingCost(tokenId){
    if(!mounted||mounted.need.bro.tokenId!==tokenId||paid(mounted.need)||mounted.state.phase<2)return 0n;
    return mounted.prices.slice(0,1+mounted.state.repaired).reduce((sum,price)=>sum+price,0n);
  }

  return {
    type:'fence-breach',
    startsInWorld:true,
    version:'1',
    title:'BRO on the loose',
    instructions:'Your BRO made an exit of its own! Get it clear of the enclosure, patch the Plasma Fence, then rebuild damaged structures and replant lost crops.',
    start(){throw Error('Open a Home with a closed fence to begin this activity.');},
    readProgress,
    validateCompletion:(_outcome,need)=>readProgress(need)?.ready===true,
    progress,
    pendingCost,
    nextCost(need){
      if(mounted?.state.id!==need.assignment.id||paid(need))return 0n;
      return mounted.prices[mounted.state.phase===1?0:1+mounted.state.repaired]??0n;
    },
    nextLabel(need){
      if(mounted?.state.id!==need.assignment.id||mounted.state.phase!==2)return 'Repair fence';
      const {repaired}=mounted.state;
      return mounted.labels[repaired]+' ('+(repaired+1)+' of '+mounted.labels.length+')';
    },
    mount(need,capture){
      const adapter=scene();
      if(!adapter||!worlds||paid(need))return;
      if(mounted?.need.assignment.id===need.assignment.id)return;
      const saved=worlds.accepted(target(need.bro));
      const baseRevision=worlds.acceptedRevision(target(need.bro));
      const plan=homeLayout.planFenceBreach(saved,need.bro.level);
      if(!plan)return;
      const draft=capture(),draftPlan=homeLayout.planFenceBreach(draft,need.bro.level);
      const samePoint=(a,b)=>a.x===b.x&&a.z===b.z;
      if(!draftPlan||!samePoint(plan.gap,draftPlan.gap)||String(plan.inside)!==String(draftPlan.inside))return;
      const cells=fenceRepairCells(saved,plan),draftCells=fenceRepairCells(draft,plan);
      const placement=cell=>JSON.stringify([cell?.[3],cell?.[5]??'tower',cell?.[7]??'n',String(repairUnitCoreCost(cell))]);
      if(cells.some((cell,i)=>placement(cell)!==placement(draftCells[i])))return;
      const id=need.assignment.id;
      const onMoved=landing=>{
        if(mounted?.state.id===id&&mounted.state.phase===0&&
          !mounted.state.plan.inside.includes(`${landing.x},${landing.z}`))update({...mounted.state,phase:1,landing});
      };
      const onRepair=()=>{if(mounted?.state.id===id)this.repair(need);};
      let state=load(need);
      if(!state||(state.baseRevision??baseRevision)!==baseRevision||JSON.stringify(state.plan)!==JSON.stringify(plan))
        state={id,phase:0,repaired:0};
      state={...state,baseRevision,plan};
      if(!adapter.open(need.bro.tokenId,state,onMoved,onRepair))return;
      mounted={need,state,prices:cells.map(repairUnitCoreCost),labels:cells.slice(1).map(rebuildLabel)};
      try{storage?.setItem(key(need.bro),JSON.stringify(state));}catch{/* Resume is available during this session. */}
      return true;
    },
    unmount(){
      if(!mounted)return;
      scene()?.close();
      mounted=null;
    },
    select(need){if(mounted&&(mounted.need.assignment.id!==need?.assignment.id||paid(need)))this.unmount();},
    canSave(need){return mounted?.state.id!==need.assignment.id||mounted.state.phase===3;},
    payment(need){
      if(mounted?.state.id===need.assignment.id&&mounted.state.phase===3&&!paid(need))
        return {id:need.assignment.id,cost:pendingCost(need.bro.tokenId)};
    },
    repair(need){
      const state=progress(need);
      if(!state||mounted?.state!==state)throw Error('Open this BRO’s Home to make repairs.');
      if(state.phase===1){
        requireCore(this.nextCost(need));
        if(!scene()?.repairFence())throw Error('The fence could not be restored at the marked breach.');
        update({...state,phase:state.plan.repairs.length?2:3});
      }else if(state.phase===2){
        requireCore(this.nextCost(need));
        if(!scene()?.repairTarget())throw Error('The damaged tile could not be restored.');
        const repaired=state.repaired+1;
        update({...state,repaired,phase:repaired===state.plan.repairs.length?3:2});
      }
    },
  };
}
