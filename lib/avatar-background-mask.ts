/** Convert the pinned SelfieSegmenter person confidence to a soft alpha mask. */
export function portraitAlpha(confidence:Float32Array):Uint8ClampedArray{
 const alpha=new Uint8ClampedArray(confidence.length);let foreground=0;
 for(let i=0;i<confidence.length;i++){
  const value=confidence[i];if(!Number.isFinite(value))throw new Error('The portrait mask was invalid. Retry Processing.');
  const t=Math.max(0,Math.min(1,(value-.2)/.6));alpha[i]=Math.round(255*t*t*(3-2*t));
  if(value>.5)foreground++;
 }
 if(!confidence.length||foreground/confidence.length<.01)throw new Error('No clear person was found. Choose a closer portrait, retry processing, or use a default face.');
 return alpha;
}
