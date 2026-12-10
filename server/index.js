import express from 'express';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { runAgent } from './agents.js';
import { get, create, patch, remove, interviewsFor, sessionAge } from './store.js';

const firebase = process.env.FIREBASE_WEB_API_KEY && process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_AUTH_DOMAIN
  ? {apiKey:process.env.FIREBASE_WEB_API_KEY,projectId:process.env.FIREBASE_PROJECT_ID,authDomain:process.env.FIREBASE_AUTH_DOMAIN}
  : null;
const firebaseKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

const app = express();
app.disable('x-powered-by');
app.use(express.json({limit:'128kb'}));
app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store'); next();});
const cookie = {httpOnly:true,sameSite:'lax',secure:process.env.COOKIE_SECURE === 'true',path:'/'};
const sessionId = req => req.headers.cookie?.match(/(?:^|;\s*)desk=([a-f0-9]{64})(?:;|$)/)?.[1];
const field = (value,max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const publicUser = user => ({name:user.name,email:user.guest ? '' : user.email || user._id,guest:!!user.guest});

async function signIn(req,res,user) {
  const oldSession = sessionId(req);
  if (oldSession) await remove('sessions',oldSession);
  const id = randomBytes(32).toString('hex');
  await create('sessions',id,{user:user._id,expiresAt:new Date(Date.now()+sessionAge*1000)});
  res.cookie('desk',id,{...cookie,maxAge:sessionAge*1000}).json(publicUser(user));
}

app.get('/api/config',async (_req,res)=>{
  let mode = process.env.OPENAI_API_KEY ? 'ai' : 'demo';
  if (process.env.AGENT_URL) {
    const status = await fetch(new URL('/health',process.env.AGENT_URL),{signal:AbortSignal.timeout(3000)});
    if (!status.ok) throw new Error('Agent health check failed');
    ({mode} = await status.json());
  }
  res.json({mode,persistent:!!process.env.MONGO_URL,guestEnabled:process.env.ALLOW_GUEST !== 'false',firebase});
});
app.post('/api/auth/:action',async(req,res)=>{
  const {action} = req.params;
  if (action === 'logout') {
    const id = sessionId(req);
    if (id) await remove('sessions',id);
    return res.clearCookie('desk',cookie).sendStatus(204);
  }
  if (action === 'guest' && process.env.ALLOW_GUEST !== 'false') {
    const user = {_id:randomUUID(),name:'Guest',guest:true};
    await create('users',user._id,user);
    return signIn(req,res,user);
  }
  if (action === 'google' && firebase) {
    let payload;
    try {
      ({payload} = await jwtVerify(field(req.body?.token,8192),firebaseKeys,{
        algorithms:['RS256'],audience:firebase.projectId,issuer:`https://securetoken.google.com/${firebase.projectId}`
      }));
      if (!payload.sub || !payload.email_verified || payload.firebase?.sign_in_provider !== 'google.com') {
        throw new Error('Invalid Google identity');
      }
    } catch {
      return res.status(401).json({error:'Google sign-in could not be verified.'});
    }
    const id = `firebase:${payload.sub}`;
    const user = {_id:id,name:field(payload.name,80) || 'User',email:field(payload.email,254)};
    await create('users',id,user);
    return signIn(req,res,user);
  }
  if (!['register','login'].includes(action)) return res.sendStatus(404);
  const email = field(req.body?.email,254).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) {
    return res.status(400).json({error:'Enter a valid email and a password of 8–128 characters.'});
  }
  if (action === 'register') {
    const name = field(req.body.name,80);
    if (!name) return res.status(400).json({error:'Enter your name.'});
    const salt = randomBytes(16).toString('hex');
    const user = {_id:email,name,salt,hash:scryptSync(password,salt,64).toString('hex')};
    if (!await create('users',email,user)) return res.status(409).json({error:'An account with this email already exists.'});
    return signIn(req,res,user);
  }
  const user = await get('users',email);
  const hash = scryptSync(password,user?.salt || 'invalid-user-salt',64);
  if (!user?.hash || !timingSafeEqual(hash,Buffer.from(user.hash,'hex'))) return res.status(401).json({error:'Email or password is incorrect.'});
  return signIn(req,res,user);
});

app.use('/api',async(req,res,next)=>{
  const id = sessionId(req);
  const session = id && await get('sessions',id);
  req.user = session && await get('users',session.user);
  if (!req.user) return res.status(401).json({error:'Sign in to continue.'});
  next();
});
app.get('/api/me',(req,res)=>res.json(publicUser(req.user)));
app.post('/api/resume/pdf',express.raw({type:'application/pdf',limit:'4mb'}),async(req,res)=>{
  if (!Buffer.isBuffer(req.body)) return res.status(400).json({error:'Choose a PDF file.'});
  const {PDFParse} = await import('pdf-parse');
  const parser = new PDFParse({data:new Uint8Array(req.body)});
  let result;
  try { result = await parser.getText(); }
  catch { return res.status(422).json({error:'This PDF could not be read. Paste your résumé text instead.'}); }
  finally { await parser.destroy(); }
  const text = result.text.trim().slice(0,16000);
  if (text.length < 40) return res.status(422).json({error:'The PDF has no readable résumé text. Paste the text instead.'});
  res.json({text});
});
app.post('/api/resume/score',async(req,res)=>{
  const role = field(req.body?.role,100);
  const text = field(req.body?.text,16000);
  if (!role || text.length < 40) return res.status(400).json({error:'Enter a target role and at least 40 characters of résumé text.'});
  res.json(await runAgent('resume',{role,text}));
});
app.post('/api/roadmap',async(req,res)=>{
  const role = field(req.body?.role,100);
  const focus = field(req.body?.focus,500);
  if (!role) return res.status(400).json({error:'Enter a target role.'});
  res.json(await runAgent('roadmap',{role,improvements:focus ? [focus] : []}));
});
app.get('/api/interviews',async(req,res)=>res.json(await interviewsFor(req.user._id)));
app.post('/api/interviews',async(req,res)=>{
  const role = field(req.body?.role,100);
  const level = field(req.body?.level,20);
  const type = field(req.body?.type ?? 'Technical',20);
  if (!['Technical','Behavioral','Coding'].includes(type)) return res.status(400).json({error:'Select an interview type.'});
  if (!role || !['Beginner','Intermediate','Advanced'].includes(level)) return res.status(400).json({error:'Enter a target role and select a difficulty.'});
  const occupied = new Set((await interviewsFor(req.user._id)).map(item=>item.creditSlot));
  if ([1,2,3].every(slot=>occupied.has(slot))) return res.status(409).json({error:'You have used all 150 practice credits.'});
  const {questions} = await runAgent('questions',{role,level,type});
  const id = randomUUID();
  const interview = {_id:id,owner:req.user._id,role,level,type,questions,status:'In progress',createdAt:new Date().toISOString()};
  for (const creditSlot of [1,2,3]) {
    if (!occupied.has(creditSlot) && await create('interviews',id,{...interview,creditSlot})) {
      return res.status(201).json({...interview,creditSlot});
    }
  }
  res.status(409).json({error:'You have used all 150 practice credits.'});
});
async function loadInterview(req,res,next) {
  const interview = await get('interviews',req.params.id);
  if (!interview || interview.owner !== req.user._id) return res.status(404).json({error:'Interview not found.'});
  req.interview = interview;
  next();
}
app.get('/api/interviews/:id',loadInterview,(req,res)=>res.json(req.interview));
app.post('/api/interviews/:id/draft',loadInterview,async(req,res)=>{
  const interview = req.interview;
  const {answers,step} = req.body ?? {};
  if (!Array.isArray(answers) || answers.length !== interview.questions.length ||
      answers.some(answer=>typeof answer !== 'string' || answer.length>4000) ||
      !Number.isInteger(step) || step<0 || step>=answers.length) {
    return res.status(400).json({error:'Invalid interview draft.'});
  }
  const changes = {answers,step};
  const saved = await patch('interviews',interview._id,{owner:req.user._id,status:'In progress'},changes);
  if (!saved) return res.status(409).json({error:'This interview has already been completed. Open its report from history.'});
  res.json({...interview,...changes});
});
app.post('/api/interviews/:id/complete',loadInterview,async(req,res)=>{
  const interview = req.interview;
  if (interview.status === 'Completed') return res.json(interview);
  const answers = Array.isArray(req.body?.answers) ? req.body.answers.map(answer=>field(answer,4000)) : [];
  if (answers.length !== interview.questions.length || answers.some(answer=>!answer)) return res.status(400).json({error:'Answer all four questions before submitting.'});
  const report = await runAgent('feedback',{role:interview.role,questions:interview.questions,answers});
  const roadmap = await runAgent('roadmap',{role:interview.role,improvements:report.improvements});
  const changes = {answers,report,roadmap,status:'Completed',completedAt:new Date().toISOString()};
  const saved = await patch('interviews',interview._id,{owner:req.user._id,status:'In progress'},changes);
  res.json(saved ? {...interview,...changes} : await get('interviews',interview._id));
});
app.use('/api',(_req,res)=>res.status(404).json({error:'Endpoint not found.'}));
if (existsSync('dist/index.html')) {
  app.use(express.static('dist'));
  app.get('/{*path}',(_req,res)=>res.sendFile(resolve('dist/index.html')));
}
app.use((error,_req,res,_next)=>{
  console.error(error.message);
  const status = error.status || 502;
  res.status(status).json({error:status === 413 ? 'The upload is too large.' : status === 400 ? 'Invalid request.' : 'The service could not complete your request. Please retry.'});
});
const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log(`Interview Desk API ready on port ${server.address().port}`);
});
