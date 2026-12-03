import {CORE_UNITS} from '../../battle-bros-backend/packages/shared/src/core-costs.mjs';

export function createCoreFeedingNeed({worlds,storage,scope,changed}){
  let dropped=null,eaten=null;
  const id=need=>need.assignment.id;
  const key=need=>'battlebros.core-feeding.v1:'+scope+':'+need.bro.owner.toLowerCase()+':'+need.bro.tokenId;
  const paid=need=>worlds?.coreFeeding({kind:'home',id:need.bro.tokenId})?.id===id(need);
  function hasEaten(need){
    if(eaten===key(need)+':'+id(need))return true;
    try{return storage?.getItem(key(need))===id(need);}catch{return false;}
  }
  function readProgress(need){
    if(paid(need))return {started:true,ready:true,message:'Feeding saved.'};
    if(hasEaten(need))return {started:true,ready:false,message:'Your BRO ate the Core. Sign Save world to spend it.'};
    if(dropped&&id(dropped)===id(need))return {started:true,ready:false,message:'Your BRO is on its way. Aim at the Core and click to pick it back up.'};
    return null;
  }
  return {
    type:'feed-core',version:'1',title:'A taste for Core',startsInWorld:true,
    instructions:'Your BRO could use a snack! Equip Core from Q in first-person Home. Drop one Core on a clear tile within six tiles of your BRO and let it walk over to eat it.',
    start(){throw Error('Equip Core at Home to start feeding.');},
    readProgress,
    validateCompletion:(_outcome,need)=>paid(need),
    canDrop(need){return !!need&&!paid(need)&&!hasEaten(need)&&!dropped;},
    drop(need){dropped=need;changed();},
    cancelDrop(){if(dropped){dropped=null;changed();}},
    eat(need){
      if(!dropped||id(dropped)!==id(need))return;
      dropped=null;eaten=key(need)+':'+id(need);
      try{storage?.setItem(key(need),id(need));}catch{/* Keep completion in this tab. */}
      changed();
    },
    pending(need){return need&&!paid(need)&&(id(need)===dropped?.assignment.id||hasEaten(need))?CORE_UNITS:0n;},
    payment(need){return need&&!paid(need)&&hasEaten(need)?{kind:'coreFeeding',id:id(need),cost:CORE_UNITS}:null;},
    waiting(need){return !!need&&id(need)===dropped?.assignment.id;},
    discard(need){
      if(!need||paid(need))return;
      if(hasEaten(need)){
        eaten=null;
        try{storage?.removeItem(key(need));}catch{}
      }
    },
  };
}
