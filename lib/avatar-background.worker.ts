import {FilesetResolver,ImageSegmenter} from '@mediapipe/tasks-vision';
import {portraitAlpha} from './avatar-background-mask';
const scope=self as unknown as {onmessage:((event:MessageEvent<{image:ImageBitmap}>)=>void)|null;postMessage:(value:unknown)=>void};
scope.onmessage=async({data})=>{
 let segmenter:ImageSegmenter|undefined;
 try{
  const files=await FilesetResolver.forVisionTasks('/avatar-background/wasm');
  segmenter=await ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetPath:'/avatar-background/selfie_segmenter.tflite',delegate:'CPU'},runningMode:'IMAGE',outputConfidenceMasks:true,outputCategoryMask:false});
  const canvas=new OffscreenCanvas(data.image.width,data.image.height),context=canvas.getContext('2d');
  if(!context)throw new Error('Photo processing is unavailable in this browser.');
  context.drawImage(data.image,0,0);
  const result=segmenter.segment(data.image);
  try{
   // This pinned model has one output: confidence that a pixel is a person.
   const mask=result.confidenceMasks?.[0];if(!mask)throw new Error('The portrait mask could not be prepared.');
   const alpha=portraitAlpha(mask.getAsFloat32Array()),small=new OffscreenCanvas(mask.width,mask.height),smallContext=small.getContext('2d')!;
   const pixels=smallContext.createImageData(mask.width,mask.height);
   for(let i=0;i<alpha.length;i++){pixels.data[i*4]=255;pixels.data[i*4+1]=255;pixels.data[i*4+2]=255;pixels.data[i*4+3]=alpha[i];}
   smallContext.putImageData(pixels,0,0);context.globalCompositeOperation='destination-in';context.drawImage(small,0,0,canvas.width,canvas.height);
   const blob=await canvas.convertToBlob({type:'image/png'});scope.postMessage({blob});
  }finally{result.close();}
 }catch(error){scope.postMessage({error:error instanceof Error&&error.message.startsWith('No clear person')?error.message:'The background could not be removed. Retry Processing, choose another photograph, or use a default face.'});}
 finally{data.image.close();segmenter?.close();}
};
