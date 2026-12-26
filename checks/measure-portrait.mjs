import sharp from 'sharp';
const bytes=await fetch(new URL('/sample-result.png',process.env.SHIPSITE_URL)).then(r=>r.arrayBuffer());
const image=sharp(Buffer.from(bytes));const {width,height,format}=await image.metadata();const stats=await image.stats();
const ok=width===768&&height===960&&format==='png'&&stats.channels.slice(0,3).every(c=>c.stdev>10);
console.log('MEASURE '+JSON.stringify({name:'sample portrait',value:width*height,unit:'pixels',detail:`${width}x${height} ${format}, RGB deviation >10`,ok}));if(!ok)process.exitCode=1;
