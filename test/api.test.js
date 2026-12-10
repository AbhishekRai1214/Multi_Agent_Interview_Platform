import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { request, startDemo } from './support.js';

let base;
before(async t => { base = await startDemo(t); });

const api = (path, options) => request(base, path, options);
async function guest() {
  const response = await api('/auth/guest', {body:{}});
  assert.equal(response.status, 200);
  assert.ok(response.cookie);
  return response.cookie;
}

const interviewInput = {role:'Frontend Developer', type:'Behavioral', level:'Intermediate'};
const sampleAnswer = 'I improved load time by 20% and verified the result with browser profiling.';
const sampleResume = 'Experience: built a dashboard for 200 users. Skills: React and CSS.';
const answers = Array(4).fill(sampleAnswer);

async function createInterview(cookie, body = interviewInput) {
  const result = await api('/interviews', {cookie, body});
  assert.equal(result.status, 201);
  return result.data;
}

test('API-01 | reports the local demo configuration', async () => {
  const response = await api('/config');
  assert.equal(response.status, 200);
  assert.deepEqual(response.data, {mode:'demo', persistent:false, guestEnabled:true, firebase:null});
});

test('API-02 | rejects unauthenticated requests and protects cached responses', async () => {
  const response = await api('/interviews');
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('API-03 | registers, signs in and logs out with a protected session cookie', async () => {
  const body = {name:'Test Learner', email:'Learner@example.test', password:'SamplePassword12'};
  const account = await api('/auth/register', {body});
  assert.equal(account.status, 200);
  assert.deepEqual(account.data, {name:body.name, email:'learner@example.test', guest:false});
  assert.match(account.headers.get('set-cookie'), /HttpOnly/);
  assert.match(account.headers.get('set-cookie'), /SameSite=Lax/);
  const signedIn = await api('/auth/login', {body, cookie:account.cookie});
  assert.equal(signedIn.status, 200);
  assert.notEqual(signedIn.cookie, account.cookie);
  assert.equal((await api('/me', {cookie:account.cookie})).status, 401);
  assert.equal((await api('/me', {cookie:signedIn.cookie})).data.name, body.name);
  assert.equal((await api('/auth/logout', {body:{}, cookie:signedIn.cookie})).status, 204);
  assert.equal((await api('/me', {cookie:signedIn.cookie})).status, 401);
});

test('API-04 | rejects malformed, duplicate and incorrect credentials', async () => {
  const body = {name:'Test Learner', email:'duplicate@example.test', password:'SamplePassword12'};
  assert.equal((await api('/auth/register', {body:{...body, email:'invalid'}})).status, 400);
  assert.equal((await api('/auth/register', {body:{...body, password:'short'}})).status, 400);
  assert.equal((await api('/auth/register', {body})).status, 200);
  assert.equal((await api('/auth/register', {body:{...body, email:'DUPLICATE@example.test'}})).status, 409);
  assert.equal((await api('/auth/login', {body:{...body, password:'WrongPassword12'}})).status, 401);
});

test('API-05 | creates a guest session with an empty history', async () => {
  const cookie = await guest();
  assert.deepEqual((await api('/me', {cookie})).data, {name:'Guest', email:'', guest:true});
  assert.deepEqual((await api('/interviews', {cookie})).data, []);
});

test('API-06 | rejects invalid interview inputs without consuming credits', async () => {
  const cookie = await guest();
  for (const values of [{role:' '}, {type:'Unknown'}, {level:'Unknown'}]) {
    assert.equal((await api('/interviews', {cookie, body:{...interviewInput, ...values}})).status, 400);
  }
  assert.equal((await createInterview(cookie)).creditSlot, 1);
});

test('API-07 | creates four questions for each interview track', async () => {
  const cookie = await guest();
  for (const type of ['Technical', 'Behavioral', 'Coding']) {
    const record = await createInterview(cookie, {...interviewInput, type});
    assert.equal(record.type, type);
    assert.equal(record.status, 'In progress');
    assert.equal(record.questions.length, 4);
    assert.ok(record.questions.every(question => typeof question === 'string' && question.length));
  }
});

test('API-08 | isolates interview history and rejects access by another user', async () => {
  const owner = await guest();
  const other = await guest();
  const record = await createInterview(owner);
  assert.deepEqual((await api('/interviews', {cookie:other})).data, []);
  assert.deepEqual((await api('/interviews', {cookie:owner})).data.map(item => item._id), [record._id]);
  assert.equal((await api(`/interviews/${record._id}`, {cookie:other})).status, 404);
  assert.equal((await api(`/interviews/${record._id}/complete`, {cookie:other, body:{answers}})).status, 404);
});

test('API-09 | enforces three credit slots under concurrent starts', async () => {
  const cookie = await guest();
  const responses = await Promise.all(Array.from({length:5}, () => api('/interviews', {cookie, body:interviewInput})));
  assert.deepEqual(responses.map(result => result.status).sort(), [201, 201, 201, 409, 409]);
  assert.deepEqual(responses.filter(result => result.status === 201).map(result => result.data.creditSlot).sort(), [1, 2, 3]);
  assert.equal((await api('/interviews', {cookie})).data.length, 3);
});

test('API-10 | validates and reloads a draft with its current step', async () => {
  const cookie = await guest();
  const record = await createInterview(cookie);
  const path = `/interviews/${record._id}`;
  const draft = {answers:[sampleAnswer, '', '', ''], step:1};
  assert.equal((await api(path + '/draft', {cookie, body:{...draft, step:4}})).status, 400);
  assert.equal((await api(path + '/draft', {cookie, body:draft})).status, 200);
  const saved = (await api(path, {cookie})).data;
  assert.deepEqual(saved.answers, draft.answers);
  assert.equal(saved.step, 1);
});

test('API-11 | rejects incomplete or blank interview submissions', async () => {
  const cookie = await guest();
  const record = await createInterview(cookie);
  const path = `/interviews/${record._id}`;
  for (const incomplete of [[sampleAnswer], [sampleAnswer, sampleAnswer, sampleAnswer, '  ']]) {
    assert.equal((await api(path + '/complete', {cookie, body:{answers:incomplete}})).status, 400);
  }
  assert.equal((await api(path, {cookie})).data.status, 'In progress');
});

test('API-12 | generates one final report and rejects later draft edits', async () => {
  const cookie = await guest();
  const record = await createInterview(cookie);
  const path = `/interviews/${record._id}`;
  const result = await api(path + '/complete', {cookie, body:{answers}});
  assert.equal(result.status, 200);
  assert.equal(result.data.status, 'Completed');
  assert.equal(result.data.report.feedback.length, 4);
  assert.ok(result.data.report.score >= 0 && result.data.report.score <= 100);
  assert.equal(result.data.roadmap.weeks.length, 4);
  const repeat = await api(path + '/complete', {cookie, body:{answers:Array(4).fill('Different')}});
  assert.equal(repeat.status, 200);
  assert.deepEqual(repeat.data, result.data);
  assert.equal((await api(path + '/draft', {cookie, body:{answers, step:0}})).status, 409);
});

test('API-13 | scores résumé text and validates the minimum length', async () => {
  const cookie = await guest();
  const body = {role:'Frontend Developer', text:sampleResume};
  assert.equal((await api('/resume/score', {cookie, body:{...body, text:'Too short'}})).status, 400);
  const result = await api('/resume/score', {cookie, body});
  assert.equal(result.status, 200);
  assert.ok(result.data.score >= 0 && result.data.score <= 100);
  assert.ok(result.data.strengths.length && result.data.improvements.length);
});

test('API-14 | extracts text from a valid PDF', async () => {
  const stream = `BT /F1 12 Tf 50 730 Td (${sampleResume}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = '%PDF-1.4\n';
  const index = objects.map((object, i) => {
    const offset = String(pdf.length).padStart(10, '0');
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return `${offset} 00000 n \n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${index.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const result = await api('/resume/pdf', {cookie:await guest(), body:Buffer.from(pdf), mime:'application/pdf'});
  assert.equal(result.status, 200);
  assert.ok(result.data.text.includes(sampleResume));
});

test('API-15 | rejects malformed PDF bytes and uploads over 4 MB', async () => {
  const cookie = await guest();
  assert.equal((await api('/resume/pdf', {cookie, body:Buffer.from('invalid PDF'), mime:'application/pdf'})).status, 422);
  assert.equal((await api('/resume/pdf', {cookie, body:Buffer.alloc(4 * 1024 * 1024 + 1), mime:'application/pdf'})).status, 413);
});

test('API-16 | validates and generates a standalone four-week roadmap', async () => {
  const cookie = await guest();
  const focus = 'Practice component design';
  assert.equal((await api('/roadmap', {cookie, body:{focus}})).status, 400);
  const result = await api('/roadmap', {cookie, body:{role:'Frontend Developer', focus}});
  assert.equal(result.status, 200);
  assert.equal(result.data.weeks.length, 4);
  assert.ok(result.data.weeks.every(week => week.title && week.tasks.length));
  assert.ok(result.data.weeks.some(week => week.tasks.includes(focus)));
  assert.deepEqual((await api('/interviews', {cookie})).data, []);
});
