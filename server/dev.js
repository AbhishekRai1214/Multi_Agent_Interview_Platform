import {spawn} from 'node:child_process';
const children=[
  spawn(process.execPath,['server/index.js'],{stdio:'inherit',env:{...process.env,PORT:'3001'}}),
  spawn(process.execPath,['node_modules/vite/bin/vite.js','--port','3000','--strictPort'],{stdio:'inherit'})
];
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>children.forEach(child=>child.kill(signal)));
for(const child of children) child.on('exit',code=>{for(const other of children) if(other!==child) other.kill(); process.exitCode=code??0;});
