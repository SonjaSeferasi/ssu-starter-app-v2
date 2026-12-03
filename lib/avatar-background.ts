/** Local, cancellable portrait segmentation. No photo is sent to a third party. */
export async function removePhotoBackground(source:string,signal:AbortSignal):Promise<string>{
 signal.throwIfAborted();
 const blob=await(await fetch(source,{signal})).blob();
 const bitmap=await createImageBitmap(blob);if(signal.aborted){bitmap.close();signal.throwIfAborted();}
 return new Promise((resolve,reject)=>{
  let worker:Worker;
  try{worker=new Worker('/avatar-background/worker.js');}catch(error){bitmap.close();reject(error);return;}
  let settled=false;
  const finish=(error?:Error,value?:string)=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);worker.terminate();error?reject(error):resolve(value!);};
  const abort=()=>finish(new DOMException('Photo processing cancelled.','AbortError'));
  const timer=setTimeout(()=>finish(new Error('Background processing took too long. Retry Processing or choose another photograph.')),25000);
  signal.addEventListener('abort',abort,{once:true});
  worker.onerror=()=>finish(new Error('Background processing could not start. Retry Processing or choose another photograph.'));
  worker.onmessage=({data}:{data:{blob?:Blob;error?:string}})=>{
   if(data.error||!data.blob){finish(new Error(data.error||'No processed photograph was returned.'));return;}
   const reader=new FileReader();reader.onerror=()=>finish(new Error('The processed photograph could not be read.'));
   reader.onload=()=>finish(undefined,String(reader.result));reader.readAsDataURL(data.blob);
  };
  try{worker.postMessage({image:bitmap},[bitmap]);}catch(error){bitmap.close();finish(error instanceof Error?error:new Error('Photo processing is unavailable.'));}
 });
}
