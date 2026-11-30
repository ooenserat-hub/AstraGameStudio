function drawObjPreview(canvas, preview) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  let yaw = 0.65, pitch = -0.35, zoom = 1.8, dragging = false, lastX = 0, lastY = 0;
  const project = ([x,y,z]) => {
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const rx=x*cy-z*sy, rz=x*sy+z*cy, ry=y*cp-rz*sp, depth=y*sp+rz*cp+3.2;
    const scale=Math.min(canvas.clientWidth,canvas.clientHeight)*0.62*zoom/depth;
    return [canvas.clientWidth/2+rx*scale,canvas.clientHeight/2-ry*scale,depth];
  };
  const render=()=>{
    const width=Math.max(1,Math.floor(canvas.clientWidth*devicePixelRatio)),height=Math.max(1,Math.floor(canvas.clientHeight*devicePixelRatio));
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    context.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);
    context.clearRect(0,0,canvas.clientWidth,canvas.clientHeight);
    const points=preview.positions.map(project),triangles=[];
    for(let i=0;i<preview.indices.length;i+=3){const a=points[preview.indices[i]],b=points[preview.indices[i+1]],c=points[preview.indices[i+2]];
      triangles.push({a,b,c,depth:(a[2]+b[2]+c[2])/3});}
    triangles.sort((a,b)=>b.depth-a.depth);
    for(const t of triangles){context.beginPath();context.moveTo(t.a[0],t.a[1]);context.lineTo(t.b[0],t.b[1]);context.lineTo(t.c[0],t.c[1]);context.closePath();
      context.fillStyle='rgba(112, 91, 220, 0.22)';context.strokeStyle='rgba(126, 110, 235, 0.95)';context.lineWidth=1;context.fill();context.stroke();}
  };
  canvas.addEventListener('pointerdown',event=>{dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId);});
  canvas.addEventListener('pointermove',event=>{if(!dragging)return;yaw+=(event.clientX-lastX)*0.012;pitch=Math.max(-1.45,Math.min(1.45,pitch+(event.clientY-lastY)*0.012));lastX=event.clientX;lastY=event.clientY;render();});
  canvas.addEventListener('pointerup',()=>{dragging=false;});canvas.addEventListener('pointercancel',()=>{dragging=false;});
  canvas.addEventListener('wheel',event=>{event.preventDefault();zoom=Math.max(0.5,Math.min(5,zoom*(event.deltaY<0?1.1:0.9)));render();},{passive:false});
  render();
}

export async function renderDiscovery({ api, root }) {
  const projects = (await api('/projects')).items || [];
  root.innerHTML = `
    <div class="heading"><div><div class="section-kicker">Local project intelligence</div><h1>Project Discovery</h1>
    <p class="muted">Scan project files, extract metadata, inspect 3D model structure and register assets.</p></div><span class="pill">Local inspection</span></div>
    <section class="panel"><h2>Scan workspace</h2>
      <form id="discovery-form" class="task-form">
        <label class="field">Project<select name="projectId" required><option value="">Choose a project</option></select></label>
        <label class="field">Find text in readable files<input name="query" maxlength="120" placeholder="e.g. PlayerController (optional)"></label>
        <button class="primary" type="submit">Scan project</button>
      </form>
      <p class="helper">Scanning and model inspection are read-only. Registering assets writes metadata records only.</p>
      <p id="discovery-message" class="muted" role="status" aria-live="polite"></p>
    </section>
    <section class="panel"><h2>Scan summary</h2><div id="discovery-summary" class="grid"><div class="empty-state"><strong>Not scanned yet</strong><span>Select a project to begin.</span></div></div>
      <div class="actions"><button id="discovery-import" class="primary" type="button" disabled>Register discovered assets</button></div>
    </section>
    <section class="panel"><h2>3D model inspection</h2><div id="model-inspection"><div class="empty-state"><strong>No model inspected</strong><span>Select Inspect on a GLB, GLTF, OBJ or STL file.</span></div></div></section>
    <section class="panel"><h2>Text matches</h2><div id="discovery-matches"><div class="empty-state"><strong>No scan results</strong><span>Search source code and documentation after scanning.</span></div></div></section>
    <section class="panel"><h2>Discovered files</h2><div id="discovery-files"><div class="empty-state"><strong>No files indexed</strong><span>Supported files will appear here.</span></div></div></section>`;
  const select=root.querySelector('[name="projectId"]'), form=root.querySelector('#discovery-form');
  const message=root.querySelector('#discovery-message'), summary=root.querySelector('#discovery-summary');
  const matches=root.querySelector('#discovery-matches'), files=root.querySelector('#discovery-files');
  const importButton=root.querySelector('#discovery-import'), modelPanel=root.querySelector('#model-inspection');
  let lastScan=null;
  for(const project of projects){const option=document.createElement('option');option.value=project.id;option.textContent=project.name;select.append(option);}
  function empty(target,title,detail){const state=document.createElement('div');state.className='empty-state';const h=document.createElement('strong');h.textContent=title;const p=document.createElement('span');p.textContent=detail;state.append(h,p);target.replaceChildren(state);}
  function addRows(target,items,detailFor,allowInspect=false){
    target.replaceChildren();
    if(!items.length){empty(target,'No matches','No supported files or matching text were found.');return;}
    for(const item of items){
      const row=document.createElement('article');row.className='row';
      const meta=document.createElement('div');meta.className='task-meta';
      const title=document.createElement('strong');title.textContent=item.path;
      const detail=document.createElement('small');detail.textContent=detailFor(item);
      meta.append(title,detail);row.append(meta);
      if(allowInspect && item.category==='3d-model' && ['.glb','.gltf','.obj','.stl'].includes(item.extension)){
        const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Inspect';
        button.addEventListener('click',async()=>{
          button.disabled=true;button.textContent='Inspecting…';
          try{
            const result=await api('/discovery/inspect-model',{method:'POST',body:JSON.stringify({projectId:select.value,relativePath:item.path})});
            const model=result.model;modelPanel.replaceChildren();
            const heading=document.createElement('strong');heading.textContent=model.path+' · '+model.format;modelPanel.append(heading);
            const grid=document.createElement('div');grid.className='grid';
            for(const [key,value] of Object.entries(model)){
              if(['path','format','note','bounds'].includes(key)||value===null)continue;
              const card=document.createElement('article');card.className='metric';
              const label=document.createElement('span');label.textContent=key.replace(/[A-Z]/g,c=>' '+c.toLowerCase());
              const number=document.createElement('strong');number.textContent=String(value);
              card.append(label,number);grid.append(card);
            }
            modelPanel.append(grid);
            if(['Wavefront OBJ','glTF 2.0 JSON','GLB 2.0','STL binary','STL ASCII'].includes(model.format)){
              const previewButton=document.createElement('button');previewButton.type='button';previewButton.className='primary';previewButton.textContent='Load interactive 3D preview';
              const canvas=document.createElement('canvas');canvas.className='obj-preview-canvas';canvas.setAttribute('aria-label','Interactive 3D model preview');
              const help=document.createElement('p');help.className='helper';help.textContent='Drag to rotate · Scroll to zoom';
              previewButton.addEventListener('click',async()=>{previewButton.disabled=true;previewButton.textContent='Loading geometry…';
                try{const payload=await api('/discovery/preview-geometry',{method:'POST',body:JSON.stringify({projectId:select.value,relativePath:item.path})});
                  modelPanel.append(canvas,help);drawObjPreview(canvas,payload.preview);previewButton.textContent='Preview loaded';message.textContent=payload.preview.format+' geometry decoded and rendered locally.';
                }catch(error){message.className='muted error';message.textContent=error.message;previewButton.disabled=false;previewButton.textContent='Retry 3D preview';}
              });
              modelPanel.append(previewButton);
            }
            if(model.note){const note=document.createElement('p');note.className='helper';note.textContent=model.note;modelPanel.append(note);}
            message.className='muted';message.textContent='3D model metadata inspected successfully.';
          }catch(error){message.className='muted error';message.textContent=error.message;}
          finally{button.disabled=false;button.textContent='Inspect';}
        });
        row.append(button);
      }
      target.append(row);
    }
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(!select.value)return;
    const button=form.querySelector('button');button.disabled=true;button.textContent='Scanning…';
    importButton.disabled=true;lastScan=null;message.className='muted';message.textContent='Scanning project files locally…';
    try{
      const result=await api('/discovery/scan',{method:'POST',body:JSON.stringify({projectId:select.value,query:form.elements.query.value.trim()})});
      lastScan={projectId:select.value};summary.replaceChildren();
      for(const [label,value] of [['Files scanned',result.scannedFiles],['Skipped entries',result.skippedEntries],['Text matches',result.matches.length],['Scan limit reached',result.truncated?'Yes':'No']]){
        const card=document.createElement('article');card.className='metric';const caption=document.createElement('span');caption.textContent=label;const number=document.createElement('strong');number.textContent=String(value);card.append(caption,number);summary.append(card);
      }
      const categoryLine=document.createElement('p');categoryLine.className='muted';categoryLine.textContent=Object.entries(result.counts).map(([name,count])=>name+': '+count).join(' · ')||'No supported file types found.';summary.append(categoryLine);
      addRows(matches,result.matches,item=>item.category+' · '+item.snippet);
      addRows(files,result.files,item=>item.category+' · '+item.extension+' · '+item.size.toLocaleString()+' bytes',true);
      importButton.disabled=!result.files.length;message.textContent=result.project.name+': scan complete. '+(result.truncated?'Safety file limit reached.':'Ready to inspect models or register metadata.');
    }catch(error){message.className='muted error';message.textContent=error.message;}
    finally{button.disabled=false;button.textContent='Scan project';}
  });
  importButton.addEventListener('click',async()=>{
    if(!lastScan||!select.value)return;importButton.disabled=true;importButton.textContent='Registering…';
    try{const result=await api('/discovery/register',{method:'POST',body:JSON.stringify({projectId:lastScan.projectId})});message.className='muted';message.textContent='Asset Catalog: '+result.registered+' registered, '+result.updated+' refreshed, '+result.unchanged+' unchanged.';}
    catch(error){message.className='muted error';message.textContent=error.message;importButton.disabled=false;}
    finally{importButton.textContent='Register discovered assets';}
  });
  if(!projects.length){select.disabled=true;form.querySelector('button').disabled=true;message.textContent='Create a project before scanning its files.';}
}
