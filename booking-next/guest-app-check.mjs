// Loaded only when the secure payment option is enabled and requested. The
// public Firebase and reCAPTCHA site keys are not server credentials.
const project='lake-house-dalarna-cleaning';
const origins=new Set(['https://lakehousedalarna.com','https://www.lakehousedalarna.com']);
export function makeGuestTokenProvider({webConfig,siteKey,provider,origin=location.origin,loadApp=()=>import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),loadAppCheck=()=>import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js')}){
 if(!origins.has(origin)||webConfig?.projectId!==project||!/^1:41899399161:web:[a-f0-9]+$/i.test(webConfig.appId||'')||!/^AIza[A-Za-z0-9_-]{20,}$/.test(webConfig.apiKey||'')||!/^6[A-Za-z0-9_-]{20,}$/.test(siteKey||'')||!['enterprise','v3'].includes(provider))throw Error('Secure booking verification not configured');
 let ready;
 async function setup(){
  const [a,c]=await Promise.all([loadApp(),loadAppCheck()]);
  const existing=a.getApps().find(x=>x.name==='lakehouse-guest-booking');
  if(existing&&existing.options.appId!==webConfig.appId)throw Error('Unexpected app');
  const app=existing||a.initializeApp(webConfig,'lakehouse-guest-booking');
  const Provider=provider==='enterprise'?c.ReCaptchaEnterpriseProvider:c.ReCaptchaV3Provider;
  const check=c.initializeAppCheck(app,{provider:new Provider(siteKey),isTokenAutoRefreshEnabled:false});
  return {check,getToken:c.getToken};
 }
 return async()=>{
  if(!ready)ready=setup().catch(e=>{ready=undefined;throw e;});
  const {check,getToken}=await ready;
  const token=(await getToken(check,false)).token;
  if(typeof token!=='string'||token.length>8192||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))throw Error('Verification unavailable');
  return token;
 };
}
