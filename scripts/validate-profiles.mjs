import assert from 'node:assert/strict';
import {parseProfiles,profileInitial,profileKey} from '../app/profile-model.ts';
const alice={id:'alice-id',displayName:'Alice',kind:'local',createdAt:'2026-01-01T00:00:00Z'};
const registry={version:1,activeId:alice.id,legacyOwnerId:alice.id,profiles:[alice]};
assert.deepEqual(parseProfiles(JSON.stringify(registry)),registry);
for(const value of [null,{}, {...registry,version:2},{...registry,activeId:'missing'},
 {...registry,legacyOwnerId:'missing'},{...registry,profiles:[alice,alice]},
 {...registry,profiles:[{...alice,kind:'authenticated'}]},
 {...registry,profiles:[{...alice,displayName:'a'.repeat(41)}]},
 {...registry,profiles:[{...alice,id:'../wrong'}]}])assert.equal(parseProfiles(JSON.stringify(value)),null);
assert.equal(parseProfiles('{broken'),null);
assert.notEqual(profileKey('alice-id','human-atlas.learning.v1'),profileKey('bob-id','human-atlas.learning.v1'));
assert.throws(()=>profileKey('../wrong','human-atlas.learning.v1'));
for(const [name,expected] of [['Dr. Riya','R'],['dr riya','R'],['Prof. Dr. Anil','A'],['Professor Meera','M'],['Mrs. Kaur','K'],['Drew','D'],['Dr.','D'],['Dr. ','D'],['  asha ','A'],['','G'],['   ','G'],['Élodie','É'],['小林','小'],['😀 Joy','😀']])
 assert.equal(profileInitial(name),expected,`initial for ${JSON.stringify(name)}`);
console.log('Profile schema, corrupt metadata, local identity type and namespace isolation and honorific-aware initials passed.');
