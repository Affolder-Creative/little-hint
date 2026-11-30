// Three throwaway Buying variants; UI choices only, no persistence or real mutations.
import { chromium } from '@playwright/test';
import { fixture } from '../../../tests/privacy-fixture';
import { commandWithAudience as command } from '../../../tests/discussion-command';
import { world } from '../../../src/server/domain';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const f=fixture(),actor=f.actors[1];
const titles=['Leather journal cover','Rechargeable hand warmers','Handwriting charm bracelet'];
for(const [n,title] of titles.entries()){
 const item=command(f.state,actor,'items.create',{title,recipientIds:[f.state.people[0].id],visibility:'private',quantity:1,priceCents:[1950,1299,2339][n]}) as {id:string};
 const r=command(f.state,actor,'reservations.create',{itemId:item.id,quantity:1,ordinary:true}) as {id:string;revision:number};
 command(f.state,actor,'reservations.update',{id:r.id,revision:f.state.reservations.find(v=>v.id===r.id)!.revision,quantity:1,purchased:1});
 const saved=f.state.reservations.find(v=>v.id===r.id)!;
 command(f.state,actor,'buying.arrival',{id:r.id,revision:saved.revision,source:'reservation',inHandQuantity:1});
}
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page=await browser.newPage({viewport:{width:1440,height:1100}});
await page.addInitScript(()=>{localStorage.setItem('little-hint:install','never');localStorage.setItem('little-hint:theme','light')});
await page.route('**/api/**',route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith('/world')?world(f.state,actor):new URL(route.request().url()).pathname.includes('/spending')?{settings:{enabled:false}}:{rows:[],total:0,nextCursor:null}}));
await page.goto('http://localhost:5173/buying');
await page.getByRole('button',{name:/^Purchased \(/}).click();
await page.getByRole('button',{name:'In hand 3',exact:true}).click();
await page.getByText('Leather journal cover',{exact:true}).waitFor();
const shell=await page.evaluate(()=>({css:[...document.querySelectorAll('style')].map(s=>s.textContent).join('\n'),body:document.body.innerHTML}));
let body=shell.body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
for(const match of [...body.matchAll(/src="(\/brand\/[^"]+)"/g)]){
 const buffer=await readFile(resolve('public'+match[1]));body=body.replaceAll(match[0],`src="data:image/svg+xml;base64,${buffer.toString('base64')}"`);
}
const css=await readFile('.local/prototypes/buying-selection/prototype.css','utf8');
const js=await readFile('.local/prototypes/buying-selection/prototype.js','utf8');
const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Little Hint — Buying selection options</title><style>${shell.css}\n${css}</style></head><body>${body}<script>${js}</script></body></html>`;
await writeFile('.local/prototypes/buying-selection/index.html',html);
for(const v of ['A','B','C']) for(const width of [1440,390]){
 await page.setViewportSize({width,height:width===1440?1200:900});
 await page.goto('file://'+resolve('.local/prototypes/buying-selection/index.html')+'?variant='+v);
 await page.locator('.prototype-switcher').waitFor();
 await page.addStyleTag({content:'.prototype-switcher{display:none!important}'});
 if(width===390) await page.locator(v==='A'?'.proto-action-line':'.proto-select-head').evaluate(el=>window.scrollTo(0,el.getBoundingClientRect().top+scrollY-100));
 await page.screenshot({path:`.local/prototypes/buying-selection/option-${v}-${width}.png`,fullPage:width===1440});
}
await browser.close();
