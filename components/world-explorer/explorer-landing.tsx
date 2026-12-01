'use client';

import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {ArrowRight,BookOpen,Compass,MapPin,Mountain,Play,Snowflake,Sparkles} from 'lucide-react';
import dynamic from 'next/dynamic';
import {continents,type ContinentId,type Country} from '../../lib/world-explorer/catalog';
import {CountryFlag} from './country-flag';
import type {GlobeController} from './globe-scene';
import styles from './explorer-landing.module.css';

type Destination=Pick<Country,'code'|'name'|'lat'|'lng'|'continent'|'iso2'>;
const PassportPortrait=dynamic(()=>import('./passport-portrait').then(module=>module.PassportPortrait),{ssr:false,loading:()=> <Compass className={styles.placeholder}/>});
const accents:Record<ContinentId,string>={
  'north-america':'#ed8854','south-america':'#65bd79',europe:'#af88d7',africa:'#e99c3f',asia:'#e66c73',oceania:'#48bcb5',antarctica:'#8cc9f9',
};

export function ExplorerLanding({
  destinations,continent,order,completed,route,lastStamp,completedCount,total,playableCount,reduced,pinned,
  onContinent,onCountry,onJourney,onQuickStart,onPassport,onSources,passportLabel,
}:{
  destinations:readonly Destination[];
  continent:ContinentId;
  order:readonly ContinentId[];
  completed:ReadonlySet<string>;
  route:readonly Destination[];
  lastStamp:Destination|undefined;
  completedCount:number;
  total:number;
  playableCount:number;
  reduced:boolean;
  pinned:Destination|undefined;
  onContinent:(id:ContinentId)=>void;
  onCountry:(code:string)=>void;
  onJourney:()=>void;
  onQuickStart:(code:string)=>void;
  onPassport:()=>void;
  onSources:()=>void;
  passportLabel:string;
}) {
  const globeRef=useRef<HTMLDivElement>(null);
  const controller=useRef<GlobeController|null>(null);
  const latest=useRef({continent,completed,route,reduced,onContinent,onCountry});
  latest.current={continent,completed,route,reduced,onContinent,onCountry};
  const [globeState,setGlobeState]=useState<'loading'|'ready'|'fallback'>('loading');
  const [flying,setFlying]=useState(false);
  const flight=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const quick=pinned??lastStamp;
  const quickCode=quick?.code??'JPN';
  const quickLabel=(completed.has(quickCode)?'Continue in ':'Start in ')+(quick?.name??'Japan');
  const latestCode=useRef(quickCode);latestCode.current=quickCode;
  useEffect(()=>controller.current?.mark(quickCode),[quickCode]);
  useEffect(()=>{
    const element=globeRef.current;
    if(!element)return;
    const request=new AbortController();
    const lost=(event:Event)=>{event.preventDefault();controller.current?.destroy();controller.current=null;setGlobeState('fallback');};
    element.addEventListener('webglcontextlost',lost,true);
    void import('./globe-scene').then(({mountGlobe})=>mountGlobe(element,destinations,request.signal,
      id=>{if(id===latest.current.continent)controller.current?.select(id);latest.current.onContinent(id);},destination=>latest.current.onCountry(destination.code))).then(globe=>{
      if(request.signal.aborted){globe.destroy();return;}
      controller.current=globe;
      globe.setReducedMotion(latest.current.reduced);
      globe.select(latest.current.continent);
      globe.setProgress(latest.current.completed,latest.current.route);
      globe.mark(latestCode.current);
      setGlobeState('ready');
    }).catch(()=>{if(!request.signal.aborted)setGlobeState('fallback');});
    return()=>{request.abort();element.removeEventListener('webglcontextlost',lost,true);controller.current?.destroy();controller.current=null;};
  },[destinations]);
  useEffect(()=>{if(!pinned)controller.current?.select(continent);},[continent,pinned]);
  useEffect(()=>controller.current?.setProgress(completed,route),[completed,route]);
  useEffect(()=>controller.current?.setReducedMotion(reduced),[reduced]);
  useEffect(()=>()=>clearTimeout(flight.current),[]);
  const start=(action:()=>void)=>{
    if(flight.current)return;
    if(reduced){action();return;}
    setFlying(true);
    flight.current=setTimeout(()=>{flight.current=undefined;setFlying(false);action();},480);
  };
  return <div className={styles.landing} data-reduced={reduced} data-flight={flying}>
    <section className={styles.hero} aria-label="World Explorer introduction">
      <div className={styles.skyDecor} aria-hidden="true"><i className={styles.cloud}/><i className={styles.cloud}/><i className={styles.cloud}/><i className={styles.balloon}/><i className={styles.balloon}/></div>
      <div className={styles.intro}>
        <p className={styles.brandNote}><Compass size={16}/> WORLD EXPLORER</p>
        <h1>A world of <br/>discovery</h1>
        <ul className={styles.features}>
          <li><BookOpen/>{playableCount} playable countries and an Antarctic expedition.</li>
          <li><Mountain/>From Japan’s spring mountains to Patagonia’s glaciers.</li>
          <li><Sparkles/>Earn a passport stamp when you complete a level.</li>
        </ul>
        <button className={styles.primary} onClick={()=>start(()=>onQuickStart(quickCode))}><Play size={18}/>{quickLabel}<ArrowRight size={18}/></button>
      </div>
      <div className={styles.globeColumn}>
        <div className={styles.globeFrame} data-state={globeState}>
          <div aria-hidden="true" className={styles.sunGlow}/>
          {globeState!=='ready'&&<img src="/world-explorer/landing/globe.webp" alt="" className={styles.globeFallback} width={700} height={700}/>}
          <div className={styles.globe} ref={globeRef}/>
          <div className={styles.flightStage} aria-hidden="true">
            <div className={styles.flightTrail}/>
            <div className={styles.flightGroup}>
              <img className={styles.book} src="/world-explorer/landing/passport.webp" alt=""/>
              <i className={styles.contact}/>
              <PassportPortrait/>
            </div>
          </div>
        </div>
        <p className={styles.hint}><MapPin size={14}/>{globeState==='ready'?'Drag to spin the globe. Click a pin to choose a country.':
          globeState==='loading'?'Opening the atlas…':'Choose a continent below.'}</p>
      </div>
      {lastStamp&&<button className={styles.latestStamp} onClick={onPassport} aria-label={'Open passport. Latest stamp: '+lastStamp.name}>
        {lastStamp.iso2?<CountryFlag iso2={lastStamp.iso2} name={lastStamp.name} size={40}/>:<Snowflake size={28}/>}
        <strong>{lastStamp.name}</strong><span>Stamp earned</span>
      </button>}
    </section>
    <section className={styles.deck} aria-labelledby="continent-picker-title">
      <div className={styles.deckHeading}>
        <span className={styles.medallion} aria-hidden="true"><Compass size={28}/></span>
        <h2 id="continent-picker-title">Choose your continent</h2>
        <span className={styles.subRibbon}>Pick your next adventure</span>
        <p>{completedCount} of {total} countries explored</p>
        <progress className={styles.progress} aria-label="Countries explored" value={completedCount} max={total}/>
      </div>
      <div className={styles.cards}>
        {order.map(id=>{
          const item=continents.find(entry=>entry.id===id)!;
          const count=id==='antarctica'?1:item.count;
          const explored=destinations.filter(d=>d.continent===id&&completed.has(d.code)).length;
          return <button key={id} aria-pressed={continent===id} onClick={()=>{if(id===continent)controller.current?.select(id);onContinent(id);}} className={styles.card}
            style={{'--card-color':accents[id]} as CSSProperties}>
            <span className={styles.cardArt} aria-hidden="true"><img src={'/world-explorer/landing/card-'+id+'.webp'} alt="" width={420} height={250} loading="lazy"/></span>
            <span className={styles.cardDetails}><strong>{item.name}</strong><small>{id==='antarctica'?'1 expedition':item.count+' countries'}</small><small>{explored} of {count} explored</small></span>
          </button>;
        })}
      </div>
      <div className={styles.startRow}><button className={styles.primary} onClick={()=>start(onJourney)}><Compass size={21}/> Start your journey <ArrowRight size={21}/></button></div>
    </section>
    <img className={styles.backpack} src="/world-explorer/landing/backpack.webp" alt="" loading="lazy"/>
    <img className={styles.lantern} src="/world-explorer/landing/lantern.webp" alt="" loading="lazy"/>
    <footer className={styles.footer}><button onClick={onSources}>Geography and sources</button><span>{passportLabel}</span></footer>
  </div>;
}
