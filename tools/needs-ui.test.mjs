import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {defaultAppearance,contentHash} from '../../battle-bros-backend/packages/shared/src/world-save.mjs';
import {mountNeedsInfrastructure} from '../wallet/needs-ui.mjs';
import hatchHome from '../assets/hatch-home.js';
class Element{
  constructor(){this.children=[];this.nodes=new Map();this.value='';this.textContent='';this.listeners={};}
  set innerHTML(value){for(const name of value.matchAll(/\b(data-[\w-]+)(?=[\s=>])/g))this.nodes.set('['+name[1]+']',new Element());this.nodes.set('.bb-needs-actions',new Element());if(this.nodes.has('[data-world]'))this.nodes.get('[data-world]').value='home';}
  append(...nodes){this.children.push(...nodes);if(!this.value&&nodes[0]?.value)this.value=nodes[0].value;}
  replaceChildren(...nodes){this.children=nodes;this.value='';this.append(...nodes);}
  querySelector(selector){return this.nodes.get(selector);}
  setAttribute(){}addEventListener(name,fn){this.listeners[name]=fn;}
}
test('player UI discovers Needs, launches care, opens worlds, signs saves and preserves conflicts',async()=>{
  const previous=Object.fromEntries(['window','document','location','fetch'].map(k=>[k,globalThis[k]]));
  const address='0x'+'1'.repeat(40),deployment='0x'+'a'.repeat(40),body=new Element(),events={},windowEvents={};
  const stats=new Element(),needs=new Element(),worldMenu=new Element(),hatchButton=new Element(),hatchStatus=new Element();
  needs.nodes.set('[data-needs]',new Element());
  const hosts=new Map([['bro-player-controls',stats],['bro-needs-controls',needs],['world-save-controls',worldMenu],['hatch-submit',hatchButton],['hatch-submit-status',hatchStatus]]);
  for(const id of ['description','status','error','start','cancel','home-status','home-checklist','save-home','confirm','repair'])hosts.set('need-review-'+id,new Element());
  const needReview={kind:null,open(kind,title){Object.assign(this,{kind,title});},close(){this.kind=null;}};
  const world={v:4,gridSize:50,environment:'EARTH',seed:'ui',cells:[]};
  const fenced=[];
  for(let z=5;z<=11;z++)for(let x=5;x<=11;x++){
    const horizontal=z===5||z===11,vertical=x===5||x===11;
    if(horizontal||vertical)fenced.push([x,z,'stone','fence',1,null,1,horizontal?'center-x':'center-z',
      horizontal&&vertical?[{k:'fence',s:'center-z',f:1}]:null]);
  }
  const needHome={...world,cells:[...fenced,[6,6,'stone','house'],[6,7,'dirt','wheat']]};
  const worldExport={...world,catalogVersion:1,cameraMode:'ortho',toolId:'select'};let opened=null,signed=0,conflict=false,selectedProfile=null,cosmetics=defaultAppearance(),savedWorld=null,s3Loads=0;
  const startupTasks=[],worldLoads=[],walletListeners=[],signedCosts=[];let walletAddress=address,loadGate=null,loadError=false;
  let coreBalance='1',savedAppearance=null,saveTarget,trainingOpen=false,trackHomeSaves=false;
  let savingFenceRepairId=null,savedFenceRepair=null;
  let savingCoreFeedingId=null,savedCoreFeeding=null;
  const neighborHash=contentHash(world),neighborPath=`/worlds/home/2/1-${neighborHash.slice(2)}.json`;
  const coreCredits=[];
  const doc={schemaVersion:5,projectionVersion:6,chainId:'31337',deploymentId:deployment,contracts:{combat:deployment},snapshot:{blockNumber:'10',blockHash:'0x'+'b'.repeat(64),timestamp:'100'},history:[],worlds:[],needs:{seeds:[]},battleBros:[{tokenId:'1',name:'Nova',active:true,hatchedAt:'10',owner:address,locationId:null,need:{active:true,sourceEpoch:'2',activeSinceTimestamp:'90',activity:{id:'need-1',type:'care',version:'1'}}}]};
  doc.battleBros.push({...doc.battleBros[0],tokenId:'2',name:'Second',hatchedAt:'0',riskableYieldWei:'1899999999999999',need:{active:false}});
  doc.battleBros.push({...doc.battleBros[0],tokenId:'3',name:'Third',need:{...doc.battleBros[0].need,activity:{id:'need-3',type:'care',version:'1'}}});
  const runtime={manifestUrl:'https://game.example/manifest.json',worldApiUrl:'https://api.example/'};
  const wallet={settings:{chainId:31337,deployment:{deploymentId:deployment,contracts:{combat:deployment}}},getState:()=>({address:walletAddress,status:walletAddress?'connected':'disconnected',chainId:31337}),subscribe:fn=>{walletListeners.push(fn);fn(wallet.getState());return()=>{};},session:async()=>({address,assertCurrent:async()=>{},provider:{request:async({method})=>{assert.equal(method,'eth_signTypedData_v4');signed++;return '0xsigned';}}})};
  const hatchRequests=[],transactionRecords=[];
  let onTransaction=()=>{};
  const transactions={list:()=>transactionRecords,subscribe:fn=>{onTransaction=fn;fn();return()=>{};},
    async submit(action){hatchRequests.push(action);transactionRecords.push({conflictKey:action.conflictKey,from:address,phase:'pending'});onTransaction();}};
  globalThis.location={href:'https://game.example/',origin:'https://game.example'};
  globalThis.document={body,getElementById:id=>hosts.get(id),createElement:()=>new Element(),addEventListener:(name,fn)=>events[name]=fn,dispatchEvent:()=>{},pointerLockElement:null};
  let coreView;
  globalThis.window={battleBrosCoreView:view=>{coreView=view;},battleBrosWorldLoading:{track:task=>startupTasks.push(task)},__battleBrosPublicData:runtime,addEventListener:(name,fn)=>{(windowEvents[name]??=[]).push(fn);},confirm:()=>true,battleBrosAppearanceBridge:{capture:()=>cosmetics,apply:value=>{cosmetics=structuredClone(value);}},normalizeBattleBrosPublicDocuments:(_m,_g,b)=>({identity:{tokenId:BigInt(b.tokenId)}}),selectBattleBrosReadModel:model=>{selectedProfile=String(model.identity.tokenId);},battleBrosWorldBridge:{capture:()=>worldExport,captureHome:()=>worldExport,currentTarget:()=>opened,matches:t=>!trainingOpen&&opened?.id===t.id&&opened?.kind===t.kind,open:async(t,w)=>{opened=t;if(w)Object.assign(worldExport,structuredClone(w));}}};
  window.battleBrosNeedReview=needReview;
  globalThis.fetch=async(url,options={})=>{
    const path=new URL(url).pathname,input=options.body?JSON.parse(options.body):null,serialized=JSON.stringify(doc);
    let data,status=200;
    if(path==='/manifest.json')data={...doc,paths:{gameState:'snapshots/ui.json'},contentHash:createHash('sha256').update(serialized).digest('hex')};
    else if(path==='/snapshots/ui.json')return {ok:true,arrayBuffer:async()=>new TextEncoder().encode(serialized).buffer};
    else if(path===neighborPath)data={schemaVersion:1,kind:'home',id:'2',revision:'1',contentHash:neighborHash,world};
    else if(path==='/worlds'){
      worldLoads.push(url.search);
      const kind=url.searchParams.get('kind'),id=url.searchParams.get('id');
      if(kind==='home'&&id==='2'){if(loadGate)await loadGate;if(loadError)throw Error('World API unavailable');}
      data={world:id==='1'?(kind==='home'?savedWorld:savedAppearance):null};
      if(id==='1'&&kind==='home'&&savedFenceRepair)data.fenceRepair=savedFenceRepair;
      if(id==='1'&&kind==='home'&&savedCoreFeeding)data.coreFeeding=savedCoreFeeding;
    }
    else if(path==='/cores')data={schemaVersion:1,chainId:'31337',deploymentId:deployment,tokenId:new URL(url).searchParams.get('tokenId'),balance:coreBalance};
    else if(path==='/cores/credits'){
      coreCredits.push(input);
      coreBalance='5';
      data={schemaVersion:1,chainId:'31337',deploymentId:deployment,tokenId:input.tokenId,balance:coreBalance};
    }
    else if(path==='/saved/home-1.json'){s3Loads++;data={schemaVersion:1,kind:'home',id:'1',revision:'1',contentHash:contentHash(world),world};}
    else if(path==='/worlds/challenge'){saveTarget=input.target;savingFenceRepairId=input.fenceRepairId;savingCoreFeedingId=input.coreFeedingId;signedCosts.push(input.coreCostHundredths);data={chainId:'31337',deploymentId:deployment,origin:location.origin,...input,authority:'owner:1:'+address,nonce:'0x'+'c'.repeat(64),expiresAt:'9999999999'};}
    else if(path==='/worlds/save'){
      if(conflict){status=409;data={error:'World changed on another device'};}
      else{
        let revision='1';
        if(saveTarget.kind==='appearance'&&saveTarget.id==='1'){
          revision=String(BigInt(savedAppearance?.revision??'0')+1n);
          savedAppearance={revision,document:input.world};
        }else if(trackHomeSaves&&saveTarget.kind==='home'&&saveTarget.id==='1'){
          revision=String(BigInt(savedWorld.revision)+1n);
          savedWorld={revision,document:input.world};
        }
        data={world:{revision},status:'accepted',coreCostHundredths:signedCosts.at(-1)};
        if(savingCoreFeedingId){coreBalance='2.48';data.coreFeeding=savedCoreFeeding={id:savingCoreFeedingId,revision};}
        if(savingFenceRepairId){
          assert.equal(signedCosts.at(-1),'152');
          coreBalance='3.48';
          data.fenceRepair=savedFenceRepair={id:savingFenceRepairId,revision};
        }
      }
    }
    else throw Error('Unexpected request '+path);
    return {ok:status===200,status,json:async()=>data};
  };
  const evaluateHome=hatchHome.evaluateNeedHome;
  let homeChecks=0;
  hatchHome.evaluateNeedHome=(...args)=>{homeChecks++;return evaluateHome(...args);};
  try{
    const saved=new Map(),service=mountNeedsInfrastructure({wallet,transactions,storage:{
      get length(){return saved.size;},key:i=>[...saved.keys()][i],
      getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k),
    }});
    for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
    assert(startupTasks.length>=3,'Startup tracks the publication, saved world and selected BRO appearance');
    await Promise.all(startupTasks);
    const find=s=>stats.querySelector(s)||needs.querySelector(s)||worldMenu.querySelector(s);
    assert.equal(body.children.length,0,'No separate Needs / World menu is added');
    assert(stats.querySelector('[data-bro]'));assert(needs.querySelector('[data-needs]'));
    assert.equal(find('[data-appearance-status]'),undefined,'Default appearance notes are removed from Stats');
    assert.equal(find('[data-bro-presence]').textContent,'');assert(find('[data-bro-presence]').hidden,'Home BROs need no presence notice');
    assert.equal(needs.className,'battlebro-panel-section battlebro-panel-disclosure bb-player-needs');
    assert.equal(find('[data-status]'),undefined,'The existing stats header owns the confirmed-block label');
    assert(worldMenu.querySelector('[data-save]'));assert(worldMenu.querySelector('[data-cloud]'));
    assert.equal(find('[data-save-appearance]'),undefined,'No menu appearance-save button');
    assert.equal(window.battleBrosWalletAddress('1'),address,'Stats ownership checks use the latest owned BRO roster');assert.equal(window.battleBrosWalletAddress('999999'),null);
    assert.equal(find('[data-bro]').value,'1');assert.equal(service.list()[0].status,'awaiting-activity');
    assert.equal(service.list().length,2);assert.equal(find('[data-needs]').children.length,1,'Only the selected BRO’s Needs are shown');
    assert.equal(homeChecks,0,'Opening the game does not scan Home for Needs');
    await find('[data-needs]').children[0].children[1].onclick();
    assert.match(hosts.get('need-review-home-status').textContent,/Close a Plasma Fence/);
    assert(hosts.get('need-review-start').hidden);
    assert.equal(service.list()[0].ready,false);
    worldExport.cells=structuredClone(needHome.cells);
    await find('[data-needs]').children[0].children[1].onclick();assert.equal(service.list()[0].status,'ready');
    assert.equal(needReview.kind,'activity');assert.equal(needReview.title,'Needs care');
    assert.match(hosts.get('need-review-description').textContent,/review your BRO’s Need/);
    assert.match(hosts.get('need-review-status').textContent,/Activity satisfied/);
    assert.equal(hatchRequests.length,0,'Opening Review Care does not ask for a transaction');
    assert(find('[data-needs]').children[0].children[2].disabled,'An adequate draft still needs a Home save');
    assert(!hosts.get('need-review-save-home').hidden);
    await assert.rejects(service.complete('need-1'),/Save Home before confirming care/);
    savedWorld={document:needHome,revision:'0'};
    await find('[data-cloud]').onclick();
    const confirm=find('[data-needs]').children[0].children[2];
    assert.equal(confirm.textContent,'Confirm care');assert(!confirm.disabled);
    savedWorld={document:world,revision:'0'};
    await assert.rejects(service.complete('need-1'),/Save Home before confirming care/);
    assert.equal(hatchRequests.length,0,'A saved Home changed elsewhere cannot pass the final check');
    await find('[data-cloud]').onclick();
    needReview.close();
    assert.equal(service.list()[1].status,'awaiting-activity','Care actions stay bound to the selected BRO');
    assert.equal(find('[data-open]'),undefined,'Selecting a BRO opens its world without an extra button');
    assert.deepEqual(opened,{kind:'home',id:'1'},'Initial owned BRO opens automatically from a renderer export with local metadata');assert.equal(worldExport.cameraMode,'ortho','Opening preserves the local renderer settings');assert.equal(find('[data-save]').disabled,false);
    const messageModule=await import('../assets/game-messages.js');window.battleBrosMessages=messageModule.default();
    await new Promise(resolve=>setTimeout(resolve,0));
    const tower=[1,1,'stone','house',1,'tower'],airTower=[1,2,'stone','house',1,'air-command'];
    assert.equal(coreView.balance,'1');
    assert.deepEqual(window.battleBrosPreviewHomeEdits([[null,tower]]),{funded:true,label:'Cost 0.2 Core'});
    assert.equal(coreView.balance,'1','Quoting edits leaves Core untouched');
    assert.equal(window.battleBrosPriceHomeEdits([[null,tower]]),true);
    assert.equal(coreView.balance,'0.8','The Core count deducts pending edits');
    assert.doesNotMatch(coreView.status,/reserved for edits/);
    assert.match(find('[data-core-cost]').textContent,/0\.2 Core/);
    assert.equal(window.battleBrosPriceHomeEdits([[null,airTower]]),false,'A placement cannot exceed the unreserved balance');
    assert.equal(window.battleBrosPriceHomeEdits([[tower,[1,1,'stone',null,1,null,5]]]),true,'Terrain edits release the cost of a removed draft object');
    assert.equal(coreView.balance,'1','Removing an unsaved placement restores the displayed balance');
    assert(find('[data-core-cost]').hidden);
    window.battleBrosMessages=messageModule.default();
    await find('[data-save]').onclick();assert.equal(signed,1);assert.match(window.battleBrosMessages.current.text,/Saved to backend/);assert(find('[data-world-status]').hidden,'World-save notices use the shared box without a duplicate panel message');assert.equal(saved.size,1);
    assert.equal(signedCosts.at(-1),'0');
    delete window.battleBrosMessages;
    savedWorld={document:world,revision:'1'};doc.worlds.push({kind:'home',id:'1',revision:'1',path:'saved/home-1.json',contentHash:contentHash(world)});
    await find('[data-refresh]').onclick();await find('[data-cloud]').onclick();
    assert.equal(s3Loads,1,'Load saved world in the toolbar uses the verified S3 publication');assert.deepEqual(opened,{kind:'home',id:'1'});
    worldExport.cells=[tower];coreBalance='0.8';
    await find('[data-save]').onclick();
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(signedCosts.at(-1),'20');
    assert.equal(coreView.balance,'0.8');
    worldExport.cells=[];
    assert.deepEqual(window.battleBrosPreviewHomeEdits([[tower,null]]),{funded:true,label:'Refund 0.2 Core'});
    assert(window.battleBrosPriceHomeEdits([[tower,null]]));
    assert.equal(coreView.balance,'1');
    assert.match(find('[data-core-cost]').textContent,/Pending refund · 0\.2 Core/);
    assert(!window.battleBrosCoreInventory.canFund('1','appearance',100n),'A draft refund cannot fund an independent spend');
    coreBalance='1';
    await find('[data-save]').onclick();
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(signedCosts.at(-1),'-20');
    assert.equal(coreView.balance,'1');
    assert(find('[data-core-cost]').hidden);
    assert.match(find('[data-world-status]').textContent,/Refunded 0\.2 Core/);
    window.battleBrosMessages=messageModule.default();
    conflict=true;await find('[data-save]').onclick();assert.match(window.battleBrosMessages.current.text,/another device/);assert.equal(window.battleBrosMessages.current.category,'error');assert(find('[data-world-error]').hidden,'Save conflicts replace the shared message instead of creating a second error');assert.equal(saved.size,1,'Conflict keeps the local draft');
    delete window.battleBrosMessages;
    const beforeAppearanceSave=signed;conflict=false;events['battlebros:training-entered']();
    cosmetics={...cosmetics,skin:'ice'};events['battlebros:appearance-edited']();assert.equal(signed,beforeAppearanceSave,'Editing only creates a local draft');
    const save={detail:{promise:null}};events['battlebros:training-save-appearance'](save);await save.detail.promise;
    assert.equal(signedCosts.at(-1),'50','Pricing travels with the signed appearance save');
    assert.equal(find('[data-bro-presence]').textContent,'','Appearance saves do not replace the presence status');assert.equal(signed,beforeAppearanceSave+1);
    cosmetics={...cosmetics,skin:'gem'};events['battlebros:appearance-edited']();await events['battlebros:training-exited']();
    assert.equal(cosmetics.skin,'ice','Leaving retains saved appearance and discards subsequent edits');
    events['battlebros:training-entered']();await events['battlebros:training-exited']();
    assert.equal(signed,beforeAppearanceSave+1,'Leaving never requests a signature');
    const beforeCancel=signed,oldCosmetics=structuredClone(cosmetics);
    events['battlebros:training-entered']();cosmetics={...cosmetics,skin:'gem'};events['battlebros:appearance-edited']();
    const canceled={detail:{pending:false,save:false}};await events['battlebros:training-exited'](canceled);
    assert.deepEqual(cosmetics,oldCosmetics,'Cancel restores the appearance at facility entry');assert.equal(signed,beforeCancel);assert.equal(canceled.detail.pending,false);
    find('[data-bro]').value='2';await find('[data-bro]').onchange();assert.equal(selectedProfile,'2');
    assert(coreView,'Selecting an unhatched BRO opens its saved Core inventory');
    assert(find('[data-needs]').hidden,'The first Need replaces care actions for the unhatched BRO');
    assert.equal(find('[data-needs]').children.length,0);
    const beforeDraftSave=signed;
    assert(window.battleBrosSaveHatchHomeDraft('2'));
    assert(!window.battleBrosSaveHatchHomeDraft('1'));
    assert.equal(signed,beforeDraftSave,'Save draft does not ask the wallet to sign');
    assert([...saved.keys()].some(key=>key.includes(':home:2:')));
    assert.match(find('[data-world-status]').textContent,/BRO #2.*No cloud save yet/);
    assert(hatchButton.disabled);
    await hatchButton.onclick();assert.equal(hatchRequests.length,0,'Hatch is gated before any wallet submission');
    let intact=true;
    window.battleBrosHatchHome={readyDraft:(tokenId,recheck)=>tokenId==='2'&&(!recheck||intact)?{kind:2,name:'Nova',training:[4000,3500,2500]}:null};
    events['battlebros:hatch-readiness']();assert(hatchButton.disabled,'A completed local draft still needs a signed save');
    await hatchButton.onclick();assert.equal(hatchRequests.length,0);
    conflict=true;await find('[data-save]').onclick();assert(hatchButton.disabled,'A rejected save cannot unlock hatch');
    conflict=false;await find('[data-save]').onclick();assert(hatchButton.disabled,'A saved Home still waits for sufficient yield');
    assert.deepEqual(window.battleBrosHatchYield('2'),{available:'0.00189999',required:'0.0019',enough:false});
    await hatchButton.onclick();assert.equal(hatchRequests.length,0,'A BRO one wei below the threshold cannot hatch');
    doc.battleBros[1].riskableYieldWei='1900000000000000';
    await window.battleBrosRefreshHatch();assert(!hatchButton.disabled,'A confirmed update at the exact minimum unlocks hatch');
    intact=false;
    await hatchButton.onclick();assert.equal(hatchRequests.length,0,'A fence removed just before clicking blocks hatching');
    intact=true;
    worldExport.seed='newer-draft';
    await hatchButton.onclick();assert.equal(hatchRequests.length,0,'Edits after the accepted save must be saved again');
    worldExport.seed=world.seed;
    await hatchButton.onclick();assert.equal(hatchRequests.length,1);
    assert.deepEqual(hatchRequests[0],{contract:'bros',functionName:'hatch',args:[2n,2,[4000,3500,2500],[3334,3333,3333],'Nova'],conflictKey:'hatch:2',label:'Hatch BRO #2'});
    assert(hatchButton.disabled);assert.match(hatchStatus.textContent,/Waiting for confirmed game state/);
    await hatchButton.onclick();assert.equal(hatchRequests.length,1,'A pending hatch cannot be submitted twice');
    assert(find('[data-needs]').hidden);
    assert.equal(cosmetics.skin,'lava','A second BRO does not inherit the first BRO’s skin');assert.deepEqual(opened,{kind:'home',id:'2'});
    const loadsBeforeRefresh=worldLoads.length;
    await find('[data-refresh]').onclick();assert.equal(find('[data-bro]').value,'2');assert.equal(selectedProfile,'2','Publication refresh preserves the selected BRO');
    assert(find('[data-needs]').hidden,'Refresh does not replace the first Need before hatching');
    assert.equal(worldLoads.length,loadsBeforeRefresh,'Background refresh does not reload the editor or discard edits');
    doc.battleBros[1].hatchedAt='100';
    doc.battleBros[1].need={...doc.battleBros[0].need,activity:{id:'need-2',type:'care',version:'1'}};
    await find('[data-refresh]').onclick();
    assert(!find('[data-needs]').hidden,'A confirmed hatch restores ordinary Needs for the same BRO');
    assert.equal(find('[data-needs]').children[0].children[1].textContent,'Review Needs');
    find('[data-bro]').value='3';await find('[data-bro]').onchange();assert.equal(find('[data-needs]').children.length,1);
    assert(!find('[data-needs]').hidden,'A hatched BRO gets the normal Needs controls');
    assert.equal(needReview.kind,null,'Switching BROs dismisses the previous Need review');
    assert.equal(find('[data-needs]').children[0].children[0].children[3].textContent,'Awaiting activity','Switching BROs immediately shows that BRO’s Need');
    service.registry.register({type:'garden',version:'1',title:'Plant a garden',instructions:'Plant a crop at Home.',
      start:({report})=>report('Looking for a crop'),validateCompletion:()=>true});
    doc.battleBros[2].need.activity={id:'need-garden-3',type:'garden',version:'1'};
    await find('[data-refresh]').onclick();
    const gardenReview=find('[data-needs]').children[0].children[1];
    worldExport.cells=structuredClone(needHome.cells);
    assert.equal(gardenReview.textContent,'Review Needs');gardenReview.onclick();
    assert.equal(needReview.title,'Plant a garden');
    assert.equal(hosts.get('need-review-description').textContent,'Plant a crop at Home.');
    assert.equal(service.list().find(n=>n.assignment.id==='need-garden-3').status,'awaiting-activity');
    await hosts.get('need-review-start').onclick();
    assert.match(hosts.get('need-review-status').textContent,/Looking for a crop/);
    hosts.get('need-review-cancel').onclick();
    assert.equal(hosts.get('need-review-status').textContent,'Awaiting activity');
    worldExport.cells=[];
    doc.battleBros[2].locationId='9';await find('[data-refresh]').onclick();
    assert.equal(find('[data-needs]').children[0].textContent,'No active Needs for this BRO.');
    assert(!service.list().some(n=>n.bro.tokenId==='3'),'A defending BRO cannot review an activity from a stale publication');
    assert.deepEqual(opened,{kind:'home',id:'3'},'A defending BRO still opens its Home, never a separate territory world');
    assert.equal(find('[data-bro-presence]').textContent,'BRO #3 Defending Territory 9');assert.equal(find('[data-bro-presence]').hidden,false);
    doc.battleBros[2].locationId='9007199254740993';await find('[data-refresh]').onclick();
    assert.equal(find('[data-bro-presence]').textContent,'BRO #3 Defending Territory 9007199254740993','Territory IDs keep their full decimal precision');
    doc.battleBros[2].locationId=null;await find('[data-refresh]').onclick();
    assert.equal(find('[data-bro-presence]').textContent,'');assert(find('[data-bro-presence]').hidden,'Confirmed departure clears the notice');
    doc.battleBros[2].locationId='9';await find('[data-refresh]').onclick();
    assert.equal(find('[data-bro-presence]').textContent,'BRO #3 Defending Territory 9');
    assert.equal(find('[data-world]'),undefined,'The separate territory-world selector is removed');
    find('[data-bro]').value='1';await find('[data-bro]').onchange();assert.equal(selectedProfile,'1');assert.deepEqual(opened,{kind:'home',id:'1'});assert.equal(opened.kind,'home');
    assert(find('[data-bro-presence]').hidden,'Selecting a Home BRO clears the previous defender notice');
    assert(saved.has([...saved.keys()].find(k=>k.includes(':home:2:'))),'Switching BROs preserves the outgoing world draft');
    loadError=true;find('[data-bro]').value='2';await find('[data-bro]').onchange();
    assert.equal(opened.id,'1');assert.equal(find('[data-save]').disabled,true,'A failed load cannot save the previous BRO’s world under the selected BRO');
    assert.match(find('[data-world-error]').textContent,/World API unavailable/);
    loadError=false;await find('[data-refresh]').onclick();assert.deepEqual(opened,{kind:'home',id:'2'},'Refresh retries a failed automatic load');
    find('[data-bro]').value='1';await find('[data-bro]').onchange();
    let releaseLoad;loadGate=new Promise(resolve=>releaseLoad=resolve);
    find('[data-bro]').value='2';const pendingSwitch=find('[data-bro]').onchange();
    assert.equal(find('[data-save]').disabled,true);assert.equal(find('[data-bro]').disabled,true);
    walletAddress=null;for(const listener of walletListeners)listener(wallet.getState());
    releaseLoad();await pendingSwitch;for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r));
    assert.deepEqual(opened,{kind:'home',id:'1'},'A load completed after disconnect cannot replace the displayed world');
    assert.equal(find('[data-save]').disabled,true);
    assert(find('[data-bro-presence]').hidden,'Disconnect clears the defender notice');

    coreBalance='4';
    window.__battleBrosReadModel={identity:{tokenId:1n}};
    window.__battleBrosWeightScope={chainId:'31337',deploymentId:'0x'+'b'.repeat(40)};
    window.battleBrosSyncCoreSelection();
    assert.equal(window.battleBrosCoreInventory.collect(),false,'A BRO from another deployment cannot receive this deployment’s Cores');
    window.__battleBrosWeightScope={chainId:'31337',deploymentId:deployment};
    window.battleBrosSyncCoreSelection();
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(coreView.tokenId,'1','The inventory follows the active BRO shown by the public read model');
    assert.equal(coreView.balance,'4','The displayed BRO loads its saved balance without an owning wallet');
    const signedBeforeMining=signed;
    const inventory=window.battleBrosCoreInventory;
    assert.equal(inventory.collect().balance,'5','Mining immediately updates the displayed balance');
    inventory.flush();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(coreView.balance,'5');
    assert.equal(coreCredits.length,1);
    assert.equal(coreCredits[0].tokenId,'1','The pickup autosaves for the BRO shown in the game');
    assert.equal(coreCredits[0].credits.length,1);
    assert.equal(inventory.spend,undefined);
    assert.equal(signed,signedBeforeMining,'Mining does not request a signature');

    function changeWallet(value){
      walletAddress=value;
      for(const listener of walletListeners)listener(wallet.getState());
    }
    async function settleWorld(){
      for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));
      await Promise.allSettled(startupTasks);
    }
    changeWallet(address);await settleWorld();
    const homeDraftKey=[...saved.keys()].find(key=>key.includes(':home:1:'));
    worldExport.cells=[tower];
    events['battlebros:world-edited']();
    for(const handler of windowEvents.pagehide)handler();
    assert.deepEqual(JSON.parse(saved.get(homeDraftKey)).world.cells,[tower],'Page exit flushes the latest Home draft');

    const tallTower=[...tower];tallTower[4]=2;
    worldExport.cells=[tallTower];
    events['battlebros:world-edited']();
    events['battlebros:training-entered']();
    cosmetics={...cosmetics,skin:'gem'};events['battlebros:appearance-edited']();
    events['battlebros:training-exited']({detail:{discard:false}});
    changeWallet(null);await settleWorld();
    assert.deepEqual(JSON.parse(saved.get(homeDraftKey)).world.cells,[tallTower],'Disconnect flushes to the outgoing wallet’s existing draft');
    assert.equal(coreView.balance,'5','A visitor sees the saved balance without the owner’s draft costs');

    changeWallet(address);await settleWorld();
    assert.deepEqual(worldExport.cells,[tallTower]);assert.equal(cosmetics.skin,'gem');
    assert.equal(coreView.balance,'4.1','Both recovered drafts reserve their original pending costs');
    await find('[data-cloud]').onclick();
    assert.equal(coreView.balance,'4.5','Discarding the Home draft releases only its reservation');
    events['battlebros:training-entered']();
    events['battlebros:training-exited']({detail:{discard:true}});
    assert.equal(cosmetics.skin,'ice');
    assert.equal(coreView.balance,'5','Discarding the appearance draft releases its reservation');
    assert.equal(signed,signedBeforeMining,'Restoring and discarding drafts never signs a spend');

    doc.battleBros[0].need.activity={id:'need-appearance-1',type:'appearance',version:'1'};
    savedWorld={document:needHome,revision:'2'};
    await find('[data-refresh]').onclick();await find('[data-cloud]').onclick();
    await find('[data-needs]').children[0].children[1].onclick();
    assert.equal(needReview.title,'A little pizzazz');
    assert.match(hosts.get('need-review-description').textContent,/Your BRO wants a little pizzazz/);
    assert.equal(service.list().find(n=>n.assignment.id==='need-appearance-1').ready,false);
    await hosts.get('need-review-start').onclick();
    assert.match(hosts.get('need-review-status').textContent,/in progress/i);
    assert(hosts.get('need-review-start').hidden,'The appearance activity keeps its starting look once started');
    assert(find('[data-needs]').children[0].children[2].disabled);

    const originalLook=structuredClone(cosmetics);
    trainingOpen=true;
    events['battlebros:training-entered']();
    cosmetics={...cosmetics,colors:{...cosmetics.colors,core:'blue'}};
    events['battlebros:appearance-edited']();
    assert.equal(service.list().find(n=>n.assignment.id==='need-appearance-1').ready,false,'An appearance draft does not satisfy the Need');
    conflict=true;
    const rejectedLook={detail:{}};
    events['battlebros:training-save-appearance'](rejectedLook);
    await assert.rejects(rejectedLook.detail.promise,/another device/);
    assert.equal(service.list().find(n=>n.assignment.id==='need-appearance-1').ready,false,'An unaccepted appearance save cannot complete the activity');

    conflict=false;
    const newLook={detail:{}};
    events['battlebros:training-save-appearance'](newLook);
    await newLook.detail.promise;
    assert.equal(signedCosts.at(-1),'10','Changing only a color counts as a paid appearance save');
    assert.equal(service.list().find(n=>n.assignment.id==='need-appearance-1').ready,true);
    assert(hosts.get('need-review-confirm').disabled,'Care waits for the BRO to return from training');
    trainingOpen=false;
    events['battlebros:training-exited']({detail:{discard:true}});
    assert(!hosts.get('need-review-confirm').disabled,'Returning from training refreshes care readiness');
    changeWallet(null);await settleWorld();
    changeWallet(address);await settleWorld();
    assert.equal(service.list().find(n=>n.assignment.id==='need-appearance-1').ready,true,'A completed appearance save is recognized after reconnect');
    await find('[data-needs]').children[0].children[1].onclick();
    assert(!hosts.get('need-review-confirm').disabled);
    const acceptedLook=savedAppearance;
    savedAppearance={revision:'3',document:originalLook};
    await assert.rejects(service.complete('need-appearance-1'),/Finish the activity/,'Final check sees a new revision that reverted the look');
    savedAppearance={revision:'4',document:acceptedLook.document};
    changeWallet(null);await settleWorld();changeWallet(address);await settleWorld();
    await service.complete('need-appearance-1');
    assert.equal(hatchRequests.at(-1).functionName,'care');
    assert.deepEqual(hatchRequests.at(-1).args,[1n]);

    const breachId='0x'+'d'.repeat(64);
    doc.battleBros[0].need.activity={id:breachId,type:'fence-breach',version:'1'};
    savedWorld={revision:'5',document:{...needHome,cells:[...needHome.cells,
      [7,6,'dirt','corn'],[8,6,'stone','voxel-build',2,null,1,null,null,null,{voxelBuildId:'crystal-mining-rig'}],
      [9,6,'stone','house',1,'air-command'],[8,7,'dirt','carrot']]}};
    trackHomeSaves=true;
    const beforeBreach=signed;
    let breach,moved,fenceRepairs=0;
    await find('[data-refresh]').onclick();
    window.battleBrosBreachScene={
      open(id,state,onMoved){assert.equal(id,'1');breach=state;moved=onMoved;return true;},
      update(state){breach=state;},close(){breach=null;},repairFence(){fenceRepairs++;return true;},repairTarget(){return true;},
    };
    await find('[data-cloud]').onclick();
    assert.equal(breach.phase,0,'Opening the Home starts the breach without a review click');
    assert.equal(breach.plan.repairs.length,3,'Only three surplus targets require repairs');
    assert(find('[data-save]').disabled);
    const [x,z]=breach.plan.inside[0].split(',').map(Number);
    moved({x,z});
    assert.equal(breach.phase,0,'Redeploying inside leaves the first step incomplete');
    await find('[data-needs]').children[0].children[1].onclick();
    const repair=hosts.get('need-review-repair');
    assert(repair.hidden);
    moved({x:0,z:0});
    assert.equal(repair.textContent,'Repair fence · 0.04 Core');
    coreBalance='0.03';inventory.invalidate('1');await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(coreView.balance,'0.03');
    await repair.onclick();
    assert.equal(breach.phase,1,'A repair waits for sufficient Core');
    assert.equal(fenceRepairs,0);
    coreBalance='5';inventory.invalidate('1');await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(coreView.balance,'5');
    await repair.onclick();
    assert.equal(fenceRepairs,1);
    assert.equal(repair.textContent,'Replant corn (1 of 3) · 0.08 Core');
    await repair.onclick();
    assert.equal(repair.textContent,'Rebuild Crystal Weapons Platform (2 of 3) · 0.4 Core');
    await repair.onclick();
    assert.equal(repair.textContent,'Rebuild Air Command (3 of 3) · 1 Core');
    await repair.onclick();
    assert.equal(breach.phase,3);
    assert.equal(signed,beforeBreach,'Moving and repairing do not prompt for a signature');
    assert.equal(coreView.balance,'3.48','Completed repairs reserve their cost before signing');
    assert.equal(service.list().find(n=>n.assignment.id===breachId).ready,false);
    changeWallet(null);await settleWorld();changeWallet(address);await settleWorld();
    assert.equal(breach.phase,3,'Repair progress survives disconnect and reopening Home');
    assert.equal(coreView.balance,'3.48','The repair reservation follows recovered Home progress');
    await find('[data-needs]').children[0].children[1].onclick();
    await hosts.get('need-review-save-home').onclick();
    assert.equal(signed,beforeBreach+1);
    assert.equal(signedCosts.at(-1),'152','The signed save includes the fence and all three targets at their normal prices');
    assert.equal(savingFenceRepairId,breachId);
    assert.equal(service.list().find(n=>n.assignment.id===breachId).ready,true);
    await find('[data-cloud]').onclick();
    assert.equal(breach,null,'A paid breach stays completed after reloading Home');
    await find('[data-save]').onclick();
    assert.equal(signedCosts.at(-1),'0','Later Home saves do not charge for the same repairs again');
    doc.battleBros[0].locationId='9';
    await find('[data-refresh]').onclick();
    assert.equal(breach,null,'A defending BRO has no visible breach even with a stale assignment');
    assert(!service.list().some(n=>n.assignment.id===breachId));

    const airNeedId='need-air-command-1',bro=doc.battleBros[0];
    bro.locationId=null;bro.level='3';bro.need.activity={id:airNeedId,type:'air-command',version:'1'};
    doc.worlds.push({kind:'home',id:'2',revision:'1',path:neighborPath.slice(1),contentHash:neighborHash});
    await find('[data-refresh]').onclick();
    const air=window.battleBrosAirCommandData;
    assert.deepEqual(air.neighbors('1'),[{id:'2',name:'Second'}]);
    assert.deepEqual(await air.loadNeighbor('1','2'),world,'Flybys use the published Home snapshot');
    await assert.rejects(air.loadNeighbor('1','1'),/no published Home/);
    await find('[data-needs]').children[0].children[1].onclick();
    assert.equal(needReview.title,'Cleared for takeoff');
    assert(hosts.get('need-review-start').hidden,'The flight starts at Air Command');
    assert.match(air.hint('1'),/Meet the Home requirements/);
    assert.equal(await air.begin('1'),null,'The active assignment remains visible before the level requirements are met');

    const perimeter=[];
    for(let z=5;z<=13;z++)for(let x=5;x<=13;x++){
      const horizontal=z===5||z===13,vertical=x===5||x===13;
      if(horizontal||vertical)perimeter.push([x,z,'stone','fence',1,null,1,horizontal?'center-x':'center-z',
        horizontal&&vertical?[{k:'fence',s:'center-z',f:1}]:null]);
    }
    worldExport.cells=[...perimeter,[6,6,'stone','house'],[7,6,'stone','house'],[8,6,'stone','house',1,'air-command'],
      [6,7,'dirt','wheat'],[7,7,'dirt','corn'],[8,7,'dirt','carrot']];
    events['battlebros:world-edited']();
    assert.equal(await air.begin('1'),airNeedId);
    air.ended(airNeedId,null);
    assert(!service.list().find(n=>n.assignment.id===airNeedId).ready,'An early exit does not satisfy the Need');
    assert.equal(await air.begin('1'),airNeedId);
    air.ended(airNeedId,'shot-down');
    assert(service.list().find(n=>n.assignment.id===airNeedId).ready);
    assert(hosts.get('need-review-confirm').disabled,'Care still needs a qualifying signed Home');
    await hosts.get('need-review-save-home').onclick();
    assert(!hosts.get('need-review-confirm').disabled);
    await service.complete(airNeedId);
    assert.equal(hatchRequests.at(-1).functionName,'care');
    const feedId='0x'+'e'.repeat(64);
    bro.need.activity={id:feedId,type:'feed-core',version:'1'};
    await find('[data-refresh]').onclick();
    inventory.invalidate('1');await new Promise(resolve=>setTimeout(resolve,0));
    const beforeFeed=signed,feed=window.battleBrosCoreFeedingData;
    assert(feed.available());
    assert.equal(feed.drop(),feedId);
    assert.equal(coreView.balance,'2.48','Placing a piece reserves one full Core');
    feed.cancel();
    assert.equal(coreView.balance,'3.48','Picking it up releases the reservation');
    assert.equal(feed.drop(),feedId);
    feed.eat(feedId);
    assert(!feed.available(),'The tool closes after eating the one piece');
    assert.equal(signed,beforeFeed);
    assert(!service.list().find(n=>n.assignment.id===feedId).ready);
    await find('[data-needs]').children[0].children[1].onclick();
    assert.equal(hosts.get('need-review-save-home').hidden,false);
    await hosts.get('need-review-save-home').onclick();
    assert.equal(signedCosts.at(-1),'100');
    assert.equal(savingCoreFeedingId,feedId);
    assert(service.list().find(n=>n.assignment.id===feedId).ready);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.equal(coreView.balance,'2.48','The saved debit replaces the reservation');

    const practiceId='need-practice-battle-1',readyHome=savedWorld;
    bro.need.activity={id:practiceId,type:'practice-battle',version:'1'};
    savedWorld={...readyHome,document:world};
    await find('[data-refresh]').onclick();await find('[data-cloud]').onclick();
    await find('[data-needs]').children[0].children[1].onclick();
    assert.equal(needReview.title,'Battle drills');
    assert(hosts.get('need-review-start').hidden,'The shared checklist gates Arena practice');
    await window.battleBrosArenaNeed.begin()(true);
    assert(!service.list().find(n=>n.assignment.id===practiceId).ready,'Arena visits before Home meets the requirements do not count');
    savedWorld=readyHome;
    await find('[data-cloud]').onclick();
    coreBalance='0';inventory.invalidate('1');await new Promise(resolve=>setTimeout(resolve,0));
    const beforePractice=signed;
    let exitArena;
    window.battleBrosOpenArena=()=>{exitArena=window.battleBrosArenaNeed.begin();return true;};
    const arenaButton=hosts.get('need-review-start');
    assert.equal(arenaButton.textContent,'Enter Battle Arena');
    assert(!arenaButton.hidden,'Qualifying Home enables the shared review action');
    await arenaButton.onclick();await exitArena(false);
    assert(!service.list().find(n=>n.assignment.id===practiceId).ready,'An exit without an attack gives no credit');
    await arenaButton.onclick();
    assert(!service.list().find(n=>n.assignment.id===practiceId).ready,'Care waits for the Arena exit');
    await exitArena(true);
    assert(service.list().find(n=>n.assignment.id===practiceId).ready);
    assert.equal(needReview.kind,'activity','Arena exit returns to the shared review');
    assert(!hosts.get('need-review-confirm').disabled);
    assert.equal(coreView.balance,'0');assert.equal(signed,beforePractice);
    await service.complete(practiceId);
    assert.equal(hatchRequests.at(-1).functionName,'care');
    assert.equal(hatchRequests.at(-1).subject.assignmentId,practiceId);
    service.destroy();
  }finally{
    hatchHome.evaluateNeedHome=evaluateHome;
    for(const [k,v] of Object.entries(previous)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}
  }
});
