const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const expected = [[["A1","incline_dumbbell_press",3,2,6,10,120,180,150,false],["A2","apartment_technogym_chest_press",3,2,8,12,120,120,120,false],["A3","apartment_technogym_leg_press",3,2,8,12,120,180,150,false],["A4","apartment_single_arm_cable_lateral_raise",3,2,12,20,60,90,75,true],["A5","apartment_single_arm_overhead_cable_triceps_extension",2,2,10,15,60,90,75,true],["A6","supported_single_leg_dumbbell_calf_raise",2,2,10,20,60,60,60,true],["A7","reverse_crunch",2,2,10,20,60,60,60,false]],[["B1","apartment_technogym_lat_pulldown",3,2,8,12,120,120,120,false],["B2","chest_supported_dumbbell_row",3,2,8,12,120,120,120,false],["B3","dumbbell_romanian_deadlift",2,2,8,12,120,180,150,false],["B4","apartment_technogym_seated_leg_curl",2,2,10,15,90,90,90,false],["B5","incline_dumbbell_curl",3,2,8,12,75,90,90,false],["B6","chest_supported_dumbbell_rear_delt_fly",3,2,12,20,60,90,75,false]],[["C1","incline_dumbbell_press",3,2,6,10,120,180,150,false],["C2","apartment_technogym_lat_pulldown",2,2,8,12,120,120,120,false],["C3","chest_supported_dumbbell_row",2,2,8,12,120,120,120,false],["C4","apartment_technogym_leg_extension",2,2,10,15,75,90,90,false],["C5","apartment_technogym_seated_leg_curl",2,2,10,15,75,90,90,false],["C6","bilateral_dumbbell_lateral_raise",3,2,12,20,60,90,75,false],["C7","apartment_single_arm_cable_triceps_pushdown",2,2,10,15,60,90,75,true],["C8","dumbbell_curl",2,2,8,12,60,90,75,false]],[["D1","apartment_standing_cable_chest_fly",2,null,10,15,60,90,75,false],["D2","bilateral_dumbbell_lateral_raise",3,null,12,20,60,90,75,false],["D3","chest_supported_dumbbell_rear_delt_fly",2,null,12,20,60,90,75,false],["D4","apartment_single_arm_overhead_cable_triceps_extension",2,null,10,15,60,90,75,true],["D5","supported_single_leg_dumbbell_calf_raise",2,null,10,20,60,90,75,true],["D6","reverse_crunch",2,null,10,20,60,90,75,false]]];
const root=path.resolve(__dirname,'..');
(async () => {
  const browser=await chromium.launch({executablePath:process.env.TEST_BROWSER});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId:'Europe/London'});
    page.setDefaultTimeout(6000);
    const errors=[],dialogs=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>{dialogs.push(d.message());return d.accept();});
    await page.clock.setFixedTime(new Date('2027-01-25T12:00:00Z'));
    const old=execFileSync('git',['show','516ffad:index.html'],{cwd:root,encoding:'utf8'});
    await page.route('http://gym-fixture.test/**',r=>r.fulfill({contentType:'text/html',
      body:new URL(r.request().url()).pathname==='/old'?old:fs.readFileSync(path.join(root,'index.html'),'utf8')}));
    await page.goto('http://gym-fixture.test/old');
    const prior=await page.evaluate(()=>{
      const make=n=>{const s=createSession(n,true);s.sets=initWorkoutSets(n,db,s);s.exNotes={};return s;};
      const history=make(5);
      history.finished=true;history.startTime-=86400000;history.endTime=history.startTime+45*60000;
      const leg=history.sets.find(s=>s.exId==='leg_press');
      Object.assign(leg,{weight:240,reps:12,units:'lb',completed:true,timestamp:history.endTime});
      const active=make(2);
      Object.assign(active.sets[0],{weight:5,reps:8,draftTouched:true});
      history.prs=[{exId:'leg_press',msg:'Fixture PR'}];
      const chest=make(1);
      chest.finished=true;chest.startTime=history.startTime-86400000;chest.endTime=chest.startTime+45*60000;
      const press=chest.sets.find(s=>s.exId==='incline_dumbbell_press_30deg');
      Object.assign(press,{weight:26,reps:10,completed:true,timestamp:chest.endTime});
      chest.sets.filter(s=>s.exId==='cable_lateral_raise'&&s.setNum===1).forEach(s=>{
        Object.assign(s,{weight:s.side==='L'?15:20,reps:14,completed:true,timestamp:chest.endTime});
      });
      db.completedSessions=[history,chest];db.activeSession=active;
      db.homeRoutineLogs=[{date:'2027-01-24',items:{breathing_9090:true}}];
      dbSave(db);
      return JSON.parse(JSON.stringify({history,active,home:db.homeRoutineLogs}));
    });
    await page.goto('http://gym-fixture.test/');
    assert.deepEqual(await page.evaluate(()=>({history:db.completedSessions[0],active:db.activeSession,home:db.homeRoutineLogs})),prior);
    await page.evaluate(()=>App.resumeWorkout());
    assert(await page.locator('#exc-pullups').isVisible());
    await page.evaluate(()=>App.discardSession());
    assert.deepEqual(await page.evaluate(()=>ALL_DAY_NUMBERS.map(n=>PROGRAMME_SLOTS[n].map(s=>[s.slotId,s.exerciseId,s.sets,s.introSets,s.min,s.max,s.restMin,s.restMax,s.rest,s.unilateral]))),expected);
    assert.deepEqual(await page.evaluate(()=>ALL_DAY_NUMBERS.map(n=>getProgrammedRounds(n,null,null,db))),[18,16,18,13]);
    assert.equal(await page.locator('.plan-other[open] .today-choice').count(),4);
    assert.doesNotMatch(await page.locator('.plan-other-list').textContent(),/Session [ABCD]:/);
    await page.evaluate(()=>{App.startWorkout(4,true);});
    assert.equal(await page.evaluate(()=>db.activeSession.dayN),4);
    await page.evaluate(()=>App.discardSession());
    await page.evaluate(()=>App.startWorkout(1,true));
    const row=(id,n,side=null)=>page.evaluate(([id,n,side])=>db.activeSession.sets.find(s=>s.exId===id&&s.setNum===n&&s.side===side),[id,n,side]);
    const log=(r,w,reps)=>page.evaluate(([id,weight,reps])=>{if(weight!==null)App.setWeight(id,weight);App.setReps(id,reps);App.completeSet(id);},[r.id,w,reps]);
    const lat='apartment_single_arm_cable_lateral_raise',leg='apartment_technogym_leg_press';
    const l=await row(lat,2,'L'),r=await row(lat,2,'R'),kg=await row(leg,1);
    assert.equal(kg.weight,null);
    assert.equal(kg.reps,0);
    await page.evaluate(id=>App.expandExCard(id),leg);
    assert.match(await page.locator('#load-reference-'+leg).innerText(),/Starting estimate: 76 kg[\s\S]*240 lb/);
    assert.equal(await page.getByRole('button',{name:'Use suggested loads'}).count(),0);
    const loadInput=id=>page.locator('#sr-'+id+' .sri-w input');
    assert.equal(await loadInput(kg.id).inputValue(),'76');
    await page.evaluate(id=>App.completeSet(id),kg.id);
    assert.match(dialogs.at(-1),/Enter reps/);
    assert.equal((await row(leg,1)).weight,null);
    assert.equal((await row(leg,1)).completed,false);
    assert.equal((await row(leg,2)).reps,0);
    assert(await page.evaluate(id=>getExercisePR(db,id)===null,leg));
    assert.equal(await page.evaluate(()=>getExercisePR(db,'leg_press').best.units),'lb');
    await loadInput(kg.id).fill('74');
    await page.evaluate(()=>{App.closeWorkout();App.resumeWorkout();});
    assert.equal(await loadInput(kg.id).inputValue(),'74');
    assert.equal(await page.evaluate(id=>JSON.parse(localStorage.adil_v2).activeSession.sets.find(s=>s.id===id).weight,kg.id),null);
    await log(kg,null,12);
    assert.deepEqual(await row(leg,1).then(x=>[x.weight,x.reps,x.completed,x.loadSuggestion.kind]),[74,12,true,'estimate']);
    assert.equal((await row(leg,2)).weight,null);
    await log(l,10,14);
    assert.deepEqual(await page.evaluate(()=>[getWorkoutProgress(db.activeSession).done,Timer.state().label]),[1,'SWITCH SIDE']);
    await log(r,12.5,13);
    assert.deepEqual(await page.evaluate(()=>[getWorkoutProgress(db.activeSession).done,Timer.state().label,Timer.state().target]),[2,'REST',75]);
    const bw=await row('reverse_crunch',1);
    await log(bw,null,18);
    assert.deepEqual(await row('reverse_crunch',1).then(x=>[x.completed,x.weight,x.measurementMode]),[true,0,'bodyweight']);
    await page.evaluate(()=>{
      App.markFirstSetWarmup('apartment_single_arm_cable_lateral_raise');
      App.addWarmupSet('incline_dumbbell_press');
      App.addWarmupSet('incline_dumbbell_press');
    });
    await page.evaluate(id=>App.expandExCard(id),lat);
    assert.match(await page.locator('#load-reference-'+lat).innerText(),/L: Starting estimate: 11 kg[\s\S]*R: Starting estimate: 15 kg/);
    const firstLeft=await row(lat,1,'L'),firstRight=await row(lat,1,'R');
    assert.equal(await loadInput(firstLeft.id).inputValue(),'11');
    assert.equal(await loadInput(firstRight.id).inputValue(),'15');
    assert.deepEqual([firstLeft.weight,firstRight.weight],[null,null]);
    // The first round's working replacement is now last in display order.
    await page.locator('#sr-'+firstLeft.id+' .sri-w button').last().click();
    assert.equal(await loadInput(firstLeft.id).inputValue(),'13.5');
    await page.locator('#sr-'+firstLeft.id+' .sri-r input').fill('12');
    await page.locator('#sr-'+firstLeft.id+' .sr-drop-action').click();
    assert.deepEqual(await row(lat,1,'L').then(x=>[x.weight,x.completed]),[13.5,true]);
    assert.equal(await page.evaluate(id=>db.activeSession.sets.find(s=>s.dropParentId===id).weight,firstLeft.id),11);
    assert.equal(await page.evaluate(id=>JSON.parse(localStorage.adil_v2).activeSession.sets.find(s=>s.id===id).weight,firstRight.id),null);
    assert.equal((await row(lat,2,'R')).weight,12.5);
    assert.equal(await page.evaluate(()=>getWorkoutProgress(db.activeSession).expected),18);
    await page.evaluate(()=>App.applySubstitution('apartment_single_arm_overhead_cable_triceps_extension','seated_single_dumbbell_overhead_triceps_extension'));
    assert.deepEqual(await page.evaluate(()=>db.activeSession.sets.filter(s=>s.slotId==='A5').map(s=>[s.exId,s.side,s.prescriptionSnapshot.min,s.prescriptionSnapshot.max])),[
      ['seated_single_dumbbell_overhead_triceps_extension',null,10,15],['seated_single_dumbbell_overhead_triceps_extension',null,10,15]
    ]);
    await page.evaluate(()=>App.discardSession());
    await page.evaluate(()=>App.startWorkout(2,true));
    await page.evaluate(()=>App.swapApartmentRowAndRdl());
    assert.deepEqual(await page.evaluate(()=>db.activeSession.exerciseOrder.slice(0,3)),['apartment_technogym_lat_pulldown','dumbbell_romanian_deadlift','chest_supported_dumbbell_row']);
    await page.reload();
    assert.equal(await page.evaluate(()=>db.activeSession.exerciseOrder[1]),'dumbbell_romanian_deadlift');
    await page.evaluate(()=>App.discardSession());
    const progressionResults=await page.evaluate(()=>{
      const finish=(n,day,sub=false)=>{
        const s=createSession(n,false);s.sets=initWorkoutSets(n,db,s);s.exNotes={};
        if(sub){
          db.activeSession=s;
          App.applySubstitution('apartment_single_arm_cable_lateral_raise','bilateral_dumbbell_lateral_raise');
          db.activeSession=null;
        }
        s.startTime=Date.parse(day+'T10:00:00Z');s.endTime=s.startTime+3600000;s.finished=true;
        s.sets.forEach(r=>{r.completed=true;r.weight=r.measurementMode==='bodyweight'?0:10;r.reps=r.prescriptionSnapshot.max;});
        db.completedSessions.push(s);
        return s;
      };
      finish(3,'2027-01-18');
      finish(2,'2027-01-20');
      const recommendation=getBestWorkoutRecommendation(db).dayN;
      const currentPress=finish(1,'2027-01-23');
      const next=createSession(3,false);
      const carried=initWorkoutSets(3,db,next).find(s=>s.slotId==='C1');
      // Two introductory sets must not trigger an increase on a three-set prescription.
      const sample=JSON.parse(JSON.stringify(currentPress));
      sample.sets=sample.sets.filter(s=>s.slotId==='A1'&&s.setNum<=2);
      sample.sets.forEach(s=>{s.prescriptionSnapshot.sets=2;});
      const dbWithOnlyIntro=Object.assign({},db,{completedSessions:[sample]});
      const noFalseIncrease=!getProgressionAdvice(dbWithOnlyIntro,'incline_dumbbell_press',PROGRAMME_SLOTS[1][0]);
      const latSlot=PROGRAMME_SLOTS[1][3],advice=getProgressionAdvice(db,'apartment_single_arm_cable_lateral_raise',latSlot);
      const roundTrip=JSON.stringify(importBackup(exportBackup(db),dbDefault()).completedSessions)===JSON.stringify(db.completedSessions);
      const current=Engagement.programmeWeeks(db,Date.parse('2027-01-23T15:00:00Z')).current;
      dbSave(db);App.closeWorkout();App.showScreen('program');
      return {recommendation,carried:[carried.weight,carried.reps,carried.completed],noFalseIncrease,advice,roundTrip,weekComplete:current.complete,weekCount:current.count};
    });
    assert.equal(progressionResults.recommendation,1);
    assert.deepEqual(progressionResults.carried,[10,10,false]);
    assert(progressionResults.noFalseIncrease);
    assert.match(progressionResults.advice,/smallest available load increase/);
    assert(progressionResults.roundTrip);
    assert.equal(progressionResults.weekComplete,true);
    assert.equal(progressionResults.weekCount,3);
    for(const width of [320,390,600]){
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    }
    assert.equal(await page.locator('.prog-card').count(),4);
    assert.equal(await page.locator('.prog-card button').count(),4);
    assert.deepEqual(errors,[]);
    console.log('Passed: named free-choice workouts, exact prescriptions, legacy active/history migration, independent load estimates, exact prefill, no false PR, unilateral timers, bodyweight, warm-ups, substitutions, import/export and mobile widths.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
