import {describe,expect,it} from 'vitest';
import {portraitAlpha} from '../lib/avatar-background-mask';
describe('portrait confidence masks',()=>{
 it('removes background while keeping the person and softening the boundary',()=>{expect([...portraitAlpha(new Float32Array([0,.2,.5,.8,1]))]).toEqual([0,0,128,255,255]);});
 it('does not silently offer an empty cutout for saving',()=>{expect(()=>portraitAlpha(new Float32Array(100))).toThrow('No clear person');});
 it('rejects malformed output instead of treating it as successful processing',()=>{expect(()=>portraitAlpha(new Float32Array([NaN,1]))).toThrow('invalid');});
});
