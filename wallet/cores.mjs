import {CORE_UNITS,formatCore} from '../../battle-bros-backend/packages/shared/src/core-costs.mjs';

const BATCH_SIZE=100;
const SYNC_DELAY_MS=500;
const RETRY_DELAY_MS=5000;

export function createCoreInventory({worlds,storage,scope,update,newId=()=>crypto.randomUUID()}){
  const records=new Map();
  let selected=null;

  function available(record,except,pendingUnits=0n){
    if(!record)return 0n;
    let value=(record.balance??0n)+pendingUnits;
    for(const [kind,units] of record.reserved)if(kind!==except&&units>0n)value-=units;
    return value>0n?value:0n;
  }
  function show(record){
    if(record!==selected)return;
    const {balance,pending,failed,storageFailed}=record;
    const status=pending.size
      ? (storageFailed?'Cores pending sync. Keep this tab open.':failed?'Cores saved on this device. Waiting to sync.':'Syncing Cores…')
      : failed?'Could not load the saved Core balance. Retrying…':balance===null?'Loading Core balance…':'Cores autosave for this BRO.';
    const pendingUnits=BigInt(pending.size)*CORE_UNITS;
    const homeCost=record.reserved.get('home')??0n;
    const refund=homeCost<0n?-homeCost:0n;
    const view={
      tokenId:record.tokenId,
      hasCore:(balance??0n)+pendingUnits>=CORE_UNITS,
      balance:balance===null&&!pending.size?'—':formatCore(available(record,undefined,pendingUnits+refund)),
      status:status+(refund?' '+formatCore(refund)+' Core pending a Home save.':''),
    };
    update(view);
    return view;
  }

  function restore(record){
    try{
      for(let i=0;i<(storage?.length??0);i++){
        const key=storage.key(i);
        if(key?.startsWith(record.prefix))record.pending.add(key.slice(record.prefix.length));
      }
    }catch{record.storageFailed=true;}
  }

  function schedule(record,delay){
    if(record.inFlight)return;
    clearTimeout(record.timer);
    record.timer=setTimeout(()=>sync(record),delay);
  }

  async function sync(record){
    if(record.inFlight)return;
    clearTimeout(record.timer);
    const credits=[...record.pending].slice(0,BATCH_SIZE),epoch=record.balanceEpoch;
    record.inFlight=true;
    show(record);
    try{
      const balance=credits.length
        ? await worlds.creditCores(record.tokenId,credits)
        : await worlds.loadCores(record.tokenId);
      if(record.balanceEpoch===epoch)record.balance=balance;
      for(const credit of credits){
        record.pending.delete(credit);
        try{storage?.removeItem(record.prefix+credit);}catch{record.storageFailed=true;}
      }
      if(!record.pending.size)record.storageFailed=false;
      record.failed=false;
    }catch{
      record.failed=true;
    }finally{
      record.inFlight=false;
      show(record);
      if(record.pending.size||record===selected&&(record.failed||record.balance===null))
        schedule(record,record.failed?RETRY_DELAY_MS:0);
    }
  }

  return {
    select(tokenId){
      if(tokenId===(selected?.tokenId??null))return;
      if(!tokenId){selected=null;update(null);return;}
      if(!records.has(tokenId))records.set(tokenId,{
        tokenId,prefix:'battlebros.core.v1:'+scope+':'+tokenId+':',
        pending:new Set(),balance:null,inFlight:false,failed:false,storageFailed:false,timer:null,
        reserved:new Map(),balanceEpoch:0,
      });
      selected=records.get(tokenId);
      restore(selected);
      show(selected);
      schedule(selected,0);
    },
    collect(){
      if(!selected)return false;
      const record=selected,id=newId();
      record.pending.add(id);
      try{
        if(!storage)throw Error('Local storage unavailable');
        storage.setItem(record.prefix+id,'1');
      }catch{record.storageFailed=true;}
      schedule(record,SYNC_DELAY_MS);
      return show(record);
    },
    canFund(tokenId,kind,cost){return cost<=0n||available(records.get(tokenId),kind)>=cost;},
    reserve(tokenId,kind,cost){
      const record=records.get(tokenId);
      if(!record||cost===(record.reserved.get(kind)??0n))return;
      if(cost===0n)record.reserved.delete(kind);else record.reserved.set(kind,cost);
      show(record);
    },
    clearReservations(){
      for(const record of records.values())record.reserved.clear();
      if(selected)show(selected);
    },
    invalidate(tokenId){
      const record=records.get(tokenId);
      if(!record)return;
      record.balanceEpoch++;record.balance=null;
      show(record);schedule(record,0);
    },
    refresh(){if(selected){restore(selected);schedule(selected,0);}},
    flush(){for(const record of records.values())if(record.pending.size)void sync(record);},
  };
}
