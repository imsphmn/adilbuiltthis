const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.TEST_BROWSER});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
    const errors = [], dialogs = [];
    page.setDefaultTimeout(4000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if(msg.type()==='error')errors.push(msg.text()); });
    page.on('dialog', d => {dialogs.push(d.message());return d.accept();});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    const shot = async name => {
      if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,name+'.png')});
    };
    const fits = async () => assert.equal(await page.evaluate(() =>
      [...document.querySelectorAll('html,#wo-body,#modal-overlay>div,.exercise-results,.set-row')]
        .every(el=>el.scrollWidth<=el.clientWidth+1)),true);
    const dbRows = () => page.evaluate(() => JSON.parse(localStorage.adil_v2).activeSession.sets);
    const ex = 'apartment_single_arm_cable_lateral_raise';
    const card=page.locator('#exc-'+ex);
    const row=label=>card.locator('.set-row--active').filter({has:page.getByText(label,{exact:true})});
    const enter = async (label,weight,reps) => {
      if(weight!==null)await row(label).locator('.sri-w input').fill(String(weight));
      await row(label).locator('.sri-r input').fill(String(reps));
    };
    const picker=page.locator('#exerciseSearch');
    const results=page.locator('.exercise-choice');
    const search=async q=>{
      await picker.fill(q);
      return results.evaluateAll(els=>els.map(el=>el.dataset.exercise));
    };
    await page.evaluate(()=>{
      App.startWorkout(1,true);
      const sess=db.activeSession;
      for(const s of sess.sets.filter(s=>s.exId==='apartment_single_arm_cable_lateral_raise' && s.setNum<2)){
        Object.assign(s,{weight:10,reps:12,completed:true,timestamp:Date.now()});
      }
      App.expandExCard('apartment_single_arm_cable_lateral_raise');
    });
    assert.equal(await row('Set 2 L').locator('.sr-drop-action').isDisabled(),true);
    await enter('Set 2 L',10,14);
    await enter('Set 2 R',12.5,13);
    assert.equal(await card.locator('.sr-drop-action:visible').count(),2);
    const left=(await dbRows()).find(s=>s.exId===ex && s.setNum===2 && s.side==='L');
    await shot('lateral-before');
    for(const [label,load,reps] of [['Set 2 L',7.5,18],['Drop 1 L',5,20],['Drop 2 L',2.5,15]]){
      const button=row(label).locator('.sr-drop-action');
      assert.equal((await button.innerText()).replace(/\s+/g,' '),'Log + drop to '+load+' kg');
      await button.tap();
      assert.equal(await page.evaluate(()=>Timer.isRunning()),false);
      assert.equal(await page.evaluate(()=>document.activeElement.closest('.sri-r')!==null),true);
      assert.equal(await page.locator('input:focus').inputValue(),'');
      await page.locator('input:focus').fill(String(reps));
    }
    await page.evaluate(id=>App.logAndDrop(id),left.id);
    assert.equal(await row('Drop 3 L').locator('.sr-drop-action:visible').count(),0);
    assert.deepEqual((await dbRows()).filter(r=>r.dropParentId===left.id).map(r=>[r.weight,r.reps,r.completed]),
      [[7.5,18,true],[5,20,true],[2.5,15,false]]);
    await shot('lateral-chain');
    await row('Drop 3 L').locator('.sr-tick').tap();
    assert.equal(await page.evaluate(()=>Timer.state().label),'SWITCH SIDE');
    await row('Set 2 R').locator('.sr-drop-action').tap();
    await enter('Drop 1 R',null,22);
    const beforeReload=await dbRows();
    await page.reload();
    await page.evaluate(()=>App.resumeWorkout());
    assert.deepEqual(await dbRows(),beforeReload);
    await page.setViewportSize({width:320,height:640});
    await fits();
    assert.equal(await row('Drop 1 R').locator('.sri-w input').inputValue(),'10');
    await row('Drop 1 R').locator('.sr-tick').tap();
    assert.equal(await page.evaluate(()=>Timer.state().label),'REST');
    await card.locator('.exc-compact--done').waitFor();
    assert.deepEqual(await page.evaluate(id=>{
      const s=db.activeSession,p=getExercisePR(db,id);
      return [p.left.reps,p.right.reps,getWorkoutProgress(s).done,calcDirectVolume([s])['side-delts'],setCountForSession(s)];
    },ex),[14,13,2,2,2]);
    assert.equal(await page.evaluate(()=>db.prCelebrationEvents.some(e=>db.activeSession.sets.some(s=>s.setType==='drop'&&s.id===e.setId))),false);
    console.log('Passed: chained and one-sided drops, independent loads, reload, timer, PRs, planned rounds and volume');

    await page.locator('.btn-add-ex').tap();
    assert.ok((await search('raise lat cable')).includes(ex));
    assert.equal((await search('db 15 incline'))[0],'low_incline_dumbbell_press_15deg');
    assert.ok((await search('single arm lat pull')).includes('single_arm_cable_lat_pulldown'));
    assert.deepEqual(await search('zz_no_exercise_zz'),[]);
    assert.ok((await search('core')).includes('forearm_plank'));
    assert.ok((await search('d1e2')).includes('cable_lateral_raise'));
    await search('single arm cable lateral');
    await page.getByRole('button',{name:'Go to Single-Arm Cable Lateral Raise'}).tap();
    await card.locator('.set-rows').waitFor();
    assert.equal((await dbRows()).length,beforeReload.length);
    await page.locator('.btn-add-ex').tap();
    assert.deepEqual((await search('planks')).sort(),['forearm_plank','high_plank']);
    await fits();
    await shot('plank-picker');
    await results.filter({hasText:'Forearm Plank'}).locator('summary').tap();
    await page.getByText('No previous holds').waitFor();
    await page.getByRole('button',{name:'Add Forearm Plank'}).tap();
    const holds=page.locator('#exc-forearm_plank .set-row');
    const first=holds.nth(0),second=holds.nth(1);
    const click=(r,name)=>r.getByRole('button',{name,exact:true}).tap();
    await click(first,'Start stopwatch');
    await page.waitForFunction(()=>Number(document.querySelector('[data-running-hold] [data-hold-seconds]').value)>0);
    await page.evaluate(()=>{db.activeSession.sets.find(s=>s.holdStartedAt).holdStartedAt-=65000;dbSave(db);});
    await click(first,'Pause');
    assert.equal(await first.locator('[data-hold-minutes]').inputValue(),'1');
    await click(first,'Reset stopwatch');
    assert.equal(await first.locator('[data-hold-minutes]').inputValue(),'0');
    await click(first,'Start stopwatch');
    await page.evaluate(()=>{db.activeSession.sets.find(s=>s.holdStartedAt).holdStartedAt-=41000;dbSave(db);});
    await page.reload();
    await page.evaluate(()=>App.resumeWorkout());
    await click(first,'Pause');
    const paused=Number(await first.locator('[data-hold-seconds]').inputValue());
    assert.ok(paused>=41 && paused<46);
    await click(first,'Resume');
    await page.evaluate(()=>{db.activeSession.sets.find(s=>s.holdStartedAt).holdStartedAt-=12000;});
    await fits();
    await shot('plank-running');
    await first.locator('.sr-tick').tap();
    await second.locator('[data-hold-minutes]').fill('1');
    await second.locator('[data-hold-seconds]').fill('15');
    await second.locator('.sr-tick').tap();
    const timed=(await dbRows()).filter(r=>r.exId==='forearm_plank');
    assert.ok(timed.every(r=>r.completed && !r.holdStartedAt && r.measurementMode==='timed'));
    assert.ok(timed[0].durationSeconds>=paused+12);
    assert.equal(timed[1].durationSeconds,75);
    console.log('Passed: live search, empty results, jump result, plank search, stopwatch, reset, pause/resume, reload and manual time');

    await page.evaluate(()=>App.finishWorkout());
    const history=await page.evaluate(()=>{
      const restored=importBackup(exportBackup(db),dbDefault());
      const session=restored.completedSessions[0];
      const next=createSession(1,true);
      return {html:renderSessionDetail(session),roundTrip:JSON.stringify(session.sets)===JSON.stringify(db.completedSessions[0].sets),
        prefills:initWorkoutSets(1,restored,next).filter(s=>s.exId==='apartment_single_arm_cable_lateral_raise'&&s.setNum===2).map(s=>[s.weight,s.reps])};
    });
    assert.ok(history.roundTrip);
    assert.match(history.html,/Drop 3 L/);
    assert.match(history.html,/Drop 1 R/);
    assert.match(history.html,/75 sec/);
    assert.deepEqual(history.prefills,[[10,14],[12.5,13]]);
    assert.equal(dialogs.length,1,JSON.stringify(dialogs));
    assert.match(dialogs[0],/Finish anyway/);
    assert.deepEqual(errors,[]);
    console.log('Passed: history, backup round trip, next session prefill and no browser errors');

    await page.evaluate(()=>{App.closeSummary();App.startWorkout(1,true);App.expandExCard('apartment_single_arm_cable_lateral_raise');});
    await enter('Set 2 L',15,17);
    await row('Set 2 L').locator('.sri-w button').first().tap();
    assert.match(await row('Set 2 L').locator('.sr-drop-action').innerText(),/10 kg/);
    const beforeFailure=await dbRows();
    const stored=await page.evaluate(()=>localStorage.adil_v2);
    await page.evaluate(()=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(key==='adil_v2' && JSON.parse(value).activeSession.sets.some(s=>s.dropParentId))
          throw new DOMException('Quota test','QuotaExceededError');
        original.call(this,key,value);
      };
    });
    await row('Set 2 L').locator('.sr-drop-action').tap();
    assert.match(dialogs.at(-1),/could not be saved/);
    assert.deepEqual(await page.evaluate(()=>db.activeSession.sets),beforeFailure);
    assert.equal(await page.evaluate(()=>localStorage.adil_v2),stored);
    await page.reload();
    await page.evaluate(()=>App.resumeWorkout());
    await row('Set 2 L').locator('.sr-tick').tap();
    const result=(await dbRows()).find(s=>s.exId===ex && s.setNum===2 && s.side==='L');
    await page.locator('#sr-'+result.id+' .sr-drop-action').tap();
    assert.deepEqual((await dbRows()).find(s=>s.id===result.id),result);
    assert.equal(await row('Drop 1 L').locator('.sri-w input').inputValue(),'10');
    await row('Drop 1 L').locator('.sr-skip-lnk').tap();
    await card.getByText('Undo',{exact:true}).tap();
    await row('Drop 1 L').locator('.sr-del').tap();
    assert.equal((await dbRows()).length,beforeFailure.length);
    assert.deepEqual(errors,[]);
    console.log('Passed: simulated quota failure with saved history, retry, post-tick drop, skip, restore and delete');
    await page.setViewportSize({width:600,height:900});
    await page.locator('.btn-add-ex').tap();
    await search('straight arm plank');
    await page.getByRole('button',{name:'Add High Plank'}).tap();
    const high=page.locator('#exc-high_plank .set-row');
    await high.first().locator('[data-hold-seconds]').fill('55');
    await high.first().locator('.sr-tick').tap();
    await click(high.last(),'Start stopwatch');
    await page.waitForFunction(()=>Number(document.querySelector('[data-running-hold] [data-hold-seconds]').value)>0);
    await click(high.last(),'Pause');
    await high.last().locator('[data-hold-seconds]').fill('38');
    await high.last().locator('.sr-tick').tap();
    await fits();
    assert.deepEqual((await dbRows()).filter(s=>s.exId==='high_plank').map(s=>s.durationSeconds),[55,38]);
    assert.deepEqual(await page.evaluate(()=>db.homeRoutineLogs),[]);
    assert.deepEqual(errors,[]);
    console.log('Passed: High Plank manual logging, stopwatch correction, independent Home log');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
