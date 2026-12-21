// Allow only methods that Stripe documents as supporting separate authorization
// and capture. Additional methods remain opt-in in the test adapter only.
const supported=new Set(['card','klarna','paypal']);
const twoDays=48*3600000;
export function checkoutMethods(methods){
 if(!Array.isArray(methods)||!methods.length||methods.length>3||new Set(methods).size!==methods.length||methods.some(m=>!supported.has(m)))throw Error('Unsupported authorization payment method');
 return Object.fromEntries(methods.map((m,i)=>['payment_method_types['+i+']',m]));
}
export function authorizationWindow(intent,allowed){
 const method=intent.latest_charge?.payment_method_details?.type;
 const charge=intent.latest_charge;
 if(intent.status!=='requires_capture')return {method};
 if(!allowed.includes(method)||!Number.isSafeInteger(charge?.created)||charge.created<=0||charge.captured!==false||charge.amount!==intent.amount||charge.currency!==intent.currency||charge.payment_intent!==intent.id||charge.livemode!==intent.livemode||intent.amount_received!==0||intent.amount_capturable!==intent.amount||intent.capture_method!=='manual')throw Error('Authorization not verified');
 const authorizedAt=charge.created*1000;
 // Card has a provider-issued expiry. Klarna and PayPal do not supply this
 // card-only field. Use an internal 48h safety cutoff (not a provider guarantee),
 // shorter than Stripe's documented windows, with the separate 24h owner limit.
 const captureBefore=method==='card'&&Number.isSafeInteger(charge.payment_method_details.card?.capture_before)?charge.payment_method_details.card.capture_before*1000:method!=='card'?authorizedAt+twoDays:NaN;
 if(!Number.isFinite(captureBefore)||captureBefore<=authorizedAt)throw Error('Authorization window not verified');
 return {method,authorizedAt,captureBefore};
}
