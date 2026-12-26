import { chromium, webkit } from 'playwright';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
const base = new URL(process.env.SHIPSITE_URL).origin;
const engine = process.env.SHIPSITE_BROWSER || 'chromium';
const report = {controls:[], downloads:[], overflow:[], consoleErrors:[], failedRequests:[]};
const browser = await ({chromium,webkit})[engine].launch();
function check(name,ok,detail=''){
 report.controls.push({name,ok:!!ok,detail}); if(!ok)throw Error(name+': '+detail);
}
async function exercise(phone){
 const p=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:900},isMobile:phone,hasTouch:phone});
 await p.route(base+'/**',route=>route.continue({headers:{...route.request().headers(),'X-Shipsite-Probe':'1'}}));
 if(phone)await p.addInitScript(()=>{delete Navigator.prototype.gpu});
 p.on('console',m=>{if(m.type()==='error'&&!/\[Report Only\]|delivered in report-only mode/i.test(m.text()))report.consoleErrors.push(m.text().slice(0,240))});
 p.on('pageerror',e=>report.consoleErrors.push(e.message));
 p.on('requestfailed',r=>{if(r.url().startsWith(base+'/'))report.failedRequests.push([r.url(),r.failure()?.errorText])});
 p.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400)report.failedRequests.push([r.url(),r.status()])});
 const width=async()=>{const excess=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(excess>0)report.overflow.push({url:p.url(),excess,phone})};
 await p.goto(base+'/');await width();
 const go=p.locator('[data-tool-primary]');
 await p.waitForFunction(()=>document.querySelector('#photos')&&document.readyState==='complete');
 await p.waitForTimeout(600);
 const box=await go.boundingBox();check('start visible',box.y+box.height<=p.viewportSize().height,JSON.stringify(box));
 await Promise.all([p.waitForEvent('filechooser'),p.mouse.click(box.x+box.width/2,box.y+box.height/2)]);check('file required',await go.getAttribute('aria-disabled')==='true');
 await p.setInputFiles('#photos','public/sample.jpg');
 await p.waitForSelector('.hs-thumbs img');await go.click();
 const canvas=p.locator('.hs-portrait canvas').last();
 await canvas.waitFor({timeout:90000});await p.waitForTimeout(550);await width();
 const pixels=()=>canvas.evaluate(c=>c.toDataURL('image/jpeg',.5));
 check('render',await canvas.evaluate(c=>c.width===768&&c.height===960&&c.getContext('2d').getImageData(384,480,1,1).data[3]===255));
 if(!phone){
 const bounds=await p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.hs-pick,.hs-stack select,[data-tool-primary],.hs-portrait,#compare,.hs-save,.hs-proof summary,.ss-tool-more summary')].map(e=>[e.id||e.className||e.textContent.slice(0,24),Math.ceil(e.getBoundingClientRect().bottom)])));
 check('first screen',Object.values(bounds).every(n=>n<=900),JSON.stringify(bounds));
 }
 const comparison=p.locator('#compare');await comparison.press('Home');check('original',await comparison.inputValue()==='0'&&await canvas.evaluate(c=>c.style.clipPath.includes('100%')));await comparison.press('End');check('after',await comparison.inputValue()==='100');
 if(!phone){
 for(const field of await p.locator('.hs-stack select').all()){
 const n=await field.locator('option').count();const initial=await field.inputValue();
 for(let i=0;i<n;i++){
 const v=await field.locator('option').nth(i).getAttribute('value');if(v===await field.inputValue())continue;
 const prev=await pixels();await field.selectOption({index:i});await p.waitForTimeout(160);
 check('setting '+v,await field.inputValue()===v&&prev!==await pixels());
 }await field.selectOption(initial);
 }
 await p.locator('.ss-tool-more summary').click();
 for(const key of ['zoom','position']){const slider=p.locator('#'+key),prev=await pixels();await slider.press('ArrowRight');await p.waitForTimeout(150);check(key,prev!==await pixels());await slider.press('ArrowLeft')}
 await p.locator('.ss-tool-more summary').click();
 await p.locator('.hs-proof summary').click();await p.locator('#brush').selectOption('remove');
 await p.waitForSelector('.hs-portrait[data-paint=true]');await canvas.scrollIntoViewIfNeeded();
 const rect=await canvas.boundingBox();check('brush surface visible',rect.y>=0 && rect.y+rect.height<=p.viewportSize().height);const prev=await pixels();await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);await p.mouse.down();await p.mouse.move(rect.x+rect.width*.57,rect.y+rect.height*.5,{steps:6});await p.mouse.up();
 check('erase',prev!==await pixels());await p.locator('#brush').selectOption('keep');await p.locator('.hs-proof details button').click();check('undo',prev===await pixels());await p.locator('.hs-proof summary').click();
 }
 const [d]=await Promise.all([p.waitForEvent('download'),p.locator('.hs-save').click()]);const bytes=await readFile(await d.path());const image=sharp(bytes);const meta=await image.metadata();const stats=await image.stats();
 const ok=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&meta.width===768&&meta.height===960&&stats.channels[0].stdev>10;
 report.downloads.push({name:d.suggestedFilename(),ok,type:meta.format,bytes:bytes.length});check('PNG',ok);
 await p.locator('.hs-stack > .hs-link').click();await p.locator('.hs-example button').waitFor();
 if(!phone){
 await p.locator('.hs-example button').click();await canvas.waitFor();check('sample',await p.locator('.hs-tool-surface').getAttribute('data-shipsite-sample')!==null);
 await p.locator('.hs-remove').click();await p.locator('.hs-example').waitFor();
 await p.setInputFiles('#photos',['public/sample.jpg','public/sample.jpg']);await p.waitForSelector('.hs-thumbs > div:nth-child(2)');await p.locator('.hs-thumbs button[aria-pressed]').last().click();check('select photo',await p.locator('.hs-thumbs button[aria-pressed]').last().getAttribute('aria-pressed')==='true');await p.locator('.hs-remove').first().click();check('remove photo',await p.locator('.hs-remove').count()===1);
 }
 for(const slug of ['pricing','checkout','refund','terms','privacy','cookies','contact']){await p.waitForTimeout(1500);await p.goto(base+'/'+slug+'/');await width()}
 if(!phone){const f=p.locator('form[data-shipsite-contact]');await f.locator('[name=email]').fill('portrait-check@example.com');await f.locator('textarea').fill('Automated contact form delivery test for the portrait editor. No reply requested.');await f.locator('button').click();await p.waitForFunction(()=>document.querySelector('[data-shipsite-status]')?.hasAttribute('data-ok'));check('contact',!!await p.locator('[data-shipsite-status]').innerText())}
 await p.waitForTimeout(1500);await p.close();
}
try{await exercise(false);if(engine==='chromium')await exercise(true)}catch(e){report.controls.push({name:'flow',ok:false,detail:String(e).slice(0,500)});process.exitCode=1}finally{await browser.close()}
if(report.consoleErrors.length||report.overflow.length||report.failedRequests.length)process.exitCode=1;
console.log('VERIFY_LIVE '+JSON.stringify(report));
