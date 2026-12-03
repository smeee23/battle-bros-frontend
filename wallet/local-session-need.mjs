export function createLocalSessionNeed({storage,scope,type,title,instructions,results,startedMessage,retryMessage,startsInWorld,startLabel,launch}){
  const key=bro=>'battlebros.'+type+'-need.v1:'+scope+':'+bro.owner.toLowerCase()+':'+bro.tokenId;
  let pending=null;

  function bind(id){
    const context=pending;
    if(!context||context.assignment.id!==id)return null;
    return outcome=>{
      if(pending!==context||!context.isCurrent())return;
      if(!results.has(outcome)){
        context.report(retryMessage);
        return;
      }
      const {bro,complete,report}=context;
      try{storage?.setItem(key(bro),JSON.stringify({id,outcome}));}catch{/* The service tracks completion in this tab. */}
      complete(outcome);
      report(results.get(outcome));
    };
  }

  return {
    type,version:'1',title,instructions,startsInWorld,startLabel,launch,bind,
    start(context){
      pending=context;
      context.report(startedMessage);
      return ()=>{if(pending===context)pending=null;};
    },
    validateCompletion:outcome=>results.has(outcome),
    readProgress({bro,assignment}){
      try{
        const record=JSON.parse(storage?.getItem(key(bro))??'null');
        if(record?.id===assignment.id&&results.has(record.outcome))return {started:true,ready:true,message:results.get(record.outcome)};
      }catch{/* Completion can still be used in the current session. */}
      return null;
    },
  };
}
