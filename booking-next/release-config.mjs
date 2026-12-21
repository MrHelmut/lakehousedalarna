// Public browser configuration only. No Stripe, Resend or webhook credentials.
// Staged release: only the authenticated owner panel is visible; guest payment remains off.
export const bookingRelease=Object.freeze({enabled:false,ownerEnabled:true,mode:'live',endpoint:'https://booking-next-live-api-sdvyrnxm5a-lz.a.run.app',termsVersion:'lhd-2026-12-21-v1',termsUrl:'/booking-next/booking-terms-2026-12-21-v1.html'});
const firebaseConfig=Object.freeze({apiKey:'AIzaSyCXjesiwfT0cainqK6caLsbbW343Yj7zw0',appId:'1:41899399161:web:efba6f8976137ced874f28',authDomain:'lake-house-dalarna-cleaning.firebaseapp.com',messagingSenderId:'41899399161',projectId:'lake-house-dalarna-cleaning'});
const siteKey='6LduYE0uAAAAAElBOESWysTgEW7j5s8-vXNAx_yI';
let appCheckPromise;
export async function getBookingAppCheckToken(forceRefresh=false){
 if(!['https://lakehousedalarna.com','https://www.lakehousedalarna.com'].includes(location.origin))throw Error('Booking origin not permitted');
 if(!appCheckPromise)appCheckPromise=(async()=>{
  const [{initializeApp},{initializeAppCheck,ReCaptchaEnterpriseProvider,getToken}]=await Promise.all([import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js'),import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js')]);
  const app=initializeApp(firebaseConfig,'lake-house-dalarna-booking');
  const check=initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(siteKey),isTokenAutoRefreshEnabled:false});
  return {check,getToken};
 })().catch(err=>{appCheckPromise=undefined;throw err;});
 const {check,getToken}=await appCheckPromise;const result=await getToken(check,forceRefresh===true);if(!result?.token)throw Error('Booking verification unavailable');return result.token;
}
