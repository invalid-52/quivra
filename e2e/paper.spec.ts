import {expect, test, type Page} from '@playwright/test';

const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true});

async function seed(page:Page) {
  await page.goto('/today');
  await page.getByLabel('Capture content').waitFor();
  await page.evaluate(async()=>{
    const db = await new Promise<IDBDatabase>((resolve,reject)=>{
      const request=indexedDB.open('quivra-dexie-v2');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    const tx=db.transaction(['items','links'],'readwrite');
    const now=Date.now();
    const put=(table:string,data:{id:string} & Record<string,unknown>)=>tx.objectStore(table).put({
      scopedKey:'guest::'+data.id,accountScope:'guest',id:data.id,updatedAt:now,data,
    });
    for (const id of ['A','B','C']) put('items',{id,title:'Observation '+id,type:'note',
      content:'# Heading '+id+'\nField study. 東京 · नमस्ते',tags:id==='B'?[]:['pair'],status:'active',
      pinned:false,attachmentIds:[],priority:'medium',createdAt:now,updatedAt:now,accessedAt:now});
    for (const id of ['A','C']) put('links',{id:id+'B',sourceId:id,targetId:'B',
      relationType:id==='A'?'supports':'contradicts',createdAt:now});
    await new Promise<void>((resolve,reject)=>{
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
    });
    db.close();
  });
}

test('three cover prints, keyboard tour, phone drawer, login, registration and reset',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  for(const name of ['The ascent','In bloom']) {
    await button(page,'Next artwork').click();
    await expect(page.locator('.plateTitle')).toHaveText(name);
  }
  await page.reload();
  await expect(page.locator('.plateTitle')).toHaveText('In bloom');
  const tour=button(page,'Take a tour');
  await tour.focus();
  await page.keyboard.press('Enter');
  const dialog=page.getByRole('dialog');
  for (const path of ['/today','/atlas','/lens']) {
    await expect(dialog.getByRole('link')).toHaveAttribute('href',path);
    if (path!=='/lens') await dialog.getByText('Next',{exact:true}).click();
  }
  await page.keyboard.press('Escape');
  await expect(tour).toBeFocused();
  await page.setViewportSize({width:375,height:700});
  await button(page,'Open navigation').click();
  await dialog.getByRole('link',{name:'Sign in'}).click();
  await button(page,'Create Account').click();
  await expect(page.getByLabel('First name')).toBeVisible();
  await button(page,'Show password').click();
  await expect(page.locator('[name=password]')).toHaveAttribute('type','text');
  await button(page,'Sign In').click();
  await button(page,'Forgot password?').click();
  await expect(button(page,'Send Recovery Email')).toBeVisible();
  await expect(page.locator('[name=password]')).toHaveCount(0);
  await button(page,'Sign In').click();
  await button(page,'Continue as guest').click();
  await expect(page.getByLabel('Capture content')).toBeVisible();
});

test('sign-in, sign-up and recovery use the local mountain print and fit the viewport', async ({page})=>{
  await page.goto('/login');
  const art = page.locator('.login-page > aside');
  await expect(art).toHaveCSS('background-image', /\/assets\/art\/ridge-portrait\.webp/);
  await expect(page.locator('.login-page video')).toHaveCount(0);
  expect((await art.boundingBox())?.width).toBe(720);
  expect((await page.locator('.login-page section > div').boundingBox())?.width).toBe(448);
  await page.setViewportSize({width:375,height:700});
  await expect(art).toBeVisible();
  await expect(button(page,'Continue with Google')).toBeVisible();
  for (const action of ['Create Account','Sign In','Forgot password?']) {
    await button(page,action).click();
    await expect(page.getByRole('heading',{level:1})).toBeFocused();
    await expect(art).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test('personal labels have undo, survive reload and keep original command aliases',async({page})=>{
  await page.goto('/identity');
  const rename=page.getByLabel('Quick rename');
  const apply=async()=>{
    await rename.fill('Library = Vault, Atlas = Constellations, Ideas = Sparks');
    await button(page,'Use these labels').click();
  };
  await apply();
  await button(page,'Undo labels').click();
  await expect(button(page,'Apply Changes')).toBeDisabled();
  await apply();
  await button(page,'Apply Changes').click();
  await expect(button(page,'Vault')).toBeVisible();
  await page.reload();
  await expect(button(page,'Constellations')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByLabel('Command palette search').fill('Library');
  await page.getByText('Go to Vault',{exact:true}).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByRole('heading',{name:/Vault/}).first()).toBeVisible();
});

test('path direction, capsule resume and exclusion of filtered intermediates',async({page})=>{
  await seed(page);
  await page.goto('/atlas');
  await button(page,'Find a path').click();
  await page.getByLabel('Trail start').selectOption('A');
  await page.getByLabel('Trail end').selectOption('C');
  await button(page,'Find a path').click();
  const trail=page.getByRole('region',{name:'Trail steps'});
  await expect(trail.locator('li')).toHaveCount(3);
  await expect(trail).toContainText('Upstream');
  await expect(trail).toContainText(/contradict/i);
  await button(page,'Save trail').click();
  await page.getByLabel('Capsule name').fill('Review the field study');
  await button(page,'Save capsule').click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await button(page,'Today').click();
  await button(page,'Resume trail').click();
  await expect(trail.locator('li')).toHaveCount(3);
  await button(page,'Filters').click();
  await page.getByLabel('Filter graph by title or tag').fill('#pair');
  await expect(page.getByText(/No path in this view/)).toBeVisible();
  await expect(trail).toHaveCount(0);
});

test('local writing, offline reload, position resume, one copy and recall rating',async({page})=>{
  await seed(page);
  await page.goto('/today');
  await page.locator('.sheet-row').filter({hasText:'Observation A'}).click();
  const editor=page.getByLabel('Markdown editor');
  await editor.waitFor();
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await page.context().setOffline(true);
  await editor.fill('# Heading A\nOffline change · 東京');
  const status=page.getByLabel('Note save status');
  await expect(status).toHaveText('Saved');
  await editor.evaluate((el:HTMLTextAreaElement)=>el.setSelectionRange(12,19));
  await button(page,'Pause here').click();
  await page.getByLabel('Thread name').fill('Return to A');
  await button(page,'Save thread').click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.reload();
  await expect(editor).toHaveValue(/Offline change/);
  await page.context().setOffline(false);
  await button(page,'Today').click();
  await expect(page.locator('.sheet-row').filter({hasText:'Observation A'})).toHaveCount(1);
  await button(page,'Resume thread').click();
  await expect(editor).toHaveValue(/Offline change/);
  await expect.poll(()=>editor.evaluate((el:HTMLTextAreaElement)=>[el.selectionStart,el.selectionEnd])).toEqual([12,19]);
  await page.goto('/recall');
  await page.getByLabel('Draft card from knowledge item').selectOption('A');
  await button(page,'Add Card').click();
  await page.getByText(/Reveal source/).click();
  await expect(page.locator('.recall-origin')).toContainText('Offline change');
  await button(page,'Reveal Answer').click();
  await page.keyboard.press('3');
  await expect(page.getByText('All scheduled reviews complete')).toBeVisible();
});

test('guest Lens searches only selected passages, holds an empty scope and retains mobile drafts',async({page})=>{
  await seed(page);
  const requests:string[]=[];
  page.on('request',req=>{if(req.url().includes('/functions/v1/'))requests.push(req.method())});
  await page.goto('/lens');
  const input=page.getByRole('textbox',{name:'Search local notes'});
  const search=button(page,'Search local notes');
  await page.getByRole('checkbox',{name:'Observation A'}).check();
  await input.fill('Field study');
  await search.click();
  const results=page.getByRole('region',{name:'Local search results'});
  await expect(results).toContainText('Observation A');
  await expect(results).not.toContainText('Observation B');
  await input.fill('A new search');
  await button(page,'Clear').click();
  await expect(search).toBeDisabled();
  await expect(page.getByLabel('Source scope')).toHaveValue('selected');
  await page.setViewportSize({width:375,height:485});
  await page.getByRole('button',{name:/Sources ·/}).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(input).toHaveValue('A new search');
  await page.reload();
  await expect(input).toHaveValue('A new search');
  expect(requests).toEqual([]);
});

test('Relay fragment prefill waits for explicit retrieval in a fresh recipient browser',async({page,browser,baseURL})=>{
  await page.goto('/relay?create');
  await page.getByLabel('Entry 1 content').fill('Private draft');
  await expect(page.getByText(/Anyone with the code can read this/)).toBeVisible();
  const recipient=await browser.newContext({baseURL,viewport:{width:320,height:650}});
  try {
    const device=await recipient.newPage();
    const requests:string[]=[];
    device.on('request',r=>{if(r.url().includes('/functions/v1/relay'))requests.push(r.method())});
    await device.goto('/relay#QVR-ABCD-2345-EFGH');
    await expect(device.getByLabel('Access code',{exact:true})).toHaveValue('QVR-ABCD-2345-EFGH');
    await expect(device).toHaveURL(/\/relay$/);
    expect(requests).toEqual([]);
    await expect(device.getByText('Private draft')).toHaveCount(0);
    await recipient.setOffline(true);
    await button(device,'Retrieve Clipboard').click();
    await expect(device.getByText(/Reconnect to use Relay/)).toBeVisible();
    expect(requests).toEqual([]);
  } finally {await recipient.close()}
});

test('mobile editor controls wrap as units and the drawer restores keyboard focus', async({page})=>{
  await seed(page);
  await page.setViewportSize({width:320,height:610});
  await page.goto('/studio');
  await page.getByLabel('Markdown editor').waitFor();
  for(const label of ['Pause here','New']) {
    const size=await button(page,label).boundingBox();
    expect(size?.height).toBeLessThanOrEqual(46);
  }
  const menu=button(page,'Open navigation menu');
  await menu.click();
  await expect(button(page,'Close navigation menu')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await page.locator('.studio-properties summary').click();
  await expect(page.getByLabel('Source',{exact:true})).toBeVisible();
});
