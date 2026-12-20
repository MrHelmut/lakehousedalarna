// Release candidate: a verified, recent Firebase login AND the exact existing
// owner UID AND the existing members/{uid} role. Uses the user's ID token for
// account/role lookups, never a service account with general database access.
const PROJECT='lake-house-dalarna-cleaning';
const validUid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const bearer=h=>typeof h==='string'&&h.length<=8192&&/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(h)?h.slice(7):null;
export function makeVerifiedOwnerAuth({auth,expectedUid,webApiKey,fetcher=fetch,now=()=>Date.now()}){
  if(!auth||typeof auth.verifyIdToken!=='function'||!validUid(expectedUid)||!/^AIza[A-Za-z0-9_-]{20,}$/.test(webApiKey||''))throw Error('Explicit owner identity configuration required');
  return async headers=>{
    try{
      const token=bearer(headers?.authorization);if(!token)return null;
      // SDK performs actual public-key signature, expiration and project verification.
      // No request payload or token claims alone are used to authorize an owner.
      const id=await auth.verifyIdToken(token);
      if(id.uid!==expectedUid||id.sub!==expectedUid||id.aud!==PROJECT||id.iss!=='https://securetoken.google.com/'+PROJECT||
         id.email_verified!==true||!Number.isInteger(id.auth_time)||id.auth_time*1000>now()+300000||
         now()-id.auth_time*1000>3600000||!Number.isInteger(id.exp)||id.exp*1000<=now())return null;
      // Confirm the current account has not been disabled or invalidated. This is
      // an account-self lookup, not an administrative list or user-management grant.
      const account=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(webApiKey),{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},
        body:JSON.stringify({idToken:token})
      });
      if(!account.ok)return null;
      const body=await account.json(),u=body?.users?.length===1?body.users[0]:null;
      const validSince=typeof u?.validSince==='string'&&/^\d+$/.test(u.validSince)?Number(u.validSince):u?.validSince;
      if(!u||u.localId!==expectedUid||u.emailVerified!==true||u.disabled===true||!Number.isInteger(validSince)||validSince>id.auth_time)return null;
      const member=await fetcher('https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/members/'+encodeURIComponent(expectedUid),{
        headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'
      });
      if(!member.ok)return null;
      const m=await member.json();
      if(m?.fields?.active?.booleanValue!==true||m?.fields?.role?.stringValue!=='owner'||m.name!=='projects/'+PROJECT+'/databases/(default)/documents/members/'+expectedUid)return null;
      return {uid:expectedUid,role:'owner'};
    }catch{return null;}
  };
}

