(()=>{"use strict";
const $=id=>document.getElementById(id);
const normalize=s=>s.normalize("NFKC").replace(/\r/g,"");
function extract(s){
s=normalize(s);const ls=s.split("\n").map(x=>x.trim()).filter(Boolean), compact=x=>x.replace(/[ \t\u3000]/g,"");
const dates=new Set();for(const line of ls){const l=compact(line);for(const m of l.matchAll(/(20\d{2})[年\/.\-](\d{1,2})[月\/.\-](\d{1,2})|令和(元|\d{1,2})年(\d{1,2})月(\d{1,2})/g)){const y=m[1]?+m[1]:2018+(m[4]==="元"?1:+m[4]),mo=+(m[2]||m[5]),day=+(m[3]||m[6]),dt=new Date(Date.UTC(y,mo-1,day));if(dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===day)dates.add(dt.toISOString().slice(0,10));}}
const amounts=new Set();for(let i=0;i<ls.length;i++){const l=compact(ls[i]);if(/小計|税額|消費税|お預|釣銭|お釣|点数|値引|対象|内税|外税|税抜|現金|カード|残高|ポイント/.test(l))continue;const label=l.match(/(?:お買[い]?上[げ]?金額|お支払[い]?金額|お会計|領収金額|ご請求額|税込合計|合計金額|総合計|総額|合計|TOTAL)/i);let tail=label?l.slice(label.index+label[0].length).replace(/^[:：]/,""):"";if(label&&!tail&&ls[i+1])tail=compact(ls[i+1]);if(!label&&/^[(]?([¥￥])/.test(l))continue;if(!label)continue;const m=tail.match(/^[¥￥]?\*{0,3}(\d{1,3}(?:,\d{3})+|\d+)(?:円|[ー\-])?$/);if(m){const n=Number(m[1].replaceAll(",",""));if(Number.isSafeInteger(n)&&n>0&&n<=999999999999)amounts.add(n);}}
let store=ls.slice(0,9).find(x=>/[\p{L}]/u.test(x)&&!/領収書|レシート|電話|登録番号|お買上|ありがとうございます|20\d{2}|令和|^\d|〒|住所|様$/.test(compact(x)))||"";
return {date:dates.size===1?[...dates][0]:"",amount:amounts.size===1?[...amounts][0]:null,store:store.slice(0,150),raw:s};}
async function prepareImage(file){const u=URL.createObjectURL(file);try{const im=new Image();im.src=u;await im.decode();let scale=Math.min(2,2800/Math.max(im.naturalWidth,im.naturalHeight));const c=document.createElement("canvas");c.width=Math.max(1,Math.round(im.naturalWidth*scale));c.height=Math.max(1,Math.round(im.naturalHeight*scale));const ctx=c.getContext("2d",{willReadFrequently:true});ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);const d=ctx.getImageData(0,0,c.width,c.height),p=d.data,hist=new Uint32Array(256);for(let i=0;i<p.length;i+=4){let g=Math.round(.299*p[i]+.587*p[i+1]+.114*p[i+2]);p[i]=p[i+1]=p[i+2]=g;hist[g]++;}let low=0,high=255,n=p.length/4,sum=0;while(low<255&&(sum+=hist[low])<n*.015)low++;sum=0;while(high>0&&(sum+=hist[high])<n*.015)high--;if(high-low>20)for(let i=0;i<p.length;i+=4){let g=Math.max(0,Math.min(255,(p[i]-low)*255/(high-low)));p[i]=p[i+1]=p[i+2]=g;}ctx.putImageData(d,0,0);return c;}finally{URL.revokeObjectURL(u);}}
function reconcile(a,b){return {date:a.date&&a.date===b.date?a.date:"",amount:a.amount!==null&&a.amount===b.amount?a.amount:null,store:a.store&&b.store&&a.store.replace(/\s/g,"")===b.store.replace(/\s/g,"")?a.store:"",raw:a.raw+"\n--- 別方式の認識結果 ---\n"+b.raw};}
const rules=[[/駐車|パーキング|高速料金|ETC|電車|タクシー/,"旅費交通費"],[/切手|郵便|宅急便|送料/,"通信費"],[/電気料金|ガス料金|水道料金/,"水道光熱費"],[/修理|修繕/,"修繕費"],[/文具|コピー用紙|事務用品/,"事務用品費"],[/清掃用品|洗剤|厨房用品/,"消耗品費"]];
function propose(raw){const matches=rules.filter(([p,n])=>p.test(raw)&&cfg.categories.some(c=>c[1]===n)).map(x=>x[1]);return [...new Set(matches)].length===1?matches[0]:"";}
let pending=null, queue=[], generation=0, scanning=false; const clear=()=>{generation++;queue=[];pending=null;$("receiptQueue").replaceChildren();$("receiptText").value="";$("receiptApply").disabled=true;}; function showQueue(){const q=$("receiptQueue");q.replaceChildren();queue.forEach((r,i)=>{const b=document.createElement("button");b.textContent=(i+1)+"："+(r.date||"日付不明")+" / "+(r.amount?yen(r.amount):"金額不明")+" / "+(r.store||"店名不明");b.onclick=()=>{if(busy||!cfg||r.book!==book())return;pending=r;$("receiptText").value=r.raw;$("receiptApply").disabled=false;$("receiptStatus").textContent="候補 "+(i+1)+"：原本と照合してください。";};q.append(b);});}function apply(){if(!pending||!cfg||pending.book!==book()||busy)return;if(edit||$("memo").value||$("amount").value){$("receiptStatus").textContent="入力中の取引を保存するか取り消してから利用してください。";return;}resetEntry();$("date").value=pending.date||"";$("amount").value=pending.amount??"";$("memo").value=pending.store;$("direction").value="expense";const c=cfg.categories.find(x=>x[1]===pending.category);$("category").value=c?c[0]:"";$("receiptStatus").textContent="日付・合計金額・用途・科目を原本と照合してから保存してください。";$("transaction").scrollIntoView();}
$("receiptApply").onclick=apply;
$("receiptParse").onclick=()=>{if(!cfg||busy)return;const r=extract($("receiptText").value);pending={...r,book:book(),category:propose(r.raw)};$("receiptStatus").textContent="候補："+(r.date||"日付不明")+" / "+(r.amount===null?"合計不明":yen(r.amount))+" / "+(pending.category||"科目要確認");$("receiptApply").disabled=false;};

async function scan(files){if(!cfg||busy||scanning||!files.length)return;if(files.length>10||files.some(f=>f.size>20000000)){$("receiptStatus").textContent="10枚まで、各20MB以下で選択してください。";return;}
if(edit||$("memo").value||$("amount").value){$("receiptStatus").textContent="入力中の取引を保存または取り消してください。";return;}
const b=book(),user=uid;clear();const g=generation;scanning=true;let engine;const active=()=>g===generation&&uid===user&&book()===b&&!!cfg;
try{$("receiptStatus").textContent="日本語認識モデルを準備中（初回はダウンロードが必要）";
const {PaddleOCR}=await import("https://cdn.jsdelivr.net/npm/@paddleocr/paddleocr-js@0.4.2/+esm");
engine=await PaddleOCR.create({lang:"japan",ocrVersion:"PP-OCRv6",textDetectionBatchSize:1,textRecognitionBatchSize:1,ortOptions:{backend:"wasm",numThreads:1}});
for(let i=0;i<files.length&&active();i++){
$("receiptStatus").textContent=(i+1)+"/"+files.length+"枚を解析中";
try{const image=await prepareImage(files[i]);let result;try{[result]=await engine.predict(image,{textDetLimitSideLen:1600,textDetLimitType:"max",textRecScoreThresh:0.75});}finally{image.width=1;image.height=1;}
if(!active())break;
const items=(result?.items||[]).filter(x=>typeof x.text==="string"&&Number(x.score)>=0.75);
const raw=items.map(x=>x.text).join("\n");if(!raw.trim())throw Error("認識結果なし");
const r=extract(raw);queue.push({...r,book:b,category:propose(r.raw)});
}catch(e){if(active())queue.push({date:"",amount:null,store:"読み取り失敗",raw:"",book:b,category:""});}
if(active())showQueue();}
if(active()){$("receiptStatus").textContent="解析終了。原本と日付・金額・科目を照合してください。";if(queue.length===1&&queue[0].raw){pending=queue[0];$("receiptText").value=pending.raw;$("receiptApply").disabled=false;apply();}}
}catch(e){if(active())$("receiptStatus").textContent="新しい認識エンジンを起動できませんでした。通信環境を確認し再試行してください。 ("+String(e.message||e).slice(0,180)+")";}
finally{if(engine)try{await engine.dispose();}catch(e){}scanning=false;$("receiptFile").value="";$("receiptMulti").value="";}}
window.choboScanReceipt=scan;
$("receiptFile").onchange=()=>scan(Array.from($("receiptFile").files));
$("receiptMulti").onchange=()=>scan(Array.from($("receiptMulti").files));

for(const id of ["book","logout"])$(id).addEventListener(id==="book"?"change":"click",()=>{clear();$("receiptStatus").textContent="";});
})();