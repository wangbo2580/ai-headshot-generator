import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
const target = 'dist/portrait';
await mkdir(target,{recursive:true});
await mkdir('.cache/models',{recursive:true});
await cp('node_modules/@mediapipe/tasks-vision/wasm',target,{recursive:true});
// Emscripten sends even TFLite initialization notices to stderr. Preserve severity.
for(const variant of ['internal','nosimd_internal']){
 const path=`${target}/vision_wasm_${variant}.js`;
 const glue=await readFile(path,'utf8');
 await writeFile(path,glue.replace('console.error.bind(console)',`((...args)=>String(args[0]).startsWith('INFO: ')?console.info(...args):console.error(...args))`));
}
for(const [path,hash] of [
 ['image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite','c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0'],
 ['face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite','b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f'],
 ['pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task','59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a']
]) {
 const file=path.split('/').at(-1), cache=`.cache/models/${file}`;
 const valid = bytes=>bytes && createHash('sha256').update(bytes).digest('hex')===hash;
 let bytes=await readFile(cache).catch(()=>null);
 if(!valid(bytes)) {
   const response=await fetch(`https://storage.googleapis.com/mediapipe-models/${path}`);
   if(!response.ok) throw Error(`${file}: ${response.status}`);
   bytes=Buffer.from(await response.arrayBuffer());
   if(!valid(bytes)) throw Error(`Model checksum mismatch: ${file}`);
   await writeFile(cache,bytes);
 }
 await writeFile(`${target}/${file}`,bytes);
}
