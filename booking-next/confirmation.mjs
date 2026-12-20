// Generates a confirmation from the verified booking record only. Delivery is a
// separate authenticated outbox worker that still needs a staging mail provider.
const texts={
  sv:['Bokningsbekräftelse','Hej','Din bokning hos Lake House Dalarna är bekräftad.','Ankomst','Avresa','Gäster','Totalpris','Handpenning betald','Delbetalning','Slutbetalning','Återstående betalning','Senast','och alltid före incheckning','Övriga betalningar dras inte automatiskt. Du får individuella betalningsinstruktioner.'],
  en:['Booking confirmation','Hello','Your booking at Lake House Dalarna is confirmed.','Check-in','Check-out','Guests','Total price','Deposit paid','Instalment','Final payment','Remaining payment','Due by','and always before check-in','Remaining payments are not charged automatically. You will receive individual payment instructions.'],
  de:['Buchungsbestätigung','Hallo','Ihre Buchung bei Lake House Dalarna ist bestätigt.','Anreise','Abreise','Gäste','Gesamtpreis','Anzahlung bezahlt','Teilzahlung','Schlusszahlung','Restzahlung','Fällig bis','und immer vor dem Check-in','Weitere Zahlungen werden nicht automatisch abgebucht. Sie erhalten individuelle Zahlungsinformationen.'],
  nl:['Boekingsbevestiging','Hallo','Uw boeking bij Lake House Dalarna is bevestigd.','Aankomst','Vertrek','Gasten','Totaalprijs','Aanbetaling betaald','Termijnbetaling','Laatste betaling','Resterende betaling','Uiterlijk','en altijd vóór het inchecken','De overige bedragen worden niet automatisch afgeschreven. U ontvangt individuele betalingsinstructies.'],
  fr:['Confirmation de réservation','Bonjour','Votre réservation à Lake House Dalarna est confirmée.','Arrivée','Départ','Voyageurs','Prix total','Acompte payé','Échéance','Solde final','Paiement restant','Au plus tard','et toujours avant l’arrivée','Les paiements restants ne sont pas prélevés automatiquement. Vous recevrez des instructions de paiement individuelles.']
};
export function bookingConfirmation(r) {
  if(r.status!=='confirmed'||r.paid!==r.deposit||!Array.isArray(r.paymentSchedule)||r.paymentSchedule.reduce((a,p)=>a+p.amount,0)!==r.total)throw Error('Unverified booking');
  const l=r.guest.language,t=texts[l]||texts.en,money=n=>new Intl.NumberFormat(l,{style:'currency',currency:'SEK'}).format(n/100);
  const lines=[t[1]+' '+r.guest.name+',','',t[2],'',t[3]+': '+r.arrival,t[4]+': '+r.departure,t[5]+': '+r.guests,t[6]+': '+money(r.total),''];
  for(const p of r.paymentSchedule) {
    const label=p.kind==='deposit'?t[7]:p.kind==='installment'?t[8]:p.kind==='final'?t[9]:t[10];
    let due=p.dueDate||'';
    if(p.dueAt)due=new Intl.DateTimeFormat(l,{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Stockholm'}).format(new Date(p.dueAt))+' (Europe/Stockholm)';
    if(p.noLaterThanDate)due+=' / '+p.noLaterThanDate;
    if(p.beforeCheckin)due+=' '+t[12];
    lines.push(label+': '+money(p.amount)+(p.paid?'':' — '+t[11]+' '+due));
  }
  lines.push('',t[13],'','Lake House Dalarna');
  return {to:r.guest.email,subject:t[0]+' – Lake House Dalarna',text:lines.join('\n')};
}
