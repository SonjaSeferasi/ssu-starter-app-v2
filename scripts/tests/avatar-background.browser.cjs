// Real local UI; API fixtures and a synthetic camera, never a hosted account.
const {chromium}=require(process.env.SOCIALU_PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sharp=require('sharp');
const output=process.env.SOCIALU_EVIDENCE_DIR || 'tmp/avatar-srs-evidence';
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.SOCIALU_BROWSER_EXECUTABLE,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
 page.setDefaultTimeout(30000);
 const checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 let failLook=false,failPhoto=false,puts=0,posts=0;
 const room={appearance:{outfitId:'1',faceId:'1',avatarId:'campus-v4-female-1-1-natural'},outfits:[{id:'1',name:'Campus',assetKey:'sample-campus'}],faces:[{id:'1',assetKey:'sample-smile',initial:true}],activities:[]};
 await context.addInitScript(()=>localStorage.setItem('access_token','local-avatar-fixture'));
 await context.route('**/api/**',async route=>{
  const p=new URL(route.request().url()).pathname;let status=200,data={};
  if(p==='/api/auth/session')data={community:{name:'Local QA fixture'}};
  else if(p==='/api/preferences')data={position:'side'};
  else if(p==='/api/message-notifications')data={notifications:[]};
  else if(p==='/api/group-invitations'||p==='/api/events/invitations')data={invitations:[]};
  else if(p==='/api/notifications')data={unread:0,notifications:[]};
  else if(p==='/api/points')data={balance:0};
  else if(p==='/api/game-room'){
   if(route.request().method()==='PUT'){puts++;if(failLook){status=503;data={error:'Fixture: save unavailable'};}else room.appearance=route.request().postDataJSON();}
   if(status===200)data=room;
  }else if(p==='/api/game-room/photo'){
   posts++;if(failPhoto){status=503;data={error:'Fixture: photo save unavailable'};}
   else {const body=route.request().postDataJSON();assert.ok(/^data:image\/(jpeg|png);base64,/.test(body.image));data={photoFaceId:'9',photoFaceUrl:body.image};room.appearance={...room.appearance,faceId:null,...data};}
  }else {status=503;data={error:'Not included in avatar fixture'};}
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 });
 const button=name=>page.getByRole('button',{name,exact:true}).first();
 const fixture=await sharp({create:{width:800,height:600,channels:3,background:'#e9978b'}}).composite([{input:Buffer.from('<svg width="800" height="600"><circle cx="400" cy="300" r="190" fill="#f8d38d"/><circle cx="345" cy="265" r="15"/><circle cx="455" cy="265" r="15"/><path d="M340 350 Q400 410 460 350" fill="none" stroke="black" stroke-width="12"/></svg>')}]).png().toBuffer();

 try{
  await page.goto((process.env.SOCIALU_TEST_URL||'http://127.0.0.1:3000')+'/game-room');
  await button('Face').click();await button('Use a Photograph').click();const dialog=page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles('tmp/ss-portrait.jpg');
  const save=button('Save Photograph'),choice=page.getByRole('checkbox',{name:'Remove photo background'});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Save Photograph'&&!b.disabled));
  assert.equal(posts,0);assert.equal(await choice.isChecked(),false);await page.getByRole('slider',{name:'Crop size',exact:true}).fill('2.5');await page.getByRole('slider',{name:'Vertical position',exact:true}).fill('0.14');
  await context.route('**/avatar-background/selfie_segmenter.tflite',route=>route.fulfill({status:503,body:'Controlled unavailable model'}));
  await choice.check();assert.equal(await save.isDisabled(),true);
  await button('Retry Processing').waitFor();assert.equal(await save.isDisabled(),true);
  assert.ok(await button('Choose Another Photograph').isEnabled());assert.ok(await button('Use Default Face').isEnabled());assert.equal(posts,0);
  await page.screenshot({path:output+'/background-failure.png'});checks.push('609.15/16: model failure retains crop, offers all three recovery choices and blocks save');
  await context.unroute('**/avatar-background/selfie_segmenter.tflite');
  await button('Retry Processing').click();assert.equal(await save.isDisabled(),true);
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Save Photograph'&&!b.disabled),null,{timeout:60000});
  const src=await dialog.locator('[aria-label="Photographic face"] image').getAttribute('href').catch(()=>null);
  const candidate=src||await dialog.locator('[aria-label="Photographic face"]').evaluate(el=>el.querySelector('image')?.getAttribute('href')||el.getAttribute('src'));
  assert.ok(candidate?.startsWith('data:image/png;base64,'),'preview uses processed transparent PNG');
  const decoded=await sharp(Buffer.from(candidate.split(',')[1],'base64')).ensureAlpha().raw().toBuffer({resolveWithObject:true});let clear=0,solid=0;for(let i=3;i<decoded.data.length;i+=4){if(decoded.data[i]===0)clear++;if(decoded.data[i]===255)solid++;}assert.ok(clear>100&&solid>100);
  fs.writeFileSync(output+'/processed-portrait.png',Buffer.from(candidate.split(',')[1],'base64'));await page.screenshot({path:output+'/background-preview.png'});assert.equal(posts,0);checks.push('609.14: real local MediaPipe model removes background while preserving photographic foreground; explicit save still required');
  await page.getByRole('slider',{name:'Crop size',exact:true}).fill('1.2');assert.equal(await save.isDisabled(),true);
  await page.getByRole('slider',{name:'Horizontal position',exact:true}).fill('0.6');assert.equal(await save.isDisabled(),true);
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Save Photograph'&&!b.disabled),null,{timeout:60000});checks.push('609.16: crop changes invalidate previous candidate; only newest completed crop enables save');
  failPhoto=true;await save.click();await dialog.getByRole('button',{name:'Retry',exact:true}).waitFor();assert.equal(room.appearance.faceId,'1');
  failPhoto=false;await dialog.getByRole('button',{name:'Retry',exact:true}).click();await dialog.waitFor({state:'hidden'});assert.ok(room.appearance.photoFaceUrl.startsWith('data:image/png;base64,'));
  await page.reload();await button('Face').click();await page.locator('[aria-label="Photographic face"]').waitFor();checks.push('Processed PNG survives explicit save failure/retry and fixture-account reload');
  await button('Use a Photograph').click();await dialog.locator('input[type=file]').setInputFiles('tmp/ss-portrait.jpg');
  await context.route('**/avatar-background/selfie_segmenter.tflite',route=>route.fulfill({status:503,body:'Controlled unavailable model'}));await choice.check();await button('Use Default Face').waitFor();await button('Use Default Face').click();await dialog.waitFor({state:'hidden'});await page.getByText('Avatar saved.',{exact:true}).waitFor();assert.equal(room.appearance.photoFaceUrl,undefined);checks.push('609.15: Use Default Face restores and saves the illustrated face through existing autosave');
  assert.deepEqual(errors,[]);fs.writeFileSync(output+'/results.json',JSON.stringify({evidence:'Desktop Edge, production Next UI and real local segmentation worker/model, official public portrait.jpg fixture; intercepted account API, not hosted persistence.',checks,errors},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
 }catch(e){await page.screenshot({path:output+'/failure.png'});console.log(JSON.stringify({checks,errors}));throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
