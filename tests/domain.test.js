import test from 'node:test';
import assert from 'node:assert/strict';
import {canEdit, destination, taskList, validDay} from '../src/domain.js';
test('only admins edit, including legacy lead accounts',()=>{assert.equal(canEdit({role:'lead',teamId:1},{teamId:1}),false);assert.equal(canEdit({role:'lead',teamId:1},{teamId:2}),false);assert.equal(canEdit({role:'viewer',teamId:1},{teamId:1}),false);assert.equal(canEdit({role:'admin'},{teamId:2}),true);});
test('category editors edit only their categories',()=>{assert.equal(canEdit({role:'viewer',editSections:['QA']},{section:'QA'}),true);assert.equal(canEdit({role:'viewer',editSections:['QA']},{section:'Devs'}),false);assert.equal(canEdit({role:'viewer'},{section:'QA'}),false);});
test('task counting excludes leave and unassigned values',()=>assert.deepEqual(taskList('AWS / ClickHouse + AWS\nLeave / -'),['AWS','ClickHouse']));
test('matching assignment moves a fifth person to the four-person team',()=>{const people=Array.from({length:5},(_,i)=>({id:i+1,teamId:i<4?1:2,section:'Devs'}));const values=Object.fromEntries(people.slice(0,4).map(m=>[`${m.id}:2026-11-05`,'Z']));assert.equal(destination(people,values,people[4],'2026-11-05','z'),1);});
test('ties, other sections and leave do not cause moves',()=>{const people=[{id:1,teamId:1,section:'Devs'},{id:2,teamId:2,section:'Devs'},{id:3,teamId:3,section:'Devs'},{id:4,teamId:4,section:'QA'}];const values={'1:d':'Z','2:d':'Z','4:d':'Q'};assert.equal(destination(people,values,people[2],'d','Z'),3);assert.equal(destination(people,values,people[2],'d','Q'),3);assert.equal(destination(people,values,people[2],'d','Leave'),3);});

test('dates must be real calendar days',()=>{assert.equal(validDay('2026-02-30'),false);assert.equal(validDay('2024-02-29'),true);assert.equal(validDay('2026-02-29'),false);assert.equal(validDay('2026-11-05'),true);});
