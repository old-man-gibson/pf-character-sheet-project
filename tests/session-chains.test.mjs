import assert from 'node:assert/strict';
import { Character } from '../app/js/model.js';
import { blankDocument } from '../app/js/convert.js';
import { useSessionAction,sessionState,advanceTurn } from '../app/js/model/session.js';
import { effectiveAction } from '../app/js/model/action-features.js';
import { executeChainAction,followupChoices,previewChainUse,dismissFollowup,unfold,chainTargets } from '../app/js/model/session-chains.js';
import { timeLeftText } from '../app/js/model/trackers.js';
import { sessionRollSpec } from '../app/js/model/session-rolls.js';
import { rollText } from '../app/js/roll20.js';
import { renderSessionBoard } from '../app/js/ui/panels/session.js';
// A follow-up offered after the Use, as a link was before routines.
const link = l => ({id:'l1',after:'',when:'after',...l});
const m = new Character(blankDocument({name:'Chains',level:5}));
m.trackers.push({id:'power',name:'Power',current:0,max:8,maxFormula:'8',min:0,minFormula:'0',source:'player'});
m.set('progression.actionFeatures', [{id:'music',className:'Warlord',title:'Infernal Musician',type:'standard',resource:'power',cost:'1',damageFormula:'2d6',steps:[link({target:'card:totems',action:'free',note:'Granted by a feat',required:false})]},
  {id:'finish',className:'Warlord',title:'Finish',type:'swift',steps:[]}]);
m.set('session.cards',[
  {id:'music-card',source:'class-feature:music',type:'standard'},
  {id:'totems',kind:'choice',title:'Totems',type:'standard'},
  {id:'fire',title:'Fire totem',type:'standard',groupId:'totems',resource:'power',cost:'2',steps:[link({target:'feature:finish',action:'free',required:true})]},
  {id:'ice',title:'Ice totem',type:'standard',groupId:'totems',resource:'power',cost:'3'}]);
const card = id=>m.data.session.cards.find(c=>c.id===id);
assert.equal(effectiveAction(m,card('music-card')).damageFormula,'2d6');
m.set('progression.actionFeatures.0.damageFormula','3d6');
assert.equal(effectiveAction(m,card('music-card')).damageFormula,'3d6','source updates shortcut');
assert.equal(useSessionAction(m,card('music-card')),'');
assert.equal(m.trackers.find(t=>t.id==='power').current,1);
assert.equal(m.data.session.spent.standard,1);
assert.match(useSessionAction(m,{type:'free'}),/pending chain/);
let p = m.data.session.pendingFollowups[0];
assert.equal(followupChoices(m,p).length,2);
assert.equal(previewChainUse(m,card('fire'),p.id).error,'');
assert.equal(executeChainAction(m,card('fire'),p.id),'');
assert.equal(m.trackers.find(t=>t.id==='power').current,3,'free action retains resource cost');
assert.equal(card('fire').type,'standard','override is not permanent');
assert.equal(m.data.session.spent.standard,1);
assert.equal(m.data.session.cards.find(c=>c.id==='totems').selectedId,'fire');
p = m.data.session.pendingFollowups[0];
assert.equal(dismissFollowup(m,p.id),false,'required link cannot skip');
const saved = new Character(JSON.parse(JSON.stringify(m.toJSON())));
assert.deepEqual(sessionState(saved),sessionState(m));
const turn = m.data.session.turn;
advanceTurn(m,true); assert.equal(m.data.session.turn,turn,'pending chain blocks next turn');
assert.equal(executeChainAction(m,followupChoices(m,p)[0],p.id),'');
assert.equal(m.data.session.pendingFollowups.length,0);
m.undo(); assert.equal(m.data.session.pendingFollowups.length,1,'undo restores consumed offer');
m.undo(); assert.equal(m.trackers.find(t=>t.id==='power').current,1,'undo restores followup resource cost');
p=m.data.session.pendingFollowups[0];
assert.equal(dismissFollowup(m,p.id),true);
advanceTurn(m,true);
m.set('progression.actionFeatures.0.steps',[link({target:'card:music-card',action:'free'})]);
assert.equal(useSessionAction(m,card('music-card')),'');
p=m.data.session.pendingFollowups[0];
assert.match(previewChainUse(m,card('music-card'),p.id).error,/Cycle/);
const before=m.trackers.find(t=>t.id==='power').current;
assert.match(executeChainAction(m,card('music-card'),p.id),/Cycle/);
assert.equal(m.trackers.find(t=>t.id==='power').current,before);
assert.ok(renderSessionBoard(m).includes('Cycle stopped'));
m.set('session.pendingFollowups',[]);advanceTurn(m,true);
m.set('progression.actionFeatures.0.steps',[link({target:'card:ice',action:'free',waiveResource:true})]);
useSessionAction(m,card('music-card'));p=m.data.session.pendingFollowups[0];
const cost=m.trackers.find(t=>t.id==='power').current;
assert.equal(executeChainAction(m,card('ice'),p.id),'');assert.equal(m.trackers.find(t=>t.id==='power').current,cost);
assert.ok(renderSessionBoard(m).includes('session-width-2'),'linked cards grow automatically');
console.log('Ability chains: class sources, multi-step groups, one-use overrides, resources, undo, cycles and persistence passed');

// A blender's full attack is one card whose `then` steps run with it: two
// claws (the second at -5) and a kinetic blast, Rend on a claw's hit, and a
// free blast on Rend's crit.
{
  const r = new Character(blankDocument({name:'Blender',level:8}));
  r.trackers.push({id:'burn',name:'Burn',current:0,max:10,maxFormula:'10',min:0,minFormula:'0',source:'player'});
  const step = (id,after,when,target,more={}) => ({id,after,when,target,...more});
  r.set('session.cards',[
    {id:'claw',title:'Claw',type:'standard',attackFormula:'10',damageFormula:'1d6+4'},
    {id:'blast',title:'Kinetic blast',type:'standard',attackFormula:'12',damageFormula:'4d6',resource:'burn',cost:'1'},
    {id:'rend',title:'Rend',type:'standard',damageFormula:'2d6+6'},
    {id:'full',title:'Full attack',type:'full',steps:[
      step('a','','then','card:claw'), step('b','','then','card:claw',{attackModifier:'-5'}), step('c','','then','card:blast'),
      step('d','a','hit','card:rend',{action:'free'}), step('e','d','crit','card:blast',{action:'free',waiveResource:true})]}]);
  const card = id=>r.data.session.cards.find(c=>c.id===id), index = id=>r.data.session.cards.indexOf(card(id));
  const run = unfold(r,card('full'));
  assert.deepEqual(run.parts.map(p=>p.title),['Full attack','Claw','Claw','Kinetic blast'],'then steps run in order, the same card twice');
  assert.deepEqual(run.offers.map(o=>[o.step.id,o.from]),[['d','Claw']],'a branch is offered after the step it hangs from');

  const lines = rollText(sessionRollSpec(r,`${index('full')}:routine`),'template').split('\n');
  assert.equal(lines.length,4,'a message per step with rolls, then the branches');
  assert.match(lines[1],/1d20\+5\]\]/,'the second claw takes its own modifier');
  assert.match(lines[3],/\{\{On a hit after Claw=\[Rend\]\(!%NEWLINE%/,'Rend is a button under the claw');
  assert.match(lines[3],/\{\{On a crit after Rend=\[Kinetic blast\]\(!%NEWLINE%/,'and a branch of a branch joins the same card');
  assert.match(renderSessionBoard(r),/data-roll="session\|3:routine"/,'the card offers the routine copy');

  // Two steps that each fit can still overdraw a resource together; then nothing is spent.
  r.data.session.cards[3].steps.push(step('c2','','then','card:blast'));
  r.trackers.find(t=>t.id==='burn').current = 9;
  assert.match(useSessionAction(r,card('full')),/Not enough Burn/);
  assert.equal(r.trackers.find(t=>t.id==='burn').current,9);
  assert.equal(r.data.session.spent?.standard || 0,0,'and no action either');
  r.data.session.cards[3].steps.pop();

  assert.equal(useSessionAction(r,card('full')),'');
  assert.equal(r.trackers.find(t=>t.id==='burn').current,10,'the blast step pays its burn');
  assert.deepEqual([r.data.session.spent.standard,r.data.session.spent.move],[1,1],'under the card’s one full-round action');
  let p = r.data.session.pendingFollowups[0];
  assert.deepEqual([p.when,p.from],['hit','Claw']);
  assert.equal(executeChainAction(r,followupChoices(r,p)[0],p.id),'');
  p = r.data.session.pendingFollowups[0];
  assert.deepEqual([p.when,p.from,p.step],['crit','Rend','e'],'Rend brings the step under it');
  assert.equal(executeChainAction(r,followupChoices(r,p)[0],p.id),'','the waived blast needs no burn');
  assert.equal(r.trackers.find(t=>t.id==='burn').current,10);
  assert.equal(r.data.session.pendingFollowups.length,0);

  // A `then` step that leads back to its own card stops before anything is spent.
  r.set('session.cards.0.steps',[step('x','','then','card:full')]);
  advanceTurn(r,true);
  assert.match(previewChainUse(r,card('full')).error,/Cycle/);
  assert.match(useSessionAction(r,card('full')),/Cycle/);
  assert.equal(r.data.session.spent.standard || 0,0);
}

// Links saved before routines load as `after` steps, the same on every load.
{
  const doc = blankDocument({name:'Old links',level:3});
  doc.progression = {...doc.progression, actionFeatures:[{id:'f',className:'Monk',title:'Strike',type:'standard',links:[{target:'card:x',action:'free',required:true,note:'Feat'}]}]};
  doc.session = {cards:[{id:'x',title:'X',type:'standard',links:[{target:'feature:f'}]},{id:'y',title:'Y',type:'standard'}]};
  const old = new Character(doc);
  assert.deepEqual(old.data.progression.actionFeatures[0].steps.map(s=>[s.id,s.after,s.when,s.target,s.action,s.required,s.note]),[['link1','','after','card:x','free',true,'Feat']]);
  assert.equal('links' in old.data.session.cards[0],false);
  assert.equal(old.data.session.cards[0].steps[0].target,'feature:f');
  assert.equal('steps' in old.data.session.cards[1],false,'a card that had no links gains nothing');
  assert.deepEqual(new Character(JSON.parse(JSON.stringify(old.toJSON()))).toJSON(),old.toJSON());
}
// A buff as a step: the Use switches it and starts its duration, combat's end
// stops the ones that last until then, and time runs the rest out.
{
  const b = new Character(blankDocument({name:'Buffer',level:5}));
  const buff = o => ({name:'',on:false,type:'',lasts:'',duration:'',unit:'rounds',rounds:'',attack:0,damage:0,ac:0,saves:0,skills:0,initiative:0,note:'',bonuses:[],...o});
  b.data.buffs = [buff({name:'Haste',lasts:'time',duration:'level',attack:1}), buff({name:'Rage',lasts:'combat'}),
    buff({name:'Afterglow',lasts:'after',duration:1,unit:'minutes'}), buff({name:'Stance'}), buff({name:'Twin'}), buff({name:'Twin'})];
  b.recompute();
  const step = (id,when,target,more={}) => ({id,after:'',when,target,...more});
  b.set('session.cards',[
    {id:'cast',title:'Cast',type:'standard',steps:[step('a','then','buff:Haste'),step('b','then','buff:Rage'),step('c','then','buff:Afterglow'),step('d','after','buff:Stance')]},
    {id:'calm',title:'Calm',type:'free',steps:[step('e','then','buff:Rage',{buffOff:true})]},
    {id:'lost',title:'Lost',type:'free',steps:[step('f','then','buff:Gone')]}]);
  const card = id => b.data.session.cards.find(c=>c.id===id);
  const state = () => b.data.buffs.slice(0,4).map(x=>[x.on,x.rounds || 0,!!x.held]);
  assert.deepEqual(chainTargets(b).filter(t=>t.group==='Buffs').map(t=>t.key),['buff:Haste','buff:Rage','buff:Afterglow','buff:Stance'],'a name two buffs share is not offered');
  assert.deepEqual(unfold(b,card('cast')).parts.map(p=>p.title),['Cast','Haste','Rage','Afterglow']);
  assert.equal(unfold(b,card('calm')).parts[1].title,'End Rage');
  assert.match(useSessionAction(b,card('lost')),/missing/,'a step naming no buff stops the Use');
  b.clearUndo();
  assert.equal(useSessionAction(b,card('cast')),'');
  assert.deepEqual(state(),[[true,5,false],[true,0,false],[true,10,true],[false,0,false]],'the duration is worked out at the Use');
  assert.equal(b.data.session.spent.standard,1,'a buff step costs no action of its own');
  assert.equal(b.conditionState.delta.melee,1);
  let p = b.data.session.pendingFollowups[0];
  assert.equal(executeChainAction(b,followupChoices(b,p)[0],p.id),'','a buff offered afterwards is a free follow-up');
  assert.equal(b.data.buffs[3].on,true);
  advanceTurn(b,true);
  assert.deepEqual(state().slice(0,3),[[true,4,false],[true,0,false],[true,10,true]],'a buff waiting for combat to end does not count');
  b.endCombat();
  assert.deepEqual(state().slice(0,3),[[true,4,false],[false,0,false],[true,10,false]]);
  assert.deepEqual([b.playActions[0].label,b.data.session.turn],['End combat, Rage ended',1]);
  b.passTime(10,'1 minute passes');
  assert.deepEqual(state().slice(0,3).map(x=>x[0]),[false,false,false]);
  assert.equal(b.playActions[0].label,'1 minute passes, Haste and Afterglow ended');
  b.undo(); b.undo();
  assert.deepEqual(state().slice(0,3),[[true,4,false],[true,0,false],[true,10,true]],'undo puts the combat back');
  assert.equal(useSessionAction(b,card('calm')),'');
  assert.equal(b.data.buffs[1].on,false,'a step can turn a buff off');
  // The tick box is the same switch, and an edit to the duration starts a buff that is on over.
  b.switchBuff(0,false); b.switchBuff(0,true);
  assert.deepEqual([b.data.buffs[0].rounds,b.playActions[0].label],[5,'Haste on']);
  b.setBuffDuration(0,'unit','minutes');
  assert.equal(b.data.buffs[0].rounds,50);
  b.setBuffDuration(0,'lasts','');
  assert.deepEqual([b.data.buffs[0].on,b.data.buffs[0].rounds],[true,'']);
  assert.deepEqual([timeLeftText(3),timeLeftText(14),timeLeftText(600),timeLeftText(905)],['3 rounds','1 min 4 rounds','1 hr','1 hr 30 min']);
  assert.ok(renderSessionBoard(b).includes('data-session-command="combat-end"'));
  assert.equal(sessionRollSpec(b,'0:routine')?.parts.length || 0,0,'a buff step copies no roll');
}
// The editor: one card at a time shows its fields, each section closed on a
// line that says what it holds, and one control per action type adds a card.
{
  const b = new Character(blankDocument({name:'Builder',level:3}));
  b.data.buffs = [{name:'Haste',on:false,type:'',lasts:'time',duration:'3',unit:'rounds',rounds:'',attack:1,damage:0,ac:0,saves:0,skills:0,initiative:0,note:'',bonuses:[]}];
  b.recompute();
  b.set('session.cards',[{id:'cast',title:'Cast',type:'standard',attackFormula:'5',steps:[{id:'a',after:'',when:'then',target:'buff:Haste'}]},
    {id:'plain',title:'Plain',type:'standard'}]);
  let html = renderSessionBoard(b);
  assert.ok(!html.includes('class="session-editor"'),'a card shows no editor until Edit');
  assert.equal(html.match(/data-session-command="edit"/g).length,2);
  assert.equal(html.match(/<option value="!blank">/g).length,html.match(/data-session-shortcut=/g).length,'each action type has one add control');
  b.set('session.folded',{'editor:0':false});
  html = renderSessionBoard(b);
  assert.equal(html.match(/class="session-editor"/g).length,1);
  const readout = name => html.match(new RegExp(`data-session-fold="sec:0:${name}"[^>]*><summary>[^<]*<small>(.*?)</small>`))?.[1];
  assert.deepEqual(['rolls','details','cost','routine','layout'].map(readout),['Attack +5','None','None','1 step','Automatic width · standalone']);
  assert.ok(!/data-session-fold="sec:0:\w+"\s+open/.test(html),'sections start closed');
  assert.ok(html.includes('<option value="buff:+">New buff</option>'),'a step can make its buff');
  assert.ok(html.includes('data-item="buffs|0|lasts"') && html.includes('data-item="buffs|0|duration"'),'a step that turns a buff on shows how long it lasts');
  b.set('session.cards.0.steps.0.buffOff',true);
  assert.ok(!renderSessionBoard(b).includes('data-item="buffs|0|lasts"'),'and one that turns it off does not');
}
console.log('Routines: then steps, shared costs, nested branches, the Roll20 copy, cycles, buff steps and the links migration passed');
