// Production WorldExplorer + CountryRun UI; isolated scene and HTTP fixtures.
// Does not claim a human playthrough, hosted save, or physical-device acceptance.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const esbuild=require('esbuild'),{chromium}=require(process.env.SOCIALU_PLAYWRIGHT_MODULE||'playwright');
const dir=path.resolve('tmp/world-explorer-srs-browser'),output=path.resolve('documentation/ss-completion-2026-12-02');
(async()=>{
 fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(output,{recursive:true});
 const stubs={
  'next/navigation':`export function useRouter(){return {push(url){window.qaNavigation=url;}}}`,
  'next/link':`export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}`,
  './explorer-landing':`export function ExplorerLanding({onQuickStart,onJourney}){return <div><button onClick={()=>onQuickStart('JPN')}>Start Japan</button><button onClick={onJourney}>Choose destination</button></div>}`,
  './level-preview':`export function LevelPreview(){return <div>Scene preview adapter</div>}`,
  './landmark-photo':`export function LandmarkPhoto(){return null}`,
  '../game-room/avatar-preview':`export function AvatarPreview(){return null}`,
  './rigged-avatar':`export async function readRiggedAvatar(){return null}`,
  './explorer-model':`export async function readExplorerModel(){return null}`,
  './countries/registry':`export async function loadCountryEnvironment(){return null}`,
  './countries/sketch-landscapes':`export function mountSketchViews(){return null}`,
  './country-scene':`export function mountCountryStage(host,country,callbacks){let paused=false;window.qaPauses=0;window.qaResumes=0;const finish=document.createElement('button');finish.textContent='QA finish';finish.style.cssText='position:absolute;top:55%;left:45%;z-index:10';finish.onclick=()=>{finish.remove();callbacks.onStats({hearts:3,coins:4,totalCoins:9,stars:2,totalStars:3,checkpointActive:true,timeSeconds:5,discoveryFound:false});callbacks.onFinish(4,{stars:2,elapsedMs:5000,discoveryFound:false});};host.append(finish);const api={pause(){paused=true;finish.style.visibility='hidden';window.qaPauses++;},resume(){paused=false;finish.style.visibility='visible';window.qaResumes++;},setPreferences(){},destroy(){finish.remove();}};queueMicrotask(()=>callbacks.onReady());return api;}`,
 };
 await esbuild.build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import WorldExplorer from './components/world-explorer/world-explorer';createRoot(document.getElementById('root')).render(<WorldExplorer/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,outfile:path.join(dir,'bundle.js'),format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"development"'},plugins:[{name:'scene-fixtures',setup(build){build.onResolve({filter:/.*/},args=>{if(stubs[args.path])return{path:args.path,namespace:'qa'};if(args.kind==='url-token'&&args.path.startsWith('/'))return{path:args.path,external:true};});build.onLoad({filter:/.*/,namespace:'qa'},args=>({contents:stubs[args.path],loader:'jsx',resolveDir:process.cwd()}));}}]});
 const server=http.createServer((req,res)=>{const file=req.url==='/bundle.js'?'bundle.js':req.url==='/bundle.css'?'bundle.css':null;if(file){res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':'text/css');return res.end(fs.readFileSync(path.join(dir,file)));}if(req.url!=='/'){res.statusCode=404;return res.end();}res.setHeader('Content-Type','text/html');res.end('<!doctype html><html data-appearance="light"><head><link rel="stylesheet" href="/bundle.css"></head><body style="margin:0"><div id="root"></div><script src="/bundle.js"></script></body></html>');});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,executablePath:process.env.SOCIALU_BROWSER_EXECUTABLE}),context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();page.setDefaultTimeout(18000);
 const owner='00000000-0000-4000-8000-000000000001',token='x.'+Buffer.from(JSON.stringify({sub:owner})).toString('base64url')+'.x';
 const checks=[],errors=[],writes=[];let mode='error';
 await context.addInitScript(({token})=>{localStorage.setItem('access_token',token);localStorage.setItem('socialu.world-explorer.preferences.v1',JSON.stringify({reducedMotion:true}));},{token});
 await context.route('**/api/**',async route=>{const req=route.request(),url=new URL(req.url());let data={};
  if(url.pathname==='/api/world-explorer/progress'){
   const body=req.method()==='POST'?req.postDataJSON():null;
   if(body?.action==='result'){writes.push(body);if(mode==='error')return route.fulfill({status:503,json:{error:'Response lost'}});if(mode==='hang')return; if(mode==='slow')await new Promise(r=>setTimeout(r,1200));}
   data={progress:{version:1,accountId:owner,countries:body?.action==='result'&&mode!=='malformed'?{JPN:{completed:true,bestCoins:4,starsEarned:2,attempts:1}}:{}}};
  }else if(url.pathname==='/api/game-room')data={appearance:{outfitId:'1',faceId:'1'},outfits:[],faces:[],activities:[]};
  else if(url.pathname.includes('participation'))return route.fulfill({status:503,json:{error:'Fixture daily reward unavailable'}});
  else data={source:'bundled'};
  try{await route.fulfill({status:200,json:data});}catch{}
 });
 page.on('pageerror',e=>errors.push(e.message));const button=name=>page.getByRole('button',{name,exact:true});
 const url=`http://127.0.0.1:${server.address().port}/`;
 async function start(){await page.goto(url);await button('Start Japan').click();await button('QA finish').waitFor();}
 async function finish(){await button('QA finish').click();}
 try{
  await page.goto(url);await button('Instructions').click();assert.match(await page.getByRole('dialog').innerText(),/platforms[\s\S]*three hearts[\s\S]*finish flag[\s\S]*Retry Saving/);await button('Close dialog').click();checks.push('615.1: complete instructions available before starting');
  await start();await button('Instructions').click();assert.ok(await page.evaluate(()=>window.qaPauses)>0);await button('Close instructions').click();await page.getByRole('heading',{name:'Adventure paused'}).waitFor();assert.equal(await page.evaluate(()=>window.qaResumes),0);await button('Continue adventure').click();checks.push('615.2/621: opening instructions pauses; closing keeps paused until explicit resume');
  await finish();await button('Retry Saving').waitFor();assert.equal(await button('Replay level').isEnabled(),false);assert.equal(await button('Choose another destination').isEnabled(),false);assert.match(await page.getByRole('dialog').innerText(),/not confirmed/);await page.screenshot({path:path.join(output,'save-unconfirmed.png')});checks.push('619.7/619.8: ambiguous failure retains result and blocks another attempt');
  const original=writes.at(-1);await button('Back to Game Room').click();await button('Stay and Retry').waitFor();mode='success';await button('Stay and Retry').click();await button('Replay level').waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Replay level')&&!b.disabled));assert.deepEqual(writes.at(-1),original);assert.equal(await page.evaluate(()=>window.qaNavigation),undefined);checks.push('619.9/622.7: same run and coins retried without replay or navigation');
  await button('Back to Game Room').click();assert.equal(await page.evaluate(()=>window.qaNavigation),'/game-room');checks.push('622.9: confirmed completion returns directly');
  mode='error';await start();await finish();await button('Retry Saving').waitFor();await button('Back to Game Room').click();await button('Leave Without Saving').click();assert.equal(await page.evaluate(()=>window.qaNavigation),'/game-room');checks.push('622.6/622.8: explicit warning and leave-without-confirmation choice');
  mode='malformed';await start();await finish();await button('Retry Saving').waitFor();assert.equal(await button('Replay level').isEnabled(),false);checks.push('619.7: malformed successful HTTP response does not confirm completion');
  mode='hang';await start();await finish();const began=Date.now();await page.getByRole('button',{name:'Back to Game Room',exact:true}).waitFor();await button('Back to Game Room').click();await button('Stay').waitFor();await new Promise(r=>setTimeout(r,1000));await button('Stay').click();await button('Back to Game Room').click();await button('Stay and Retry').waitFor();assert.ok(Date.now()-began<10500);checks.push('622.10/NFR-65: repeated return does not reset the nine-second deadline');
  mode='success';await button('Stay and Retry').click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Replay level')&&!b.disabled));
  await page.setViewportSize({width:390,height:844});mode='error';await start();await button('Instructions').click();await button('Close instructions').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'instructions-mobile.png')});assert.ok(await page.getByRole('dialog').evaluate(el=>el.getBoundingClientRect().width<=innerWidth));await page.keyboard.press('Tab');assert.ok(await page.getByRole('dialog').evaluate(el=>el.contains(document.activeElement)));checks.push('NFR-58/61: 390px instructions fit and keyboard focus stays in dialog');
  await button('Close instructions').click();await button('Continue adventure').click();await finish();await button('Retry Saving').waitFor();await button('Back to Game Room').click();await button('Leave Without Saving').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'save-exit-mobile.png')});checks.push('622.6: both recovery actions reachable on narrow viewport');
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(output,'browser-results.json'),JSON.stringify({evidence:'Production React UI; simulated scene/HTTP responses; headless Edge. No hosted writes or physical-device verification.',checks,errors},null,2));console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }catch(error){await page.screenshot({path:path.join(output,'failure.png')});console.log({checks,errors});throw error;}
 finally{await context.unrouteAll({behavior:'ignoreErrors'});await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
