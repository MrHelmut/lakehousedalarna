import {mountSecureBooking} from './secure-booking-client.mjs?v=20261221-release';
import {bookingRelease,getBookingAppCheckToken} from './release-config.mjs?v=20261221-release';
// Loading the optional payment panel must never affect the existing enquiry.
try{
 const form=document.querySelector('[data-booking-request-form]');
 if(form&&bookingRelease.enabled===true)mountSecureBooking(form,{...bookingRelease,getToken:getBookingAppCheckToken},{language:()=>document.documentElement.lang.toLowerCase().split('-')[0]});
}catch{/* Ordinary enquiry remains available. */}
