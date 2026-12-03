// Rebuild the local worker/runtime after updating the pinned MediaPipe package.
const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild');
(async()=>{
 const destination='public/avatar-background';fs.mkdirSync(destination+'/wasm',{recursive:true});
 const packageRoot=path.dirname(require.resolve('@mediapipe/tasks-vision'));
 for(const name of ['vision_wasm_internal.js','vision_wasm_internal.wasm'])fs.copyFileSync(path.join(packageRoot,'wasm',name),path.join(destination,'wasm',name));
 await esbuild.build({entryPoints:['lib/avatar-background.worker.ts'],bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true,outfile:destination+'/worker.js',legalComments:'eof'});
 console.log('Built local portrait background worker and copied its pinned WebAssembly runtime.');
})().catch(error=>{console.error(error);process.exitCode=1;});
