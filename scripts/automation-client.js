(() => {
  const route = 'automacao-aulas';
  const prefix = '/admin/automacao';
  const title = 'Automação de Aulas';
  const labels = {
    desativado:'Desativado', configurado:'Configurado', configuracao_pendente:'Configuração pendente',
    operacional:'Gravação confirmada', falha:'Falha', pendente:'Pendente', sincronizado:'Confirmado no Sheets',
    via_aluno:'Projetado pelo aluno vinculado', sem_calendario:'Sem calendário verificável',
    sem_contato:'Contato inválido ou ausente', sem_autorizacao:'Sem autorização',
    destinatario_pendente:'Destinatário pendente',
  };
  const metricLabels = {
    syncedTeachers:'Professores sincronizados', noCalendar:'Professores sem calendário',
    noContact:'Alunos sem contato válido', unauthorized:'Destinatários sem autorização',
    pending:'Cadastros pendentes', errors:'Erros de sincronização',
    planned:'Lembretes reservados pendentes', accepted:'Mensagens aceitas pela API',
    delivered:'Mensagens entregues', failed:'Mensagens com falha ou em revisão',
    cancellations:'Cancelamentos registrados', awaitingReview:'Justificativas aguardando análise',
  };
  let model;
  if (!MENUS.admin.some(([id]) => id === route)) MENUS.admin.push([route,title]);
  FORJA_ADMIN_PAGE_READS[route] = [];

  function date(value) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}) : 'Sem registro';
  }

  function status(value) {
    return esc(labels[value] || 'Não verificado');
  }

  function table(current) {
    const {items,next} = current.roster;
    const {configuration,reprocess} = current.summary.controls;
    return `<section class="card"><h3>Cadastros e destinatários</h3>
      <p>O Firestore é a fonte oficial. Autorize WhatsApp somente com o consentimento registrado do destinatário.</p>
      <div class="table-wrap" style="overflow:auto"><table class="table"><thead>
      <tr><th>Cadastro</th><th>Google Sheets</th><th>WhatsApp</th><th>Controles</th></tr>
      </thead><tbody>${items.map(item => `<tr>
        <td><strong>${esc(item.name)}</strong><br>${esc({teacher:'Professor',student:'Aluno',parent:'Responsável'}[item.role] || '')} · ${item.active?'Ativo':'Inativo'}</td>
        <td><strong>${status(item.sync)}</strong><br>${esc(date(item.lastSyncAt))}
          ${item.issue ? '<br>'+status(item.issue) : ''}${item.error ? '<br>'+esc(item.error) : ''}</td>
        <td>${item.authorized?'Autorizado':'Sem autorização'}<br>${item.validPhone?'Contato válido':'Contato inválido ou ausente'}</td>
        <td>${configuration ? `<button class="small-btn" data-auto-consent="${esc(item.id)}">${item.authorized?'Revogar autorização':'Registrar autorização'}</button>` : ''}
          ${configuration && item.role==='student' ? `<button class="small-btn" data-auto-recipient="${esc(item.id)}">Definir destinatário</button>` : ''}
          ${reprocess && item.role!=='parent' && ['falha','pendente'].includes(item.sync) ? `<button class="small-btn" data-auto-retry="${esc(item.id)}">Reprocessar Sheets</button>` : ''}</td>
      </tr>`).join('') || '<tr><td colspan="4">Nenhum cadastro nesta página.</td></tr>'}</tbody></table></div>
      <button class="small-btn" data-auto-first ${current.after?'':'disabled'}>Primeira página</button>
      <button class="small-btn" data-auto-next ${next?'':'disabled'}>Próxima página</button></section>`;
  }

  function overview(current) {
    const {integrations,metrics,review,controls,locations} = current.summary;
    const card = (name,item,last) => `<article class="secretary-d-kpi"><strong style="font-size:1rem">${status(item.state)}</strong>
      <span>${name}</span><small>${esc(date(last))}</small>${item.error?'<small>'+esc(item.error)+'</small>':''}</article>`;
    return `<section class="secretary-d-kpis" aria-label="Integrações">
      ${card('Google Sheets',integrations.sheets,integrations.sheets.lastSyncAt)}
      ${card('Google Calendar · configuração',integrations.calendar)}
      ${card('n8n · última reserva registrada',integrations.n8n,integrations.n8n.lastActivity)}
      ${card('WhatsApp Business · último recibo',integrations.whatsapp,integrations.whatsapp.lastActivity)}
      </section><p>Os totais de cadastros refletem registros da projeção. Lembretes e cancelamentos refletem o histórico registrado pelo backend.</p>
      <section class="secretary-d-kpis" aria-label="Indicadores">${Object.entries(metricLabels).map(([key,label]) =>
        `<article class="secretary-d-kpi"><strong>${Number.isSafeInteger(metrics[key])?metrics[key]:'—'}</strong><span>${label}</span></article>`).join('')}</section>
      ${table(current)}
      ${Array.isArray(locations?.items) ? '<section class="card"><h3>Localização ou Meet pendente nas próximas 48 horas</h3>'+
        (locations.items.length ? '<ul>'+locations.items.map(item=>'<li>'+esc(item.date)+' às '+esc(item.time)+
          ' · '+(item.needsMeet?'Google Meet ausente ou inválido':'Endereço ausente ou inválido')+'</li>').join('')+'</ul>' :
          '<p>Nenhuma pendência encontrada.</p>')+(locations.partial?'<p>A consulta retornou uma lista parcial.</p>':'')+'</section>' : ''}
      <section class="card"><h3>Justificativas aguardando análise</h3>${review.length ? review.map(event =>
        `<article><p><strong>${esc(event.date)} ${esc(event.time)}</strong></p>
          ${event.student ? '<p>Aluno: '+esc(event.student)+'</p>' : ''}
          ${event.teacher ? '<p>Professor: '+esc(event.teacher)+'</p>' : ''}
          <p>${esc(event.reason || 'Justificativa indisponível')}</p>
          ${controls.configuration&&event.reason?`<button class="small-btn" data-auto-reviewed="${esc(event.id)}">Marcar como analisada</button>`:''}</article>`).join('') : '<p>Nenhuma justificativa aguardando análise.</p>'}
      </section>`;
  }

  const active = current => current && state.role === 'admin' && state.page === route && forjaSessionCurrent(current.session);
  const body = current => {
    if (current.error) return empty('Não foi possível consultar a automação','Atualize para tentar novamente.');
    return current.summary && current.roster ? overview(current) : loading('Consultando automação...');
  };
  function paint(current) {
    const area = document.querySelector('[data-auto-area]');
    if (!area || !active(current)) return;
    area.innerHTML = body(current);
    area.querySelector('[data-auto-next]')?.addEventListener('click', () => load(current,current.roster.next));
    area.querySelector('[data-auto-first]')?.addEventListener('click', () => load(current,''));
    area.querySelectorAll('[data-auto-retry]').forEach(button => {
      button.onclick = () => mutate(current,button,`/cadastros/${encodeURIComponent(button.dataset.autoRetry)}/reprocessar`,'POST',undefined,
        'Reprocessamento do Sheets enfileirado.');
    });
    area.querySelectorAll('[data-auto-reviewed]').forEach(button => {
      button.onclick = () => mutate(current,button,`/cancelamentos/${encodeURIComponent(button.dataset.autoReviewed)}/revisar`,'POST',undefined,
        'Análise registrada.');
    });
    area.querySelectorAll('[data-auto-consent]').forEach(button => {
      button.onclick = () => {
        const item = current.roster.items.find(x => x.id === button.dataset.autoConsent);
        if (!item) return;
        const consent = !item.authorized;
        modal(consent?'Registrar consentimento WhatsApp':'Revogar autorização WhatsApp',
          `<p>${esc(item.name)}. ${consent?'Confirme que o destinatário autorizou receber lembretes de aula pelo WhatsApp.':'O cadastro deixa de autorizar novos lembretes pelo WhatsApp.'}</p>
          <button class="btn primary" data-auto-confirm>Confirmar</button>`);
        document.querySelector('[data-auto-confirm]').onclick = event => mutate(current,event.currentTarget,
          `/cadastros/${encodeURIComponent(item.id)}/contato`,'PATCH',{authorized:consent},'Autorização atualizada.',true);
      };
    });
    area.querySelectorAll('[data-auto-recipient]').forEach(button => {
      button.onclick = () => choose(current,button);
    });
  }

  async function load(current,after=current.after) {
    const request = ++current.request;
    current.error = false;
    try {
      const options = {session:current.session};
      const [summary,roster] = await Promise.all([api(prefix,options),
        api(prefix+'/cadastros'+(after?'?after='+encodeURIComponent(after):''),options)]);
      if (!active(current) || request !== current.request) return;
      if (summary.ok!==true || roster.ok!==true || !summary.controls || !summary.integrations ||
          !summary.metrics || !Array.isArray(summary.review) || !Array.isArray(roster.items)) throw Error();
      Object.assign(current,{summary,roster,after});
    } catch {
      if (request === current.request) current.error = true;
    }
    if (request === current.request) paint(current);
  }

  async function mutate(current,button,path,method,data,message,dialog=false) {
    if (!active(current) || button.disabled) return;
    const owner = button.closest('.modal');
    button.disabled = true;
    try {
      await api(prefix+path,{method,body:data,session:current.session});
      if (!active(current)) return;
      if (dialog && owner?.isConnected) document.querySelector('#modal [data-close-modal]')?.click();
      toast(message,'ok');
      await load(current);
    } catch {
      if (active(current)) toast('Não foi possível confirmar a alteração.','bad');
    } finally {
      button.disabled = false;
    }
  }

  async function choose(current,button) {
    if (!active(current)) return;
    const id = button.dataset.autoRecipient;
    button.disabled = true;
    try {
      const data = await api(prefix+`/cadastros/${encodeURIComponent(id)}/destinatarios`,{session:current.session});
      if (!active(current) || !button.isConnected) return;
      modal('Destinatário dos lembretes',`<label for="auto-recipient-choice">Selecione o destinatário oficial</label>
        <select id="auto-recipient-choice"><option value="">Nenhum</option>${data.items.map(item =>
          `<option value="${esc(item.id)}" ${item.id===data.selected?'selected':''}>${esc(item.label)}</option>`).join('')}</select>
        <button class="btn primary" data-auto-save>Salvar destinatário</button>`);
      document.querySelector('[data-auto-save]').onclick = event => mutate(current,event.currentTarget,
        `/cadastros/${encodeURIComponent(id)}/contato`,'PATCH',{recipient:document.querySelector('#auto-recipient-choice').value},
        'Destinatário atualizado.',true);
    } catch {
      if (active(current)) toast('Não foi possível consultar destinatários.','bad');
    } finally {
      button.disabled = false;
    }
  }

  const previousPage = adminPage;
  adminPage = function(page) {
    if (page !== route || state.role !== 'admin') return previousPage(page);
    return pageHead('SECRETARIA',title,'Acompanhe cadastros, lembretes e cancelamentos.')+
      '<button class="btn ghost" data-auto-refresh>Atualizar</button><div data-auto-area aria-live="polite"></div>';
  };
  const previousBind = bindPage;
  bindPage = function(...args) {
    previousBind(...args);
    if (state.role !== 'admin' || state.page !== route) { model = undefined; return; }
    if (!active(model)) {
      model = {session:forjaCaptureSession(),request:0,after:''};
      void load(model);
    }
    const current = model;
    paint(current);
    const refresh = document.querySelector('[data-auto-refresh]');
    if (refresh) refresh.onclick = () => load(current);
  };
})();

(() => {
  const endpoint = '/notificacoes/secretaria/push';
  const storageKey = 'forja-secretaria-push';
  const worker = '/forja-secretaria-push-sw.js';
  const workerScope = '/forja-secretaria-push/';
  const cacheName = 'forja-secretaria-push-v1';
  const enabledKey = '/_forja/secretaria-push-enabled';
  const compatible = () => window.isSecureContext && !!window.Notification && !!window.PushManager &&
    !!navigator.serviceWorker && !!window.caches;
  const opted = () => {
    try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
  };
  const proof = scope => state.role === 'admin' && forjaSessionCurrent(scope);
  let sdkPromise, enrolling, renewGeneration, listLoad, pageRefresh;
  async function getSdk() {
    return sdkPromise ??= Promise.all([
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js'),
    ]).then(async ([apps,messaging]) => {
      if (!await messaging.isSupported()) throw new Error('PUSH_INCOMPATIVEL');
      const name = 'forja-secretaria-push';
      const app = apps.getApps().find(item => item.name === name) ||
        apps.initializeApp(firebase.app().options,name);
      return {service:messaging.getMessaging(app),api:messaging};
    }).catch(error=>{sdkPromise=undefined;throw error;});
  }

  async function removeLocal() {
    try { localStorage.removeItem(storageKey); } catch {}
    if (!compatible()) return;
    const cache = await caches.open(cacheName);
    await cache.delete(enabledKey);
    const registration = await navigator.serviceWorker.getRegistration(workerScope);
    const notices = await registration?.getNotifications();
    for (const notice of notices || []) if (notice.tag.startsWith('forja-aviso-')) notice.close();
  }

  async function disable(scope) {
    const saved = opted();
    if (!saved || saved.uid !== scope?.uid) return;
    await removeLocal().catch(()=>{});
    const abort = AbortSignal.timeout(3500);
    const revoke = api(endpoint,{method:'DELETE',body:{fid:saved.fid},session:scope,signal:abort});
    const unsubscribe = (async()=>{
      try {const {service,api:messaging}=await getSdk();await messaging.unregister(service);return;} catch {}
      const registration=await navigator.serviceWorker?.getRegistration(workerScope);
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
    })();
    await Promise.race([Promise.allSettled([revoke,unsubscribe]), new Promise(resolve=>setTimeout(resolve,3600))]);
  }

  function enable(scope, {restore=false} = {}) {
    if (enrolling?.generation === scope.generation) return enrolling.promise;
    const promise = (async()=>{
      if (!compatible()) throw new Error('PUSH_INCOMPATIVEL');
      const old = opted();
      if (restore && (old?.uid !== scope.uid || Notification.permission !== 'granted')) return;
      const permission = restore ? Notification.permission : await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('PUSH_PERMISSAO');
      forjaAssertSession(scope);
      const config = await api(endpoint,{session:scope});
      if (!config.disponivel) throw new Error('PUSH_INDISPONIVEL');
      const {service,api:messaging} = await getSdk();
      const registration = await navigator.serviceWorker.register(worker,{scope:workerScope,updateViaCache:"none"});
      forjaAssertSession(scope);
      try {
        const fid = await new Promise((resolve,reject)=>{
          const timer = setTimeout(()=>{stop();reject(new Error('PUSH_INDISPONIVEL'));},12000);
          const stopListening = messaging.onRegistered(service, value=>{stop();resolve(value);});
          const stop = () => {clearTimeout(timer);stopListening();};
          messaging.register(service,{vapidKey:config.vapidKey,serviceWorkerRegistration:registration})
            .catch(error=>{stop();reject(error);});
        });
        forjaAssertSession(scope);
        await api(endpoint,{method:'POST',body:{fid,...(old?.uid === scope.uid && old.fid !== fid ? {anterior:old.fid} : {})},
          session:scope});
        forjaAssertSession(scope);
        localStorage.setItem(storageKey,JSON.stringify({uid:scope.uid,fid}));
        await (await caches.open(cacheName)).put(enabledKey,new Response('ok'));
      } catch (error) {
        if (!restore) {
          await removeLocal().catch(()=>{});
          await messaging.unregister(service).catch(()=>{});
        }
        throw error;
      }
    })().finally(()=>{if (enrolling?.promise === promise) enrolling=undefined;});
    enrolling = {generation:scope.generation,promise};
    return promise;
  }

  async function refresh(scope) {
    if (!proof(scope) || document.visibilityState==='hidden' || listLoad?.generation===scope.generation) return;
    listLoad = scope;
    try {
      const data = await api('/notificacoes?minhas=1',{session:scope});
      if (!proof(scope) || !Array.isArray(data.items)) return;
      const previous = state.notifications.filter(item=>item.destinatarioId===scope.uid);
      const alreadyRead = new Map(previous.filter(item=>item.lida).map(item=>[item.id,item]));
      const own = data.items.map(item=>!item.lida && alreadyRead.has(item.id) ? alreadyRead.get(item.id) : item);
      state.notifications = [...own,...state.notifications.filter(item=>item.destinatarioId!==scope.uid)]
        .sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
      const unread = own.filter(item=>!item.lida).length;
      const badge = document.getElementById('notifBadge');
      if (badge) {badge.textContent=String(unread);badge.classList.toggle('zero',unread===0);}
      if (state.page==='notificacoes' && JSON.stringify(own)!==JSON.stringify(previous)) renderPage();
    } catch {} finally {if (listLoad===scope) listLoad=undefined;}
  }

  const originalNotifications = notificationsPage;
  notificationsPage = function() {
    const html = originalNotifications();
    if (state.role !== 'admin') return html;
    const unread=state.notifications.filter(item=>item.destinatarioId===state.user?.uid&&!item.lida).length;
    const count='<p role="status">'+unread+' '+(unread===1?'aviso seu não lido':'avisos seus não lidos')+'</p>';
    return html.replace('<section class="notification-center">',
      count+'<div data-secretaria-push-controls></div><section class="notification-center">');
  };

  async function controls(scope,area) {
    if (!area || !compatible()) return;
    try {
      const config=await api(endpoint,{session:scope});
      if (!proof(scope) || !area.isConnected || !config.disponivel) return;
      const button=document.createElement('button');
      const status=document.createElement('span');
      button.type='button';button.className='btn ghost';
      status.setAttribute('role','status');
      const label=()=>{button.textContent=opted()?.uid===scope.uid?'Desativar avisos neste dispositivo':'Ativar avisos neste dispositivo';};
      label();
      area.replaceChildren(button,status);
      button.onclick=async()=>{
        button.disabled=true;
        try {
          if (opted()?.uid===scope.uid) {await disable(scope);status.textContent='Avisos desativados neste dispositivo.';}
          else {await enable(scope);status.textContent='Avisos ativados neste dispositivo.';}
        } catch (error) {
          status.textContent=error.message==='PUSH_PERMISSAO'?'Permita notificações nas configurações do navegador.':
            'Não foi possível registrar os avisos neste dispositivo. Os avisos continuam disponíveis no painel.';
        } finally {if(proof(scope)){label();button.disabled=false;}}
      };
    } catch {}
  }

  const originalLogout=executeLogout;
  executeLogout=async function(...args) {
    const scope=forjaCaptureSession();
    if (proof(scope)) await disable(scope);
    return originalLogout(...args);
  };
  const originalBind=bindPage;
  bindPage=function(...args) {
    originalBind(...args);
    const scope=forjaCaptureSession();
    if (!proof(scope)) {clearInterval(pageRefresh);pageRefresh=undefined;return;}
    if (!pageRefresh) pageRefresh=setInterval(()=>void refresh(forjaCaptureSession()),60_000);
    if (renewGeneration!==scope.generation) {
      renewGeneration=scope.generation;
      if (opted()?.uid===scope.uid) void enable(scope,{restore:true}).catch(()=>{});
    }
    if (state.page==='notificacoes') void controls(scope,document.querySelector('[data-secretaria-push-controls]'));
    const url=new URL(location.href);
    if (url.searchParams.get('avisos')==='1') {
      url.searchParams.delete('avisos');history.replaceState(history.state,'',url);
      queueMicrotask(()=>{if (proof(scope)) {navigate('notificacoes');void refresh(scope);}});
    }
  };

  navigator.serviceWorker?.addEventListener?.('message', event=>{
    if (event.source?.scriptURL!==new URL(worker,location.origin).href) return;
    const scope=forjaCaptureSession();
    if (!proof(scope)) return;
    if (event.data?.type==='forja-secretaria-push-open') navigate('notificacoes');
    if (['forja-secretaria-push-open','forja-secretaria-push-refresh'].includes(event.data?.type)) void refresh(scope);
  });
  window.addEventListener('focus',()=>void refresh(forjaCaptureSession()));
  document.addEventListener('visibilitychange',()=>void refresh(forjaCaptureSession()));
})();
