import fs from 'node:fs';
import crypto from 'node:crypto';
const payload=JSON.parse(fs.readFileSync(new URL('./config.enc.json',import.meta.url)));
const key=Buffer.from(process.env.QUEST_CONFIG_KEY||'','base64url');
if(key.length!==32)throw Error('Missing QUEST_CONFIG_KEY');
const data=Buffer.from(payload.data,'base64');
const decipher=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(payload.iv,'base64'));
decipher.setAuthTag(data.subarray(-16));
export const defaults=JSON.parse(Buffer.concat([decipher.update(data.subarray(0,-16)),decipher.final()]));
export function printedNotes(c){
 const out=[];
 for(const [role,r] of Object.entries(c.roles)){
  r.tasks.forEach((t,i)=>{
   const n=i+1;
   if(t.firstPlace) out.push({role:r.name,n,part:"1",place:t.firstPlace,text:t.firstNote||t.firstCode});
   out.push({role:r.name,n,part:t.firstPlace?"2":"",place:t.place,text:t.type==="split"?t.secondCode:t.printedCode||t.code});
  });
  out.push({role:r.name,n:10,part:"",place:c.shared[role].place,text:c.shared[role].part});
 }
 return out;
}
