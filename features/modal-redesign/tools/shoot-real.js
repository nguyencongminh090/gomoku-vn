const { chromium } = require('/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn/node_modules/playwright');
const B='http://localhost:3101', OUT='/tmp/claude-1000/s/548606581108/scratchpad/real';
const measure = require('./measure.js');
const only = process.argv[2];
(async()=>{
 const br=await chromium.launch({executablePath:'/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome'});
 const res={};
 const combos=[[1440,900,'d','dark',null],[390,844,'m','dark',null],[1440,900,'d','light',null],[390,844,'m','light',null],[390,844,'m','dark','zen']];
 for (const [w,h,tag,mode,skin] of combos) {
  const ctx=await br.newContext({viewport:{width:w,height:h},locale:'vi-VN',reducedMotion:'reduce'});
  const u='u'+Date.now()%1e8+Math.floor(Math.random()*1e3);
  const r=await ctx.request.post(B+'/api/auth/register',{data:{username:u,password:'Passw0rd!x',displayName:'Thử Modal'},headers:{origin:B}});
  const j=await r.json(); const uid=j.user&&j.user.userId;
  await ctx.addInitScript(([uid,mode,skin])=>{localStorage.setItem('gvn_user',JSON.stringify({userId:uid,displayName:'Thử Modal',isGuest:false}));localStorage.setItem('gvn_color_mode',mode);if(skin)localStorage.setItem('gvn_skin',skin);},[uid,mode,skin]);
  const p=await ctx.newPage(); const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); p.on('pageerror',e=>errs.push(e.message));
  const sfx=`${mode}${skin?'-'+skin:''}-${tag}`;
  const shots=[
   ['/#tournaments',['modal-create-tournament','modal-create','modal-online-users']],
   ['/tournament.html?id=nope',['modal-report-time','modal-cancel-tournament','modal-adjust']],
  ];
  for (const [url,ids] of shots) {
    await p.goto(B+url,{waitUntil:'networkidle'}); await p.waitForTimeout(600);
    for (const id of ids) {
      if (only && !id.includes(only)) continue;
      const ok=await p.evaluate(id=>{document.querySelectorAll('.modal-overlay.visible').forEach(o=>o.classList.remove('visible'));const e=document.getElementById(id); if(!e) return false; e.classList.add('visible'); return true;},id);
      if(!ok){res[id+'-'+sfx]='missing';continue;}
      await p.waitForTimeout(300);
      await p.screenshot({path:`${OUT}/${id}-${sfx}.png`});
      res[id+'-'+sfx]=await p.evaluate(measure,'#'+id+' .modal');
    }
  }
  if(!only||only==='start'){
   await p.goto(B+'/room.html?room=zzzz',{waitUntil:'networkidle'}); await p.waitForTimeout(800);
   await p.evaluate(()=>{const m=document.getElementById('start-modal'); m.classList.add('visible'); document.getElementById('start-modal-countdown-wrap').style.display='';});
   await p.waitForTimeout(300); await p.screenshot({path:`${OUT}/start-${sfx}.png`});
   res['start-'+sfx]=await p.evaluate(measure,'.start-modal__card');
  }
  if(errs.length) res['errors-'+sfx]=[...new Set(errs)].slice(0,5);
  await ctx.close();
 }
 await br.close();
 for (const [k,v] of Object.entries(res)) console.log(k.padEnd(44), typeof v==='string'?v:JSON.stringify(v));
})();
