import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {setTimeout as pause} from 'node:timers/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const {chromium}=await import(pathToFileURL(resolve(process.env.FORJA_PLAYWRIGHT_MODULE)).href);
const worker=await readFile(new URL('../forja-secretaria-push-sw.js',import.meta.url));

async function observed(page, check, arg) {
  const deadline=Date.now()+5000;
  while(Date.now()<deadline) {
    const value=await page.evaluate(check,arg);
    if(value) return value;
    await pause(35);
  }
  assert.fail('O Chromium não confirmou o estado esperado do service worker.');
}

test('Chromium delivers isolated push with the panel closed, generic content and durable dedup', {timeout:20_000}, async t=>{
  const server=createServer((req,res)=>{
    if(req.url==='/forja-secretaria-push-sw.js') {
      res.writeHead(200,{'Content-Type':'text/javascript'}).end(worker);
    } else {
      res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>FORJA fictício</title>');
    }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.FORJA_CHROMIUM_PATH});
  t.after(()=>browser.close());
  const context=await browser.newContext();
  await context.grantPermissions(['notifications'],{origin});
  const harness=await context.newPage();
  await harness.goto(origin+'/harness');
  const cdp=await context.newCDPSession(harness);
  const registration=Promise.withResolvers();
  cdp.on('ServiceWorker.workerRegistrationUpdated',({registrations})=>{
    const match=registrations.find(row=>row.scopeURL===origin+'/forja-secretaria-push/'&&!row.isDeleted);
    if(match)registration.resolve(match.registrationId);
  });
  await cdp.send('ServiceWorker.enable');
  const panel=await context.newPage();
  await panel.goto(origin);
  await panel.evaluate(async()=>{
    const cache=await caches.open('forja-secretaria-push-v1');
    await cache.put('/_forja/secretaria-push-enabled',new Response('ok'));
    await navigator.serviceWorker.register('/forja-secretaria-push-sw.js',{scope:'/forja-secretaria-push/'});
  });
  await observed(harness,async()=>(await navigator.serviceWorker.getRegistration('/forja-secretaria-push/'))?.active?.state==='activated');
  const registrationId=await registration.promise;
  await panel.close();

  const data={forjaKind:'secretaria_aviso',event:'a'.repeat(64),motivo:'Dado fictício que deve ser ignorado'};
  const push=payload=>cdp.send('ServiceWorker.deliverPushMessage',{origin,registrationId,data:JSON.stringify({data:payload})});
  await push(data);
  const notice=await observed(harness,async()=>{
    const reg=await navigator.serviceWorker.getRegistration('/forja-secretaria-push/');
    const alert=(await reg.getNotifications())[0];
    return alert&&{body:alert.body,tag:alert.tag,data:alert.data};
  });
  await harness.evaluate(async()=>{
    const reg=await navigator.serviceWorker.getRegistration('/forja-secretaria-push/');
    (await reg.getNotifications()).forEach(alert=>alert.close());
  });
  assert.equal(notice.body,'Há um novo aviso no painel da Secretaria.');
  assert.equal(notice.tag,'forja-aviso-'+data.event);
  assert.equal(notice.data,null);
  await observed(harness,async id=>(await (await caches.open('forja-secretaria-push-v1')).match('/_forja/secretaria-push-events/'+id))!==undefined,data.event);
  await push(data);
  const next={...data,event:'b'.repeat(64)};
  await push(next);
  await observed(harness,async id=>(await (await caches.open('forja-secretaria-push-v1')).match('/_forja/secretaria-push-events/'+id))!==undefined,next.event);
  const tags=await harness.evaluate(async()=>{
    const reg=await navigator.serviceWorker.getRegistration('/forja-secretaria-push/');
    return (await reg.getNotifications()).map(alert=>alert.tag);
  });
  assert.deepEqual(tags,['forja-aviso-'+next.event]);
});
