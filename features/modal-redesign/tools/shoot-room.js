const { chromium } = require('/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn/node_modules/playwright');
const B='http://localhost:3101', OUT='/tmp/claude-1000/s/548606581108/scratchpad/real';
const measure = require('./measure.js');
(async()=>{const br=await chromium.launch({executablePath:'/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome'});
const res={};
for (const [w,h,t,mode] of [[1440,900,'d','dark'],[390,844,'m','light']]){
 const ctx=await br.newContext({viewport:{width:w,height:h},locale:'vi-VN',reducedMotion:'reduce'});
 const r=await ctx.request.post(B+'/api/auth/register',{data:{username:'r'+Date.now()%1e8,password:'Passw0rd!x',displayName:'Chủ Phòng'},headers:{origin:B}});const j=await r.json();
 await ctx.addInitScript(([uid,mode])=>{localStorage.setItem('gvn_user',JSON.stringify({userId:uid,displayName:'Chủ Phòng',isGuest:false}));localStorage.setItem('gvn_color_mode',mode);},[j.user.userId,mode]);
 const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto(B+'/',{waitUntil:'networkidle'});
 await p.evaluate(()=>document.getElementById('modal-create').classList.add('visible'));
 await Promise.all([p.waitForURL(/room/,{timeout:15000}), p.click('#btn-quick-match')]);
 await p.waitForTimeout(2000);
 // QR
 const qb=await p.$('#btn-room-qr'); if (qb) { await p.evaluate(()=>document.getElementById('btn-room-qr').click()); await p.waitForTimeout(400); await p.screenshot({path:`${OUT}/room-qr-${mode}-${t}.png`}); res['qr-'+t]=await p.evaluate(measure,'.room-qr'); await p.keyboard.press('Escape'); }
 // invite
 await p.evaluate(()=>window.RoomInvite && window.RoomInvite.open()); await p.waitForTimeout(600);
 await p.screenshot({path:`${OUT}/room-invite-${mode}-${t}.png`}); res['invite-'+t]=await p.evaluate(measure,'.rinv');
 await p.evaluate(()=>window.RoomInvite.close());
 // start modal
 await p.evaluate(()=>{const m=document.getElementById('start-modal'); m.classList.add('visible'); document.getElementById('start-modal-countdown-wrap').style.display='';});
 await p.waitForTimeout(400); await p.screenshot({path:`${OUT}/room-start-${mode}-${t}.png`}); res['start-'+t]=await p.evaluate(measure,'.start-modal__card');
 if (errs.length) res['err-'+t]=errs;
 await ctx.close();}
await br.close(); for (const [k,v] of Object.entries(res)) console.log(k.padEnd(14), JSON.stringify(v));})();
