import assert from 'node:assert/strict';
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts';
import {startLocalDev} from './local-dev.mjs';
import {walletSettings} from '../wallet/config.mjs';
import {createTransactionService} from '../wallet/transactions.mjs';
import {createTerritoryClaim} from '../wallet/territory-claim.mjs';
import {createPracticeChallenge} from '../wallet/practice-challenge.mjs';
import {createNeedsService,defaultNeedRegistry} from '../wallet/needs.mjs';
import {createAppearanceNeed} from '../wallet/appearance-need.mjs';
import {createWorldClient} from '../wallet/worlds.mjs';
import {defaultAppearance} from '../../battle-bros-backend/packages/shared/src/world-save.mjs';
const signer=privateKeyToAccount(generatePrivateKey()),player=signer.address;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,label){const deadline=Date.now()+45000;while(Date.now()<deadline){if(await check())return;await delay(200);}throw Error('Timed out: '+label);}
let stack,transactions,needs;
try {
  stack=await startLocalDev({rpcPort:0,frontendPort:0,playerAddress:player,rememberPlayer:false});
  const manifestUrl=new URL(stack.runtime.manifestUrl,stack.origin).href;
  async function publication(){const manifest=await (await fetch(manifestUrl)).json();return (await fetch(new URL(manifest.paths.gameState,manifestUrl))).json();}
  const doc=await publication(),bro=id=>doc.battleBros.find(b=>b.tokenId===String(id));
  assert.equal(doc.battleBros.length,8);
  for(const id of [1,2,3,4,5,6])assert.equal(bro(id).owner.toLowerCase(),player.toLowerCase());
  assert.deepEqual(bro(1).training,['7000','2000','1000']);
  assert.deepEqual(bro(2).training,['1000','7000','2000']);
  assert.deepEqual(bro(8).training,['3400','3300','3300']);
  assert(BigInt(bro(1).projectedReserves[0])>=10n,'BRO 1 has usable Attack power');
  assert(BigInt(bro(2).projectedReserves[1])>=10n,'BRO 2 has usable Defend power');
  assert(bro(8).projectedReserves.every(power=>BigInt(power)>=10n),'BRO 8 has usable power in all three lanes');
  assert.equal(bro(1).need.active,true);assert.equal(bro(1).need.activity.type,'appearance');
  assert.equal(bro(2).level,'3');assert(BigInt(bro(2).xp)>=510n);assert.equal(bro(2).locationId,null);
  assert.equal(bro(2).need.active,true);assert.equal(bro(2).need.activity.type,'air-command');
  for(const id of [3,4]){assert.equal(bro(id).level,'2');assert(BigInt(bro(id).xp)>=250n);assert.equal(bro(id).need.active,false);}
  assert.equal(bro(3).locationId,'2');assert.equal(bro(4).locationId,null);
  for(const id of [5,6]){assert.equal(bro(id).hatchedAt,'0');assert.equal(bro(id).need.active,false);}
  assert.equal(doc.challenges.filter(c=>c.status==='RESOLVED').length,32);
  assert(doc.history.some(e=>e.name==='CareProvided'));
  for(const id of ['3','4'])assert.equal(doc.locations.find(l=>l.locationId===id).occupant,'0');
  // Drive the same Needs and transaction services used by the browser, using a funded
  // arbitrary player address; startup impersonation must already have been stopped.
  await assert.rejects(stack.provider.send('eth_sendTransaction',[{from:player,to:player,value:'0x0'}]));
  await stack.provider.send('hardhat_impersonateAccount',[player]);
  const settings=walletSettings(stack.runtime,'127.0.0.1');
  const wallet={settings,getState:()=>({address:player,chainId:31337,status:'connected'}),subscribe:fn=>{fn(wallet.getState());return()=>{};},
    session:async()=>({address:player,assertCurrent:async()=>{},provider:{request({method,params=[]}){
      return method==='eth_signTypedData_v4'?signer.signTypedData(JSON.parse(params[1])):stack.provider.send(method,params);
    }}})};
  const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  const worlds=createWorldClient({wallet,apiUrl:stack.runtime.worldApiUrl,origin:stack.origin,storage,
    fetcher:(url,options)=>fetch(url,{...options,headers:{...options.headers,Origin:stack.origin}})});
  const registry=defaultNeedRegistry();
  registry.register(createAppearanceNeed({worlds,storage,scope:settings.instanceId}));
  transactions=createTransactionService({wallet,settings,manifestUrl});
  needs=createNeedsService({wallet,transactions,registry,refresh:async()=>needs.update(await publication())});needs.update(doc);
  assert.equal(needs.list().length,2);
  const assignment=needs.list().find(n=>n.bro.tokenId==='1').assignment.id;
  await needs.start(assignment);
  assert.equal(needs.list().find(n=>n.assignment.id===assignment).status,'in-progress');
  await worlds.creditCores('1',[crypto.randomUUID()]);
  await worlds.save({kind:'appearance',id:'1'},{...defaultAppearance(),skin:'ice'},'0');
  assert.equal(needs.list().find(n=>n.assignment.id===assignment).status,'ready');
  const care=await needs.complete(assignment);
  await until(async()=>{await transactions.poll();return transactions.list().find(r=>r.id===care.id).phase==='reflected';},'care confirmation and publication');
  needs.update(await publication());assert.deepEqual(needs.list().map(n=>n.bro.tokenId),['2']);
  const statuses=[];
  const settled=await createPracticeChallenge({transactions,wallet,settings})({locationId:'2',tokenId:'4',choices:{action:2,power:11,defenseWeights:[10000,0,0]},onStatus:s=>statuses.push(s)});
  assert(settled.challengeId);assert(statuses.some(s=>s.includes('settled')));
  // The real territory result may make BRO 4 a defender; release before testing claim.
  await until(async()=>{const p=await publication();return p.challenges.some(c=>c.challengeId===settled.challengeId&&c.status==='RESOLVED');},'battle settlement publication');
  const afterBattle=await publication(),held=afterBattle.battleBros.find(b=>b.tokenId==='4').locationId;
  if(held)await transactions.submit({contract:'combat',functionName:'vacate',args:[4n],conflictKey:'vacate:4'});
  if(held)await until(async()=>{await transactions.poll();return (await publication()).battleBros.find(b=>b.tokenId==='4').locationId===null;},'battle winner departure');
  await stack.provider.send('evm_increaseTime',[86400]);await stack.provider.send('evm_mine',[]);
  await until(async()=>BigInt((await publication()).battleBros.find(b=>b.tokenId==='4').projectedReserves[2])>=11n,'attack power recovery');
  const fresh=await publication(),location=fresh.locations.find(l=>l.locationId==='3');
  const claim=await createTerritoryClaim({transactions,settings})({locationId:'3',tokenId:'4',defenseWeights:[10000,0,0]});
  await until(async()=>{await transactions.poll();return transactions.list().find(r=>r.id===claim.id).phase==='reflected';},'claim confirmation and publication');
  const after=await publication();assert.equal(after.battleBros.find(b=>b.tokenId==='4').locationId,'3');
  console.log('PASS: eight-BRO scenario with a level 3 Air Command Need → signed appearance save and care → challenge and settlement → open territory claim.');
} finally {needs?.destroy();transactions?.stop();await stack?.stop();}
