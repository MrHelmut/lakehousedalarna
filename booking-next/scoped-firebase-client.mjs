// Server uses the client SDK deliberately: Firestore Security Rules, not a
// database IAM role, enforce the narrow booking/mailer permissions.
import {initializeApp,deleteApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,signInWithEmailAndPassword} from 'firebase/auth';
import {getFirestore,terminate,doc,collection,query,where,limit,getDocsFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
const project='lake-house-dalarna-cleaning';
export async function connectScopedFirebase({webConfig,credential,expectedUid,claim,appName}){
 if(webConfig?.projectId!==project||!/^1:41899399161:web:[a-f0-9]+$/i.test(webConfig.appId||'')||!/^AIza[A-Za-z0-9_-]{20,}$/.test(webConfig.apiKey||'')||!['booking_backend','booking_mailer'].includes(claim)||credential?.uid!==expectedUid||typeof credential.email!=='string'||!credential.email.endsWith('@lakehousedalarna.invalid')||typeof credential.password!=='string'||credential.password.length<40||!['booking-production-payment','booking-production-mail'].includes(appName))throw Error('Explicit scoped Firebase configuration required');
 const app=initializeApp(webConfig,appName);let db;
 try{
  const auth=initializeAuth(app,{persistence:inMemoryPersistence});
  const login=await signInWithEmailAndPassword(auth,credential.email,credential.password);
  const token=await login.user.getIdTokenResult();
  if(login.user.uid!==expectedUid||token.claims.sub!==expectedUid||token.claims.aud!==project||token.claims[claim]!==true||token.claims[claim==='booking_backend'?'booking_mailer':'booking_backend']===true)throw Error('Scoped Firebase identity not verified');
  db=getFirestore(app);
  return {db,auth,doc,collection,query,where,limit,getDocsFromServer,runTransaction,serverTimestamp,dispose:async()=>{await terminate(db).catch(()=>{});await deleteApp(app).catch(()=>{});}};
 }catch{
  if(db)await terminate(db).catch(()=>{});
  await deleteApp(app).catch(()=>{});
  throw Error('Scoped Firebase login unavailable');
 }
}
