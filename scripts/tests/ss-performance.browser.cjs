// Real local UI; API fixtures and a synthetic camera, never a hosted account.
const {chromium}=require(process.env.SOCIALU_PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sharp=require('sharp');
const output=process.env.SOCIALU_EVIDENCE_DIR || 'documentation/ss-completion-2026-12-02/performance';
(async()=>{
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.SOCIALU_BROWSER_EXECUTABLE,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
 page.setDefaultTimeout(30000);
 const checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 let failLook=false,failPhoto=false,puts=0,posts=0;
 const room={appearance:{outfitId:'1',faceId:'1',avatarId:'campus-v4-female-1-1-natural'},outfits:[{id:'1',name:'Campus',assetKey:'sample-campus'}],faces:[{id:'1',assetKey:'sample-smile',initial:true}],activities:[{code:'dormspace',included:true}]};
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
   else {const body=route.request().postDataJSON();assert.ok(body.image.startsWith('data:image/jpeg;base64,'));data={photoFaceId:'9',photoFaceUrl:body.image};room.appearance={...room.appearance,faceId:null,...data};}
  }else {status=503;data={error:'Not included in avatar fixture'};}
  await new Promise(resolve=>setTimeout(resolve,100));await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 });
 const button=name=>page.getByRole('button',{name,exact:true}).first();
 const fixture=await sharp({create:{width:800,height:600,channels:3,background:'#e9978b'}}).composite([{input:Buffer.from('<svg width="800" height="600"><circle cx="400" cy="300" r="190" fill="#f8d38d"/><circle cx="345" cy="265" r="15"/><circle cx="455" cy="265" r="15"/><path d="M340 350 Q400 410 460 350" fill="none" stroke="black" stroke-width="12"/></svg>')}]).png().toBuffer();

 const base=process.env.SOCIALU_TEST_URL||'http://127.0.0.1:3000',cdp=await context.newCDPSession(page),report={browser:await browser.version(),base,profile:{browser:'Desktop Edge Chromium, headless, default refresh flags',network:'10 Mbps download/upload, 100 ms latency; API fixtures add 100 ms',cache:'disabled and cleared for each load trial',backend:'isolated local API fixture',releaseAcceptance:false},loads:[],rendering:[],errors};
 const persist=()=>fs.writeFileSync(output+'/results.json',JSON.stringify(report,null,2));
 try{
  await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:10_000_000/8,uploadThroughput:10_000_000/8});
  if(process.env.SOCIALU_PERFORMANCE_PHASE==='rendering'){const previous=JSON.parse(fs.readFileSync(output+'/results.json','utf8'));report.loads=previous.loads;}else{
  // Server compilation is warmed; browser/application assets remain uncached.
  await page.goto(base+'/game-room');await page.locator('#game-launchers a[href="/world-explorer"]').waitFor();
  for(let i=0;i<20;i++){
   await page.goto('about:blank');await cdp.send('Network.clearBrowserCache');const start=performance.now();
   await page.goto(base+'/game-room',{waitUntil:'domcontentloaded'});
   await page.locator('#game-launchers a[href="/world-explorer"]').click({trial:true});await page.locator('#game-launchers a[href="/game-room/dormspace"]').click({trial:true});
   const ms=Math.round(performance.now()-start);report.loads.push({trial:i+1,ms,withinThreeSeconds:ms<=3000});persist();console.log('Game Room',i+1,ms);
  }
  }
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await page.goto('about:blank');report.emptyPageFps=await page.evaluate(()=>new Promise(resolve=>{let n=0,start=performance.now();const frame=()=>{n++;if(performance.now()-start>=5000)resolve(n*1000/(performance.now()-start));else requestAnimationFrame(frame)};requestAnimationFrame(frame)}));persist();
  for(const code of ['JPN','BRA','USA']){
   await page.goto(base+`/world-explorer?country=${code}&play=1&review=1`);await page.locator('canvas[data-ready="true"]').waitFor({timeout:90000});await page.waitForFunction(()=>!!window.worldExplorerReview);await page.waitForTimeout(2000);
   await page.evaluate(()=>{window.ssPerformance={samples:[],start:performance.now(),previous:performance.now(),last:window.worldExplorerReview.reviewStats().renderedFrames};window.ssInterval=setInterval(()=>{const now=performance.now(),stats=window.worldExplorerReview.reviewStats(),state=window.worldExplorerReview.reviewState(),p=window.ssPerformance;p.samples.push({ms:now-p.previous,frames:stats.renderedFrames-p.last,fps:(stats.renderedFrames-p.last)*1000/(now-p.previous),status:state.status,x:state.x,hearts:state.hearts,draws:stats.calls,triangles:stats.triangles});p.previous=now;p.last=stats.renderedFrames;if(p.samples.length>=60)clearInterval(window.ssInterval)},1000);});
   // Separate short walking steps from vertical jumps. Use position feedback
   // so inertia cannot drift the benchmark off its starting platform.
   const anchor=await page.evaluate(()=>window.worldExplorerReview.reviewState().x);
   await page.locator('canvas[data-ready="true"]').focus();
   while(await page.evaluate(()=>window.ssPerformance.samples.length<60)){
    const state=await page.evaluate(()=>window.worldExplorerReview.reviewState());
    assert.equal(state.status,'playing','Benchmark must stay in active gameplay');
    const direction=state.x<=anchor?'ArrowRight':'ArrowLeft';
    await page.keyboard.down(direction);await page.waitForTimeout(180);await page.keyboard.up(direction);await page.waitForTimeout(750);
    await page.keyboard.press('Space');await page.waitForTimeout(1500);
   }
   await page.waitForFunction(()=>window.ssPerformance.samples.length>=60,{},{timeout:10000});const samples=await page.evaluate(()=>{clearInterval(window.ssInterval);return window.ssPerformance.samples.slice(0,60)});
   assert.ok(samples.every(s=>s.status==='playing'&&s.frames>=0),'Reject interrupted or restarted rendering samples');
   report.rendering.push({code,movement:'Short ground steps followed by vertical jumps near the starting platform; position feedback prevents drift. Not a full-route FPS certification.',samples,intervalsAtLeast30:samples.filter(s=>s.fps>=30&&s.status==='playing').length,allPlaying:samples.every(s=>s.status==='playing')});persist();console.log(code,report.rendering.at(-1).intervalsAtLeast30+'/60');await page.screenshot({path:output+'/'+code.toLowerCase()+'.png'});
  }
  report.loadTrialsUnderThreeSeconds=report.loads.filter(t=>t.withinThreeSeconds).length;persist();console.log(JSON.stringify({loadPasses:report.loadTrialsUnderThreeSeconds,emptyPageFps:report.emptyPageFps,rendering:report.rendering.map(({code,intervalsAtLeast30,allPlaying})=>({code,intervalsAtLeast30,allPlaying}))}));
 }catch(e){report.failure=String(e);persist();throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
