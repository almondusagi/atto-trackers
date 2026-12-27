import {calculate,progress,rowProgress,historyOverview} from "./calc.mjs";
import {FORMAT,VERSION,EMPTY,emptyBase,validateDocument,readRemote,writeRemote} from "./storage.mjs";
const catalog=await (async()=>{try{const r=await fetch(new URL("./data.json",import.meta.url),{cache:"no-cache"});if(!r.ok)throw Error();return await r.json()}catch{document.getElementById("sync").textContent="配合データを取得できません・再読み込みしてください";throw Error("配合データを取得できません")}})();
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[a]));
let base=emptyBase(),data={...catalog,...base},state=EMPTY(),plan,tab="goals",opened=new Set(),pages={},locationFilter="",ready=false,dirty=false,busy=false,remoteRevision=null;
const storeKey="dqm4-pages-progress-v2", configKey="dqm4-pages-sync-v1";
let config={key:""},lastLocalSerialized=null;
function sync(t,w=false){$("sync").textContent=t;$("sync").classList.toggle("status-warn",w)}
function err(t=""){$("err").textContent=t;$("sync-error").textContent=t}
function backupDoc(){return {format:FORMAT,version:VERSION,base,state}}
function setDoc(doc){base=doc.base;state=doc.state;data={...catalog,...base};$("migration-note").textContent=base.notes||"以前の配合手帳から移行する場合は、復元データ（JSON）を最初に読み込んでください。新規に使う場合は、目標を選んで追加できます。"}
function localSave(){
 try{if(localStorage.getItem(storeKey)!==lastLocalSerialized){sync("別タブで変更・この画面の記録を保持",true);err("別タブの変更があります。現在の内容をバックアップしてから再読み込みしてください。");return false}const payload=JSON.stringify({document:backupDoc(),dirty,remoteRevision});localStorage.setItem(storeKey,payload);lastLocalSerialized=payload;return true}catch{sync("端末に保存できません・要バックアップ",true);err("端末保存に失敗しました。バックアップを書き出してください。");return false}
}
function status(){
 if(config.key){sync(dirty?"端末に保存済み・未同期":remoteRevision===null?"端末に保存済み・更新待ち":"端末とクラウド同期済み",dirty||remoteRevision===null)}
 else sync("この端末に保存済み");
}
let saveTimer=null;
function cancelAuto(){if(saveTimer!==null){clearTimeout(saveTimer);saveTimer=null}}
function schedulePush(){cancelAuto();if(config.key&&dirty&&remoteRevision!==null&&!busy)saveTimer=setTimeout(()=>{saveTimer=null;push()},650)}
function mutate(){dirty=true;err();const saved=localSave();if(saved)status();render();if(saved)schedulePush();else cancelAuto()}
function toggleBusy(v){busy=v;for(const id of ["cloud-reload","cloud-save","cloud-config-save","cloud-disconnect"])$(id).disabled=v}
function snapshot(){return JSON.stringify(backupDoc())}
function requireUnchanged(before,stored){if(before!==snapshot()||stored!==localStorage.getItem(storeKey))throw Error("同期中に記録が変更されました。端末の変更を保持しています。")}
function acceptRemote(j,interactive){
 const doc=validateDocument(j.document,catalog.node);
 if(snapshot()!==JSON.stringify(doc)&&dirty){
   if(!interactive||!confirm("クラウドの最新記録で端末の未同期変更を置き換えますか？ 残したい場合はキャンセルし、バックアップを書き出してください。")){err("端末の未同期記録を保持しました。確認後に更新してください。");return false}
 }
 setDoc(doc);remoteRevision=j.revision;dirty=false;if(localSave())status();render();return true;
}
async function pull(interactive=true){
 if(busy||!config.key){if(!busy&&interactive)err("先に連携設定を登録してください");return}
 cancelAuto();err();toggleBusy(true);const before=snapshot(),stored=localStorage.getItem(storeKey);
 try{const j=await readRemote(config);requireUnchanged(before,stored);acceptRemote(j,interactive)}
 catch(e){err(e.message);sync("クラウド取得失敗・端末データ保持",true)}
 finally{toggleBusy(false)}
}
async function push(){
 if(busy||!config.key){if(!busy)err("先に連携設定を登録してください");return}
 if(remoteRevision===null){err("先に「更新（クラウドから取得）」を押してください");return}
 if(localStorage.getItem(storeKey)!==lastLocalSerialized){err("別タブの変更があります。現在の記録をバックアップして再読み込みしてください。");return}
 if(!dirty)return pull(true);
 cancelAuto();err();toggleBusy(true);const before=snapshot(),doc=JSON.parse(before);let success=false;
 try{
  const j=await writeRemote(config,remoteRevision,doc);
  // Changes made during the request are not lost. Use the new SHA on the next save.
  remoteRevision=j.revision;dirty=snapshot()!==before;success=localSave();if(success)status();
 }catch(e){dirty=true;remoteRevision=null;localSave();err(e.message);sync(e.conflict?"同期競合・端末データ保持":"クラウド保存失敗・端末データ保持",true)}
 finally{toggleBusy(false);if(success&&dirty)schedulePush()}
}
$("cloud-config-save").onclick=async()=>{
 if(busy)return;cancelAuto();const before=snapshot(),stored=localStorage.getItem(storeKey);toggleBusy(true);
 try{
  const next={key:$("cloud-key").value.trim()||config.key,remember:$("remember-key").checked};
  if(!next.key||next.key.length<16||next.key.length>512||/\s/.test(next.key))throw Error("GitHub連携キーを確認してください");
  const j=await readRemote(next);requireUnchanged(before,stored);
  if(next.remember){localStorage.setItem(configKey,JSON.stringify(next));sessionStorage.removeItem(configKey)}
  else{sessionStorage.setItem(configKey,JSON.stringify(next));localStorage.removeItem(configKey)}
  if(next.key!==config.key)remoteRevision=null;
  config=next;$("cloud-key").value="";err();
  if(!acceptRemote(j,true)){remoteRevision=null;localSave();status()}
 }catch(e){err(e.message)}finally{toggleBusy(false)}
};
$("cloud-disconnect").onclick=()=>{
 if(busy)return;cancelAuto();
 try{localStorage.removeItem(configKey);sessionStorage.removeItem(configKey);config={key:""};remoteRevision=null;$("cloud-key").value="";$("remember-key").checked=false;err();if(localSave())status()}catch(e){err(e.message)}
};
$("cloud-reload").onclick=()=>pull(true);$("cloud-save").onclick=push;
function init(){
 try{
  lastLocalSerialized=localStorage.getItem(storeKey);const stored=JSON.parse(lastLocalSerialized||"null");
  if(stored){setDoc(validateDocument(stored.document,catalog.node));dirty=!!stored.dirty;remoteRevision=typeof stored.remoteRevision==="string"&&/^[0-9a-f]{40}$/.test(stored.remoteRevision)?stored.remoteRevision:null}
  const c=JSON.parse(sessionStorage.getItem(configKey)??localStorage.getItem(configKey)??"null");
  if(c&&typeof c.key==="string"&&c.key){config={key:c.key,remember:!!c.remember};$("remember-key").checked=!!c.remember}
  else remoteRevision=null
 }catch(e){err("保存データを読み込めませんでした。バックアップから復元してください。")}
 ready=true;setDoc(backupDoc());status();render();
 if(config.key){if(dirty&&remoteRevision!==null)schedulePush();else pull(false)}
}
function count(n){return Math.min(plan.qty[n]||0,state.checks[n]||0)}
function change(n,delta){const cur=state.checks[n]||0,q=plan.qty[n]||0;state.checks[n]=Math.max(0,Math.min(Math.max(q,cur),cur+delta));mutate()}
function fmt(n){return n.toLocaleString("ja-JP")}
function rank(n){const d=data.node[n];return d.generic?"条件":d.rank}
function route(d){if(d.p.length===4)return "（"+d.p.slice(0,2).join(" × ")+"）＋（"+d.p.slice(2).join(" × ")+"）";return d.p.join(" × ")}
function stats(){
 const p=progress(data,state,plan),h=historyOverview(data,state,plan);
 const values=[["初期目標の図鑑登録",fmt(h.registered)+" / "+fmt(h.goalCount),h.goalCount?Math.round(h.registered/h.goalCount*100):0],["目標の累計作成（暫定含む）",fmt(h.made)+" / "+fmt(h.total),h.total?Math.round(h.made/h.total*100):100],["残り素材",fmt(p.scout)+"体"],["残り配合",fmt(p.breed)+"回"]];
 $("stats").innerHTML=values.map(([label,value,bar])=>'<div class="stat"><label>'+label+'</label><b>'+value+'</b>'+(bar===undefined?"":'<div class="bar"><span style="width:'+bar+'%"></span></div>')+'</div>').join("");
 $("progressnote").textContent="今回追加分のチェック："+fmt(p.complete)+" / "+fmt(p.total)+"（過去に作成済みのものはここに含めず、累計欄に反映）";
}
function button(n,label,action,disabled=false,cls=""){return '<button class="'+cls+'" data-n="'+esc(n)+'" data-action="'+action+'" '+(disabled?"disabled":"")+'>'+label+'</button>'}
function detail(n,d,q,c){const parents=d.p.length?'<h3>配合親</h3><div class="pills">'+d.p.map(p=>button(p,esc(p),"jump",false,"pill")).join("")+'</div><div class="small">'+esc(d.cond)+(d.p.length===4?" ・中間親の種族は自由、計3回の配合":"")+'</div>':'<h3>出現エリア・入手方法</h3><div>'+esc(d.loc)+'</div><div class="small">'+esc(d.cond)+(d.generic?"（上記は該当素材がいるエリアの候補）":"")+'</div>';
const uses=Object.entries(plan.requiredBy[n]||{});const limit=30,pg=Math.min(pages[n]||0,Math.max(0,Math.ceil(q/limit)-1)),start=pg*limit,end=Math.min(q,start+limit);
const checks=Array.from({length:end-start},(_,i)=>{const j=start+i+1;return button(n,(j<=c?"✓ ":"")+j,j<=c?"minus":"plus",false,"check-unit"+(j<=c?" checked":""))}).join("");
return '<div class="detail">'+parents+(d.note?'<p class="small">'+esc(d.note)+'</p>':"")+(uses.length?'<h3>この素材を使う配合</h3><div class="pills">'+uses.map(([p,v])=>button(p,esc(p)+' ×'+v,"jump",false,"pill")).join("")+'</div>':"")+'<h3>計画の調整</h3><label>計画開始時の手持ち <input type="number" min="0" max="9999" data-field="stock" data-n="'+esc(n)+'" value="'+(plan.stock[n]||0)+'"> 体</label>'+(n in plan.goal?'<label>目標総作成数 <input type="number" min="0" max="9999" data-field="goals" data-n="'+esc(n)+'" value="'+(plan.goal[n]||0)+'"> 体</label><label>以前作成済み <input type="number" min="0" max="9999" data-field="history" data-n="'+esc(n)+'" value="'+(plan.hist[n]||0)+'"> 体</label>':"")+'<div class="small">既に持っていた素材はここで数を設定。これから入手した分は＋1を押します。</div>'+(q>0?'<h3>今回の追加分を1体ずつチェック　'+c+' / '+q+'</h3><div class="checks">'+checks+'</div>'+(q>limit?'<div>'+button(n,"前の30体","prev",pg===0,"mini")+' <span class="small">'+(start+1)+'–'+end+' / '+q+'</span> '+button(n,"次の30体","next",end>=q,"mini")+'</div>':"")+'<div class="pills">'+button(n,"全数チェック","fill",c>=q,"mini")+button(n,"今回分を0に戻す","clear",c===0,"mini")+'</div>':"")+'</div>'}
function row(n){
 const d=data.node[n],q=plan.qty[n]||0,c=count(n),isGoal=n in plan.goal,done=q===0||c===q;
 const pr=rowProgress(n,state,plan),past=plan.hist[n]||0,unknown=base.unknownCounts.includes(n);
 const meta=d.p.length?route(d):d.loc;
 const report=data.reported.filter(r=>r.name===n);
 const historyText=isGoal? (past>0?'過去 '+past+'体作成済':'以前の作成報告なし')+(unknown?'（数量未確認・最低1体で計算）':'')+' ／ これから '+Math.max(0,q-c)+'体'+(past>0&&past>=plan.goal[n]&&q>0?'（旧目標達成・追加需要）':''):'';
 const historicalBadge=isGoal&&pr.completed>0?'<span class="kind done-badge">図鑑登録済</span>':'';
 const surplus=(state.checks[n]||0)>q?'<div class="small">今回の記録：'+state.checks[n]+'体 ／ 現計画で必要：'+q+'体（計画変更前の記録も保持）</div>':"";
 const completeBadge=done?'<span class="kind done-badge">✓ 確保済</span>':'';
 const pastRecord=report.length?'<div class="small">'+esc(report.at(-1).date)+'：'+esc(report.at(-1).summary)+'</div>':'';
 return '<article class="row'+(done?" done":"")+'"><div class="row-head"><div><div class="row-title"><span>'+esc(n)+'</span><span class="rank">'+esc(rank(n))+'</span><span class="kind">'+(d.p.length===4?"4体配合":d.p.length?"配合":d.generic?"条件素材":"スカウト")+'</span>'+(isGoal?'<span class="kind">目標</span>':'')+historicalBadge+completeBadge+'</div><div class="row-meta">'+esc(meta)+'</div>'+(isGoal?'<div class="history-inline">'+esc(historyText)+'</div>':'')+pastRecord+surplus+(plan.stock[n]>0?'<div class="small">開始時手持ち：'+plan.stock[n]+'体（推定または入力値）</div>':'')+'</div><div class="qty">'+button(n,"−","minus",(state.checks[n]||0)<=0)+'<span class="num">'+pr.completed+' / '+pr.total+'</span>'+button(n,"＋1","plus",done)+button(n,opened.has(n)?"閉じる":"詳細","toggle",false,"mini")+'</div></div>'+(opened.has(n)?detail(n,d,q,c):"")+'</article>';
}
function renderHistory(term){
 $("addgoal").classList.add("hidden");$("locfilter").classList.add("hidden");$("donefilter").classList.add("hidden");
 const reports=data.reported.filter(r=>!term||(r.name+" "+r.summary+" "+r.detail).toLowerCase().includes(term));
 $("rows").innerHTML='<div class="note"><strong>チャットで報告された実績</strong><br>過去に作成・所持した数と現在の手持ちは別に扱います。後続配合で使用した素材は現在の在庫に二重計上しません。</div>'+reports.map(r=>'<article class="history-card"><div class="history-head"><span>'+esc(r.name)+'　<span class="small">'+esc(r.date)+'</span></span><strong>'+esc(r.summary)+'</strong></div><div class="small">'+esc(r.detail)+'</div>'+button(r.name,"配合・必要数を確認","jump",false,"mini")+'</article>').join("")+(reports.length?'':'<div class="empty">一致する報告がありません。</div>');
}
function render(){if(!ready)return;plan=calculate(data,state);stats();const term=$("search").value.trim().toLowerCase();if(tab==="history"){renderHistory(term);return;} $("donefilter").classList.remove("hidden");const showdone=$("showdone").checked;let names=plan.order.filter(n=>{const d=data.node[n];if(tab==="goals"&&!(n in plan.goal))return false;if(tab==="scout"&&d.p.length)return false;if(tab==="breed"&&!d.p.length)return false;if(!showdone&&count(n)>=plan.qty[n]&&!(tab==="all"&&term))return false;if(showdone&&!plan.qty[n]&&!(n in plan.goal)&&!(plan.demand[n]>0)&&!(state.checks[n]>0)&&!term)return false;if(locationFilter&&tab==="scout"&&!d.loc.includes(locationFilter))return false;return !term||(n+" "+d.loc+" "+d.p.join()+" "+d.cond).toLowerCase().includes(term)});
 if(tab==="goals")names.sort((a,b)=>Object.keys(plan.goal).indexOf(a)-Object.keys(plan.goal).indexOf(b));
 if(tab==="scout")names.sort((a,b)=>data.node[a].loc.localeCompare(data.node[b].loc,"ja")||a.localeCompare(b,"ja"));
 $("locfilter").classList.toggle("hidden",tab!=="scout");
 const allLoc=[...new Set(plan.order.filter(n=>!data.node[n].p.length&&plan.qty[n]>0).flatMap(n=>data.node[n].loc.split("、").map(l=>l.split("（")[0])))].filter(Boolean).sort((a,b)=>a.localeCompare(b,"ja"));
 $("locfilter").innerHTML='<option value="">すべての場所</option>'+allLoc.map(l=>'<option value="'+esc(l)+'">'+esc(l)+'</option>').join("");$("locfilter").value=locationFilter;
 $("addgoal").classList.toggle("hidden",tab!=="goals");
 if(tab==="goals"){$("addgoal").innerHTML='<select id="newgoal"><option value="">追加目標を選ぶ</option>'+Object.keys(data.node).filter(n=>!data.node[n].generic&&!(n in plan.goal)).sort((a,b)=>a.localeCompare(b,"ja")).map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join("")+'</select><button id="add" type="button">1体追加</button><span class="small">'+names.length+'種表示</span>'; }
 $("rows").innerHTML=names.length?names.map(row).join(""):'<div class="empty">該当する未完了の項目はありません。</div>';
}
document.querySelector(".tabs").addEventListener("click",e=>{const b=e.target.closest("[data-tab]");if(!b)return;tab=b.dataset.tab;$("showdone").checked=(tab==="goals");for(const b2 of document.querySelectorAll("[data-tab]"))b2.classList.toggle("active",b2===b);render()});
$("search").addEventListener("input",render);$("showdone").addEventListener("change",render);$("locfilter").addEventListener("change",e=>{locationFilter=e.target.value;render()});
$("addgoal").addEventListener("click",e=>{if(e.target.id==="add"&&$("newgoal").value){state.goals[$("newgoal").value]=1;mutate()}});
$("rows").addEventListener("click",e=>{const b=e.target.closest("button[data-action]");if(!b)return;const n=b.dataset.n,a=b.dataset.action;if(a==="plus")change(n,1);if(a==="minus")change(n,-1);if(a==="fill"){state.checks[n]=plan.qty[n];mutate()}if(a==="clear"){state.checks[n]=0;mutate()}if(a==="toggle"){opened.has(n)?opened.delete(n):opened.add(n);render()}if(a==="prev"||a==="next"){pages[n]=Math.max(0,(pages[n]||0)+(a==="next"?1:-1));render()}if(a==="jump"){tab="all";document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x.dataset.tab===tab));$("search").value=n;$("showdone").checked=true;opened.add(n);render();window.scrollTo({top:0,behavior:"smooth"})}});
$("rows").addEventListener("change",e=>{const el=e.target;if(!el.dataset.field)return;const v=Number(el.value);if(Number.isInteger(v)&&v>=0&&v<=9999){state[el.dataset.field][el.dataset.n]=v;mutate()}else render()});
$("export").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(backupDoc(),null,2)],{type:"application/json"}));a.download="atto-dqm4-breeding-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$("import").onclick=()=>$("file").click();
$("file").onchange=async()=>{
 try{
  const file=$("file").files[0];if(!file)return;
  if(file.size>2000000)throw Error("バックアップが大きすぎます");
  const doc=validateDocument(JSON.parse(await file.text()),catalog.node,base);
  if(confirm("現在の計画・履歴・チェック・手持ち設定をバックアップで置き換えますか？")){setDoc(doc);mutate()}
 }catch(e){err(e.message||"バックアップ形式を確認してください。")}finally{$("file").value=""}
};
window.addEventListener("storage",ev=>{if(ev.key===storeKey&&ev.newValue!==lastLocalSerialized){cancelAuto();sync("別タブで変更・要再読み込み",true);err("別タブで記録が変更されました。未同期の内容があれば先にバックアップし、再読み込みしてください。")}});
init();
