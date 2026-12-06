// Read-only UI audit. All application API responses are synthetic.
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
const out = new URL('./', import.meta.url);
const fixture = JSON.parse(await readFile(new URL('fixture.json', out), 'utf8'));
const origin = process.env.TLC_PREVIEW_URL || 'http://localhost:3107';
const browser = await chromium.launch({headless:true});
const evidence = { origin, synthetic: true, cases: [] };
async function setup(width=390,height=844,fail=false) {
 const context=await browser.newContext({viewport:{width,height},isMobile:width<500,hasTouch:width<500,reducedMotion:'reduce'});
 const page=await context.newPage();
 page.on('pageerror', e=>console.log('Browser error: '+e.message));
 await page.addInitScript(()=>{addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='nextjs-portal { display: none !important; }';document.head.appendChild(s);});});
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/concierge/session') return route.fulfill({json:{sessionId:'audit-session'}});
  if(url.pathname==='/api/concierge/plan'){
   if(route.request().method()==='GET')return route.fulfill({json:url.searchParams.has('id')?{record:fixture}:{records:[fixture]}});
   if(fail)return route.fulfill({status:400,json:{error:'Audit fixture: this change could not be saved.'}});
   return route.fulfill({json:{record:fixture,changes:['Trip updated']}});
  }
  if(url.pathname==='/api/concierge/chat')return route.fulfill({json:{message:'Bali could suit your relaxed family holiday. Here is an idea from TLC’s collection.',cards:[{kind:'destination',entityId:'audit-bali',title:'Bali',planningPrompt:'Plan a trip to Bali',href:'/destinations/bali',highlights:['Temples, rice terraces and beaches','5 nights · 6 days'],image:{url:'/images/destinations/bali.jpg',alt:'Bali coast'}},{kind:'package',entityId:'audit-bali-trip',title:'Bali at a relaxed pace',planningPrompt:'Plan a relaxed trip to Bali for 5 nights',href:'/trips/bali',highlights:['5 nights · 6 days','Ubud → Seminyak'],image:{url:'/images/destinations/bali.jpg',alt:'Bali coast'}}],followUpQuestions:['How many adults and children are travelling?'],preferenceUpdates:[],handover:{required:false}}});
  if(url.pathname==='/api/concierge/messages')return route.fulfill({json:{messages:[]}});
  return route.fulfill({json:{}});
 });
 return page;
}
async function measure(page,label){
 evidence.cases.push({label,...await page.evaluate(()=>{
 const rect=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();const c=getComputedStyle(e);return {x:r.x,y:r.y,width:r.width,height:r.height,display:c.display,fontSize:c.fontSize,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight}};
 return {width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,canvas:rect('.journey-canvas'),thread:rect('.journey-chat-thread'),composer:rect('.journey-chat-compose'),tabs:rect('.journey-tabs'),days:rect('.journey-days'),firstDay:rect('.journey-day'),bottomNav:rect('.mobile-bottom-nav'),askTara:rect('.journey-ask-tara'),error:rect('.journey-error'),conciergeThread:rect('.concierge-thread'),conciergeComposer:rect('.concierge-composer'),conciergeFooter:rect('.concierge-panel footer')};
 })});
}
async function snap(page,name){await page.screenshot({path:fileURLToPath(new URL(name+'.png',out))});await measure(page,name);}
try{
 for(const width of [360,390,430,768,1440]){
  const page=await setup(width,width===1440?1000:844);
  await page.goto(origin+'/plan-my-trip?plan=visual-plan');
  await page.locator('.journey-cover').waitFor({state:'attached'});
  await snap(page,`saved-trip-initial-${width}`);
  if(width<=900)await page.getByRole('button',{name:'My itinerary',exact:true}).click();
  await page.locator('.journey-canvas').evaluate(e=>e.scrollTop=0);
  await snap(page,`itinerary-top-${width}`);
  await page.locator('.journey-days').scrollIntoViewIfNeeded();
  await snap(page,`itinerary-days-${width}`);
  if(width===390){
   await page.locator('.journey-day-summary').nth(1).click();
   await page.locator('.journey-day').nth(1).scrollIntoViewIfNeeded();
   await snap(page,'itinerary-expanded-390');
   await page.getByRole('tab',{name:'Your route',exact:true}).click();
   await page.locator('.journey-route').scrollIntoViewIfNeeded();
   await snap(page,'route-390');
   await page.getByRole('button',{name:'Trip details',exact:true}).click();
   await snap(page,'trip-details-390');
   await page.keyboard.press('Escape');
   await page.getByRole('tab',{name:'TLC quote',exact:true}).click();
   await page.locator('.journey-quote').scrollIntoViewIfNeeded();
   await snap(page,'quote-390');
  }
  await page.context().close();
 }
 const fail=await setup(390,844,true);
 await fail.goto(origin+'/plan-my-trip?plan=visual-plan');
 await fail.locator('.journey-cover').waitFor({state:'attached'});
 await fail.getByRole('button',{name:'Talk to Tara',exact:true}).click();
 await fail.getByRole('textbox',{name:'Message Tara',exact:true}).fill('Make the pace more relaxed');
 await fail.getByRole('button',{name:'Send message to Tara',exact:true}).click();
 await fail.locator('.journey-error').waitFor({state:'attached'});
 await snap(fail,'planner-failed-edit-390');
 await fail.getByRole('button',{name:'Talk to Tara',exact:true}).click();
 await snap(fail,'planner-failed-edit-chat-390');
 await fail.context().close();
 for(const height of [844,500]){
  const page=await setup(390,height);
  await page.goto(origin);
  await page.getByRole('button',{name:'Open TLC AI travel assistant'}).click();
  await page.getByRole('button',{name:'Send message',exact:true}).waitFor();
  await snap(page,`tara-initial-390x${height}`);
  await page.getByRole('textbox',{name:'Message Tara',exact:true}).fill('A relaxed family trip to Bali for six days');
  await page.getByRole('button',{name:'Send message',exact:true}).click();
  await page.getByRole('button',{name:'Build my day-by-day itinerary',exact:true}).waitFor();
  await page.getByText('Bali could suit your relaxed family holiday. Here is an idea from TLC’s collection.',{exact:true}).waitFor();
  await page.locator('.concierge-cards').waitFor();
  await page.locator('.concierge-thread').evaluate(e=>e.scrollTop=e.scrollHeight);
  await snap(page,`tara-after-message-390x${height}`);
  if(height===844){
   await page.getByRole('button',{name:'Build my day-by-day itinerary',exact:true}).click();
   await page.waitForURL('**/plan-my-trip*');
   await page.locator('.journey-cover').waitFor({state:'attached'});
   await snap(page,'tara-handoff-390');
  }
  await page.context().close();
 }
 const extra=await setup(390,844);
 await extra.goto(origin+'/plan-my-trip');
 await extra.getByRole('button',{name:'Send message to Tara',exact:true}).waitFor();
 await snap(extra,'new-planner-390');
 await extra.setViewportSize({width:390,height:500});
 await snap(extra,'new-planner-short-390x500');
 await extra.setViewportSize({width:390,height:844});
 await extra.goto(origin);
 await extra.locator('.planning-prompt').waitFor();
 await extra.locator('.planning-prompt').scrollIntoViewIfNeeded();
 await snap(extra,'home-prompt-390');
 await extra.goto(origin+'/trips/thailand-family-escape');
 await extra.locator('.market-tour-title').waitFor();
 await snap(extra,'catalogue-trip-top-390');
 await extra.locator('.market-tour-itinerary').scrollIntoViewIfNeeded();
 await snap(extra,'catalogue-trip-days-390');
 await extra.context().close();
 await writeFile(new URL('measurements.json',out),JSON.stringify(evidence,null,2));
 console.log(JSON.stringify({screenshots:evidence.cases.length,output:fileURLToPath(out)}));
}finally{await browser.close();}
