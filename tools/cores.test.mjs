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

const origin='https://game.example',chainId='31337',deploymentId='0x'+'a'.repeat(40);
const scope={chainId,deploymentId};
const tokenId='9007199254740993';
const creditId='00000000-0000-4000-8000-000000000001';
const otherCredit='00000000-0000-4000-8000-000000000002';
const owner=privateKeyToAccount('0x'+'11'.repeat(32));

function setup({signer}={}){
  const credited=new Map(),spent=new Map();
  const balance=id=>String(BigInt((credited.get(id)?.size??0)-(spent.get(id)?.size??0))*100n);
  let signatures=0;
  const wallet={
    settings:{chainId:Number(chainId),deployment:{deploymentId}},
    session(){
      assert(signer,'Core credits must work without a wallet signature');
      return {address:signer.address,async assertCurrent(){},provider:{
        async request({method,params}){
          assert.equal(method,'eth_signTypedData_v4');
          assert.equal(params[0],signer.address);
          const data=JSON.parse(params[1]);
          assert.equal(data.primaryType,'CoreSpend');
          assert.equal(data.message.amount,'1');
          signatures++;
          return signer.signTypedData(data);
        },
      }};
    },
  };
  const service=createWorldService({...scope,origin,
    verify(address,data,signature){assert(signer);return verifyTypedData({address,...data,signature});},
    repository:{transaction:async(_,run)=>run({
      publication:async()=>({battleBros:[
        {tokenId,active:true,hatchedAt:'10',owner:owner.address},
        {tokenId:'2',active:true,hatchedAt:'20',owner:owner.address},
        {tokenId:'3',active:true,hatchedAt:'0',owner:owner.address},
        {tokenId:'4',active:false,hatchedAt:'0',owner:owner.address},
      ]}),
      coreBalance:async id=>balance(id),
      creditCores:async(id,credits)=>{
        const ids=credited.get(id)??new Set();
        for(const credit of credits)ids.add(credit);
        credited.set(id,ids);
        return balance(id);
      },
      spendCore:async(id,address,nonce)=>{
        const nonces=spent.get(id)??new Set(),key=address+nonce;
        if(nonces.has(key))return balance(id);
        if(balance(id)==='0')throw Object.assign(Error('This BRO needs at least 1 Core to spend.'),{status:409});
        nonces.add(key);
        spent.set(id,nonces);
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
  first.select('3',{hatched:false});
  t.mock.timers.tick(0);
  await settle();
  assert.equal(views.at(-1).balance,'0');
  assert(first.collect());
  assert.equal(views.at(-1).balance,'1');
  assert.equal(storage.length,1);
  first.flush();
  await settle();
  assert.equal(storage.length,1);

  const reopened=create(worlds());
  reopened.select('3',{hatched:false});
  t.mock.timers.tick(0);
  await settle();
  assert.equal(views.at(-1).balance,'1');
  assert.equal(views.at(-1).canSpend,false);
  assert.equal(storage.length,0);
  assert.equal(await worlds().loadCores('3'),100n);
  reopened.select('3',{hatched:true});
  assert.equal(views.at(-1).canSpend,true,'A confirmed hatch unlocks spending for the same loaded balance');

  reopened.select('2');
  t.mock.timers.tick(0);
  await settle();
  assert.equal(views.at(-1).balance,'0');
  reopened.select(null);
  assert.equal(views.at(-1),null);
  assert.equal(reopened.collect(),false);
});

test('spending uses a BRO-specific owner signature and requires a funded balance',async()=>{
  const {worlds,fetcher}=setup({signer:owner});
  const client=worlds();
  await client.creditCores(tokenId,[creditId]);
  await client.creditCores('2',[creditId]);
  await client.creditCores('3',[creditId]);
  const unhatched=await client.prepareCoreSpend('3');
  await assert.rejects(unhatched(),/active, hatched BRO/);
  assert.equal(await client.loadCores('3'),100n);
  const tampered=await worlds((url,options)=>fetcher(url,{...options,body:JSON.stringify({...JSON.parse(options.body),tokenId:'2'})})).prepareCoreSpend(tokenId);
  await assert.rejects(tampered(),/Invalid Core spend signature/);
  assert.equal(await client.loadCores('2'),100n);
  const submit=await client.prepareCoreSpend(tokenId);
  assert.equal(await submit(),0n);
  assert.equal(await submit(),0n,'Retrying the signed request preserves the balance');
  const unfunded=await client.prepareCoreSpend(tokenId);
  await assert.rejects(unfunded(),/needs at least 1 Core/);
  assert.equal(await client.loadCores(tokenId),0n);

  const visitor=setup({signer:privateKeyToAccount('0x'+'22'.repeat(32))}).worlds();
  await visitor.creditCores(tokenId,[creditId]);
  const unauthorized=await visitor.prepareCoreSpend(tokenId);
  await assert.rejects(unauthorized(),/Only the current owner/);
  assert.equal(await visitor.loadCores(tokenId),100n);
});

test('Core inventory retries the same authorized spend and reloads the server balance',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  const {storage,worlds,fetcher,signatureCount}=setup({signer:owner});
  await worlds().creditCores(tokenId,[creditId,otherCredit]);
  let lost=false;
  const flaky=worlds(async(url,options)=>{
    const response=await fetcher(url,options);
    if(url.pathname==='/cores/spend'&&!lost){
      lost=true;
      assert.equal(response.status,200);
      throw Error('Lost response after saving the spend');
    }
    return response;
  });
  let view;
  const create=client=>createCoreInventory({worlds:client,storage,scope:chainId+':'+deploymentId,update:value=>{view=value;}});
  const inventory=create(flaky);
  inventory.select(tokenId);
  t.mock.timers.tick(0);await settle();
  assert.equal(view.balance,'2');
  assert.equal(view.canSpend,true);
  const spending=inventory.spend();
  assert.equal(view.canSpend,false);
  await spending;
  assert.equal(view.retrySpend,true);
  await inventory.spend();
  assert.equal(signatureCount(),1);
  assert.equal(view.balance,'1');
  assert.equal(view.retrySpend,false);

  const reopened=create(worlds());
  reopened.select(tokenId);
  t.mock.timers.tick(0);await settle();
  assert.equal(view.balance,'1');
  await reopened.spend();
  assert.equal(view.balance,'0');
  assert.equal(view.canSpend,false);
});

test('Core prices are exact, use the saved revision, and charge only new placements',()=>{
  const house=(variant,floors=1)=>[1,1,'grass','house',floors,variant];
  for(const [variant,cost] of [['air-command',100n],['transporter',100n],['tower',20n],['habitat',20n]])
    assert.equal(cellCoreCost(null,house(variant)),cost);
  assert.equal(cellCoreCost(house('tower'),house('tower',2)),20n);
  assert.equal(cellCoreCost(null,[1,1,'stone','voxel-build',1,null,1,null,null,null,{voxelBuildId:'crystal-mining-rig'}]),40n);
  assert.equal(cellCoreCost(null,[1,1,'grass','tree']),10n);
  assert.equal(cellCoreCost(null,[1,1,'dirt','wheat']),8n);
  assert.equal(cellCoreCost([1,1,'dirt','wheat'],[1,1,'dirt','wheat',4]),0n,'Growing crops has no placement cost');
  assert.equal(cellCoreCost(house('tower'),[1,1,'sand','house',1,'tower',4,null,[{k:'fence',f:2}]]),8n);
  assert.equal(cellCoreCost(house('tower'),[1,1,'stone',null,1,null,200]),0n);
  const appearance={skin:'ice',colors:{core:'blue',glow:'red',eye:'white'}};
  assert.equal(visualCoreCost({kind:'appearance'},null,appearance),60n);
  assert.equal(visualCoreCost({kind:'appearance'},appearance,{...appearance,colors:{core:'red',glow:'red',eye:'blue'}}),10n);
  assert.equal(visualCoreCost({kind:'appearance'},appearance,appearance),0n);
  assert.equal(parseCore(formatCore(12345678901234567892n)),12345678901234567892n);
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
