export async function renderPlugins({api,root}){
 const projects=(await api('/projects')).items||[];
 root.innerHTML=`
 <div class="heading"><div><div class="section-kicker">Extensibility</div><h1>Plugin Registry</h1><p class="muted">Manage project and platform plugin configuration in one place.</p></div><span class="pill">No code installation</span></div>
 <section class="panel"><h2>Plugin configuration</h2><form id="plugin-form" class="task-form">
 <label class="field">Scope<select name="projectId"><option value="">Global plugin</option></select></label>
 <label class="field">Plugin key<input name="pluginKey" required placeholder="Astra.EditorTools"></label>
 <label class="field">Version<input name="version" placeholder="1.0.0"></label>
 <label class="field">State<select name="enabled"><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
 <button class="primary" type="submit">Save configuration</button></form><p class="helper">The registry stores settings only. It does not download or execute third-party plugin code.</p><p id="plugin-message" class="muted" role="status"></p></section>
 <section class="panel"><div class="heading"><div><h2>Registered plugins</h2><p class="muted">Choose a scope to filter the registry.</p></div></div><div id="plugin-list"></div></section>`;
 const select=root.querySelector('[name="projectId"]');for(const project of projects){const option=document.createElement('option');option.value=project.id;option.textContent=project.name;select.append(option);}
 async function refresh(){const items=(await api('/plugins'+(select.value?'?projectId='+encodeURIComponent(select.value):''))).items||[];const list=root.querySelector('#plugin-list');list.replaceChildren();if(!items.length){list.innerHTML='<div class="empty-state"><strong>No plugins registered</strong><span>Save a plugin configuration to see it here.</span></div>';return;}for(const item of items){const row=document.createElement('div');row.className='row';const info=document.createElement('div');info.className='task-meta';const name=document.createElement('strong');name.textContent=item.plugin_key;const version=document.createElement('small');version.textContent=(item.version||'Version not specified')+' · '+(item.project_id?'Project scoped':'Global');info.append(name,version);const state=document.createElement('span');state.className='pill '+(item.enabled?'ok':'warn');state.textContent=item.enabled?'Enabled':'Disabled';row.append(info,state);list.append(row);}}
 select.addEventListener('change',()=>refresh().catch(showError));
 function showError(error){const message=root.querySelector('#plugin-message');message.textContent=error.message;message.className='muted error';}
 root.querySelector('#plugin-form').addEventListener('submit',async event=>{event.preventDefault();const f=new FormData(event.currentTarget);const button=event.currentTarget.querySelector('button');button.disabled=true;try{await api('/plugins',{method:'POST',body:JSON.stringify({projectId:f.get('projectId')||null,pluginKey:f.get('pluginKey'),version:f.get('version')||null,enabled:f.get('enabled')==='true'})});root.querySelector('#plugin-message').textContent='Plugin configuration saved.';await refresh();}catch(error){showError(error);}finally{button.disabled=false;}});
 await refresh();
}
