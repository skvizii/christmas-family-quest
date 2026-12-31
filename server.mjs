import {networkInterfaces} from "node:os";
import {spawn} from "node:child_process";
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {defaults,printedNotes} from './config.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const dir=process.env.DATA_DIR||path.join(root,'data');
fs.mkdirSync(dir,{recursive:true});
const cfgFile=path.join(dir,'config.json'), stateFile=path.join(dir,'state.json'), secretFile=path.join(dir,'admin-key.txt');
const keys=['mom','dad','grandma'];
const fresh=()=>({players:Object.fromEntries(keys.map(k=>[k,{step:0,game:false,sub:0,part:false,startReady:false,ready:false}])),victoryAt:null,finished:false});
const read=(f,def)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return structuredClone(def)}};
const saveFile=(f,val)=>{const tmp=f+'.tmp';fs.writeFileSync(tmp,JSON.stringify(val,null,2),{mode:0o600});fs.renameSync(tmp,f)};
let config=read(cfgFile,defaults),state=read(stateFile,fresh());
if(!fs.existsSync(cfgFile))saveFile(cfgFile,config);
// Preserve an already-running game when upgrading an existing state file.
const alreadyPlaying=Boolean(state.finished||state.victoryAt!==null||keys.some(k=>{const p=state.players[k];return p.step>0||p.game||p.sub||p.part||p.ready}));
for(const k of keys)if(typeof state.players[k].startReady!=='boolean')state.players[k].startReady=alreadyPlaying;
let secret=process.env.ADMIN_KEY|| (fs.existsSync(secretFile)?fs.readFileSync(secretFile,'utf8').trim():crypto.randomBytes(9).toString('hex'));
if(!process.env.ADMIN_KEY&&!fs.existsSync(secretFile))fs.writeFileSync(secretFile,secret,{mode:0o600});
const accessKey=process.env.QUEST_ACCESS_KEY||'';
const normalizeEntry=value=>typeof value==='string'?value.trim().normalize('NFC').toLocaleLowerCase('ru-RU'):'';
const entryCode=normalizeEntry(process.env.QUEST_ENTRY_CODE);
const failedEntries=new Map();
const ENTRY_WINDOW=10*60*1000;
setInterval(()=>{const now=Date.now();for(const [ip,item] of failedEntries)if(item.until<=now)failedEntries.delete(ip)},60000).unref();
const cookieValue=accessKey?crypto.createHmac('sha256',accessKey).update('quest-family-session-v1').digest('hex'):'';
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const authorized=req=>!accessKey||equal((req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('quest_session='))?.slice(14),cookieValue);
const HOLD_HEARTBEAT_TIMEOUT=4000;
let holds={},holdStart=null;
const save=()=>saveFile(stateFile,state);
const all=(f)=>keys.every(k=>f(state.players[k]));
function phase(){
 if(state.finished)return 'finished';
 if(!all(p=>p.startReady))return 'waiting';
 if(all(p=>p.ready))return 'final';
 if(state.victoryAt!==null)return Date.now()-state.victoryAt<5000?'victory':'ready';
 if(all(p=>p.step===9))return all(p=>p.part)?'word':'shared';
 return 'individual';
}
function tick(){
 if(phase()!=='final'){holds={};holdStart=null;return}
 const now=Date.now();if(keys.every(k=>holds[k]&&now-holds[k]<HOLD_HEARTBEAT_TIMEOUT)){
  holdStart??=now;
  if(now-holdStart>=5000){state.finished=true;save();holdStart=null;holds={};}
 }else holdStart=null;
}
setInterval(tick,100).unref();
const norm=s=>String(s??'').trim().toUpperCase().replace(/\s+/g,'').replace(/Ё/g,'Е');
const safeTask=(role)=>{
 const p=state.players[role],t=config.roles[role].tasks[p.step];
 if(!t)return null;
 const puzzle=['word','choice','arrows','garland','frost','patience','snowball','snowman','memory','gifts','puzzle'].includes(t.type);
 const pending=puzzle&&!p.game;
 return {title:t.title,type:t.type,puzzle,pending,clue:pending&&t.type!=='frost'?null:(p.sub&&t.secondClue?t.secondClue:t.clue),question:t.question,options:t.options,instruction:t.instruction,hint:pending?t.gameHint:t.hint||'Подумай, какой предмет описан. Если трудно — попроси Арсена помочь.',sub:p.sub,photo:t.type==='photo'?config.photo:null};
};
const view=(role)=>{
 tick();const ph=phase(),r={phase:ph,players:Object.fromEntries(keys.map(k=>[k,{name:config.roles[k].name,step:state.players[k].step,part:state.players[k].part,startReady:state.players[k].startReady,ready:state.players[k].ready,holding:Boolean(holds[k]&&Date.now()-holds[k]<HOLD_HEARTBEAT_TIMEOUT)}])),holdProgress:holdStart?Math.min(1,(Date.now()-holdStart)/5000):0};
 if(keys.includes(role)){r.me=role;r.task=ph==='waiting'?null:safeTask(role);r.step=state.players[role].step;if(ph==='finished'){r.giftClue=config.giftClues?.[role]??config.giftClue;r.message=config.messages[role]}}
 if(['shared','word'].includes(ph))r.riddles=Object.fromEntries(keys.map(k=>[k,config.shared[k].clue]));
 return r;
};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
async function body(req){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>7_000_000)throw Error('Слишком большой запрос')}return raw?JSON.parse(raw):{}}
function isAdmin(req){return equal(req.headers['x-admin-key'],secret)}
function validate(c){
 if(!c||!c.roles||!c.shared||!c.messages||typeof c.giftClue!=='string')throw Error('Некорректная конфигурация');
 for(const k of keys){
  const r=c.roles[k];if(!r||!Array.isArray(r.tasks)||r.tasks.length!==9||!c.shared[k]?.part)throw Error('На каждом маршруте должно быть 9 заданий');
  for(const t of r.tasks){
   if(!t.title||!t.type||!t.clue||!t.place||!t.code)throw Error('Заполни название, загадку, место и код');
   if(t.type==='permutation')t.code=t.order.map(n=>t.printedCode[n-1]).join('');
   if(t.type==='split')t.code=t.firstCode+t.secondCode;
  }
 }
 c.word=keys.map(k=>c.shared[k].part).join('');
}
const mimetypes={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost'),route=url.pathname;
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(route==='/health'&&req.method==='GET')return json(res,200,{ok:true});
  if(route==='/api/access'){
   if(req.method==='GET')return json(res,200,{authorized:authorized(req)});
   if(req.method==='POST'){
    const b=await body(req);
    if(accessKey&&!equal(b.key,accessKey)){
     const ip=(req.headers['x-forwarded-for']||'').split(',').at(-1).trim()||req.socket.remoteAddress||'unknown';
     const now=Date.now(),previous=failedEntries.get(ip);
     const record=previous&&previous.until>now?previous:{count:0,until:now+ENTRY_WINDOW};
     if(record.count>=10)return json(res,429,{error:'Слишком много попыток. Попробуй через 10 минут или открой личную ссылку.'});
     if(!entryCode||!equal(normalizeEntry(b.key),entryCode)){
      record.count++;if(failedEntries.size>=10000&&!failedEntries.has(ip))failedEntries.delete(failedEntries.keys().next().value);
      failedEntries.set(ip,record);return json(res,401,{error:'Код не подошёл'});
     }
     failedEntries.delete(ip);
    }
    if(accessKey)res.setHeader('Set-Cookie','quest_session='+cookieValue+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+(process.env.RENDER?'; Secure':''));
    return json(res,200,{authorized:true});
   }
   return json(res,405,{error:'Метод не поддерживается'});
  }
  if(route.startsWith('/api/')&&!authorized(req))return json(res,401,{error:'Открой личную ссылку от организатора'});
  if(route==='/api/state'&&req.method==='GET')return json(res,200,view(url.searchParams.get('role')));
  if(route.startsWith('/api/admin')){
   if(!isAdmin(req))return json(res,401,{error:'Неверный ключ организатора'});
   if(route==='/api/admin'&&req.method==='GET')return json(res,200,{config,state,notes:printedNotes(config),phase:phase()});
   if(req.method!=='POST')return json(res,405,{error:'Метод не поддерживается'});
   const b=await body(req);
   if(route==='/api/admin/config'){validate(b.config);config=b.config;saveFile(cfgFile,config)}
   else if(route==='/api/admin/reset'){if(b.confirm!=='СБРОС')return json(res,400,{error:'Требуется подтверждение'});state=fresh();holdStart=null;holds={};save()}
   else if(route==='/api/admin/advance'){if(phase()==='waiting')return json(res,400,{error:'Сначала все участники должны быть готовы'});if(!keys.includes(b.role))return json(res,400,{error:'Участник неизвестен'});const p=state.players[b.role];if(p.step<9){p.step++;p.game=false;p.sub=0;save()}}
   else return json(res,404,{error:'Не найдено'});
   return json(res,200,{ok:true,config,state,notes:printedNotes(config),phase:phase()});
  }
  if(route.startsWith('/api/')&&req.method==='POST'){
   const b=await body(req),role=b.role;
   if(!keys.includes(role))return json(res,400,{error:'Выберите участника'});
   const p=state.players[role],t=config.roles[role].tasks[p.step],ph=phase();
   const fail=(message)=>json(res,400,{error:message,state:view(role)});
   if(route==='/api/start-ready'){
    if(ph==='waiting'){p.startReady=true;save()}
   }else if(ph==='waiting')return fail('Сначала дождитесь готовности всех участников');
   else if(route==='/api/game'){
    if(!t||b.step!==p.step)return fail('Задание изменилось');
    if(t.answer&&norm(b.answer)!==norm(t.answer))return fail('Не совсем так. Попробуй ещё раз!');
    p.game=true;save();
   }else if(route==='/api/code'){
    if(!t||b.step!==p.step)return fail('Задание изменилось');
    if(safeTask(role).pending)return fail('Сначала выполни испытание');
    if(['split','decoy'].includes(t.type)&&p.sub===0){
     if(norm(b.code)!==norm(t.firstCode))return fail('Хм, это не та записка. Проверь код!');
     p.sub=1;save();
    }else{
     if(norm(b.code)!==norm(t.code))return fail('Хм, код не подошёл! Попробуй снова.');
     p.step++;p.sub=0;p.game=false;save();
    }
   }else if(route==='/api/part'){
    if(!['shared','word'].includes(ph))return fail('Дождитесь всех участников');
    if(norm(b.code)!==norm(config.shared[role].part))return fail('Проверь буквы на записке');
    p.part=true;save();
   }else if(route==='/api/word'){
    if(ph!=='word')return fail('Сначала соберите все три части');
    if(norm(b.code)!==norm(config.word))return fail('Волшебное слово пока не совпало');
    state.victoryAt=Date.now();save();
   }else if(route==='/api/ready'){
    if(ph!=='ready'&&ph!=='final')return fail('Подождите немного');
    p.ready=true;save();
   }else if(route==='/api/hold'){
    if(ph!=='final'&&ph!=='finished')return fail('Дождитесь всех участников');
    if(b.active&&ph==='final')holds[role]=Date.now();else delete holds[role];tick();
   }else return json(res,404,{error:'Не найдено'});
   return json(res,200,{ok:true,state:view(role)});
  }
  if(req.method!=='GET')return json(res,405,{error:'Метод не поддерживается'});
  const name=route==='/'||route==='/admin'?'index.html':route.replace(/^\//,'');
  const f=path.resolve(root,'public',name);
  if(!f.startsWith(path.resolve(root,'public')+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return json(res,404,{error:'Не найдено'});
  res.writeHead(200,{'Content-Type':mimetypes[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});fs.createReadStream(f).pipe(res);
 }catch(e){json(res,400,{error:e.message||'Ошибка сервера'})}
});
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>{
 const port=server.address().port,home='http://localhost:'+port;
 console.log('Квест: '+home);
 console.log('Панель организатора '+home+'/admin');
 let interfaces={}; try{interfaces=networkInterfaces()}catch{}
 for(const addresses of Object.values(interfaces))for(const ip of addresses||[]){
  if(ip.family==='IPv4'&&!ip.internal)console.log('Для телефонов в той же сети Wi-Fi: http://'+ip.address+':'+port);
 }
 if(process.env.OPEN_QUEST==='1'&&process.platform==='darwin')spawn('open',[home]);
});
