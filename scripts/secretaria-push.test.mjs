import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {setTimeout as pause} from 'node:timers/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const {chromium}=await import(pathToFileURL(resolve(process.env.FORJA_PLAYWRIGHT_MODULE)).href);
const worker=await readFile(new URL('../forja-secretaria-push-sw.js',import.meta.url),'utf8');
const testAdapter = `
const presentation = [];
const addListener = self.addEventListener.bind(self);
self.addEventListener = (type, listener, options) => {
  if (type === 'push') self.forjaTestPush = async payload => {
    const pending = [];
    listener({data:{json:()=>payload},waitUntil:job=>pending.push(job)});
    await Promise.all(pending);
  };
  return addListener(type,listener,options);
};
Object.defineProperty(self.registration,'showNotification',{
  value:async(title,options)=>{presentation.push({title,...options});},
});
`;

async function observed(page, check) {
  const deadline=Date.now()+5000;
  while(Date.now()<deadline) {
    const value=await page.evaluate(check);
    if(value) return value;
    await pause(35);
  }
  assert.fail('O Chromium não ativou o service worker.');
}

test('Chromium runs the isolated push handler with the panel closed and suppresses duplicates', {timeout:20_000}, async t=>{
  const server=createServer((req,res)=>{
    if(req.url==='/forja-secretaria-push-sw.js') {
      res.writeHead(200,{'Content-Type':'text/javascript'}).end(testAdapter+worker);
    } else {
      res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>FORJA fictício</title>');
    }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.FORJA_CHROMIUM_PATH});
  t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});
  const context=await browser.newContext();
  const harness=await context.newPage();
  await harness.goto(origin+'/harness');
  const panel=await context.newPage();
  await panel.goto(origin);
  const started=context.waitForEvent('serviceworker');
  await panel.evaluate(async()=>{
    const cache=await caches.open('forja-secretaria-push-v1');
    await cache.put('/_forja/secretaria-push-enabled',new Response('ok'));
    await navigator.serviceWorker.register('/forja-secretaria-push-sw.js',{scope:'/forja-secretaria-push/'});
  });
  const serviceWorker=await started;
  await observed(harness,async()=>(await navigator.serviceWorker.getRegistration('/forja-secretaria-push/'))?.active?.state==='activated');
  await panel.close();
  assert.ok(!context.pages().some(page=>new URL(page.url()).pathname==='/'));

  const data={forjaKind:'secretaria_aviso',event:'a'.repeat(64),motivo:'Dado fictício que deve ser ignorado'};
  const push=payload=>serviceWorker.evaluate(async input=>{await self.forjaTestPush({data:input});return presentation;},payload);
  assert.deepEqual(await push(data),[{
    title:'FORJA Escola',body:'Há um novo aviso no painel da Secretaria.',
    tag:'forja-aviso-'+data.event,renotify:false,
  }]);
  assert.equal(await harness.evaluate(async id=>
    !!await (await caches.open('forja-secretaria-push-v1')).match('/_forja/secretaria-push-events/'+id),data.event),true);
  assert.equal((await push(data)).length,1);
  assert.equal((await push({...data,event:'b'.repeat(64)})).length,2);
  await harness.evaluate(async()=>{await (await caches.open('forja-secretaria-push-v1')).delete('/_forja/secretaria-push-enabled');});
  assert.equal((await push({...data,event:'c'.repeat(64)})).length,2);
});
