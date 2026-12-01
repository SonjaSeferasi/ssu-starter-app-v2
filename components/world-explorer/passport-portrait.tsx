'use client';

import {useEffect,useState} from 'react';
import {Compass} from 'lucide-react';
import {AvatarPreview} from '../game-room/avatar-preview';
import {avatarEditorPreview} from '../../lib/avatar-editor';
import {completeAvatar} from '../../lib/avatar-collection';
import {bodyShapes,skinColors,adjustFigure} from '../../lib/avatar-figure';
import {gameRoomSamples,type GameRoomData} from '../../lib/game-room';
import {loadExplorerAvatar} from '../../lib/world-explorer/avatar';
import {accountSwitchDetector} from '../../lib/world-explorer/progress-client';
import models from './rigged-avatar-assets.json';
import facePositions from './rider-faces.json';
import styles from './explorer-landing.module.css';

function Portrait({saved}:{saved:GameRoomData}){
  const look=avatarEditorPreview(saved,saved.appearance);
  const avatar=completeAvatar(look.avatarId)!;
  const [failed,setFailed]=useState(false);
  const [custom,setCustom]=useState<string>();
  const src=models.shared.heroDirectory+'/'+avatar.id+'.webp';
  const face=(facePositions as Record<string,number[]>)[avatar.id];
  const width=bodyShapes.find(v=>v.id===look.bodyShape)?.width??1;
  const skin=skinColors.find(v=>v.id===look.skinColor)?.hex;
  useEffect(()=>{
    if(width===1&&!skin)return;
    let active=true;
    const img=new Image();img.src=src;
    void img.decode().then(()=>{
      if(!active)return;
      const canvas=document.createElement('canvas');
      canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
      ctx.drawImage(img,0,0);
      const pad=Math.ceil(canvas.width*.15);
      const adjusted=adjustFigure(ctx.getImageData(0,0,canvas.width,canvas.height),{width,skin},pad);
      canvas.width=adjusted.width;
      const pixels=ctx.createImageData(adjusted.width,adjusted.height);
      pixels.data.set(adjusted.data);ctx.putImageData(pixels,0,0);
      if(active)setCustom(canvas.toDataURL('image/png'));
    }).catch(()=>{if(active)setFailed(true);});
    return()=>{active=false;};
  },[src,width,skin]);
  if(!face||failed)return <div className={styles.standing}><AvatarPreview appearance={saved.appearance} outfits={saved.outfits} faces={saved.faces}/></div>;
  const padded=!!custom;
  return <span className={styles.riderArt} style={padded?{transform:"translateX(-11.54%)"}:undefined}>
    <img data-rider={avatar.id} src={custom||src} onError={()=>setFailed(true)} alt="" decoding="async"/>
    {look.photoFaceUrl&&<img alt="" src={look.photoFaceUrl} className={styles.riderPhoto} style={{
      left:((padded?(face[0]+.15)/1.3:face[0])*100)+'%',top:face[1]*100+'%',
      width:(face[2]/(padded?1.3:1))*100+'%'
    }}/>}
  </span>;
}

export function PassportPortrait(){
  const [saved,setSaved]=useState<GameRoomData|null>(null);
  useEffect(()=>{
    let request:AbortController;
    const identity=accountSwitchDetector();
    function read(){
      request?.abort();request=new AbortController();
      const signal=request.signal;setSaved(null);
      void loadExplorerAvatar(signal).then(value=>{if(!signal.aborted)setSaved(value??gameRoomSamples);}).catch(()=>{});
    }
    const change=()=>{if(identity.changed())read();};
    read();window.addEventListener('socialu-session-changed',change);
    return()=>{request.abort();window.removeEventListener('socialu-session-changed',change);};
  },[]);
  return saved?<Portrait key={JSON.stringify(saved.appearance)} saved={saved}/>:<Compass className={styles.placeholder}/>;
}
