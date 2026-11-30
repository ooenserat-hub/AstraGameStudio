export async function renderSettings({api,root}){
 root.innerHTML=`
 <div class="heading"><div><div class="section-kicker">Preferences & configuration</div><h1>Platform Settings</h1><p class="muted">Store structured local preferences safely in the platform database.</p></div><span class="pill">Local SQLite</span></div>
 <section class="panel"><h2>Key / value editor</h2><form id="settings-form">
 <label class="field">Setting key<input name="key" required maxlength="120" placeholder="ui.theme"></label>
 <label class="field">JSON value<textarea name="value" rows="7" required spellcheck="false" placeholder='"light"'></textarea></label>
 <p class="helper">Enter valid JSON. Strings require quotes; objects and arrays are supported.</p>
 <button class="primary" type="submit">Save setting</button><p id="settings-message" class="muted" role="status" aria-live="polite"></p></form></section>
 <section class="panel"><h2>Platform boundaries</h2>
 <div class="row"><strong>Data storage</strong><span class="pill ok">Local SQLite</span></div>
 <div class="row"><strong>API binding</strong><span class="pill ok">127.0.0.1 only</span></div>
 <div class="row"><strong>Engine integration</strong><span class="pill warn">Discovery only</span></div>
 <div class="row"><strong>AI agent execution</strong><span class="pill warn">Not enabled</span></div>
 </section>`;
 root.querySelector('#settings-form').addEventListener('submit',async event=>{event.preventDefault();const f=new FormData(event.currentTarget);const message=root.querySelector('#settings-message');const button=event.currentTarget.querySelector('button');try{const value=JSON.parse(f.get('value'));button.disabled=true;const result=await api('/settings',{method:'PUT',body:JSON.stringify({key:f.get('key').trim(),value})});message.textContent='Saved setting: '+result.setting.key;message.className='muted';}catch(error){message.textContent='Could not save: '+error.message;message.className='muted error';}finally{button.disabled=false;}});
}
