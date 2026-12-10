import { spawn } from 'node:child_process';
import { once } from 'node:events';

export async function startDemo(t, options = {}) {
  const env = {...process.env, PORT:'0', COOKIE_SECURE:'false', ALLOW_GUEST:'true'};
  for (const key of ['MONGO_URL', 'REDIS_URL', 'OPENAI_API_KEY', 'AGENT_URL', 'FIREBASE_WEB_API_KEY']) {
    delete env[key];
  }
  const child = spawn(process.execPath, ['server/index.js'], {
    env:{...env, ...options}, stdio:['ignore','pipe','pipe']
  });
  const exited = once(child, 'close');
  let output = '';
  t.after(async () => {
    child.kill();
    await exited;
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server startup timed out.\n${output}`)), 15000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => { clearTimeout(timer); reject(new Error(`Server exited (${code}).\n${output}`)); });
    child.stderr.on('data', chunk => { output += chunk; });
    child.stdout.on('data', chunk => {
      output += chunk;
      const port = output.match(/API ready on port (\d+)/)?.[1];
      if (port) {
        clearTimeout(timer);
        resolve(`http://127.0.0.1:${port}`);
      }
    });
  });
}

export async function request(base, path, {body, cookie, mime} = {}) {
  const response = await fetch(base + '/api' + path, {
    method:body === undefined ? 'GET' : 'POST',
    headers:{
      ...(cookie ? {Cookie:cookie} : {}),
      ...(body === undefined ? {} : {'Content-Type':mime ?? 'application/json'})
    },
    body:Buffer.isBuffer(body) ? body : JSON.stringify(body),
    signal:AbortSignal.timeout(10000)
  });
  return {
    status:response.status,
    data:response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.text(),
    cookie:response.headers.get('set-cookie')?.split(';')[0],
    headers:response.headers
  };
}
