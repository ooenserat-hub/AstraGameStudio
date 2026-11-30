export async function renderSearch({ api, root }) {
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">LOCAL INDEX · SQLITE FTS5</div><h1>Studio Search</h1><p class="muted">Search projects, assets, tasks and plugins stored in this AstraGameStudio workspace.</p></div><span class="pill ok">Offline-capable index</span></div>
    <section class="panel"><form id="search-form" class="task-form"><label class="field">Search workspace<input name="q" maxlength="200" required placeholder="e.g. environment, character, StaticMesh"></label><button class="primary" type="submit">Search</button></form><p id="search-status" class="helper">The index is rebuilt from local records when you search. No cloud service or external API is used.</p></section>
    <section class="panel"><h2>Results</h2><div id="search-results" class="stack"><div class="empty-state"><strong>Ready to search</strong><span>Enter a word or phrase above.</span></div></div></section>`;
  const form=root.querySelector('#search-form'), input=form.elements.q, list=root.querySelector('#search-results'), status=root.querySelector('#search-status');
  form.addEventListener('submit',async event=>{
    event.preventDefault(); const q=input.value.trim(); if(!q)return;
    const button=form.querySelector('button'); button.disabled=true; status.textContent='Searching local index…'; list.replaceChildren();
    try{
      const data=await api('/search?q='+encodeURIComponent(q));
      status.textContent=data.total+' result(s) · '+data.indexed+' records indexed · '+data.engine;
      if(!data.items.length){list.innerHTML='<div class="empty-state"><strong>No matches</strong><span>Try a shorter term or a different keyword.</span></div>';return;}
      for(const item of data.items){
        const row=document.createElement('article');row.className='row';
        const info=document.createElement('div');info.className='task-meta';
        const title=document.createElement('strong');title.textContent=item.title;
        const snippet=document.createElement('small');snippet.textContent=item.snippet;
        info.append(title,snippet);const tag=document.createElement('span');tag.className='pill';tag.textContent=item.type;row.append(info,tag);list.append(row);
      }
    }catch(error){status.textContent=error.message;status.className='helper error';}
    finally{button.disabled=false;}
  });
}
