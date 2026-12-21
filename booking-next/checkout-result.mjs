const labels={
 en:{return:['Payment step completed?','If you completed the payment authorization, the host now has up to 24 hours to review your request. Your booking is not confirmed until you receive a confirmation email.','Back to Lake House Dalarna'],cancel:['Payment step interrupted','Your booking is not confirmed. If you did authorize a payment, the host will review its status. Otherwise you can return and send an ordinary enquiry.','Back to Lake House Dalarna']},
 sv:{return:['Betalningssteget klart?','Om du slutf\u00f6rde betalningsreservationen har v\u00e4rden nu upp till 24 timmar att granska din f\u00f6rfr\u00e5gan. Bokningen \u00e4r inte bekr\u00e4ftad f\u00f6rr\u00e4n du f\u00e5r ett bekr\u00e4ftelsemejl.','Tillbaka till Lake House Dalarna'],cancel:['Betalningssteget avbr\u00f6ts','Bokningen \u00e4r inte bekr\u00e4ftad. Om du gjorde en betalningsreservation kontrollerar v\u00e4rden dess status. Annars kan du g\u00e5 tillbaka och skicka en vanlig f\u00f6rfr\u00e5gan.','Tillbaka till Lake House Dalarna']},
 de:{return:['Zahlungsschritt abgeschlossen?','Wenn Sie die Zahlungsautorisierung abgeschlossen haben, pr\u00fcft der Gastgeber Ihre Anfrage innerhalb von 24 Stunden. Die Buchung ist erst nach Erhalt der Best\u00e4tigungs-E-Mail best\u00e4tigt.','Zur\u00fcck zu Lake House Dalarna'],cancel:['Zahlungsschritt unterbrochen','Die Buchung ist nicht best\u00e4tigt. Wenn Sie eine Zahlung autorisiert haben, pr\u00fcft der Gastgeber deren Status. Andernfalls k\u00f6nnen Sie zur\u00fcckgehen und eine normale Anfrage senden.','Zur\u00fcck zu Lake House Dalarna']},
 nl:{return:['Betalingsstap voltooid?','Als u de betalingsautorisatie hebt voltooid, beoordeelt de verhuurder uw aanvraag binnen 24 uur. Uw boeking is pas bevestigd na ontvangst van de bevestigingsmail.','Terug naar Lake House Dalarna'],cancel:['Betalingsstap afgebroken','Uw boeking is niet bevestigd. Heeft u een betaling geautoriseerd, dan controleert de verhuurder de status. Anders kunt u teruggaan en een gewone aanvraag versturen.','Terug naar Lake House Dalarna']},
 fr:{return:['\u00c9tape de paiement termin\u00e9e ?','Si vous avez effectu\u00e9 l\u2019autorisation de paiement, le propri\u00e9taire dispose de 24 heures pour examiner votre demande. Votre r\u00e9servation n\u2019est confirm\u00e9e qu\u2019apr\u00e8s r\u00e9ception du courriel de confirmation.','Retour \u00e0 Lake House Dalarna'],cancel:['\u00c9tape de paiement interrompue','Votre r\u00e9servation n\u2019est pas confirm\u00e9e. Si vous avez autoris\u00e9 un paiement, le propri\u00e9taire en v\u00e9rifiera le statut. Sinon, revenez en arri\u00e8re pour envoyer une demande classique.','Retour \u00e0 Lake House Dalarna']}
};
export function resultCopy(state,language){return labels[language]?.[state]||labels.en[state];}
if(typeof document!=='undefined'){
 const choose=document.getElementById('language'),selected=(navigator.language||'en').split('-')[0];
 const state=document.body.dataset.state;
 const render=()=>{const copy=resultCopy(state,choose.value);document.documentElement.lang=choose.value;document.getElementById('title').textContent=copy[0];document.getElementById('message').textContent=copy[1];document.getElementById('return').textContent=copy[2];};
 choose.value=Object.hasOwn(labels,selected)?selected:'en';choose.addEventListener('change',render);render();
 // Count a return only after a consented, real-mode checkout opened in this tab.
 // This is a browser journey signal, not verification of a payment or booking.
 try{
  const marker='lakehouse-payment-checkout-v1',stamp=Number(sessionStorage.getItem(marker));sessionStorage.removeItem(marker);
  const preference=JSON.parse(localStorage.getItem('lakehouse-consent-v1')||'null');
  const current=Date.now(),valid=Number.isFinite(stamp)&&stamp>0&&stamp<=current&&current-stamp<2*60*60*1000;
  const consent=preference?.version===1&&preference.choice==='accepted'&&preference.time<=current&&current-preference.time<180*86400000&&localStorage.getItem('lakehouse-analytics-excluded')!=='1';
  if(valid&&consent&&['return','cancel'].includes(state)){
   const event=state==='return'?'lakehouse-payment-returned':'lakehouse-payment-cancelled';
   window.addEventListener('lakehouse-analytics-ready',()=>window.dispatchEvent(new CustomEvent(event)),{once:true});
   const tag=document.createElement('script');tag.src='/analytics-consent.js?v=20261221-booking-funnel';tag.async=true;document.head.append(tag);
  }
 }catch{/* No tracking without storage and consent. */}

}
