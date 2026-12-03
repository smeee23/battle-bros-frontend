import {createLocalSessionNeed} from './local-session-need.mjs';

export function createAirCommandNeed({storage,scope}){
  return createLocalSessionNeed({storage,scope,type:'air-command',title:'Cleared for takeoff',startsInWorld:true,
    instructions:'Your BRO wants a little air time! Meet the Home requirements, then walk up to the base of Air Command. Fly over the destination or get shot down during a combat exercise.',
    startedMessage:'Choose a flight at Air Command.',
    retryMessage:'Fly over the destination or get shot down to finish the Need.',
    results:new Map([['flyover','Flyby complete.'],['shot-down','Shot down in the exercise. Flyby complete.']]),
  });
}
