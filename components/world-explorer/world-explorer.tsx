'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {ArrowLeft,ArrowRight,BookOpen,Check,Compass,Flag,Globe2,MapPin,Play,Search,Settings,Star,Trophy,X} from 'lucide-react';
import {countries,continents,countriesForContinent,countryByCode,type Country,type ContinentId} from '../../lib/world-explorer/catalog';
import {STORAGE_KEY,loadExplorerProgress,saveExplorerProgress,recordCountryResult,mergeExplorerProgress,continentProgress,overallProgress,type ExplorerProgress} from '../../lib/world-explorer-progress';
import {accountSwitchDetector,loadAccountProgress,saveAccountResult,sessionDeviceProgress} from '../../lib/world-explorer/progress-client';
import {discoveryFor} from '../../lib/world-explorer-discoveries';
import {countryProfile} from '../../lib/world-explorer/profiles';
import {guideDestination} from '../../lib/world-explorer/guide-destination';
import {CountryFlag} from './country-flag';
import {LandmarkPhoto} from './landmark-photo';
import {LevelPreview} from './level-preview';
import {CountryRun,type RunOutcome} from './country-run';
import {ExplorerInstructions} from './instructions';
import {ExplorerLanding} from './explorer-landing';
import {PreferencesControls} from './preferences-panel';
import {defaultExplorerPreferences,loadExplorerPreferences,saveExplorerPreferences,type ExplorerPreferences} from '../../lib/world-explorer/preferences';
import {sights} from '../../lib/world-explorer/sketch-stops';
import {authoredDifficulty,hasExpertChallenge,isAuthoredLevel,levelAvailability} from '../../lib/world-explorer/level-manifest';
import {cardStatus,designRecord,type CardStatus} from '../../lib/world-explorer/design-manifest';
import {tierName} from '../../lib/world-explorer/difficulty';
import {southAmericaEntry} from '../../lib/world-explorer/south-america';
import {asiaRegions,asiaRegionFor,type AsiaRegionId} from '../../lib/world-explorer/asia-regions';
import styles from './world-explorer.module.css';

const order:ContinentId[]=['north-america','south-america','europe','africa','asia','oceania','antarctica'];
const playableCount=countries.filter(country=>isAuthoredLevel(country.code)).length;
/** One-line route summaries for the playable country levels. */
const levelBlurbs:Record<string,string>={
 ANTARCTICA:'Follow the orange survey flags across pack ice to the research station. Watch for drifting floes and wind along the ridge.',
 JPN:'Follow the cherry blossom trail, collect three stars and discover Mount Fuji.',
 ITA:'Cross a Roman arch bridge, climb broken masonry to a star column and ride a sliding stone slab below the Colosseum.',
 EGY:'Climb sandstone stairs, wait out the canyon gusts, then step on the pressure plate to open the Sun Gate before it closes.',
 BRA:'Launch off a giant bromeliad into the canopy, swing across on vines and ride rafts over the river to a waterfall lookout.',
 CAN:'Cross a timber gorge bridge, climb snowy rocks and keep your footing on a frozen ledge.',
 AUS:'Run a boardwalk over a turquoise lagoon, hop coastal rocks and ride a raft on the waves.',
 IND:'Cross carved bridges over garden channels and ride a moving garden platform with the Taj Mahal in view.',
 ZAF:'Cross a river valley, climb granite kopjes and ride a cable-hung platform while wildlife grazes below.',
 NOR:'Climb a sea cliff, cross ice ledges that crumble underfoot, time the ridge gusts and run the rorbu rooftops to the harbour.',
 FRA:'Climb Paris rooftops to a roof garden and take the maintenance lift with the Eiffel Tower ahead.',
 USA:'Cross the harbor docks, climb brick terraces and ride a dock gantry with the Statue of Liberty in view.',
};
const labels=['Discovery','Adventure','Hard','Expert'];
const statusLabels:Record<CardStatus,string>={completed:'Completed',playable:'Playable','under-development':'Under development'};
const featured:Record<ContinentId,string>={'north-america':'USA','south-america':'BRA',europe:'FRA',africa:'EGY',asia:'JPN',oceania:'AUS',antarctica:'ANTARCTICA'};
const introductions:Record<string,string>={
 'north-america':'From northern mountain trails to Central America and the Caribbean.',
 'south-america':'Follow a new route through each of twelve countries.',
 europe:'A journey through forty-three countries, one destination at a time.',
 africa:'Fifty-four countries. Many landscapes. A continent of discoveries.',
 asia:'Explore forty-seven countries across the largest continent.',
 oceania:'Discover fourteen countries across Australia and the Pacific.',
 antarctica:'One icy expedition on the continent with no countries.',
};
const antarctica:Country={code:'ANTARCTICA',iso2:'',name:'Antarctica',officialName:'Antarctica expedition',continent:'antarctica',subregion:'Antarctic region',capital:[],languages:[],currencies:[],lat:-80,lng:0,flag:'❄',biome:'alpine',landmark:'Antarctic ice sheet',description:'Antarctica is a continent devoted to peace and scientific cooperation under the Antarctic Treaty. This expedition is separate from the 193 country levels.',sources:['https://www.ats.aq/e/antarctictreaty.html']};
const mapDestinations=[...countries.filter(country=>isAuthoredLevel(country.code)),antarctica];
const destinationByCode=(code?:string)=>code==='ANTARCTICA'?antarctica:countryByCode(code);

function difficultyFor(index:number,total:number,code?:string):1|2|3|4{
 // Playable country levels keep their designed difficulty; previews scale along the route.
 const designed=code?authoredDifficulty(code):undefined;if(designed)return designed;
 if(total===1)return 3;
 const portion=index/Math.max(1,total-1);
 return portion>.84?4:portion>.52?3:portion>.18?2:1;
}
/** The difficulty a run actually uses: Expert only where it changes the level. */
function runDifficulty(country:Country,wantsExpert:boolean):1|2|3|4{
 const list=countryList(country.continent),normal=difficultyFor(list.findIndex(c=>c.code===country.code),list.length,country.code);
 return wantsExpert&&hasExpertChallenge(country.code,normal)?4:normal;
}
function countryList(id:ContinentId){
 if(id==='antarctica')return[antarctica];
 const all=countriesForContinent(id),first=all.find(country=>country.code===featured[id]);
 return first?[first,...all.filter(country=>country.code!==first.code)]:all;
}
function currencyLabel(code:string){try{const name=new Intl.DisplayNames(['en'],{type:'currency'}).of(code);return name&&name!==code?`${name} (${code})`:code;}catch{return code;}}

export default function WorldExplorer(){
 const journeyRef=useRef<HTMLElement>(null);
 const accountEpoch=useRef(0);
 const latestSave=useRef('');
 const [completionSave,setCompletionSave]=useState<'idle'|'saving'|'saved'|'unconfirmed'>('idle');
 const pendingCompletion=useRef<{code:string;outcome:{completed:boolean;coins:number}&RunOutcome;runId:string;snapshot:ExplorerProgress;epoch:number}|null>(null);
 const saveRequest=useRef<AbortController|null>(null);
 const progressRef=useRef<ExplorerProgress>({version:1,countries:{}});

 const [continent,setContinent]=useState<ContinentId>('asia');
 const [asiaRegion,setAsiaRegion]=useState<AsiaRegionId|'all'>('all');
 const [selected,setSelected]=useState<Country|null>(null),[playing,setPlaying]=useState<Country|null>(null);
 const [progress,setProgress]=useState<ExplorerProgress>({version:1,countries:{}});
 progressRef.current=progress;
 const [panel,setPanel]=useState<'journey'|'passport'|'sources'|'settings'|'achievements'|'instructions'|null>(null),[query,setQuery]=useState('');
 const [storageWarning,setStorageWarning]=useState('');
 const [seenStamp,setSeenStamp]=useState(''),[systemCalm,setSystemCalm]=useState(false);
 const [challenge,setChallenge]=useState(false),[replay,setReplay]=useState(0);
 const [preferences,setPreferences]=useState<ExplorerPreferences>(defaultExplorerPreferences),[storageChannel,setStorageChannel]=useState<'account'|'device'>('device'),[saveMessage,setSaveMessage]=useState('Progress stays on this device');
 const [liveStatus,setLiveStatus]=useState<'idle'|'loading'|'available'|'bundled'>('idle');
 const [liveFacts,setLiveFacts]=useState<{capital:string;sourceUrl:string;retrievedAt:string}|null>(null);
 const [countryApi,setCountryApi]=useState<{capital:string;sourceUrl:string;retrievedAt:string}|null>(null);
 const [pinned,setPinned]=useState<Country>();
 const choose=useCallback((id:ContinentId)=>{setPinned(undefined);setContinent(id);setSelected(countryList(id)[0]||null);setQuery('');},[]);
 const chooseCountry=useCallback((code:string)=>{
  const country=destinationByCode(code);
  if(!country)return;
  setPinned(country);setContinent(country.continent);setSelected(country);setQuery('');setAsiaRegion('all');
 },[]);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setSystemCalm(media.matches);
  update();media.addEventListener('change',update);
  return()=>media.removeEventListener('change',update);
 },[]);
 useEffect(()=>{
  let current=true;
  setPreferences(loadExplorerPreferences());
  const hydrate=()=>{
   saveRequest.current?.abort();saveRequest.current=null;pendingCompletion.current=null;setCompletionSave('idle');const request=++accountEpoch.current,local=loadExplorerProgress();setProgress(sessionDeviceProgress());setStorageChannel('device');
   void loadAccountProgress(local).then(result=>{if(current&&request===accountEpoch.current){setProgress(previous=>mergeExplorerProgress(previous,result.progress));setStorageChannel(result.storage);if(!pendingCompletion.current)setSaveMessage(result.message||(result.storage==='account'?'Passport connected to your SocialU account':'Progress stays on this device'));}});
  };
  // A token refresh for the same student keeps the current run and result screen.
  const account=accountSwitchDetector(),sessionChanged=()=>{if(!account.changed())return;setPlaying(null);setPinned(undefined);setSeenStamp('');hydrate();};hydrate();window.addEventListener('socialu-session-changed',sessionChanged);
  // Another tab saved a result: show it here too instead of a stale passport.
  const passportStored=(event:StorageEvent)=>{if(event.key?.startsWith(STORAGE_KEY))setProgress(previous=>mergeExplorerProgress(previous,sessionDeviceProgress()));};window.addEventListener('storage',passportStored);
  const params=new URLSearchParams(window.location.search),code=params.get('country')?.toUpperCase();
  const destination=code==='ANTARCTICA'?antarctica:countryByCode(code);
  if(destination){setContinent(destination.continent);setSelected(destination);if(params.get('play')==='1')setPlaying(destination);else setPanel('journey');}else setSelected(countryByCode('JPN')||null);
  return()=>{current=false;accountEpoch.current++;saveRequest.current?.abort();window.removeEventListener('socialu-session-changed',sessionChanged);window.removeEventListener('storage',passportStored);};
 },[]);
 useEffect(()=>{
  setLiveFacts(null);
  setCountryApi(null);
  if(!selected||selected.code==='ANTARCTICA'){setLiveStatus('idle');return;}
  const abort=new AbortController();setLiveStatus('loading');
  void fetch('/api/world-explorer/countries/'+selected.code,{signal:abort.signal}).then(r=>r.ok?r.json():null).then(data=>{if(!abort.signal.aborted){setLiveStatus(data?.source==='world-bank'?'available':'bundled');if(data?.live&&typeof data.live.capital==='string'&&typeof data.live.retrievedAt==='string'&&typeof data.live.sourceUrl==='string'&&data.live.sourceUrl.startsWith('https://api.worldbank.org/'))setLiveFacts(data.live);if(data?.countryApi&&typeof data.countryApi.capital==='string'&&typeof data.countryApi.retrievedAt==='string'&&typeof data.countryApi.sourceUrl==='string'&&data.countryApi.sourceUrl.startsWith('https://countries.dev/'))setCountryApi(data.countryApi);}}).catch(()=>{if(!abort.signal.aborted)setLiveStatus('bundled');});
  return()=>abort.abort();
 },[selected?.code]);
 const list=countryList(continent),active=selected&&selected.continent===continent?selected:list.find(c=>c.code===featured[continent])||list[0];
 const current=continents.find(c=>c.id===continent)!,done=continentProgress(progress,continent),overall=overallProgress(progress);
 const index=active?list.findIndex(c=>c.code===active.code):0;
 const normalDifficulty=difficultyFor(index,list.length,active?.code),expertAvailable=!!active&&hasExpertChallenge(active.code,normalDifficulty);
 // Expert is only applied where it produces a different level for this destination.
 const difficulty=challenge&&expertAvailable?4:normalDifficulty;
 // Tier and status come from the design manifest. Every built level is open
 // from the start; the tier only tells a player how demanding the route is.
 const completedCodes=useMemo(()=>new Set(Object.keys(progress.countries).filter(code=>progress.countries[code]?.completed)),[progress]);
 const stampRoute=useMemo(()=>Object.entries(progress.countries)
  .filter(([,item])=>item.completed&&item.completedAt)
  .sort(([,a],[,b])=>a.completedAt!.localeCompare(b.completedAt!))
  .map(([code])=>destinationByCode(code)).filter((value):value is Country=>!!value),[progress]);
 const lastStamp=stampRoute.at(-1),stampKey=lastStamp?lastStamp.code+progress.countries[lastStamp.code].completedAt:'';
 function openPassport(){setSeenStamp(stampKey);setPanel(current=>current==='passport'?null:'passport');}
 const statusOf=(code:string)=>cardStatus(code,completedCodes);
 const activeRecord=active?designRecord(active.code):undefined,activeStatus=active?statusOf(active.code):undefined;
 const activeLevel=active?levelAvailability(active.code):undefined;
 const activeLevelCard=active&&southAmericaEntry(active.code)?.levelBuilt?southAmericaEntry(active.code):undefined;
 const activeSetting=active&&(active.continent==='europe'||active.continent==='africa'||active.continent==='asia'||active.continent==='north-america'||active.continent==='south-america'||active.continent==='oceania'||active.continent==='antarctica')?guideDestination(active.code):undefined;
 const sketchTrail=active?sights[active.code as keyof typeof sights]:undefined;
 const activeProfile=active?countryProfile(active.code):undefined;
 const totalStars=Object.values(progress.countries).reduce((sum,item)=>sum+item.starsEarned,0),totalCoins=Object.values(progress.countries).reduce((sum,item)=>sum+item.bestCoins,0),totalDiscoveries=Object.values(progress.countries).reduce((sum,item)=>sum+item.discoveredFactIds.length,0);
 const filtered=list.filter(c=>(continent!=='asia'||asiaRegion==='all'||asiaRegionFor(c.code)?.id===asiaRegion)&&(c.name+' '+c.code).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 useEffect(()=>{
  const drawer=panel==='journey'&&!playing?journeyRef.current:null;
  if(!drawer)return;
  const previous=document.activeElement as HTMLElement|null;
  drawer.querySelector<HTMLElement>('button')?.focus();
  return()=>{if(previous?.isConnected)previous.focus();};
 },[playing,panel]);
 useEffect(()=>{if(playing||!panel)return;const close=(event:KeyboardEvent)=>{if(event.code==='Escape')setPanel(null);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[playing,panel]);
 useEffect(()=>{
  if(playing||!panel||panel==='journey')return;const dialog=document.querySelector<HTMLElement>('[data-explorer-modal]'),previous=document.activeElement as HTMLElement|null;if(!dialog)return;
  dialog.querySelector<HTMLElement>('button,a,input,select')?.focus();
  const trap=(event:KeyboardEvent)=>{if(event.key!=='Tab')return;const controls=Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select')),first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}};
  window.addEventListener('keydown',trap);return()=>{window.removeEventListener('keydown',trap);if(previous?.isConnected)previous.focus();};
 },[playing,panel]);
 async function retryCompletion(){
  const pending=pendingCompletion.current;if(!pending||pending.epoch!==accountEpoch.current||saveRequest.current)return;
  const request=new AbortController();saveRequest.current=request;setCompletionSave('saving');setSaveMessage('Saving your passport…');
  const snapshot=mergeExplorerProgress(sessionDeviceProgress(),pending.snapshot);
  const deviceSaved=saveExplorerProgress(snapshot);
  if(!deviceSaved)setStorageWarning('Progress could not be stored on this device. Keep this page open to retain this session.');
  const saved=await saveAccountResult(pending.code,pending.outcome,pending.runId,pending.snapshot.accountId,request.signal);
  if(request.signal.aborted||pending.epoch!==accountEpoch.current||pendingCompletion.current!==pending)return;
  saveRequest.current=null;setStorageChannel(saved.storage);
  const confirmed=saved.storage==='account'||(!saved.requiresRetry&&deviceSaved);
  setCompletionSave(confirmed?'saved':'unconfirmed');
  setSaveMessage(saved.storage==='account'?'Passport saved to your SocialU account':confirmed?(saved.message||'Result saved on this device'):saved.requiresRetry?(saved.message||'Completion saving is not confirmed. Retry Saving keeps this result.'):'Saving on this device is not confirmed. Keep this result open and choose Retry Saving.');
 }
 function saveResult(country:Country,completed:boolean,coins:number,result:RunOutcome,runId:string){
  // Record the attempt once. A retry only persists this retained snapshot and run ID.
  if(latestSave.current===runId)return;
  saveRequest.current?.abort();saveRequest.current=null;
  const outcome={completed,coins,...result},next=recordCountryResult(mergeExplorerProgress(progressRef.current,sessionDeviceProgress()),country.code,outcome);
  progressRef.current=next;setProgress(next);latestSave.current=runId;
  pendingCompletion.current={code:country.code,outcome,runId,snapshot:next,epoch:accountEpoch.current};
  void retryCompletion();
 }
 function updatePreferences(value:ExplorerPreferences){setPreferences(value);if(!saveExplorerPreferences(value))setStorageWarning('Settings apply for this session. This browser could not store them.');}
 function launch(country:Country){setContinent(country.continent);setSelected(country);setPlaying(country);setPanel(null);}
 function nextCountry(){
  if(!playing)return;
  const route=countryList(playing.continent),i=route.findIndex(c=>c.code===playing.code),next=route[i+1];
  if(next)setSelected(next);setPlaying(null);setPanel('journey');
 }
 return <main className={styles.explorer} data-landing={!playing}>
  <header className={styles.header} hidden={!!playing}>
   <Link href="/game-room" className={styles.back} aria-label="Game Room"><ArrowLeft size={17}/><span>Game Room</span></Link>
   <div className={styles.brand}><span><Globe2 size={28}/> World Explorer</span><p>LEARN THROUGH ADVENTURE</p></div>
   <nav aria-label="Explorer tools">
    <button onClick={()=>setPanel('instructions')} disabled={!!playing}><BookOpen size={20}/><span>Instructions</span></button>
    <button onClick={openPassport} disabled={!!playing}><BookOpen size={20}/><span>Passport</span>{stampKey&&stampKey!==seenStamp&&<i className={styles.stampBadge} aria-label="New stamp"/>}</button>
    <button onClick={()=>setPanel(panel==='achievements'?null:'achievements')} disabled={!!playing}><Trophy size={20}/><span>Milestones</span></button>
    <button onClick={()=>setPanel(panel==='settings'?null:'settings')} disabled={!!playing}><Settings size={20}/><span>Settings</span></button>
    <button onClick={()=>setPanel(panel==='sources'?null:'sources')} disabled={!!playing}><Compass size={20}/><span>Field guide</span></button>
   </nav>
  </header>
  {playing?<CountryRun key={playing.code+'-'+replay} country={playing} preferences={preferences} saveStatus={saveMessage} completionSave={completionSave} onRetrySave={()=>void retryCompletion()}
   onPreferences={updatePreferences} difficulty={runDifficulty(playing,challenge)} onExit={()=>{setPlaying(null);setPanel('journey');}}
   onResult={(completed,coins,result,runId)=>saveResult(playing,completed,coins,result,runId)} onRetry={()=>setReplay(v=>v+1)} onNext={nextCountry}/>:
   <ExplorerLanding destinations={mapDestinations} continent={continent} order={order} completed={completedCodes} route={stampRoute}
    lastStamp={lastStamp} completedCount={overall.completed} total={overall.total} playableCount={playableCount}
    reduced={systemCalm||preferences.reducedMotion} pinned={pinned}
    onContinent={choose} onCountry={chooseCountry} onJourney={()=>setPanel('journey')}
    onQuickStart={code=>{const destination=destinationByCode(code);if(destination)launch(destination);}} onPassport={openPassport}
    onSources={()=>setPanel('sources')} passportLabel={storageChannel==='account'?'SocialU account passport':'Device passport'}/>
  }
  {!playing&&panel==='journey'&&<aside className={styles.journeyPanel} ref={journeyRef} aria-labelledby="journey-heading">
   <button className={styles.closePanel} onClick={()=>setPanel(null)} aria-label="Close country selection"><X size={20}/></button>
   <p className={styles.eyebrow}>CHOOSE YOUR NEXT DESTINATION</p><h2 id="journey-heading">{current.name}</h2><p className={styles.journeyIntro}>{introductions[continent]}</p>
   <div className={styles.routeProgress}><span>{done.completed} / {done.total} {continent==='antarctica'?'expedition':'countries'}</span><progress value={done.completed} max={done.total||1}/></div>
   <label className={styles.search}><Search size={17}/><input type="search" placeholder="Find a country…" aria-label="Find a country" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   {continent==='asia'&&<nav className={styles.asiaRegions} aria-label="Asia geographic regions">{[{id:'all' as const,name:'All Asia',codes:countriesForContinent('asia').map(c=>c.code)},...asiaRegions].map(region=><button key={region.id} aria-pressed={asiaRegion===region.id} onClick={()=>{setAsiaRegion(region.id);setSelected(list.find(c=>region.id==='all'||(region.codes as readonly string[]).includes(c.code))||null);}}>{region.name}<span>{region.codes.length}</span></button>)}</nav>}
   <div className={styles.countryList} aria-label={current.name+' levels'}>{filtered.map(country=>{const n=list.findIndex(c=>c.code===country.code),complete=progress.countries[country.code]?.completed,availability=levelAvailability(country.code);return <button key={country.code} className={active?.code===country.code?styles.selectedCountry:undefined} onClick={()=>setSelected(country)} aria-pressed={active?.code===country.code}><span className={styles.levelNumber}>{complete?<Check size={16}/>:String(n+1).padStart(2,'0')}</span><span><strong>{country.name}</strong><small data-status={statusOf(country.code)}>{statusLabels[statusOf(country.code)]}{availability?.stage!=='prototype'&&statusOf(country.code)==='completed'?' preview':''} · {country.code==='ANTARCTICA'?'Bonus expedition':'Tier '+(designRecord(country.code)?.difficultyTier??'–')} {designRecord(country.code)?tierName(designRecord(country.code)!.difficultyTier):''}</small></span><span className={styles.countryCode}><CountryFlag iso2={country.iso2} name={country.name} size={23}/></span></button>;})}{!filtered.length&&<p>No countries match your search.</p>}</div>
   {active&&<section className={styles.countryDetail} aria-label="Selected destination"><div className={styles.countryHeading}><CountryFlag iso2={active.iso2} name={active.name} size={40}/><div><h3>{active.name}</h3><p>{activeLevel?.title||active.subregion} · {activeRecord?`Tier ${activeRecord.difficultyTier} · ${tierName(activeRecord.difficultyTier)}`:labels[difficulty-1]}</p><small className={styles.prototypeBadge} data-status={activeStatus}>{activeLevel?.stage==='prototype'?(progress.countries[active.code]?.completed?'COMPLETED · VISUAL REVIEW PENDING':activeRecord?.status==='template'?'PLAYABLE · FIRST-TEMPLATE LEVEL, REDESIGN PLANNED':southAmericaEntry(active.code)?.levelBuilt?`PLAYABLE · ${southAmericaEntry(active.code)!.status} · HUMAN REVIEW ${southAmericaEntry(active.code)!.humanReview.toUpperCase()}`:'PLAYABLE LEVEL · VISUAL REVIEW PENDING'):'UNDER DEVELOPMENT · SCENERY PREVIEW'}</small></div></div>
    <label className={styles.challenge}><input type="checkbox" checked={challenge&&expertAvailable} disabled={!expertAvailable} onChange={e=>setChallenge(e.target.checked)}/><span><strong>Expert challenge</strong><small>{expertAvailable?(active.continent==='asia'?'A longer final crossing with narrow landings, moving platforms and crumbling ledges.':active.code==='ANTARCTICA'?'Cross fractured floes and a longer stretch of blue ice before the station.':'A tougher route with tighter jumps'):'This destination has one calibrated route, so no tougher version is offered.'}</small></span><Trophy size={18}/></label>
    <p className={styles.developmentNote}>{activeLevel?.stage==='prototype'?`${levelBlurbs[active.code]||southAmericaEntry(active.code)?.brief||'Collect three stars and unlock the country discovery.'} This playable level is still awaiting human visual and device review.`:'Explore this country’s sourced scenery concept. Its final level design, visual review and device testing remain in development.'}</p>
    <p>{active.description}</p>
    {continent!=='antarctica'&&<dl><div><dt>Capital / seat</dt><dd>{active.capital.join(' · ')||'No official capital listed'}</dd></div><div><dt>Languages</dt><dd>{active.languages.slice(0,4).join(' · ')||'See country sources'}</dd></div><div><dt>Currency</dt><dd>{active.currencies.map(currencyLabel).join(' · ')||'See country sources'}</dd></div></dl>}
    {/* A built level describes its own playable place; other countries fall back to the general profile. */}
    {activeLevelCard?<p className={styles.landmarkNote}><MapPin size={12}/> {activeLevelCard.featuredLandmark.name} · {activeLevelCard.locationName}</p>:(activeSetting||activeProfile)&&<p className={styles.landmarkNote}><MapPin size={12}/> {activeSetting?.place??activeProfile?.landmarkName}</p>}
    <p>{activeLevelCard?.setting??(activeSetting?.landscape??activeProfile?.features)?.join(' · ')}</p>
    {sketchTrail&&<p><strong>Sketch trail</strong> · {sketchTrail[0][0]} and {sketchTrail[1][0]}</p>}
    <details className={styles.sourceDetail}><summary>Country sources{liveStatus==='available'?' · World Bank refreshed':''}</summary><a href={activeSetting?.sourceUrl||activeProfile?.sourceUrl||active.sources[0]} target="_blank" rel="noreferrer">View source for this destination</a>{liveFacts&&<p>World Bank lists {liveFacts.capital||'no capital in its record'}. Retrieved {new Date(liveFacts.retrievedAt).toLocaleDateString('en-US',{timeZone:'UTC'})}. This is the provider’s administrative listing; the country snapshot retains multi-capital notes. <a href={liveFacts.sourceUrl} target="_blank" rel="noreferrer">API record</a></p>}{countryApi&&<p>countries.dev lists {countryApi.capital||'no capital in its record'}. Retrieved {new Date(countryApi.retrievedAt).toLocaleDateString('en-US',{timeZone:'UTC'})}. <a href={countryApi.sourceUrl} target="_blank" rel="noreferrer">Country API record</a></p>}</details>
    {activeLevelCard?<LevelPreview key={active.code} title={activeLevelCard.title} src={activeLevelCard.previewImage}/>:<LandmarkPhoto key={active.code} code={active.code}/>}
    <button className={styles.playButton} onClick={()=>launch(active)}><Play size={17} fill="currentColor"/> {activeLevel?.stage==='prototype'?(progress.countries[active.code]?.completed?'Replay level':'Play level'):'Explore environment preview'} <ArrowRight size={19}/></button>
    <small className={styles.factStatus}>{continent==='antarctica'?'Antarctic Treaty reference':liveStatus==='loading'?'Checking optional country metadata…':liveStatus==='available'?'World Bank metadata available · sourced country snapshot':'Bundled country facts · external services are optional'}</small>
   </section>}
  </aside>}
  {!playing&&(panel==='passport'||panel==='sources')&&<div className={styles.modalBackdrop}><section className={styles.modal} data-explorer-modal role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className={styles.closePanel} onClick={()=>setPanel(null)} aria-label="Close dialog"><X/></button>{panel==='passport'?<><p className={styles.eyebrow}>YOUR TRAVEL JOURNAL</p><h2 id="modal-title">Explorer passport</h2><p>Record discoveries and stamps from your prototype adventures.</p><div className={styles.passportCount}><strong>{overall.completed}</strong><span>of 193 country stamps</span></div><div className={styles.passportSummary}><span><strong>{totalStars}</strong>Stars earned</span><span><strong>{totalCoins}</strong>Best coins</span><span><strong>{totalDiscoveries}</strong>Discoveries</span></div><p role="status" className={styles.muted}>{saveMessage}</p><div className={styles.stamps}>{countries.filter(c=>progress.countries[c.code]?.completed).map(c=><span key={c.code}><Check size={16}/>{c.name}<small>{progress.countries[c.code]?.starsEarned||0} ?</small></span>)}{!overall.completed&&<p>Your first discovery is waiting. Choose a continent to begin.</p>}</div><p>{progress.countries.ANTARCTICA?.completed?'✓ Antarctica expedition completed':'Antarctica expedition: not completed yet'}</p><p className={styles.muted}>Prototype journal. Each country?s release readiness is shown separately.</p></>:<><p className={styles.eyebrow}>A LITTLE CONTEXT FOR YOUR JOURNEY</p><h2 id="modal-title">The explorer’s field guide</h2><p>Browse 193 UN member-country profiles and a separate Antarctica expedition. Playable routes are available across all seven continents. Each destination shows its own review status. Visual approval and real-device performance review are required before a level is marked release-ready.</p><h3>How the continents are grouped</h3><p>Country groups follow UN M49. Northern America, Central America and the Caribbean form North America here. Russia is grouped with Europe; Cyprus, Türkiye and the Caucasus countries follow the UN’s Asia grouping. Antarctica is a continent, not a country.</p><h3>Landscapes and difficulty</h3><p>Each level uses a representative landscape, not a claim that an entire country shares one climate. Routes are game designs. Discovery through Expert difficulty reflects progression, not real-world travel safety.</p><h3>Free data and attribution</h3><ul><li><a href="https://www.un.org/en/about-us/member-states" target="_blank" rel="noreferrer">United Nations membership</a> and <a href="https://unstats.un.org/unsd/methodology/m49/" target="_blank" rel="noreferrer">M49 regions</a></li><li><a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noreferrer">Natural Earth</a> public-domain map geometry</li><li><a href="https://github.com/mledoze/countries" target="_blank" rel="noreferrer">Open country facts</a> and optional <a href="https://datahelpdesk.worldbank.org/knowledgebase/articles/889392" target="_blank" rel="noreferrer">World Bank API</a> metadata, without an API key</li><li><a href="https://countries.dev/" target="_blank" rel="noreferrer">countries.dev</a> optional country metadata; national flags from <a href="https://github.com/lipis/flag-icons" target="_blank" rel="noreferrer">flag-icons</a> (MIT)</li><li><a href="https://data.unesco.org/explore/dataset/whc001/" target="_blank" rel="noreferrer">UNESCO heritage metadata</a> (CC BY-SA 4.0), supplemented with linked official place sources</li><li>Optional photographs from <a href="https://commons.wikimedia.org/wiki/Commons:API" target="_blank" rel="noreferrer">Wikimedia Commons</a>; each photo retains its own author, licence and file-page link</li><li><a href="https://www.ats.aq/e/antarctictreaty.html" target="_blank" rel="noreferrer">Antarctic Treaty</a> expedition context</li></ul><p className={styles.muted}>Snapshot checked October 27, 2026. Boundaries are a general map presentation; this is not a legal boundary reference.</p></>}</section></div>}
  {!playing&&(panel==='settings'||panel==='achievements'||panel==='instructions')&&<div className={styles.modalBackdrop}><section className={styles.modal} data-explorer-modal role="dialog" aria-modal="true" aria-labelledby="preferences-title"><button className={styles.closePanel} onClick={()=>setPanel(null)} aria-label="Close dialog"><X/></button>{panel==='instructions'?<><h2 id="preferences-title">How to play World Explorer</h2><ExplorerInstructions/></>:panel==='settings'?<><p className={styles.eyebrow}>MAKE THE ADVENTURE YOURS</p><h2 id="preferences-title">Adventure settings</h2><p>Audio starts after your first movement or tap. Your settings stay on this device.</p><PreferencesControls value={preferences} onChange={updatePreferences}/></>:<><p className={styles.eyebrow}>SMALL STEPS, GREAT DISCOVERIES</p><h2 id="preferences-title">Explorer milestones</h2><p>Milestones reflect the results in your current passport.</p><div className={styles.milestones}>{[
   {title:'First journey',description:'Complete your first route.',earned:overall.completed>0,icon:<Flag/>},
   {title:'Japan star seeker',description:'Find all three stars on the Japan trail.',earned:(progress.countries.JPN?.starsEarned||0)>=3,icon:<Star/>},
   {title:'A curious explorer',description:'Activate an in-level discovery point.',earned:totalDiscoveries>0,icon:<BookOpen/>},
   {title:'Across continents',description:'Complete a route in three populated continents.',earned:order.filter(id=>id!=='antarctica'&&continentProgress(progress,id).completed>0).length>=3,icon:<Globe2/>}
  ].map(item=><div key={item.title}>{item.earned?<Check/>:item.icon}<span><strong>{item.title}</strong><small>{item.earned?'Unlocked · ':''}{item.description}</small></span></div>)}</div></>}</section></div>}
  {storageWarning&&<p role="alert" className={styles.storageWarning}>{storageWarning}<button onClick={()=>setStorageWarning('')} aria-label="Dismiss storage message"><X size={14}/></button></p>}
 </main>;
}
