export function mountBorlange(parent,{db,auth,collection,doc,onSnapshot,serverTimestamp,addDoc,updateDoc,role,readOnly}) {
 const jobs=collection(db,'borlangeCleanings');
 const section=document.createElement('details');
 section.className='owner-bookings';
 section.innerHTML='<summary>Borlänge – endast dokumentation</summary><p role="status"></p><ul></ul>';
 const status=section.querySelector('[role=status]'),list=section.querySelector('ul');
 if(role==='owner'){
  const form=document.createElement('form');
  form.dataset.ownerOnly='true';
  form.innerHTML='<label>Datum <input type="date" name="day" required></label><label>Anteckning (valfri) <textarea name="note" maxlength="2000"></textarea></label><button>Spara städtillfälle</button>';
  section.insertBefore(form,status);
  form.onsubmit=async event=>{
   event.preventDefault();
   const button=form.querySelector('button');
   if(readOnly()||button.disabled)return;
   const data=new FormData(form);
   button.disabled=true;
   try{
    await addDoc(jobs,{day:data.get('day'),note:data.get('note').trim(),doneAt:null,createdAt:serverTimestamp(),createdBy:auth.currentUser.uid});
    form.reset();
    status.textContent='Städtillfället sparades.';
   }catch{status.textContent='Kunde inte spara städtillfället.';}
   finally{button.disabled=false;}
  };
 }
 parent.prepend(section);
 const stop=onSnapshot(jobs,snapshot=>{
  list.replaceChildren();
  const entries=snapshot.docs.sort((a,b)=>b.data().day.localeCompare(a.data().day));
  for(const entry of entries){
   const {day,note,doneAt}=entry.data();
   const row=document.createElement('li');
   row.textContent=day+(note?' · '+note:'')+(doneAt?' · Klart':' ');
   if(!doneAt){
    const button=document.createElement('button');
    button.type='button';
    button.textContent='Markera klart';
    button.onclick=async ()=>{
     if(readOnly()||button.disabled)return;
     button.disabled=true;
     try{await updateDoc(doc(jobs,entry.id),{doneAt:serverTimestamp()});}
     catch{status.textContent='Kunde inte markera städtillfället som klart.';button.disabled=false;}
    };
    row.append(button);
   }
   list.append(row);
  }
 },()=>{status.textContent='Kunde inte läsa städtillfällena i Borlänge.';});
 return ()=>{stop();section.remove();};
}
