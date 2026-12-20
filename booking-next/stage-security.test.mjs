import test from 'node:test';
import assert from 'node:assert/strict';
import { assertStageTarget, assertStageFirestore, verifyStageIdentity, STAGE_PROJECT, STAGE_DATABASE } from './stage-config.mjs';
import { FirestoreStageStore } from './firestore-store.mjs';
test('named stage database required; rejects default and every unknown project/database',()=>{
  assert.doesNotThrow(()=>assertStageTarget(STAGE_PROJECT,STAGE_DATABASE));
  for(const [p,d] of [[STAGE_PROJECT,'(default)'],[STAGE_PROJECT,'other'],[STAGE_PROJECT,undefined],['unknown',STAGE_DATABASE]]){
    assert.throws(()=>assertStageTarget(p,d));
    assert.throws(()=>new FirestoreStageStore({db:{databaseId:d},projectId:p}));
  }
  assert.throws(()=>assertStageFirestore({databaseId:STAGE_DATABASE,projectId:'wrong'},STAGE_PROJECT));
});
test('test access requires exact authorized verified owner and recent authentication',()=>{
  const now=Date.now(),i={uid:'owner123',email_verified:true,auth_time:Math.floor(now/1000)};
  assert.equal(verifyStageIdentity(i,'owner123',now),true);
  assert.equal(verifyStageIdentity(i,'another',now),false);
  assert.equal(verifyStageIdentity(i,'',now),false);
  assert.equal(verifyStageIdentity({...i,email_verified:false},'owner123',now),false);
  assert.equal(verifyStageIdentity({...i,auth_time:i.auth_time-3601},'owner123',now),false);
});
