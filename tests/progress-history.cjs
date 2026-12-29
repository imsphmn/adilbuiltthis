const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.TEST_BROWSER});
  try {
    const page = await browser.newPage({viewport:{width:320,height:780}, timezoneId:'Europe/London'});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if(m.type()==='error'||m.text().includes('view unavailable'))errors.push(m.text()); });
    await page.clock.setFixedTime(new Date('2026-11-12T14:00:00Z'));
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await page.evaluate(() => {
      const make = (id,date,sets) => {
        const startTime = Date.parse(date+'T12:00:00Z');
        return {id,dayN:1,finished:true,startTime,endTime:startTime+45*60000,durationMs:45*60000,sets:sets.map((s,i)=>({
          id:id+'_'+i,exId:'single_arm_cable_lat_pulldown',setType:'working',setNum:i+1,weight:40,reps:8,completed:true,timestamp:startTime+60000,...s
        }))};
      };
      db.completedSessions=[
        make('oct','2026-10-29',[{side:'L'},{side:'R',weight:42.5}]),
        make('mon','2026-11-09',[{side:'L',weight:45},{side:'R',weight:45,reps:9},{side:'R',weight:99,setType:'warmup'}]),
        make('thu','2026-11-12',[{side:'L',weight:45,reps:10},{side:'R',weight:50,reps:5},{side:'R',weight:90,setType:'drop'}]),
      ];
      dbSave(db);
      App.showScreen('history');
    });
    assert.equal(await page.locator('.calendar-day.has-workout').count(),2);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth === innerWidth);
    assert(await fits());
    await page.locator('.calendar-day[data-date="2026-11-12"]').click();
    assert.equal(await page.locator('.hi-summary').count(),1);
    await page.locator('.hi-summary').click();
    await page.getByText('Edit workout date',{exact:true}).click();
    await page.locator('input[name="date"]').fill('2026-11-08');
    const before=await page.evaluate(()=>db.completedSessions[2]);
    await page.getByRole('button',{name:'Save date',exact:true}).click();
    assert.equal(await page.locator('.calendar-day[aria-pressed=true]').getAttribute('data-date'),'2026-11-08');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.adil_v2).completedSessions[2]),{...before,localWorkoutDate:'2026-11-08'});
    assert.equal(await page.evaluate(()=>sessionsInWeek(db,weekStart()).length),1);
    assert.equal(await page.evaluate(()=>getLastValidPerformance(db,'single_arm_cable_lat_pulldown').session.id),'mon');
    await page.locator('details.workout-date-editor summary').click();
    await page.locator('input[name="date"]').fill('2026-11-07');
    await page.evaluate(()=>{Storage.prototype.setItem=function(){throw new DOMException('Fixture write denied','SecurityError');};});
    await page.getByRole('button',{name:'Save date',exact:true}).click();
    assert.match(await page.locator('.workout-date-editor [role=status]').textContent(),/Date not saved/);
    assert.equal(await page.evaluate(()=>db.completedSessions[2].localWorkoutDate),'2026-11-08');
    await page.reload();
    await page.evaluate(()=>App.setProgressTab('trends'));
    assert(await page.locator('.trend-plot svg').isVisible());
    assert(await fits());
    await page.locator('.trend-series select').selectOption({label:'Left · Setup not recorded · kg'});
    await page.locator('.trend-metric select').selectOption('reps:45');
    assert.equal(await page.locator('.trend-plot circle').count(),2);
    assert.match(await page.locator('.trend-head').textContent(),/45 kg × 8/);
    await page.getByRole('tab',{name:'Records'}).click();
    assert.equal(await page.locator('.monthly-row').count(),2);
    assert.match(await page.locator('.monthly-list').textContent(),/45 kg × 9/);
    assert.doesNotMatch(await page.locator('.monthly-list').textContent(),/50 kg|90 kg|99 kg/);
    await page.getByRole('button',{name:'Previous month'}).click();
    assert.match(await page.locator('.monthly-list').textContent(),/42.5 kg/);
    await page.getByRole('tab',{name:'Volume'}).click();
    assert.match(await page.locator('.vol-sessions').textContent(),/1 workout/);
    assert(await page.locator('.muscle-bars').first().isVisible());
    assert(await fits());
    await page.getByRole('button',{name:/Prev/}).click();
    assert.match(await page.locator('.vol-sessions').textContent(),/1 workout/);
    assert.deepEqual(errors,[]);
    console.log('Passed: calendar/date move and failed write, reload persistence, weekly volume, sided trends, monthly bests and 320px layout.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
