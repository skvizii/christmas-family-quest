const app=document.querySelector('#app');
async function enter(key){
 const response=await fetch('/api/access',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});
 if(!response.ok)throw Error('Ключ не подошёл');
 history.replaceState(null,'',location.pathname+location.search);
 await import('/app.js');
}
function prompt(error=''){
 app.innerHTML='<section class="hero illustrated-hero"><h1>Новогоднее чудо</h1><p>Семейное приключение</p></section><section class="panel"><h2>Вход в квест</h2><p>Открой личную ссылку от организатора или введи ключ доступа.</p><form class="form"><input type="password" aria-label="Ключ доступа" required autocomplete="off"><button class="primary">Начать</button></form><p id="error" class="error"></p></section>';
 app.querySelector('#error').textContent=error;
 app.querySelector('form').onsubmit=async e=>{e.preventDefault();try{await enter(app.querySelector('input').value.trim())}catch{prompt('Ключ не подошёл. Проверь личную ссылку.')}};
}
async function start(){
 try{
  const k=new URLSearchParams(location.hash.slice(1)).get('key');
  if(k){await enter(k);return}
  const a=await fetch('/api/access').then(r=>r.json());
  if(a.authorized){await import('/app.js');return}
  prompt();
 }catch{prompt('Не удалось открыть квест. Проверь личную ссылку.')}
}
start();
window.addEventListener('hashchange',()=>{if(new URLSearchParams(location.hash.slice(1)).has('key'))location.reload()});
