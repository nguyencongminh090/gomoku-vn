const { chromium } = require('/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn/node_modules/playwright');
const B='http://localhost:3101', OUT='/tmp/claude-1000/s/548606581108/scratchpad/real';
(async()=>{const br=await chromium.launch({executablePath:'/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome'});
for (const [w,h,t,mode] of [[1440,900,'d','dark'],[390,844,'m','light']]){
 const ctx=await br.newContext({viewport:{width:w,height:h},locale:'vi-VN',reducedMotion:'reduce'});
 const r=await ctx.request.post(B+'/api/auth/register',{data:{username:'x'+Date.now()%1e8,password:'Passw0rd!x',displayName:'Thử Modal'},headers:{origin:B}});const j=await r.json();
 await ctx.addInitScript(([uid,mode])=>{localStorage.setItem('gvn_user',JSON.stringify({userId:uid,displayName:'Thử Modal',isGuest:false}));localStorage.setItem('gvn_color_mode',mode);},[j.user.userId,mode]);
 const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
 await p.goto(B+'/social.html',{waitUntil:'networkidle'}); await p.waitForTimeout(500);
 await p.evaluate(()=>window.ChallengeModal.open({})); await p.waitForTimeout(500);
 await p.screenshot({path:`${OUT}/challenge-${mode}-${t}.png`});
 await p.goto(B+'/settings.html',{waitUntil:'networkidle'}); await p.waitForTimeout(500);
 await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=400;c.height=300;const x=c.getContext('2d');x.fillStyle='#4a8';x.fillRect(0,0,400,300);x.fillStyle='#fc6';x.beginPath();x.arc(200,150,90,0,7);x.fill();const b=await new Promise(r=>c.toBlob(r,'image/png'));window.AvatarCrop.open(new File([b],'a.png',{type:'image/png'}));});
 await p.waitForTimeout(800); await p.screenshot({path:`${OUT}/crop-${mode}-${t}.png`});
 await p.goto(B+'/',{waitUntil:'networkidle'}); await p.waitForTimeout(500);
 await p.evaluate(()=>window.openSettingsPanel && window.openSettingsPanel()); await p.waitForTimeout(500);
 await p.screenshot({path:`${OUT}/gset-${mode}-${t}.png`});
 await p.keyboard.press('Escape'); await p.evaluate(()=>document.querySelectorAll('.gset-overlay.visible').forEach(o=>o.classList.remove('visible')));
 await p.evaluate((uid)=>window.PrivateChat && window.PrivateChat.showCard('u-other','Nguyễn Văn An'), j.user.userId); await p.waitForTimeout(800);
 await p.screenshot({path:`${OUT}/ucard-${mode}-${t}.png`});
 if (t==='m') { await p.evaluate(()=>{document.querySelectorAll('.modal-overlay').forEach(o=>o.remove()); const s=document.getElementById('rooms-sheet'); if(s) s.hidden=false;}); await p.waitForTimeout(400); await p.screenshot({path:`${OUT}/vsheet-${mode}-${t}.png`}); }
 if (errs.length) console.log(t, errs.slice(0,4));
 await ctx.close();}
await br.close(); console.log('done');})();
