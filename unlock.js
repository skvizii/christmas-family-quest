const app=document.querySelector('#app');
const keyName='christmas-quest-access-v1';
async function unlock(raw){
 if(!/^[A-Za-z0-9_-]{43}$/.test(raw))throw Error('Неверный ключ.');
 const data=await fetch('./quest.enc.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Не удалось загрузить квест.');return r.json()});
 const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey('raw',bytes(raw),{name:'AES-GCM'},false,['decrypt']);
 const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(data.iv)},key,bytes(data.data));
 window.questConfig=JSON.parse(new TextDecoder().decode(decoded));
 localStorage.setItem(keyName,raw);
 history.replaceState(null,'',location.pathname+location.search);
 await import('./app.js');
}
function prompt(error=''){
 app.innerHTML='<section class="hero illustrated-hero"><h1>Новогоднее чудо</h1><p>Семейное приключение</p></section><section class="panel"><h2>Вход в квест</h2><p>Открой личную ссылку от организатора или введи ключ доступа.</p><form class="form"><input type="password" aria-label="Ключ доступа" required autocomplete="off"><button class="primary">Начать</button></form><p id="error" class="error"></p></section>';
 app.querySelector('#error').textContent=error;
 app.querySelector('form').onsubmit=async e=>{e.preventDefault();try{await unlock(app.querySelector('input').value.trim())}catch{prompt('Ключ не подошёл. Проверь личную ссылку.')}};
}
const candidate=new URLSearchParams(location.hash.slice(1)).get('key')||localStorage.getItem(keyName);
if(candidate){try{await unlock(candidate)}catch{prompt('Не удалось открыть квест. Проверь ключ доступа.')}}else prompt();
