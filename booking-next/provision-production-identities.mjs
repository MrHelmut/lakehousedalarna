// Operator-only provisioning. Run once from authorized Google Cloud Shell.
// NEVER include in a deployed function. No password, credential or token is
// emitted or written to disk. New credentials travel by stdin to Secret Manager.
import {execFileSync,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
const project='lake-house-dalarna-cleaning';
const specs=[
 {uid:'booking-next-prod-backend-20261221',claim:'booking_backend',email:'booking-next-backend@lakehousedalarna.invalid',sa:'booking-live-payment',secret:'booking-next-live-backend-credential'},
 {uid:'booking-next-prod-mailer-20261221',claim:'booking_mailer',email:'booking-next-mailer@lakehousedalarna.invalid',sa:'booking-live-mail',secret:'booking-next-live-mailer-credential'}
];
let step='initial guard';
function cli(args,input){const result=spawnSync('gcloud',[...args,'--project',project,'--quiet'],{input,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:60000,maxBuffer:4*1024*1024});if(result.status!==0)throw Error('gcloud command failed');return result.stdout;}
const json=args=>JSON.parse(cli([...args,'--format=json']));
const access=()=>execFileSync('gcloud',['auth','print-access-token','--quiet'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000}).trim();
async function absent(auth,kind,value){try{if(kind==='uid')await auth.getUser(value);else await auth.getUserByEmail(value);}catch(e){if(e.code==='auth/user-not-found')return;throw Error('Cannot verify Firebase Auth absence');}throw Error('Existing identity found; stop without updating it');}
try{
 if(process.env.BOOKING_PROVISION_CONFIRM!=='create-two-scoped-identities-only'||execFileSync('gcloud',['config','get-value','project'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()!==project)throw Error('Wrong project or missing operator confirmation');
 const admin=initializeApp({projectId:project,credential:{getAccessToken:async()=>({access_token:access(),expires_in:3000})}});
 const auth=getAuth(admin);
 step='check exact names are unused';
 const saRows=json(['iam','service-accounts','list']);const secretRows=json(['secrets','list']);
 for(const s of specs){
  if(saRows.some(a=>a.email===s.sa+'@'+project+'.iam.gserviceaccount.com')||secretRows.some(a=>a.name?.split('/').pop()===s.secret))throw Error('Existing resource found');
  await absent(auth,'uid',s.uid);await absent(auth,'email',s.email);
 }
 console.log('PASS exact resource names unused');
 for(const s of specs){
  step='create scoped runtime '+s.sa;
  cli(['iam','service-accounts','create',s.sa,'--display-name','Lake House Dalarna scoped '+s.claim]);
  const member='serviceAccount:'+s.sa+'@'+project+'.iam.gserviceaccount.com';
  step='create separate secret '+s.secret;
  const password=randomBytes(48).toString('base64url');
  cli(['secrets','create',s.secret,'--replication-policy=user-managed','--locations=europe-north1','--data-file=-'],JSON.stringify({uid:s.uid,email:s.email,password}));
  step='create Firebase Auth identity '+s.uid;
  const u=await auth.createUser({uid:s.uid,email:s.email,password,emailVerified:false,disabled:false});
  if(u.uid!==s.uid)throw Error('Unexpected identity');
  await auth.setCustomUserClaims(s.uid,{[s.claim]:true});
  const verified=await auth.getUser(s.uid);if(verified.disabled||verified.emailVerified||verified.email!==s.email||Object.keys(verified.customClaims||{}).length!==1||verified.customClaims[s.claim]!==true)throw Error('Unexpected identity claim');
  step='grant only own secret '+s.secret;
  cli(['secrets','add-iam-policy-binding',s.secret,'--member',member,'--role','roles/secretmanager.secretAccessor','--condition=None']);
  const policy=json(['secrets','get-iam-policy',s.secret]);
  if(policy.bindings?.length!==1||policy.bindings[0].role!=='roles/secretmanager.secretAccessor'||policy.bindings[0].members?.length!==1||policy.bindings[0].members[0]!==member||policy.bindings[0].condition)throw Error('Unexpected secret-level access');
  console.log('PASS '+s.claim+' identity, own secret and exact claim');
 }
 step='verify no project-wide IAM role granted';
 const policy=json(['projects','get-iam-policy',project]);
 for(const s of specs){const member='serviceAccount:'+s.sa+'@'+project+'.iam.gserviceaccount.com';if(policy.bindings?.some(b=>b.members?.includes(member)))throw Error('Unexpected broad project access');}
 console.log('PASS neither runtime has a project-wide role');
 console.log('IDENTITIES PROVISIONED; production Firestore rules and web launch remain unchanged');
}catch{console.error('STOP at '+step+'; inspect resource existence before any retry; no credential printed');process.exitCode=1;}
