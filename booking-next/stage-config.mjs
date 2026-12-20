// Explicit resource boundary. Never derive the database path from a request.
export const STAGE_PROJECT='lake-house-dalarna-cleaning';
export const STAGE_DATABASE='booking-next-test';
export const STAGE_RUNTIME='booking-next-test-runtime@lake-house-dalarna-cleaning.iam.gserviceaccount.com';
export function assertStageTarget(projectId,databaseId){
  if(projectId!==STAGE_PROJECT||databaseId!==STAGE_DATABASE)throw Error('Refusing to access production or unknown database');
}
export function assertStageFirestore(db,projectId){
  assertStageTarget(projectId,db?.databaseId);
  if(db.projectId&&db.projectId!==projectId)throw Error('Wrong Firestore client project');
  return db;
}
export function verifyStageIdentity(identity,expectedUid,now=Date.now()){
  return typeof expectedUid==='string'&&expectedUid.length>0&&identity?.uid===expectedUid&&
    identity.email_verified===true&&Number.isFinite(identity.auth_time)&&identity.auth_time*1000<=now+300000&&
    now-identity.auth_time*1000<=3600000;
}
