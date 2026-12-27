export function calculate(data,state){
 const {node,targets}=data, goal={...targets,...state.goals}, hist={...data.done,...state.history};
 const names=Object.keys(node), order=[],visited=new Set(),active=new Set();
 function dfs(n){if(active.has(n))throw Error("配合ルートが循環しています："+n);if(visited.has(n))return;if(!node[n])throw Error("未登録素材："+n);active.add(n);for(const p of node[n].p)dfs(p);active.delete(n);visited.add(n);order.push(n)}
 names.forEach(dfs);
 const used={};for(const [n,v] of Object.entries(hist)){if(!node[n])continue;for(const p of node[n].p)if(p in goal)used[p]=(used[p]||0)+v;}
 const stock={...data.stock};
 for(const n of Object.keys(goal))stock[n]=Math.max(0,(hist[n]||0)-(used[n]||0));
 Object.assign(stock,state.stock);
 const demand={},qty={},requiredBy={};
 for(const n of [...order].reverse()){
  const downstream=demand[n]||0, have=stock[n]||0, g=goal[n]||0;
  qty[n]=Math.max(0,n in goal?Math.max(g-(hist[n]||0),downstream+(g>0?1:0)-have):downstream-have);
  for(const p of node[n].p){if(qty[n]>0){demand[p]=(demand[p]||0)+qty[n];(requiredBy[p]??={})[n]=(requiredBy[p][n]||0)+qty[n];}}
 }
 return {qty,demand,stock,hist,goal,requiredBy,order};
}
export function progress(data,state,plan){
 const checked=n=>Math.min(plan.qty[n]||0,state.checks[n]||0);
 let total=0,complete=0,scout=0,breed=0,goals=0,goalsDone=0;
 for(const n of Object.keys(data.node)){const q=plan.qty[n],c=checked(n),left=q-c;total+=q;complete+=c;if(data.node[n].p.length)breed+=left*(data.node[n].p.length===4?3:1);else scout+=left;if(n in plan.goal&&q>0){goals+=q;goalsDone+=c}}
 return {total,complete,scout,breed,goals,goalsDone};
}
export function rowProgress(n,state,plan){
 const additionalTotal=plan.qty[n]||0;
 const additional=Math.min(additionalTotal,state.checks[n]||0);
 const previous=n in plan.goal?(plan.hist[n]||0):Math.min(plan.demand[n]||0,plan.stock[n]||0);
 const recorded=state.checks[n]||0;
 return {completed:previous+recorded,total:previous+Math.max(additionalTotal,recorded),additional,additionalTotal};
}
export function historyOverview(data,state,plan){
 const original=Object.keys(data.targets);
 const registered=original.filter(n=>rowProgress(n,state,plan).completed>0).length;
 const all=Object.keys(plan.goal).filter(n=>plan.goal[n]>0||plan.qty[n]>0);
 return {registered,goalCount:original.length,made:all.reduce((sum,n)=>sum+rowProgress(n,state,plan).completed,0),total:all.reduce((sum,n)=>sum+rowProgress(n,state,plan).total,0)};
}
