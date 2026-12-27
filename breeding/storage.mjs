export const FORMAT="dqm4-breeding";
export const VERSION=2;
export const EMPTY=()=>({checks:{},stock:{},history:{},goals:{}});
export const emptyBase=()=>({targets:{},done:{},available:{},stock:{},reported:[],unknownCounts:[],notes:""});
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const text=(s,max)=>{if(typeof s!=="string"||s.length>max)throw Error("文字列の形式が不正です");return s};
const name=(n,node)=>{if(typeof n!=="string"||!Object.hasOwn(node,n))throw Error("未登録モンスター");return n};
const counts=(v,node)=>{if(!plain(v))throw Error("数量データの形式が不正です");const out={};for(const [n,q] of Object.entries(v)){name(n,node);if(!Number.isSafeInteger(q)||q<0||q>9999)throw Error("数量は0～9999の整数で指定してください");out[n]=q}return out};
export function validateDocument(j,node,currentBase=null){
 if(!plain(j))throw Error("バックアップ形式が不正です");
 if(j.version===1&&!j.format&&j.state){
  if(!currentBase||Object.keys(currentBase.targets).length===0)throw Error("旧形式のデータです。先に移行用の完全バックアップ（v2）を読み込んでください");
  j={format:FORMAT,version:VERSION,base:currentBase,state:j.state};
 }
 if(j.format!==FORMAT||j.version!==VERSION||!plain(j.base)||!plain(j.state))throw Error("対応していないバックアップ形式です");
 const b=emptyBase(),s=EMPTY();
 for(const k of ["targets","done","available","stock"])b[k]=counts(j.base[k],node);
 if(!Array.isArray(j.base.reported)||j.base.reported.length>1000)throw Error("履歴が不正です");
 b.reported=j.base.reported.map(r=>{if(!plain(r))throw Error("履歴が不正です");return{date:text(r.date,100),name:name(r.name,node),summary:text(r.summary,2000),detail:text(r.detail,5000)}});
 if(!Array.isArray(j.base.unknownCounts))throw Error("不明数量データが不正です");
 b.unknownCounts=[...new Set(j.base.unknownCounts.map(n=>name(n,node)))];
 b.notes=text(j.base.notes,20000);
 for(const k of Object.keys(s))s[k]=counts(j.state[k],node);
 return{format:FORMAT,version:VERSION,base:b,state:s};
}
export const REPO="almondusagi/atto-tracker-data";
export const FILE="breeding.json";
export const REPO_API="https://api.github.com/repos/"+REPO;
export const CONTENT_API=REPO_API+"/contents/"+FILE;
const SHA=/^[0-9a-f]{40}$/;
const request=(key,method="GET",body)=>({method,headers:{Authorization:"Bearer "+key,Accept:"application/vnd.github+json",...(body?{"Content-Type":"application/json"}:{})},credentials:"omit",redirect:"error",cache:"no-store",...(body?{body:JSON.stringify(body)}:{})});
const publicError=()=>Error("安全のため非公開リポジトリ以外にはアクセスしません");
async function ensurePrivate(key,fetcher){
 const res=await fetcher(REPO_API,request(key));
 if(!res.ok)throw Error("連携リポジトリを確認できません（HTTP "+res.status+"）");
 const j=await res.json();
 if(!plain(j)||j.private!==true||String(j.full_name).toLowerCase()!==REPO.toLowerCase()||j.default_branch!=="main")throw publicError();
}
const encode=j=>{const bytes=new TextEncoder().encode(JSON.stringify(j,null,2)+"\n");if(bytes.length>750000)throw Error("共有ファイルのサイズが大きすぎます");let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary)};
const decode=content=>{const bytes=Uint8Array.from(atob(content.replace(/\s+/g,"")),c=>c.charCodeAt(0));if(bytes.length>750000)throw Error("共有ファイルのサイズが大きすぎます");return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))};
export async function readRemote(config,fetcher=fetch){
 await ensurePrivate(config.key,fetcher);
 const res=await fetcher(CONTENT_API+"?ref=main",request(config.key));
 if(res.status===404)throw Error("共有ファイルを確認できません。キーの権限を確認してください。");
 if(!res.ok)throw Error("取得に失敗しました（HTTP "+res.status+"）");
 const j=await res.json();
 if(!plain(j)||!SHA.test(j.sha)||j.type!=="file"||j.path!==FILE||j.encoding!=="base64"||typeof j.content!=="string")throw Error("APIの応答形式が不正です");
 return {revision:j.sha,document:decode(j.content)};
}
export async function writeRemote(config,revision,document,fetcher=fetch){
 if(!SHA.test(revision||""))throw Error("先にクラウドから最新データを取得してください");
 await ensurePrivate(config.key,fetcher);
 const res=await fetcher(CONTENT_API,request(config.key,"PUT",{message:"Update breeding progress",content:encode(document),branch:"main",sha:revision}));
 if(res.status===409||res.status===422){const err=Error("別端末で更新されたか、変更が競合しました。現在のデータは保持しました。バックアップを書き出してから最新データを取得してください。");err.conflict=true;throw err}
 if(!res.ok)throw Error("保存に失敗しました（HTTP "+res.status+"）");
 const j=await res.json();if(!plain(j)||!SHA.test(j?.content?.sha||""))throw Error("APIの応答形式が不正です");
 const check=await readRemote(config,fetcher);
 if(check.revision!==j.content.sha||JSON.stringify(check.document)!==JSON.stringify(document)){const e=Error("保存後の確認で不一致が見つかりました。データを保持し、最新データの取得が必要です。");e.conflict=true;throw e}
 return {revision:j.content.sha};
}
