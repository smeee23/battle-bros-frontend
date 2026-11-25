import {formatUnits} from 'viem';
import {createWeightsService} from './weights.mjs';
import {createAppearanceService} from './appearance.mjs';
import {readTransactionPublication} from './publication.mjs';
import {createNeedsService} from './needs.mjs';
import {createWorldClient,visualWorld} from './worlds.mjs';
import {createCoreInventory} from './cores.mjs';
import {contentHash,validateWorld} from '../../battle-bros-backend/packages/shared/src/world-save.mjs';
import {cellCoreCost,coreCellKey,indexCoreCells,worldCoreCost,formatCore} from '../../battle-bros-backend/packages/shared/src/core-costs.mjs';
// TerritoryBro.MIN_HATCH_YIELD for the supported Territory contracts.
const HATCH_YIELD_WEI=1_900_000_000_000_000n;
const needStatusLabels={
  'awaiting-activity':'Awaiting activity','in-progress':'Activity in progress',ready:'Activity satisfied. Confirm care with your wallet.',
  'completed-syncing':'Completed onchain. Waiting for game state to sync.','completion-mismatch':'A different Need was cleared. Refresh before continuing.',
  preparing:'Preparing transaction','awaiting-wallet':'Check your wallet',pending:'Transaction pending',unknown:'Checking submission status. Do not submit again.',
  included:'Included; waiting for confirmations',failed:'Transaction failed',rejected:'Wallet request declined',cancelled:'Transaction cancelled',
  replaced:'Transaction replaced',interrupted:'Submission interrupted',
};
const needStatus=need=>(needStatusLabels[need.status]??need.status)+(need.progressMessage?' · '+need.progressMessage:'');
const needBlocked=need=>['preparing','awaiting-wallet','pending','unknown','included','completed-syncing','completion-mismatch'].includes(need.status);
export function mountNeedsInfrastructure({wallet,transactions,storage,runtime=window.__battleBrosPublicData}){
  if(!wallet.settings.deployment||!runtime.manifestUrl)return;
  const root=document.getElementById('bro-player-controls'),needsRoot=document.getElementById('bro-needs-controls'),worldRoot=document.getElementById('world-save-controls');
  if(!root||!needsRoot||!worldRoot)return;
  root.className='bb-player-controls';needsRoot.className='battlebro-panel-section battlebro-panel-disclosure bb-player-needs';worldRoot.className='bb-world-controls';
  root.innerHTML='<label>Your BRO <select data-bro aria-label="Your BRO"></select></label><p data-bro-presence role="status" aria-live="polite" hidden></p><button data-refresh type="button">Refresh BROs</button><p data-error role="alert"></p>';
  worldRoot.innerHTML='<p>Home world</p><div class="bb-world-actions"><button data-save type="button">Save world</button><button data-cloud type="button">Load saved world</button></div><p data-core-cost aria-live="polite" hidden></p><p data-world-status role="status"></p><p data-world-error role="alert"></p>';
  const el=s=>root.querySelector(s)||needsRoot.querySelector(s)||worldRoot.querySelector(s),broSelect=el('[data-bro]');
  let publication=null,selected='',identityGeneration=0,revision='0',activeTarget=null,switching=false,worldBusy=false,autoOpenPending=false,request=0,timer,lastFocusRefresh=0,pendingWorldPublication=null;
  let homePrice=null,appearancePrice=null,trainingToken=null;
  let reviewedNeedId=null;
  const reviewButtons=new Map();
  const reviewControls={
    description:document.getElementById('need-review-description'),status:document.getElementById('need-review-status'),
    error:document.getElementById('need-review-error'),start:document.getElementById('need-review-start'),
    cancel:document.getElementById('need-review-cancel'),
  };
  const hatchButton=document.getElementById('hatch-submit'),hatchStatus=document.getElementById('hatch-submit-status');
  let hatchSubmitting=false,hatchError=null;
  const worlds=runtime.worldApiUrl?createWorldClient({wallet,apiUrl:runtime.worldApiUrl,storage,
    onSaved:(target,cost)=>{if(cost>0n)cores.invalidate(target.id);}}):null;
  const coreScope=wallet.settings.chainId+':'+wallet.settings.deployment.deploymentId.toLowerCase()+':'+(wallet.settings.instanceId??'chain');
  const cores=worlds?createCoreInventory({worlds,storage,scope:coreScope,update:view=>{window.battleBrosCoreView?.(view);paintCorePrices();}}):null;
  if(cores){
    window.battleBrosCoreInventory=cores;
    window.addEventListener('online',()=>{cores.flush();cores.refresh();});
    window.addEventListener('pagehide',()=>cores.flush());
  }
  const appearance=createAppearanceService({worlds,bridge:()=>window.battleBrosAppearanceBridge});
  const service=createNeedsService({wallet,transactions,refresh});window.battleBrosNeeds=service;
  const weights=createWeightsService({wallet,transactions,selected:()=>selected,publication:()=>publication});
  window.battleBrosSaveWeights=request=>weights.save(request);
  window.battleBrosWeightEligibility=(tokenId,scope)=>weights.eligibility(tokenId,scope);
  window.battleBrosTrainingWeights?.refreshEligibility();
  window.battleBrosWeightTransactions=()=>weights.records();
  const own=()=>publication?.battleBros.filter(b=>b.active&&b.owner?.toLowerCase()===wallet.getState().address?.toLowerCase())??[];
  window.battleBrosWalletAddress=tokenId=>wallet.getState().status==='connected'&&(tokenId===undefined||own().some(b=>b.tokenId===String(tokenId)))?wallet.getState().address:null;
  window.syncDefenseWeightVisibility?.();
  const target=()=>{const bro=own().find(b=>b.tokenId===broSelect.value);if(!bro)throw Error('Select a BRO owned by your connected wallet');return {kind:'home',id:bro.tokenId};};
  const same=(a,b)=>a&&b&&a.kind===b.kind&&a.id===b.id;
  const active=()=>own().some(b=>activeTarget?.kind==='home'?b.tokenId===activeTarget.id:b.locationId===activeTarget?.id);
  function report(text,{category='info',selector='[data-world-status]',temporary=true}={}){
    const messages=window.battleBrosMessages,node=el(selector);
    node.hidden=!!messages;node.textContent=messages?'':text;
    if(messages&&temporary)messages.notify(text,{source:selector==='[data-error]'?'player-action':'world-save',category,scope:'global'});
  }
  function error(e,selector='[data-error]'){report(e?.code===4001?'Wallet request declined. Your local draft is preserved.':e.message??'Request failed',{category:'error',selector});}

  function paintCorePrices(){
    for(const [kind,price,node] of [
      ['home',homePrice,el('[data-core-cost]')],
      ['appearance',appearancePrice,document.getElementById('training-appearance-core-cost')],
    ]){
      if(!node)continue;
      const visible=price?.tokenId===selected&&price.cost>0n;
      node.hidden=!visible;
      node.textContent=visible?'Pending cost · '+formatCore(price.cost)+' Core'+
        (cores.canFund(price.tokenId,kind,price.cost)?'':' · Insufficient available Core'):'';
    }
  }
  function priceHome(world){
    if(!activeTarget||!cores)return;
    const saved=worlds.accepted(activeTarget);
    const cells=homePrice?.tokenId===activeTarget.id&&homePrice.saved===saved?homePrice.cells:indexCoreCells(saved);
    const cost=worldCoreCost(cells,world);
    homePrice={tokenId:activeTarget.id,saved,cells,cost};
    cores.reserve(homePrice.tokenId,'home',cost);paintCorePrices();
  }
  function priceAppearance(){
    if(!trainingToken||!cores)return;
    const visual=window.battleBrosAppearanceBridge?.capture();
    if(!visual)return;
    const cost=worlds.quote({kind:'appearance',id:trainingToken},visual);
    appearancePrice={tokenId:trainingToken,cost};
    cores.reserve(trainingToken,'appearance',cost);paintCorePrices();
  }
  function requireCore(price,kind){
    if(price&&!cores.canFund(price.tokenId,kind,price.cost))
      throw Error('You need '+formatCore(price.cost)+' available Core for these edits.');
  }
  function pendingHatch(){
    const address=wallet.getState().address?.toLowerCase();
    return transactions?.list().find(record=>record.conflictKey==='hatch:'+selected&&record.from?.toLowerCase()===address&&
      ['preparing','awaiting-wallet','pending','unknown','included','confirmed','reflected'].includes(record.phase));
  }
  function hatchHomeSaved(tokenId){
    const home={kind:'home',id:tokenId},bridge=window.battleBrosWorldBridge;
    if(!same(activeTarget,home)||!bridge?.matches(home))return false;
    const accepted=worlds?.accepted(home);
    return !!accepted&&contentHash(accepted)===contentHash(visualWorld(bridge.capture()));
  }
  function hatchYield(tokenId){
    const value=own().find(b=>b.tokenId===tokenId&&b.hatchedAt==='0')?.riskableYieldWei;
    const units=typeof value==='string'&&/^(0|[1-9]\d*)$/.test(value)?BigInt(value):null;
    return {available:units===null?null:formatUnits(units/10_000_000_000n,8),
      required:formatUnits(HATCH_YIELD_WEI,18),enough:units!==null&&units>=HATCH_YIELD_WEI};
  }
  function hatchDraft(recheck=false){
    const bro=own().find(b=>b.tokenId===selected&&b.hatchedAt==='0');
    if(!bro||worldBusy||hatchSubmitting||!transactions||wallet.getState().status!=='connected'||pendingHatch()||
      !same(activeTarget,{kind:'home',id:selected})||!hatchYield(selected).enough)return null;
    const draft=window.battleBrosHatchHome?.readyDraft(selected,recheck);
    return draft&&hatchHomeSaved(selected)?draft:null;
  }
  function paintHatch(){
    if(!hatchButton)return;
    const phase=pendingHatch()?.phase;
    hatchButton.disabled=!hatchDraft();
    hatchStatus.textContent=(hatchSubmitting||phase==='awaiting-wallet')?'Check your wallet to confirm hatching.'
      :phase==='unknown'?'Checking whether the hatch was submitted.'
      :phase?'Hatch submitted. Waiting for confirmed game state.'
      :hatchError?.tokenId===selected?hatchError.message
      :!transactions?'Hatching requires a configured wallet connection.':'';
  }
  if(hatchButton){
    window.battleBrosHatchHomeSaved=hatchHomeSaved;
    window.battleBrosHatchYield=hatchYield;
    window.battleBrosRefreshHatch=()=>action(refresh);
    window.battleBrosSaveHatchHomeDraft=tokenId=>{
      const home={kind:'home',id:tokenId},bridge=window.battleBrosWorldBridge;
      if(!worlds||switching||!same(activeTarget,home)||!same(bridge?.currentTarget?.(),home))return false;
      try{worlds.draft(home,bridge.capture(),revision);return true;}catch{return false;}
    };
    document.addEventListener('battlebros:hatch-readiness',paintHatch);
    hatchButton.onclick=async()=>{
      // Recheck the current Home before handing the transaction to the wallet.
      const draft=hatchDraft(true),tokenId=selected;
      if(!draft){paintHatch();return;}
      hatchSubmitting=true;hatchError=null;paintHatch();
      try{
        await transactions.submit({contract:'bros',functionName:'hatch',
          args:[BigInt(tokenId),draft.kind,draft.training,[3334,3333,3333],draft.name],
          conflictKey:'hatch:'+tokenId,label:'Hatch BRO #'+tokenId});
      }catch(error){
        hatchError={tokenId,message:/hatch yield/i.test(error.message)?'This BRO needs more accrued yield before it can hatch.':error.message};
      }finally{hatchSubmitting=false;paintHatch();}
    };
  }
  transactions?.subscribe(()=>{window.battleBrosTrainingWeights?.update(weights.records());paintHatch();});
  if(cores)window.battleBrosPriceHomeEdits=(edits,commit=true)=>{
    if(!homePrice||switching||!same(targetForPricing(),activeTarget)||!window.battleBrosWorldBridge?.matches(activeTarget))return true;
    let change=0n;
    for(const [before,after] of edits){
      const cell=after??before;
      if(!cell)continue;
      const saved=homePrice.cells.get(coreCellKey(cell[0],cell[1]));
      change+=cellCoreCost(saved,after)-cellCoreCost(saved,before);
    }
    const nextCost=homePrice.cost+change;
    const cost=nextCost>0n?nextCost:0n;
    if(change>0n&&!cores.canFund(homePrice.tokenId,'home',cost)){
      report('You need '+formatCore(cost)+' available Core for these Home edits.',{category:'warning',selector:'[data-world-error]'});
      return false;
    }
    if(commit&&change!==0n){
      homePrice.cost=cost;cores.reserve(homePrice.tokenId,'home',cost);paintCorePrices();
    }
    return true;
  };
  function targetForPricing(){return selected?{kind:'home',id:selected}:null;}

  async function action(fn,selector='[data-error]'){el(selector).textContent='';try{await fn();}catch(e){error(e,selector);}}
  const worldAction=fn=>action(fn,'[data-world-error]');
  function paintNeedReview(need){
    const review=window.battleBrosNeedReview;
    if(review?.kind!=='activity')return;
    if(!need){review.close(false);return;}
    const {description,status,error,start,cancel}=reviewControls;
    description.textContent=need.available?need.handler.instructions:'This activity requires a newer version of the game.';
    const message=needStatus(need);
    if(status.textContent!==message)status.textContent=message;
    error.hidden=!need.error;error.textContent=need.error;
    start.hidden=need.assignment.type==='care'||!need.available||need.ready;
    start.disabled=needBlocked(need)||worldBusy;
    start.textContent=need.status==='in-progress'?'Restart activity':'Start activity';
    start.onclick=()=>action(()=>service.start(need.assignment.id));
    cancel.hidden=need.status!=='in-progress';
    cancel.onclick=()=>service.cancel(need.assignment.id);
  }
  function render(){
    window.syncDefenseWeightVisibility?.();
    const previous=selected||String(window.__battleBrosReadModel?.identity.tokenId??broSelect.value);broSelect.replaceChildren();for(const b of own()){const o=document.createElement('option');o.value=b.tokenId;o.textContent=(b.name||'BRO')+' #'+b.tokenId;broSelect.append(o);}if(own().some(b=>b.tokenId===previous))broSelect.value=previous;selected=own().length?broSelect.value:'';
    if(!own().length){const o=document.createElement('option');o.textContent='Connect an owning wallet';broSelect.append(o);}
    broSelect.disabled=worldBusy;
    for(const button of [el('[data-save]'),el('[data-cloud]')])button.disabled=!worlds||!own().length||worldBusy;
    const selectedBro=own().find(b=>b.tokenId===selected),selectedTarget=selectedBro?{kind:'home',id:selectedBro.tokenId}:null;
    if(cores){
      const coreToken=wallet.getState().status==='connected'?selectedBro?.tokenId??null:null;
      cores.select(coreToken,{hatched:!!selectedBro?.hatchedAt&&selectedBro.hatchedAt!=='0'});
      paintCorePrices();
    }
    paintHatch();
    const presence=el('[data-bro-presence]'),defending=selectedBro?.locationId!=null&&String(selectedBro.locationId)!=='0';
    presence.textContent=defending?'BRO #'+selectedBro.tokenId+' Defending Territory '+selectedBro.locationId:'';
    presence.hidden=!defending;
    if(!same(selectedTarget,activeTarget)||!active()||!window.battleBrosWorldBridge?.matches(activeTarget))el('[data-save]').disabled=true;
    if(!worlds)el('[data-world-status]').textContent='Cloud world saves are not configured.';
    const list=el('[data-needs]');list.replaceChildren();
    reviewButtons.clear();
    list.hidden=selectedBro?.hatchedAt==='0';
    const selectedNeeds=list.hidden?[]:service.list().filter(n=>n.bro.tokenId===selected);
    paintNeedReview(selectedNeeds.find(n=>n.assignment.id===reviewedNeedId));
    if(list.hidden)return;
    for(const n of selectedNeeds){
      const card=document.createElement('article'),title=document.createElement('strong'),state=document.createElement('span');
      title.textContent=n.handler?.title||n.assignment.type;
      state.textContent=needStatus(n);
      const grid=document.createElement('div'),needLabel=document.createElement('span'),stateLabel=document.createElement('span');
      grid.className='battlebro-panel-grid';needLabel.textContent='Need';stateLabel.textContent='Status';
      grid.append(needLabel,title,stateLabel,state);card.append(grid);
      if(n.error){const p=document.createElement('p');p.textContent=n.error;card.append(p);}
      const care=n.assignment.type==='care',blocked=needBlocked(n);
      const review=document.createElement('button');
      review.type='button';review.textContent=care?'Review Care':'Review Needs';
      review.setAttribute('aria-haspopup','dialog');
      reviewButtons.set(n.assignment.id,review);
      review.onclick=()=>{
        const popup=window.battleBrosNeedReview;
        if(!popup)return;
        reviewedNeedId=n.assignment.id;
        popup.open('activity',title.textContent,()=>reviewButtons.get(n.assignment.id));
        paintNeedReview(n);
        if(care&&n.available&&!n.ready&&!blocked&&!worldBusy)return action(()=>service.start(n.assignment.id));
      };
      const complete=document.createElement('button');
      complete.type='button';complete.textContent='Confirm care';
      complete.disabled=!n.ready||blocked||!transactions||wallet.getState().status!=='connected';
      complete.onclick=()=>action(()=>service.complete(n.assignment.id));
      card.append(review,complete);list.append(card);
    }
    if(publication&&!selectedNeeds.length){const p=document.createElement('p');p.className='battlebro-panel-note';p.textContent=selected?'No active Needs for this BRO.':'Connect your wallet and select a BRO to see its Needs.';list.append(p);}
  }
  function selectBro(tokenId=broSelect.value){
    const bro=own().find(b=>b.tokenId===tokenId);if(!bro||!window.normalizeBattleBrosPublicDocuments)return;
    const model=window.normalizeBattleBrosPublicDocuments(publication,publication,bro,BigInt(bro.tokenId));
    window.selectBattleBrosReadModel?.(model,{chainId:publication.chainId,deploymentId:publication.deploymentId});
    if(window.battleBrosAppearanceBridge){const task=appearance.select(bro.tokenId);window.battleBrosWorldLoading?.track(task,'BRO appearance');task.catch(error);}
  }
  async function refresh(){
    const current=++request;try{const doc=await readTransactionPublication(wallet.settings,new URL(runtime.manifestUrl,location.href).href);if(current!==request)return;
      publication=doc;window.battleBrosSetTerritoryPublication?.(doc);service.update(doc);render();selectBro();
      await autoOpenWorld();
      if(pendingWorldPublication&&same(activeTarget,pendingWorldPublication.target)){const published=doc.worlds?.find(w=>same(w,activeTarget));if(published?.revision===pendingWorldPublication.revision){report('World revision '+published.revision+' published.');pendingWorldPublication=null;}}
    }catch(e){if(current===request)throw Error('Confirmed state unavailable. Displayed information may be stale. '+e.message);}
  }
  function refreshWithLoading(){const task=refresh();window.battleBrosWorldLoading?.track(task,'Confirmed game data');return task;}
  async function autoOpenWorld(){
    if(!worlds||!selected)return;
    if(worldBusy){autoOpenPending=true;return;}
    const bro=own().find(b=>b.tokenId===selected);
    if(!bro)return;
    if(same(target(),activeTarget))return; // A publication refresh must not reload local edits.
    await worldAction(()=>{const task=openWorld();window.battleBrosWorldLoading?.track(task,'Saved world');return task;});
  }
  async function openWorld({cloud=false}={}){
    if(worldBusy)throw Error('A world operation is already in progress');if(!worlds)throw Error('Cloud world saves are not configured');if(!window.battleBrosWorldBridge)throw Error('World renderer is still loading');
    const next=target(),broId=broSelect.value,generation=identityGeneration;
    if(activeTarget&&active()&&window.battleBrosWorldBridge.matches(activeTarget))worlds.draft(activeTarget,window.battleBrosWorldBridge.capture(),revision);
    worldBusy=true;switching=true;clearTimeout(timer);render();
    report('Loading home for BRO #'+broId+'…');
    try{
      const loaded=await worlds.load(next),local=cloud?null:worlds.local(next);let world=local?.world??loaded.world?.document;
      if(generation!==identityGeneration)throw Error('Wallet changed while opening the world. Open it again.');
      if(cloud&&!loaded.world)throw Error('No cloud save exists');
      const nextRevision=local?.revision??loaded.world?.revision??'0';
      // S3 remains the public read path; the API returns accepted revisions so a
      // player can resume their own just-saved world before publication catches up.
      const descriptor=publication.worlds?.find(w=>same(w,next));
      if(!local&&descriptor&&descriptor.revision===loaded.world?.revision){
        const response=await fetch(new URL(descriptor.path,new URL(runtime.manifestUrl,location.href)),{credentials:'omit'});
        if(response.ok){const saved=await response.json();if(saved.schemaVersion!==1||saved.kind!==next.kind||saved.id!==next.id||saved.revision!==descriptor.revision||saved.contentHash!==descriptor.contentHash||contentHash(saved.world)!==descriptor.contentHash)throw Error('Published world identity mismatch');validateWorld(saved.world);world=saved.world;}
      }
      if(!world&&same(activeTarget,next))world=visualWorld(window.battleBrosWorldBridge.capture());
      if(!world&&!activeTarget&&next.kind==='home')world=visualWorld(window.battleBrosWorldBridge.captureHome());
      if(generation!==identityGeneration)throw Error('Wallet changed while opening the world. Open it again.');
      if(world)validateWorld(world);
      if(cloud){if(!window.confirm('Replace this local draft with the latest saved world?'))return;worlds.draft(next,world,nextRevision);}
      await window.battleBrosWorldBridge.open(next,world);if(generation!==identityGeneration)throw Error('Wallet changed while opening the world. Open it again.');revision=nextRevision;activeTarget=next;selected=broId;broSelect.value=broId;selectBro(broId);
      priceHome(visualWorld(window.battleBrosWorldBridge.capture()));
      const worldLabel='home for BRO #'+broId;
      report('Opened '+worldLabel+'. '+(local?'Local draft restored'+(local.revision!==(loaded.world?.revision??'0')?'; a newer cloud revision exists.':'')+'. Use “Load saved world” to discard it.':revision==='0'?'No cloud save yet.':('Cloud save '+revision+' loaded.')));
    }catch(e){if(generation===identityGeneration)throw e;}
    finally{switching=false;worldBusy=false;render();if(autoOpenPending){autoOpenPending=false;await autoOpenWorld();}}
  }
  async function saveWorld(){
    if(worldBusy)throw Error('A world operation is already in progress');if(!same(target(),activeTarget)||!active())throw Error('The selected world has not loaded. Refresh BROs to retry.');
    if(!window.battleBrosWorldBridge.matches(activeTarget))throw Error('Return to the opened world before saving');
    worldBusy=true;render();try{
      const world=window.battleBrosWorldBridge.capture();priceHome(visualWorld(world));requireCore(homePrice,'home');worlds.draft(activeTarget,world,revision);
      const savingTarget={...activeTarget},generation=identityGeneration;
      const result=await worlds.save(savingTarget,world,revision);if(generation!==identityGeneration)return;clearTimeout(timer);revision=result.world.revision;
      const latest=window.battleBrosWorldBridge.matches(savingTarget)?window.battleBrosWorldBridge.capture():world;worlds.draft(savingTarget,latest,revision);
      priceHome(visualWorld(latest));
      pendingWorldPublication={target:savingTarget,revision};
      report('Saved to backend, revision '+revision+'. Publishing…'+(contentHash(visualWorld(latest))!==contentHash(visualWorld(world))?' Newer edits remain in your local draft.':''));
    }finally{worldBusy=false;render();window.battleBrosHatchHome?.refreshChecklist?.();if(autoOpenPending){autoOpenPending=false;await autoOpenWorld();}}
  }
  el('[data-cloud]').onclick=()=>worldAction(()=>openWorld({cloud:true}));
  document.addEventListener('battlebros:training-entered',()=>{appearance.beginTraining();trainingToken=selected;priceAppearance();});
  document.addEventListener('battlebros:training-save-appearance',event=>{event.detail.promise=(async()=>{
    priceAppearance();requireCore(appearancePrice,'appearance');
    await appearance.saveTraining();priceAppearance();
  })();});
  document.addEventListener('battlebros:training-exited',()=>{
    try{appearance.cancelTraining();}catch(e){error(e);}
    finally{if(trainingToken)cores?.reserve(trainingToken,'appearance',0n);trainingToken=null;appearancePrice=null;paintCorePrices();}
  });
  document.addEventListener('battlebros:appearance-edited',()=>{try{appearance.draft();priceAppearance();}catch(e){error(e);}});
  broSelect.onchange=async()=>{if(worldBusy)return;selected=broSelect.value;selectBro();render();await autoOpenWorld();};
  el('[data-save]').onclick=()=>worldAction(saveWorld);el('[data-refresh]').onclick=()=>action(refresh);
  document.addEventListener('battlebros:world-edited',()=>{
    if(!worlds||switching||!activeTarget||!active()||!window.battleBrosWorldBridge?.matches(activeTarget))return;
    clearTimeout(timer);const capturedTarget={...activeTarget},capturedRevision=revision;
    timer=setTimeout(()=>{if(switching||!same(activeTarget,capturedTarget)||!active()||!window.battleBrosWorldBridge.matches(activeTarget))return;try{const world=window.battleBrosWorldBridge.capture();priceHome(visualWorld(world));worlds.draft(capturedTarget,world,capturedRevision);report('Saved locally. Sign “Save world” to sync across devices.',{temporary:false});}catch(e){error(e,'[data-world-error]');}},300);
  });
  service.subscribe(render);let identity='';wallet.subscribe(state=>{window.syncDefenseWeightVisibility?.();const next=state.address+':'+state.chainId;if(next===identity)return;identity=next;identityGeneration++;clearTimeout(timer);pendingWorldPublication=null;if(homePrice)cores.reserve(homePrice.tokenId,'home',0n);if(trainingToken)cores?.reserve(trainingToken,'appearance',0n);homePrice=null;appearancePrice=null;trainingToken=null;activeTarget=null;selected='';appearance.reset();window.battleBrosTrainingWeights?.refreshEligibility();render();action(refreshWithLoading);});
  document.addEventListener('battlebros:transaction-reflected',()=>action(refresh));
  window.addEventListener('focus',()=>{cores?.refresh();if(Date.now()-lastFocusRefresh>30000){lastFocusRefresh=Date.now();action(refresh);}});
  for(const panel of [root,needsRoot,worldRoot]){
    panel.addEventListener('focusin',()=>{if(document.pointerLockElement)document.exitPointerLock?.();document.dispatchEvent(new CustomEvent('battlebros:wallet-open'));});
    for(const event of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick','keydown','keyup','wheel'])panel.addEventListener(event,e=>e.stopPropagation());
  }
  return service;
}
