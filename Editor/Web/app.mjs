import { renderDashboard } from './screens/dashboard.mjs';
import { renderProjects } from './screens/projects.mjs';
import { renderEngines } from './screens/engines.mjs';
import { renderIntegrations } from './screens/integrations.mjs';
import { renderAssets } from './screens/assets.mjs';
import { renderTasks } from './screens/tasks.mjs';
import { renderPlugins } from './screens/plugins.mjs';
import { renderSettings } from './screens/settings.mjs';
import { renderGames } from './screens/games.mjs';
import { renderSearch } from './screens/search.mjs';
import { renderDiscovery } from './screens/discovery.mjs';
import { renderSceneStudio } from './screens/scene-studio.mjs';

const screens={dashboard:renderDashboard,projects:renderProjects,engines:renderEngines,integrations:renderIntegrations,assets:renderAssets,tasks:renderTasks,plugins:renderPlugins,settings:renderSettings,games:renderGames,search:renderSearch,discovery:renderDiscovery,sceneStudio:renderSceneStudio};
const root=document.querySelector('#screen');
const state=document.querySelector('#api-state');
async function api(path,options){
 const response=await fetch('/api/v1'+path,{headers:{'content-type':'application/json'},...options});
 const data=await response.json();if(!response.ok)throw new Error(data.message||data.error?.message||data.error||'API request failed');return data;
}
export const context={api,root};
async function navigate(name){
 document.querySelectorAll('nav button').forEach(button=>button.classList.toggle('active',button.dataset.screen===name));
 try{await screens[name](context);}catch(error){root.innerHTML='<section class="panel error"></section>';root.querySelector('.error').textContent=error.message;}
}
try{await api('/health');state.textContent='API connected آ· localhost';state.classList.add('ok');}
catch{state.textContent='API offline';state.classList.add('error');}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline shell unavailable:', error?.name || 'registration failed'));
await navigate('dashboard');
document.querySelectorAll('nav button').forEach(button=>button.addEventListener('click',()=>navigate(button.dataset.screen)));
window.__astraReady = true;
