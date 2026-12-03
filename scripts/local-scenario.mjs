import {chooseActivity} from '../../battle-bros-backend/packages/shared/src/need-activities.mjs';

// Development fixtures use real contract calls; only time, ETH funding and VRF are mocked.
export async function seedEstablishedGame({provider,ethers,admin,bros,combat,needs,stETH,vrf,playerAddress}) {
  const player=playerAddress??await (await provider.getSigner(1)).getAddress();
  if(!ethers.isAddress(player)||player===ethers.ZeroAddress)throw Error('Valid nonzero player address required');
  const opponent=await provider.getSigner(2),opponentAddress=await opponent.getAddress();
  if([admin.address,opponentAddress].some(a=>a.toLowerCase()===player.toLowerCase()))throw Error('Choose a player wallet different from local admin/account 2');
  await provider.send('hardhat_setBalance',[player,'0x'+(100n*10n**18n).toString(16)]);
  await provider.send('hardhat_impersonateAccount',[player]);
  const owner=new ethers.JsonRpcSigner(provider,player),tx=async promise=>(await promise).wait();
  // Attack, Defend, Counter weights in basis points. Veterans keep enough
  // Counter recovery for the battles that bring them to level 2.
  const trainingByToken=[
    [1,[7000,2000,1000]],
    [2,[1000,7000,2000]],
    [3,[1500,1000,7500]],
    [4,[0,0,10000]],
    [7,[7000,3000,0]], // The first day of Attack recovery must fund the opening claim.
    [8,[3400,3300,3300]],
  ];
  const defense=[10000,0,0];
  const advance=async seconds=>{await provider.send('evm_increaseTime',[seconds]);await provider.send('evm_mine',[]);};
  const boost=async()=>tx(stETH.rebase((await stETH.totalPooledEther())*101n/100n));
  try {
    for(let token=1;token<=8;token++)await tx(bros.connect(token<=6?owner:opponent).mintWithETH({value:10n**18n}));
    await boost();
    for(const [token,training] of trainingByToken)
      await tx(bros.connect(token<=6?owner:opponent).hatch(token,(token-1)%4,training,defense,`Local Bro ${token}`));
    await advance(86400);
    // Level 3 starts at 510 XP. At the default quarter-XP per three hours,
    // a 255-day tenure earns it through the same departure rule players use.
    await tx(combat.connect(owner).claim(1,2,(await combat.locations(1)).nonce,defense));
    await advance(255*86400);
    await tx(combat.connect(owner).vacate(2));
    if(await bros.levelOf(2)!==3n)throw Error('Scenario BRO 2 did not reach level 3');
    await tx(combat.connect(opponent).claim(1,7,(await combat.locations(1)).nonce,defense));
    const coder=ethers.AbiCoder.defaultAbiCoder(),domain=ethers.keccak256(ethers.toUtf8Bytes('BATTLE_RESULT'));
    // Level 2 requires 250 XP. Sixteen full-stake attacker wins earn 256 XP.
    for(const token of [3,4])for(let battle=0;battle<16;battle++) {
      await advance(86400);await boost();
      const location=await combat.locations(1),defender=await bros.broState(7),id=await combat.nextChallengeId();
      await tx(combat.connect(owner).challenge(1,token,2,10,location.nonce,defender.defenseNonce,(await provider.getBlock('latest')).timestamp+120,defense));
      const challenge=await combat.challengeState(id);
      const aw=20n+(challenge.power*100n/challenge.attackerCapacity)*6n;
      const dw=(20n+challenge.reserves[0]*100n/challenge.defenderCapacity)*challenge.config.defenderBps/10000n;
      // Choose a reproducible mock fulfillment before submission; never reroll an accepted seed.
      let seed=1n;
      while(BigInt(ethers.keccak256(coder.encode(['uint256','uint256','address','uint256','bytes32'],[seed,31337,combat.target,id,domain])))%(aw+dw)>=aw)seed++;
      await tx(vrf.fulfill(challenge.requestId,seed));
      if((await combat.challengeState(id)).status===1n)await tx(combat.resolve(id));
      if((await combat.locations(1)).occupant!==BigInt(token))throw Error('Scenario battle did not resolve as expected');
      await tx(combat.connect(owner).vacate(token));
      await tx(combat.connect(opponent).claim(1,7,(await combat.locations(1)).nonce,defense));
    }
    await advance(86400);await boost();
    await tx(combat.connect(owner).claim(2,3,(await combat.locations(2)).nonce,defense));
    await tx(needs.scheduleProbability(10000));
    const dailyNeed=async(expectedActivities=[])=>{
      const epoch=await needs.epoch()+1n;
      await provider.send('evm_setNextBlockTimestamp',[Number(epoch*86400n+1n)]);
      await tx(needs.requestNeeds());
      const day=await needs.daysByEpoch(epoch);
      let seed=99;
      if(expectedActivities.length){
        const since=(await provider.getBlock('latest')).timestamp+1;
        const candidates=await Promise.all(expectedActivities.map(async([token,type])=>{
          const state=await bros.broState(token);
          return {type,bro:{tokenId:String(token),active:true,hatchedAt:String(state.hatchedAt),level:String(await bros.levelOf(token)),
            need:{active:true,sourceEpoch:String(epoch),activeSinceTimestamp:String(since)}}};
        }));
        const publication={chainId:String((await provider.getNetwork()).chainId),deploymentId:combat.target,
          needs:{seeds:[{epoch:String(epoch),seed:''}]}};
        // Pick one mock fulfillment before submitting it, using the same
        // assignment policy as the publisher for these test activities.
        for(seed=1;seed<=256;seed++){
          publication.needs.seeds[0].seed=String(seed);
          if(candidates.every(({type,bro})=>chooseActivity(publication,bro,null).type===type))break;
        }
        if(seed>256)throw Error('Could not select the scenario Needs');
        await provider.send('evm_setNextBlockTimestamp',[since]);
      }
      await tx(vrf.fulfill(day.requestId,seed));
      for(const token of [1,2,4,8])await tx(bros.syncNeeds(token,32));
    };
    await dailyNeed();
    for(const token of [1,2,4])await tx(bros.connect(owner).care(token));
    await tx(bros.connect(opponent).care(8));
    await dailyNeed([[1,'appearance'],[2,'air-command']]);
    await tx(bros.connect(owner).care(4));await tx(bros.connect(opponent).care(8));
    await advance(86400);await boost();
    await tx(bros.settle(4));
    return {name:'established-v1',playerAddress:player,opponentAddress,roster:[
      {tokenId:'1',role:'Level 1; appearance Need'},
      {tokenId:'2',role:'Level 3; Air Command Need at Home'},
      {tokenId:'3',role:'Level 2 veteran; defends territory 2'},
      {tokenId:'4',role:'Level 2 veteran; cared for; ready to claim'},
      {tokenId:'5',role:'Unhatched'}, {tokenId:'6',role:'Unhatched'},
      {tokenId:'7',role:'Opponent; defends territory 1'}, {tokenId:'8',role:'Opponent; cared for; free'}],openLocationIds:['3','4']};
  } finally {await provider.send('hardhat_stopImpersonatingAccount',[player]);}
}
