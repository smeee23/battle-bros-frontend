import {getTypesForEIP712Domain,serializeTypedData} from 'viem';
import {contentHash,saveTypedData,validateVisualDocument,targetKey} from '../../battle-bros-backend/packages/shared/src/world-save.mjs';
import {cellCoreCost,formatCore,parseCore,visualCoreCost} from '../../battle-bros-backend/packages/shared/src/core-costs.mjs';
export function visualWorld(source){return {v:4,gridSize:source.gridSize,environment:source.environment,seed:source.seed,cells:source.cells};}
export function toolCorePriceLabel(tool,variant=tool.activeVariant){
  if(!tool.kind)return '';
  const appearance=tool.voxelBuildId?{voxelBuildId:tool.voxelBuildId}:null;
  const cost=cellCoreCost(null,[0,0,null,tool.kind,1,variant?.buildingType,1,null,null,null,appearance]);
  return cost>0n?formatCore(cost)+' Core':'';
}
const visualDocument=(target,source)=>target.kind==='appearance'?structuredClone(source):visualWorld(source);
export function createWorldClient({wallet,apiUrl,storage,fetcher=fetch,origin=location.origin,onSaved=()=>{}}){
  const base=new URL(apiUrl,origin);if(!['https:','http:'].includes(base.protocol)||base.username||base.password)throw Error('Invalid world API URL');
  const scope=wallet.settings.chainId+':'+wallet.settings.deployment.deploymentId.toLowerCase()+':'+(wallet.settings.instanceId??'chain');
  const draftKey=(target,owner=wallet.getState().address)=>
    'battlebros.world-draft.v1:'+scope+':'+targetKey(target)+':'+(owner?.toLowerCase()??'visitor');
  async function request(path,body,keepalive=false){
    const response=await fetcher(new URL(path,base.href.endsWith('/')?base:base.href+'/'),{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'omit',cache:'no-store',keepalive});
    const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error??'World request failed'),{status:response.status});return data;
  }
  const chainId=String(wallet.settings.chainId),deploymentId=wallet.settings.deployment.deploymentId.toLowerCase();
  const savedWorlds=new Map();
  const fenceRepairs=new Map();
  const coreFeedings=new Map();
  const accepted=target=>savedWorlds.get(targetKey(target))?.document??null;
  const quote=(target,visual)=>visualCoreCost(target,accepted(target),visual);
  function readCoreBalance(data,tokenId){
    if(data.schemaVersion!==1||data.chainId!==chainId||data.deploymentId!==deploymentId||data.tokenId!==tokenId)
      throw Error('Core balance does not match this BRO');
    return parseCore(data.balance);
  }
  return {
    draft(target,world,revision,owner){const value={world:visualDocument(target,world),revision};validateVisualDocument(target,value.world);try{if(!storage)throw Error('Storage unavailable');storage.setItem(draftKey(target,owner),JSON.stringify(value));}catch{throw Error('Local draft could not be saved. Keep this page open.');}return value;},
    local(target){
      try{
        const raw=storage?.getItem(draftKey(target));
        if(!raw||raw.length>5*1024*1024)return null;
        const value=JSON.parse(raw),saved=savedWorlds.get(targetKey(target));
        validateVisualDocument(target,value.world);
        if(saved?.document&&value.revision!==saved.revision&&contentHash(value.world)===contentHash(saved.document)){
          value.revision=saved.revision;
        }
        return value;
      }catch{return null;}
    },
    accepted,quote,
    fenceRepair:target=>fenceRepairs.get(targetKey(target))??null,
    coreFeeding:target=>coreFeedings.get(targetKey(target))??null,
    acceptedRevision(target){
      const key=targetKey(target);
      return savedWorlds.has(key)?(savedWorlds.get(key)?.revision??'0'):null;
    },
    async load(target){
      const result=await request('worlds?'+new URLSearchParams(target));
      const key=targetKey(target);
      savedWorlds.set(key,result.world);
      if(result.fenceRepair)fenceRepairs.set(key,result.fenceRepair);else fenceRepairs.delete(key);
      if(result.coreFeeding)coreFeedings.set(key,result.coreFeeding);else coreFeedings.delete(key);
      return result;
    },
    loadCores:async tokenId=>readCoreBalance(await request('cores?'+new URLSearchParams({tokenId})),tokenId),
    creditCores:async(tokenId,credits)=>readCoreBalance(await request('cores/credits',{chainId,deploymentId,tokenId,credits},true),tokenId),
    async save(target,world,revision,payment){
      const visual=visualDocument(target,world);validateVisualDocument(target,visual);const session=await wallet.session();
      const feeding=payment?.kind==='coreFeeding';
      const fenceRepairId=feeding?undefined:payment?.id,coreFeedingId=feeding?payment.id:undefined;
      const cost=quote(target,visual)+(payment?.cost??0n),hash=contentHash(visual),coreCostHundredths=String(cost);
      const challenge=await request('worlds/challenge',{target,revision,contentHash:hash,editor:session.address,coreCostHundredths,fenceRepairId,coreFeedingId});
      if(challenge.chainId!==chainId||challenge.deploymentId.toLowerCase()!==deploymentId||challenge.origin!==origin||targetKey(challenge.target)!==targetKey(target)||challenge.revision!==revision||challenge.contentHash!==hash||challenge.coreCostHundredths!==coreCostHundredths||challenge.fenceRepairId!==fenceRepairId||challenge.coreFeedingId!==coreFeedingId||BigInt(challenge.expiresAt)<=BigInt(Math.floor(Date.now()/1000)))throw Error('Save challenge does not match this world and Core cost');
      const data=saveTypedData(challenge);
      const wire=serializeTypedData({...data,domain:{...data.domain,chainId:'0x'+data.domain.chainId.toString(16)},
        types:{EIP712Domain:getTypesForEIP712Domain(data),...data.types}});
      await session.assertCurrent();
      const signature=await session.provider.request({method:'eth_signTypedData_v4',params:[session.address,wire]});
      await session.assertCurrent();
      const result=await request('worlds/save',{nonce:challenge.nonce,signature,world:visual});
      const receipt=feeding?result.coreFeeding:result.fenceRepair;
      if(payment&&(receipt?.id!==payment.id||receipt.revision!==result.world.revision))throw Error('Reload the saved Home to verify the Need payment.');
      const key=targetKey(target);
      savedWorlds.set(key,{document:visual,revision:result.world.revision});
      if(result.fenceRepair)fenceRepairs.set(key,result.fenceRepair);
      if(result.coreFeeding)coreFeedings.set(key,result.coreFeeding);
      onSaved(target,cost);
      return result;
    }
  };
}
