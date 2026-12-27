import {validateRecords,parseBackup,makeBackup,saveRecord,deleteRecord,mergeRecords} from './model.mjs';
export const REPO='almondusagi/atto-tracker-data',PATH='anime.json',BRANCH='main';
const BASE='https://api.github.com/repos/'+REPO;
const KEY='atto-anime-log-records-v1',CONFIG='atto-anime-log-github-v1';
const MAX_BYTES=900000;
const sha=v=>typeof v==='string'&&/^[0-9a-f]{40}$/i.test(v);
const read=()=>{try{const raw=localStorage.getItem(KEY);if(raw===null)return {records:[],revision:null,dirty:false};const x=JSON.parse(raw);if(!x||!Object.hasOwn(x,'revision')||!(x.revision===null||sha(x.revision))||typeof x.dirty!=='boolean')throw Error('保存形式が不正です。');return {records:validateRecords(x.records),revision:x.revision,dirty:x.dirty};}catch(e){throw Error('端末内の記録を読めません。上書きせず、バックアップから復元してください。 '+e.message)}};
const write=x=>{validateRecords(x.records);localStorage.setItem(KEY,JSON.stringify(x));return x;};
export function getConfig(){try{const c=JSON.parse(sessionStorage.getItem(CONFIG)??localStorage.getItem(CONFIG)??'null');return c&&typeof c.key==='string'?c:null;}catch{return null;}}
export function setConfig({key,remember=false}){
 if(typeof key!=='string'||key.length<16||key.length>512||/\s/.test(key))throw Error('GitHubのアクセストークンを確認してください。');
 const c={key,remember:Boolean(remember)},before=getConfig();
 if(before?.key!==c.key){const s=read();write({...s,revision:null,dirty:s.records.length>0});}
 // Store the token only when explicitly authorized. Never include it in JSON exports.
 if(c.remember){localStorage.setItem(CONFIG,JSON.stringify(c));sessionStorage.removeItem(CONFIG);}
 else{sessionStorage.setItem(CONFIG,JSON.stringify(c));localStorage.removeItem(CONFIG);}
 return c;
}
export function disconnect(){localStorage.removeItem(CONFIG);sessionStorage.removeItem(CONFIG);const s=read();write({...s,revision:null,dirty:s.records.length>0});}
export function encodeUTF8(value){const bytes=new TextEncoder().encode(value);if(bytes.length>MAX_BYTES)throw Error('クラウドの記録容量上限に達しました。JSON保存は利用できます。');let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(binary);}
export function decodeUTF8(value){if(typeof value!=='string'||value.length>2*MAX_BYTES)throw Error('クラウドの記録容量が大きすぎます。');return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(value.replace(/\s+/g,'')),c=>c.charCodeAt(0)));}
async function github(path,{method='GET',body,key}={}){
 key=key??getConfig()?.key;if(!key)throw Error('先に連携設定をしてください。');
 const res=await fetch(BASE+path,{method,headers:{Authorization:'Bearer '+key,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',redirect:'error'});
 let j;try{j=await res.json()}catch{throw Error('GitHubの応答形式が違います。')}
 if(!res.ok)throw Object.assign(Error(res.status===409?'他の端末・AIによる変更があります。更新日時やバックアップを確認してください。':res.status===422?'GitHubが更新を拒否しました。権限・競合を確認してください。':res.status===401||res.status===403?'GitHubのアクセストークンと権限を確認してください。':res.status===404?'指定の非公開データリポジトリまたはanime.jsonが見つかりません。':'GitHub同期に失敗しました。'),{status:res.status});
 return j;
}
async function checkPrivate(key){
 const repo=await github('',{key});
 if(repo?.private!==true||String(repo.full_name).toLowerCase()!==REPO.toLowerCase()||repo.default_branch!==BRANCH)throw Error('指定の非公開リポジトリとmainブランチを確認できません。個人記録の送受信を中止します。');
}
const contentPath='/contents/'+PATH;
async function remoteRead(key){
 await checkPrivate(key);
 const x=await github(contentPath+'?ref='+BRANCH,{key});
 if(!x||x.type!=='file'||x.path!==PATH||!sha(x.sha)||x.encoding!=='base64')throw Error('GitHubデータファイルの形式が不正です。');
 return {records:parseBackup(decodeUTF8(x.content)),revision:x.sha,dirty:false};
}
async function remoteWrite(expected_revision,records){
 if(!sha(expected_revision))throw Error('保存前にGitHubの現在のSHAを取得してください。');
 const key=getConfig()?.key;await checkPrivate(key);
 const content=encodeUTF8(JSON.stringify(makeBackup(records),null,2));
 const x=await github(contentPath,{method:'PUT',key,body:{message:'Update anime log',content,sha:expected_revision,branch:BRANCH}});
 if(!sha(x?.content?.sha))throw Error('GitHubの保存結果を確認できません。');
 const checked=await remoteRead(key);
 if(checked.revision!==x.content.sha||JSON.stringify(checked.records)!==JSON.stringify(records))throw Error('保存後に別の変更がありました。端末の記録を保護しました。');
 return checked;
}
let syncLock=false;
export async function synchronize(){
 if(syncLock)throw Error('同期中です。少し待ってください。');syncLock=true;
 try{
  const before=read(),server=await remoteRead(),fresh=read();
  if(JSON.stringify(before)!==JSON.stringify(fresh))throw Error('同期中に端末の記録が変わりました。再度更新してください。');
  const finish=async x=>{const final=await x;if(JSON.stringify(before)!==JSON.stringify(read()))throw Error('同期中に他のタブで記録が変わりました。端末の記録を保持します。');return write(final);};
  if(before.revision===null){
   if(!before.records.length)return finish(server);
   const merged=mergeRecords(server.records,before.records);
   if(merged.conflicts)throw Error('同じ更新時刻の異なる記録があります。JSON保存して手動で確認してください。');
   if(!merged.adds&&!merged.updates)return finish(server);
   if(!confirm('端末とGitHubの初回統合：追加 '+merged.adds+'件・更新 '+merged.updates+'件・維持 '+merged.skips+'件。進めますか？'))return before;
   return finish(remoteWrite(server.revision,merged.records));
  }
  if(!before.dirty)return finish(server);
  if(server.revision!==before.revision)throw Error('端末に未同期の変更があり、クラウドも更新済みです。JSONを保存してから、クラウド優先の取得と端末JSONの再取り込みで確認してください。');
  return finish(remoteWrite(before.revision,before.records));
 }finally{syncLock=false;}
}
export async function pullCloud(){if(syncLock)throw Error('同期中です。');syncLock=true;try{const before=read(),s=await remoteRead();if(JSON.stringify(before)!==JSON.stringify(read()))throw Error('同期中に端末の記録が変わりました。');return write(s)}finally{syncLock=false}}
export function getState(){return read();}
export async function localApi(path,method='GET',payload){
 if(syncLock)throw Error('同期中です。更新完了後に操作してください。');
 const s=read();
 if(method==='GET')return {records:s.records,total:s.records.length};
 if(method==='POST'){const x=saveRecord(s.records,payload);write({...s,records:x.records,dirty:true});return {record:x.record};}
 if(method==='DELETE'){const id=decodeURIComponent(path.split('/').pop());write({...s,records:deleteRecord(s.records,id),dirty:true});return {deleted:true};}
 throw Error('不明な操作です。');
}
export function previewImport(raw){return mergeRecords(read().records,parseBackup(raw));}
export function importBackup(raw){const s=read(),m=mergeRecords(s.records,parseBackup(raw));if(m.conflicts)throw Error('更新日時が同じで内容の違う記録があります。変更せず中止しました。');if(m.adds+m.updates)write({...s,records:m.records,dirty:true});return m;}
export const exportBackup=()=>makeBackup(read().records);
export async function setupTest(key){return remoteRead(key);}
export const dataKey=KEY;
