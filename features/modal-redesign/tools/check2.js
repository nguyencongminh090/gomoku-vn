const { chromium } = require('/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn/node_modules/playwright');
const B='http://localhost:3101', OUT='/tmp/claude-1000/s/548606581108/scratchpad/real';
(async()=>{const br=await chromium.launch({executablePath:'/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome'});
const ctx=await br.newContext({viewport:{width:360,height:780},locale:'vi-VN',reducedMotion:'reduce'});
const r=await ctx.request.post(B+'/api/auth/register',{data:{username:'k'+Date.now()%1e8,password:'Passw0rd!x',displayName:'Thử'},headers:{origin:B}});const j=await r.json();
await ctx.addInitScript((uid)=>{localStorage.setItem('gvn_user',JSON.stringify({userId:uid,displayName:'Thử',isGuest:false}));},j.user.userId);
const p=await ctx.newPage();
await p.goto(B+'/',{waitUntil:'networkidle'});
const q=await p.evaluate(()=>{const m=document.getElementById('modal-create'); m.classList.add('visible'); const lite=m.classList.contains('modal--lite'); m.classList.remove('modal--lite'); const qb=document.getElementById('btn-quick-match'); const d=getComputedStyle(qb).display; const adv=getComputedStyle(document.getElementById('modal-advanced-toggle')).display; return {wasLite:lite, quickDisplayDefault:d, advToggleDefault:adv};});
console.log('default-mode', JSON.stringify(q));
await p.screenshot({path:OUT+'/create-default-360.png'});
await p.evaluate(()=>document.getElementById('modal-create').classList.remove('visible'));
for (const [url,ids] of [['/#tournaments',['modal-create-tournament']],['/tournament.html?id=nope',['modal-cancel-tournament','modal-adjust','modal-report-time']]]) {
 await p.goto(B+url,{waitUntil:'networkidle'});
 for (const id of ids){ const o=await p.evaluate(id=>{document.querySelectorAll('.modal-overlay.visible').forEach(o=>o.classList.remove('visible'));const e=document.getElementById(id);e.classList.add('visible');const b=e.querySelector('.modal__body');const a=e.querySelector('.modal__actions');return {id, bodyOverflowX:b.scrollWidth>b.clientWidth, actionsOverflow:a.scrollWidth>a.clientWidth, docH:document.documentElement.scrollWidth>innerWidth};},id); console.log('360',JSON.stringify(o)); await p.screenshot({path:`${OUT}/${id}-360.png`}); }
}
// keyboard: tab through tournament form, record body scrollTop jumps
await p.goto(B+'/#tournaments',{waitUntil:'networkidle'});
await p.evaluate(()=>document.getElementById('modal-create-tournament').classList.add('visible'));
await p.focus('#tournament-name'); const tops=[];
for (let i=0;i<30;i++){ await p.keyboard.press('Tab'); tops.push(await p.evaluate(()=>{const a=document.activeElement;const b=document.querySelector('#modal-create-tournament .modal__body');const r=a.getBoundingClientRect(),br=b.getBoundingClientRect();const lab=a.matches('input[type=radio]')?a.nextElementSibling.getBoundingClientRect():r;return (a.id||a.name||a.tagName)+':'+(lab.top>=br.top-1&&lab.bottom<=br.bottom+1?'in':'OUT')+':'+Math.round(b.scrollTop);})); }
console.log('tab', tops.join(' '));
await br.close();})();
