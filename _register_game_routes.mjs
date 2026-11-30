import fs from 'node:fs/promises';
const p='C:/Users/user2/AstraGameStudio/Platform/Api/server.mjs';
let s=await fs.readFile(p,'utf8');
const needle="  ['/screens/settings.mjs', ['screens/settings.mjs', 'text/javascript; charset=utf-8']],";
const replacement=[needle,"  ['/game/', ['../../Games/FirstPlayable/index.html', 'text/html; charset=utf-8']],","  ['/game.css', ['../../Games/FirstPlayable/game.css', 'text/css; charset=utf-8']],","  ['/game.js', ['../../Games/FirstPlayable/game.js', 'text/javascript; charset=utf-8']],"].join('\n');
if(!s.includes(needle)) throw new Error('Static file map anchor missing');
s=s.replace(needle,replacement);
await fs.writeFile(p,s,'utf8');
console.log('Registered game routes.');
