import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { chromium } from 'playwright';
import { startDemo } from './support.js';

let base;
let browser;
before(async t => {
  base = await startDemo(t);
  browser = await chromium.launch({
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined
  });
  t.after(() => browser.close());
});

async function openGuest(t, viewport = {width:1366, height:900}) {
  const page = await browser.newPage({viewport});
  page.setDefaultTimeout(8000);
  t.after(() => page.close());
  await page.goto(base);
  await page.getByRole('button', {name:'Continue as guest'}).click();
  await page.getByRole('heading', {name:'Preparation tools'}).waitFor();
  return page;
}

const navigation = (page, name) => page.getByRole('navigation').getByRole('button', {name});
const answer = 'I improved load time by 20% and verified the result with browser profiling.';

test('UI-01 | saves a draft, reloads history and completes an interview', async t => {
  const page = await openGuest(t);
  await page.getByRole('button', {name:'Start a mock interview'}).click();
  await page.getByLabel('Target role').fill('Frontend Developer');
  await page.getByLabel('Interview type').selectOption('Behavioral');
  await page.getByRole('button', {name:'Start interview'}).click();
  await page.getByText('Question 1 of 4').waitFor();
  await page.getByLabel('Your answer').fill(answer);
  await page.getByRole('button', {name:'Save and exit'}).click();
  await page.getByRole('heading', {name:'Interview history'}).waitFor();
  await page.reload();
  await navigation(page, 'Interview history').click();
  await page.getByRole('button', {name:/Frontend Developer/}).click();
  assert.equal(await page.getByLabel('Your answer').inputValue(), answer);
  for (let index = 1; index <= 4; index++) {
    await page.getByText(`Question ${index} of 4`).waitFor();
    await page.getByLabel('Your answer').fill(answer);
    await page.getByRole('button', {name:index === 4 ? 'Finish interview' : 'Next question'}).click();
  }
  await page.getByRole('heading', {name:'Interview report'}).waitFor();
  await page.getByRole('heading', {name:'Four-week learning roadmap'}).waitFor();
  await navigation(page, 'Interview history').click();
  await page.getByRole('button', {name:/Frontend Developer/}).click();
  await page.getByRole('heading', {name:'Interview report'}).waitFor();
});

test('UI-02 | previews, prints and reviews a built résumé', async t => {
  const page = await openGuest(t);
  await navigation(page, 'Résumé builder').click();
  await page.getByLabel('Full name').fill('Alex Example');
  await page.getByLabel('Email, phone or portfolio').fill('alex@example.test');
  await page.getByLabel('Experience and projects').fill('Built a dashboard and tested it with 200 users.');
  await page.getByRole('heading', {name:'Alex Example'}).waitFor();
  await page.emulateMedia({media:'print'});
  assert.equal(await page.getByRole('navigation').isVisible(), false);
  assert.equal((await page.pdf()).subarray(0, 5).toString(), '%PDF-');
  await page.emulateMedia({media:'screen'});
  await page.getByRole('button', {name:'Open in résumé review'}).click();
  await page.getByLabel('Target role').fill('Frontend Developer');
  await page.getByRole('button', {name:'Review résumé'}).click();
  await page.getByText('Overall score').waitFor();
});

test('UI-03 | navigates and signs out at a 390 px mobile width', async t => {
  const page = await openGuest(t, {width:390, height:844});
  for (const section of ['Mock interview', 'Résumé review', 'Résumé builder', 'Learning roadmap', 'Interview history']) {
    await navigation(page, section).click();
    await page.getByRole('heading', {name:section, exact:true}).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, section);
  }
  await page.getByRole('button', {name:'Sign out'}).click();
  await page.getByRole('heading', {name:'Sign in'}).waitFor();
  await page.reload();
  await page.getByRole('heading', {name:'Sign in'}).waitFor();
});
