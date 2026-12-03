import {contentHash,defaultAppearance} from '../../battle-bros-backend/packages/shared/src/world-save.mjs';

export function createAppearanceNeed({worlds,storage,scope}){
  const target=bro=>({kind:'appearance',id:bro.tokenId});
  const key=bro=>'battlebros.appearance-need.v1:'+scope+':'+bro.owner.toLowerCase()+':'+bro.tokenId;

  function baseline({bro,assignment}){
    try{
      const saved=JSON.parse(storage?.getItem(key(bro))??'null');
      if(saved?.id===assignment.id&&typeof saved.revision==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(saved.revision)&&
        typeof saved.hash==='string'&&/^0x[0-9a-f]{64}$/.test(saved.hash))return saved;
    }catch{/* An invalid or unavailable record cannot complete an activity. */}
    return null;
  }

  function accepted(bro){
    const appearance=target(bro),revision=worlds?.acceptedRevision(appearance);
    if(revision==null)return null;
    return {revision,hash:contentHash(worlds.accepted(appearance)??defaultAppearance())};
  }

  function readProgress(context){
    const before=baseline(context);
    if(!before)return null;
    const current=accepted(context.bro);
    const ready=!!current&&BigInt(current.revision)>BigInt(before.revision)&&current.hash!==before.hash;
    return {started:true,ready,message:ready?'New look saved.':''};
  }

  return {
    type:'appearance',
    version:'1',
    title:'A little pizzazz',
    instructions:'Your BRO wants a little pizzazz! Give it a fresh look in the Training Facility. Change its skin or one of its colors, then choose Save appearance.',
    canStart:({bro})=>!!worlds&&!!bro.hatchedAt&&bro.hatchedAt!=='0',
    async start({bro,assignment,isCurrent}){
      if(baseline({bro,assignment}))return;
      await worlds.load(target(bro));
      if(!isCurrent())return;
      const before=accepted(bro);
      if(!before)throw Error('Could not load the saved appearance.');
      try{
        if(!storage)throw Error('Storage unavailable');
        storage.setItem(key(bro),JSON.stringify({id:assignment.id,...before}));
      }catch{throw Error('Could not keep this Need’s progress on this device.');}
    },
    readProgress,
    validateCompletion:(_outcome,context)=>readProgress(context)?.ready===true,
    async refreshCompletion({bro}){await worlds.load(target(bro));},
    cancel(context){if(baseline(context))storage.removeItem(key(context.bro));},
  };
}
