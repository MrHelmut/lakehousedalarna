import {mountSecureBooking} from './secure-booking-client.mjs?v=20261224-confirmed-booking';
import {bookingRelease,getBookingAppCheckToken} from './release-config.mjs?v=20261221-live-1';
// Loading the optional payment panel must never affect the existing enquiry.
try{
 const form=document.querySelector('[data-booking-request-form]');
 if(form&&bookingRelease.enabled===true){mountSecureBooking(form,{...bookingRelease,getToken:getBookingAppCheckToken},{language:()=>document.documentElement.lang.toLowerCase().split('-')[0]});const panel=form.querySelector('.secure-booking-panel'),submit=form.querySelector('button.request-submit[type="submit"]');if(panel&&submit&&submit.parentNode===form)form.insertBefore(panel,submit);const methods=panel?.querySelector('.secure-booking-methods'),upper=document.querySelector('.booking-steps > div:first-child');if(methods&&upper){const row=methods.cloneNode(true);row.style.margin='1rem 0 0';upper.append(row);}}
}catch{/* Ordinary enquiry remains available. */}
