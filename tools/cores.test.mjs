import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {verifyTypedData} from 'viem';
import {privateKeyToAccount} from 'viem/accounts';
import {createCoreInventory} from '../wallet/cores.mjs';
import {createWorldClient,toolCorePriceLabel} from '../wallet/worlds.mjs';
import {worldApiHandler} from '../../battle-bros-backend/scripts/world-api.mjs';
import {createWorldService} from '../../battle-bros-backend/scripts/world-service.mjs';
import {cellCoreCost,formatCore,parseCore,visualCoreCost} from '../../battle-bros-backend/packages/shared/src/core-costs.mjs';
import {defaultAppearance} from '../../battle-bros-backend/packages/shared/src/world-save.mjs';

const origin='https://game.example',chainId='31337',deploymentId='0x'+'a'.repeat(40);
const scope={chainId,deploymentId};
const tokenId='9007199254740993';
const creditId='00000000-0000-4000-8000-000000000001';
const otherCredit='00000000-0000-4000-8000-000000000002';
const owner=privateKeyToAccount('0x'+'11'.repeat(32));

function setup({signer,savedHome}={}){
  const credited=new Map(),worldDebits=new Map(),savedWorlds=new Map(),challenges=new Map();
  const balance=id=>String(BigInt(credited.get(id)?.size??0)*100n-(worldDebits.get(id)??0n));
  if(savedHome)savedWorlds.set('home:'+tokenId,{revision:'1',document:savedHome});
  let signatures=0;
  const wallet={
    settings:{chainId:Number(chainId),deployment:{deploymentId}},
    getState:()=>({address:signer?.address}),
    session(){
      assert(signer,'Core credits must work without a wallet signature');
      return {address:signer.address,async assertCurrent(){},provider:{
        async request({method,params}){
          assert.equal(method,'eth_signTypedData_v4');
          assert.equal(params[0],signer.address);
          const data=JSON.parse(params[1]);
          assert.equal(data.primaryType,'WorldSave');
          signatures++;
          return signer.signTypedData(data);
        },
      }};
    },
  };
  const service=createWorldService({...scope,origin,
    verify(address,data,signature){assert(signer);return verifyTypedData({address,...data,signature});},
    repository:{transaction:async(_,run)=>run({
      publication:async()=>({snapshot:{blockNumber:'1'},battleBros:[
        {tokenId,active:true,hatchedAt:'10',owner:owner.address,need:{active:true}},
        {tokenId:'2',active:true,hatchedAt:'20',owner:owner.address},
        {tokenId:'3',active:true,hatchedAt:'0',owner:owner.address},
        {tokenId:'4',active:false,hatchedAt:'0',owner:owner.address},
      ]}),
      coreBalance:async id=>balance(id),
      world:async key=>savedWorlds.get(key)??null,
      savedFenceRepair:async()=>null,
      savedCoreFeeding:async()=>null,
      prune:async()=>{},
      insertChallenge:async(editor,challenge)=>challenges.set(challenge.nonce,{editor,challenge}),
      challenge:async nonce=>challenges.get(nonce),
      consume:async nonce=>challenges.delete(nonce),
      putWorld:async(key,world)=>savedWorlds.set(key,world),
      requestPublication:async()=>{},
      debitCores:async(id,cost)=>{
        if(BigInt(balance(id))<cost)throw Object.assign(Error('Insufficient Core balance'),{status:409});
        worldDebits.set(id,(worldDebits.get(id)??0n)+cost);
      },
      refundCores:async(id,refund)=>worldDebits.set(id,(worldDebits.get(id)??0n)-refund),
      creditCores:async(id,credits)=>{
        const ids=credited.get(id)??new Set();
        for(const credit of credits)ids.add(credit);
        credited.set(id,ids);
        return balance(id);
      },
    })},
  });
  const handler=worldApiHandler(service,origin);
  async function fetcher(url,options){
    const request=Readable.from(options.body?[Buffer.from(options.body)]:[]);
    Object.assign(request,{url:url.pathname+url.search,method:options.method,
      headers:{origin,...Object.fromEntries(new Headers(options.headers))},socket:{remoteAddress:'127.0.0.1'}});
    let status,body;
    await handler(request,{setHeader(){},writeHead(code){status=code;},end(data){body=data;}});
    return new Response(body,{status});
  }
  const values=new Map();
  const storage={
    get length(){return values.size;},
    key:index=>[...values.keys()][index]??null,
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>values.set(key,value),
    removeItem:key=>values.delete(key),
  };
  return {fetcher,storage,signatureCount:()=>signatures,worlds:fetcherOverride=>createWorldClient({wallet,apiUrl:'https://api.example/',storage,origin,fetcher:fetcherOverride??fetcher})};
}

test('unsigned Core credits are per BRO, additive and idempotent',async()=>{
  const {worlds}=setup();
  const client=worlds();
  assert.equal(await client.loadCores(tokenId),0n);
  assert.equal(await client.creditCores(tokenId,[creditId,creditId]),100n);
  assert.equal(await client.creditCores(tokenId,[creditId,otherCredit]),200n);
  assert.equal(await client.loadCores(tokenId),200n);
  assert.equal(await client.loadCores('2'),0n);
  await assert.rejects(client.creditCores(tokenId,[-1]),/Invalid Core credits/);
  assert.equal(await client.creditCores('3',[creditId]),100n,'An active unhatched BRO can save Cores');
  assert.equal(await client.loadCores('3'),100n);
  await assert.rejects(client.creditCores('4',[creditId]),/Only active BROs/);
  await assert.rejects(client.creditCores('5',[creditId]),/Only active BROs/);
  assert.equal(await client.loadCores(tokenId),200n);
});

test('an unhatched BRO’s queued Core survives reload without double credit',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  const {storage,worlds,fetcher}=setup();
  const views=[];
  const create=client=>createCoreInventory({worlds:client,storage,scope:chainId+':'+deploymentId,update:view=>views.push(view),newId:()=>creditId});
  const first=create(worlds(async(url,options)=>{
    const response=await fetcher(url,options);
    if(options.method!=='POST')return response;
    assert(options.keepalive);
    assert.equal(response.status,200);
    throw Error('Connection lost after the server saved the credits');
  }));
  first.select('3');
  t.mock.timers.tick(0);
  await settle();
  assert.equal(views.at(-1).balance,'0');
  const pickup=first.collect();
  assert.equal(pickup.tokenId,'3');
  assert.equal(pickup.balance,'1','The pickup reports the updated balance before sync');
  assert.equal(views.at(-1).balance,'1');
  assert.equal(storage.length,1);
  first.flush();
  await settle();
  assert.equal(storage.length,1);

  const reopened=create(worlds());
  reopened.select('3');
  t.mock.timers.tick(0);
  await settle();
  assert.equal(views.at(-1).balance,'1');
  assert.equal(storage.length,0);
  assert.equal(await worlds().loadCores('3'),100n);

  reopened.select('2');
  t.mock.timers.tick(0);
  await settle();
  assert.equal(views.at(-1).balance,'0');
  reopened.select(null);
  assert.equal(views.at(-1),null);
  assert.equal(reopened.collect(),false);
});

test('drafts recover their prices, and only signed visual saves debit Core',async()=>{
  const {worlds,fetcher,signatureCount}=setup({signer:owner});
  const first=worlds();
  const home={kind:'home',id:tokenId},appearance={kind:'appearance',id:tokenId};
  const built={v:4,gridSize:50,environment:'EARTH',seed:'draft',cells:[[1,1,'grass','house',1,'tower']]};
  const edited={...defaultAppearance(),skin:'ice'};
  await first.creditCores(tokenId,[creditId]);
  assert.equal((await fetcher(new URL('/cores/spend',origin),{method:'POST'})).status,404);
  const visitor=setup({signer:privateKeyToAccount('0x'+'22'.repeat(32))}).worlds();
  await visitor.creditCores(tokenId,[creditId]);
  await assert.rejects(visitor.save(home,built,'0'),/Only the current owner/);
  first.draft(home,built,'0');
  first.draft(appearance,edited,'0');
  assert.equal(signatureCount(),0);
  assert.equal(await first.loadCores(tokenId),100n,'Drafts never debit the ledger');

  const reopened=worlds();
  await reopened.load(home);await reopened.load(appearance);
  assert.equal(reopened.quote(home,reopened.local(home).world),20n);
  assert.equal(reopened.quote(appearance,reopened.local(appearance).world),50n);
  await reopened.save(appearance,edited,'0');
  assert.equal(await reopened.loadCores(tokenId),50n);
  await reopened.save(home,built,'0');
  assert.equal(await reopened.loadCores(tokenId),30n);
  assert.equal(signatureCount(),2);

  const recovering=worlds();
  await recovering.load(home);await recovering.load(appearance);
  assert.equal(recovering.local(home).revision,'1','An identical accepted Home draft adopts its saved revision');
  assert.equal(recovering.local(appearance).revision,'1');
  assert.equal(recovering.quote(home,built),0n);
  assert.equal(recovering.quote(appearance,edited),0n);
});

test('Core prices charge placements and refund removed objects and layers at the same rates',()=>{
  const house=(variant,floors=1)=>[1,1,'grass','house',floors,variant];
  for(const [variant,cost] of [['air-command',100n],['transporter',100n],['tower',20n],['habitat',20n]])
    assert.equal(cellCoreCost(null,house(variant)),cost);
  assert.equal(cellCoreCost(house('tower'),house('tower',2)),20n);
  assert.equal(cellCoreCost(null,[1,1,'stone','voxel-build',1,null,1,null,null,null,{voxelBuildId:'crystal-mining-rig'}]),40n);
  assert.equal(cellCoreCost(null,[1,1,'grass','tree']),10n);
  assert.equal(cellCoreCost(null,[1,1,'dirt','wheat']),8n);
  assert.equal(cellCoreCost([1,1,'dirt','wheat'],[1,1,'dirt','wheat',4]),0n,'Growing crops has no placement cost');
  assert.equal(cellCoreCost(house('tower'),[1,1,'sand','house',1,'tower',4,null,[{k:'fence',f:2}]]),8n);
  assert.equal(cellCoreCost(house('tower'),[1,1,'stone',null,1,null,200]),-20n);
  assert.equal(cellCoreCost(house('tower',3),house('tower',2)),-20n);
  assert.equal(cellCoreCost(house('air-command'),house('tower')),-80n);
  assert.equal(cellCoreCost([1,1,'dirt',null,1,null,2],[1,1,'stone',null,1,null,5]),0n);
  const appearance={skin:'ice',colors:{core:'blue',glow:'red',eye:'white'}};
  assert.equal(visualCoreCost({kind:'appearance'},null,appearance),60n);
  assert.equal(visualCoreCost({kind:'appearance'},appearance,{...appearance,colors:{core:'red',glow:'red',eye:'blue'}}),10n);
  assert.equal(visualCoreCost({kind:'appearance'},appearance,appearance),0n);
  assert.equal(parseCore(formatCore(12345678901234567892n)),12345678901234567892n);
});

test('a signed Home save refunds both existing and newly saved objects once after reload',async()=>{
  const savedTree=[0,0,'grass','tree'],tower=[1,1,'grass','house',2,'tower'];
  const home={v:4,gridSize:50,environment:'EARTH',seed:'refund',cells:[savedTree]};
  const target={kind:'home',id:tokenId};
  const {worlds,fetcher}=setup({signer:owner,savedHome:home});
  const first=worlds();
  await first.creditCores(tokenId,[creditId]);
  await first.load(target);
  const built={...home,cells:[savedTree,tower]};
  const placed=await first.save(target,built,'1');
  assert.equal(placed.coreCostHundredths,'40');
  assert.equal(await first.loadCores(tokenId),60n);

  let submitted;
  const reopened=worlds((url,options)=>{
    if(url.pathname==='/worlds/save')submitted=[url,options];
    return fetcher(url,options);
  });
  await reopened.load(target);
  const stale=worlds();
  await stale.load(target);
  const erased={...home,cells:[]};
  assert.equal(reopened.quote(target,erased),-50n);
  assert.equal(await reopened.loadCores(tokenId),60n,'A draft erase leaves the stored balance alone');
  const refunded=await reopened.save(target,erased,'2');
  assert.equal(refunded.coreCostHundredths,'-50');
  assert.deepEqual(refunded.world.document,erased);
  assert.equal(await reopened.loadCores(tokenId),110n);
  assert.equal((await fetcher(...submitted)).status,409,'Replaying the authorization cannot refund again');
  await assert.rejects(stale.save(target,erased,'2'),/World changed on another device/);
  assert.equal((await first.load(target)).world.revision,'3');
  assert.equal(await first.loadCores(tokenId),110n);
});

test('Home toolbar shows the actual Core price for paid tools and variants',()=>{
  function element(tag){
    return {tag,children:[],dataset:{},style:{},classList:{add(){}},attributes:{},
      appendChild(child){this.children.push(child);},addEventListener(){},setAttribute(key,value){this.attributes[key]=value;}};
  }
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const section=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
  const context={document:{createElement:element},window:{battleBrosToolCorePrice:toolCorePriceLabel},
    resourceRuleForTool:()=>null,resourceToneForRule:()=>'',formatResourceRuleSummary:()=>'',selectedTool:null,
    toolbarIconSvg:()=>'',THUMB_SIZE:70,setTimeout(){}};
  const toolbar=runInNewContext(section('  const TOOLS = [','  const DEFAULT_TOOL')+
    section('  function appendToolPrice(','  function buildToolbar()')+
    section('  function renderFlyout(','  function positionFlyout(')+
    '\n({TOOLS,TOOL_GROUPS,buildToolButton,buildVariantToolButton,renderFlyout})',context);
  const tool=id=>toolbar.TOOLS.find(candidate=>candidate.id===id);
  function price(button){
    assert(!button.children.some(child=>child.tag==='kbd'));
    return button.children.find(child=>child.className==='tool-price')?.textContent;
  }
  for(const [id,label] of [['fence','0.04 Core'],['tree','0.1 Core'],['crop','0.08 Core'],['crystal-mining-rig','0.4 Core']])
    assert.equal(price(toolbar.buildToolButton(tool(id),{flyout:true})),label);
  for(const id of ['grass','dirt','path','select','erase']){
    const button=toolbar.buildToolButton(tool(id));
    assert.equal(price(button),undefined);
    assert.equal(button.title,tool(id).label);
  }
  const house=tool('house');
  for(const variant of house.variants)
    assert.equal(price(toolbar.buildVariantToolButton(house,variant)),['tower','habitat'].includes(variant.id)?'0.2 Core':'1 Core');
  const secondary=element('div');toolbar.renderFlyout(secondary,house);
  assert.deepEqual(secondary.children.map(price),['0.2 Core','1 Core','1 Core','0.2 Core']);
  assert(!toolbar.TOOL_GROUPS.find(group=>group.id==='plants').toolIds.includes('water'));
  assert.deepEqual([...toolbar.TOOL_GROUPS.find(group=>group.id==='infra').toolIds],['fence']);
});
