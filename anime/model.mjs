export const STATUS = ['unknown','unsure','unwatched','watching','watched','dropped','planned'];
export const normalize=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
export const recordKey=r=>JSON.stringify([normalize(r.title),normalize(r.season)]);
const text=(v,max,label,required=false)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error(label+'が不正です。');return v;};
const int=(v,min,max,label)=>{if(v===null)return null;if(!Number.isSafeInteger(v)||v<min||v>max)throw Error(label+'が範囲外です。');return v;};
const date=(v,label,nullable=false)=>{if(v===null&&nullable)return null;if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v)||!Number.isFinite(Date.parse(v)))throw Error(label+'が不正です。');let ds=v.slice(0,10);if(new Date(ds+'T00:00:00Z').toISOString().slice(0,10)!==ds)throw Error(label+'が不正です。');return v;};
const source=v=>{v=text(v,1000,'情報源');if(!v)return '';let u;try{u=new URL(v)}catch{throw Error('情報源のURLが不正です。')}if(u.protocol!=='https:'||u.username||u.password)throw Error('HTTPSのURLを指定してください。');return v;};
export function validateRecord(r){
 if(!r||typeof r!=='object'||Array.isArray(r))throw Error('記録が不正です。');
 const id=text(r.id,100,'ID',true); if(!STATUS.includes(r.status))throw Error('視聴状態が不正です。');
 const pending=int(r.pending,0,1,'未回答'),ask_count=int(r.ask_count,0,1000000,'質問回数');if(pending===null||ask_count===null)throw Error('質問情報が不正です。');
 const created_at=date(r.created_at,'登録日時'),updated_at=date(r.updated_at,'更新日時'),asked_at=date(r.asked_at,'質問日時',true);
 if(Date.parse(created_at)>Date.parse(updated_at))throw Error('登録日時と更新日時の順序が不正です。');
 return {id,title:text(r.title,200,'作品名',true),season:text(r.season,100,'期・クール',true),year:int(r.year,1900,2200,'公開年'),episodes:int(r.episodes,1,10000,'話数'),status:r.status,rating:int(r.rating,1,10,'星評価'),review:text(r.review,5000,'レビュー'),synopsis:text(r.synopsis,1000,'あらすじ'),source_url:source(r.source_url),pending,ask_count,asked_at,created_at,updated_at};
}
export function validateRecords(value){
 if(!Array.isArray(value)||value.length>10000)throw Error('記録の形式・件数が不正です。');
 let ids=new Set(),keys=new Set();return value.map(r=>{const v=validateRecord(r),k=recordKey(v);if(ids.has(v.id)||keys.has(k))throw Error('同一のIDまたは作品・クールが重複しています。');ids.add(v.id);keys.add(k);return v;});
}
export function parseBackup(text){
 if(typeof text!=='string'||text.length>32*1024*1024)throw Error('JSONの容量が大きすぎます。');
 let j;try{j=JSON.parse(text)}catch{throw Error('JSONの形式が不正です。')}
 if(!j||j.version!==1)throw Error('アニメ手帳バージョン1のJSONを選んでください。');
 date(j.exported_at,'バックアップ日時');return validateRecords(j.records);
}
export function makeBackup(records){return {version:1,exported_at:new Date().toISOString(),records:validateRecords(records)}}
export function saveRecord(records,payload,{now=new Date().toISOString(),id=()=>crypto.randomUUID(),ask=false}={}){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('入力が不正です。');
 let prior=payload.id?records.find(r=>r.id===payload.id):null;
 if(payload.id&&!prior)throw Error('対象が見つかりません。');
 const title=text(payload.title??prior?.title??'',200,'作品名',true).trim(),season=text(payload.season??prior?.season??'',100,'期・クール',true).trim();
 const duplicate=records.find(r=>recordKey(r)===recordKey({title,season}));
 if(prior&&duplicate&&prior.id!==duplicate.id)throw Error('同じ作品・クールが既に登録されています。');
 if(!prior)prior=duplicate;
 if(ask&&prior&&prior.status!=='unknown')return {record:prior,records,already_answered:true};
 const field=(k,d)=>Object.hasOwn(payload,k)?payload[k]:(prior?.[k]??d);
 const status=field('status','unknown');
 let pending=prior?.pending??0,ask_count=prior?.ask_count??0,asked_at=prior?.asked_at??null;
 if(ask){pending=1;ask_count++;asked_at=now;}else if((Object.hasOwn(payload,'status')&&status!=='unknown')||payload.dismiss_pending===true){pending=0;}
 const record=validateRecord({id:prior?.id??id(),title,season,status,year:field('year',null),episodes:field('episodes',null),rating:field('rating',null),review:field('review',''),synopsis:field('synopsis',''),source_url:field('source_url',''),pending,ask_count,asked_at,created_at:prior?.created_at??now,updated_at:now});
 const next=records.filter(r=>r.id!==record.id).concat(record);
 return {record,records:validateRecords(next)};
}
export function deleteRecord(records,id){if(!records.some(r=>r.id===id))throw Error('対象が見つかりません。');return records.filter(r=>r.id!==id);}
export function mergeRecords(current,incoming){
 let result=validateRecords(current).slice(),adds=0,updates=0,skips=0,conflicts=0;
 for(const r of validateRecords(incoming)){
   const i=result.findIndex(x=>x.id===r.id),j=result.findIndex(x=>recordKey(x)===recordKey(r));
   if(i>=0&&j>=0&&i!==j)throw Error('IDと作品・クールが既存の別々の記録に一致します。変更せず中止しました。');
   const idx=i>=0?i:j;if(idx<0){result.push(r);adds++;continue;}
   const x=result[idx],a=Date.parse(x.updated_at),b=Date.parse(r.updated_at);
   if(b>a){result[idx]={...r,id:x.id};updates++;}
   else if(b===a&&JSON.stringify({...r,id:x.id})!==JSON.stringify(x)){conflicts++;}
   else skips++;
 }
 return {records:validateRecords(result),adds,updates,skips,conflicts};
}
export function computeStats(records){
 const watched=records.filter(r=>r.status==='watched'),rated=records.filter(r=>r.rating!=null);
 return {courCount:watched.length,seriesCount:new Set(watched.map(r=>normalize(r.title))).size,ratedCount:rated.length,average:rated.length?rated.reduce((s,r)=>s+r.rating,0)/rated.length:null};
}
