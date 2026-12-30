// Runs the console with a big rig for a while, with busy hands and screens that come and go. Prints memory and gaps each minute.
// usage: soak.mjs <minutes> <program that runs JavaScript> <folder with main.mjs>
import {spawn,execSync} from 'node:child_process';import os from 'node:os';import path from 'node:path';import zlib from 'node:zlib';import {pathToFileURL} from 'node:url';import fs from 'node:fs';import dgram from 'node:dgram';
const [,,MINUTES,RUN,PARTS]=process.argv;const {WebSocket}=await import(pathToFileURL(path.join(PARTS,'ws/wrapper.mjs')));
const MIN=Number(MINUTES);const D=path.join(os.tmpdir(),'soak');fs.rmSync(D,{recursive:true,force:true});fs.mkdirSync(D);
const text=String(zlib.gunzipSync(fs.readFileSync(new URL('show.json.gz',import.meta.url))));fs.writeFileSync(D+'/show.json',text);fs.writeFileSync(D+'/lights.json',JSON.stringify({protocol:'sacn',network:'127.0.0.1',target:'127.0.0.1'}));
const w=ms=>new Promise(d=>setTimeout(d,ms));let last=0,worst=0,n=0,stall=0,beat=performance.now(),over=0;
setInterval(()=>{const t=performance.now();stall=Math.max(stall,t-beat-5);beat=t},5);
const r=dgram.createSocket('udp4');r.on('message',m=>{if(m.readUInt16BE(113)!==1)return;const t=performance.now();if(last){worst=Math.max(worst,t-last);if(t-last>40)over++}last=t;n++});await new Promise(d=>r.bind(5568,'127.0.0.1',d));
const p=spawn(RUN,[path.join(PARTS,'main.mjs'),'--port','7795','--app',PARTS,'--data',D,'--pretend-midi'],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},stdio:['pipe','ignore','inherit']});p.on('exit',(c,s)=>{console.log('STOPPED',c,s);process.exit(1)});await w(1500);
const open=()=>{const s=new WebSocket('ws://127.0.0.1:7795/',{origin:'http://127.0.0.1:7795',maxPayload:1<<26});s.problems=0;s.on('message',t=>{const h=t.subarray(0,40).toString();if(h.includes('"ack"')&&t.toString().includes('"problem"'))s.problems++;if(h.includes('"say"'))console.log(String(t).slice(0,200))});return new Promise(d=>s.on('open',()=>d(s)))};
const a=await open();setInterval(()=>a.send('{"type":"here"}'),1000);let k=0;const run=(command,args)=>a.send(JSON.stringify({type:'command',n:++k,command,args}));
const show=JSON.parse(text);const pool=show.presets.filter(x=>['effect','look'].includes(x.type));
for(const e of[1,2,3,4,5,8,8])run('go',{exec:e});
setInterval(()=>run('level',{exec:2,value:50+Math.round(40*Math.sin(performance.now()/300))}),50);
let i=0;setInterval(()=>{i++;run('go',{exec:2+i%2});run('pressPreset',{id:pool[i%pool.length].id,down:true});if(i%8===0){run('clearAll',{})}},700);
setInterval(async()=>{const s=await open();await w(2000);s.close()},5000);
p.stdin.write('+X-TOUCH COMPACT\n');setInterval(()=>p.stdin.write(`X-TOUCH COMPACT: 176 3 ${i%128}\n`),40);
const memory=()=>process.platform==='win32'
  ?execSync(`powershell -NoProfile -Command "(Get-Process -Id ${p.pid}).WorkingSet64; (Get-Process lights).WorkingSet64; (Get-Process -Id ${p.pid}).HandleCount"`).toString().trim().split(/\s+/).map((x,i)=>i<2?Math.round(x/1048576)+' MB':x+' handles').join(' + ')
  :execSync(`ps -o rss= -p ${p.pid}`).toString().trim();
for(let m=1;m<=MIN;m++){await w(60000);console.log(`minute ${m}: ${(n/60).toFixed(1)}/s, longest gap ${worst.toFixed(1)} ms (computer stalled ${stall.toFixed(0)}), over 40 ms ${over}, memory ${memory()}, ${k} commands, refused ${a.problems}`);n=0;worst=0;stall=0;beat=performance.now();last=0}
p.removeAllListeners('exit');p.kill();process.exit(0);
