const form = document.querySelector("[data-booking-request-form]");
const helpText = document.querySelector("[data-request-help]");
const requestSelection = document.querySelector("[data-request-selection]");
const sendRequestLink = document.querySelector("[data-send-request-link]");
const calendarGrid = document.querySelector("[data-calendar-grid]");
const calendarStatus = document.querySelector("[data-calendar-status]");
const monthLabel = document.querySelector("[data-month-label]");
const prevButton = document.querySelector("[data-prev-month]");
const nextButton = document.querySelector("[data-next-month]");
const checkInInput = document.querySelector("[data-check-in]");
const checkOutInput = document.querySelector("[data-check-out]");
const guestsInput = document.querySelector("[data-guests]");
const adultsInput = document.querySelector("[data-adults]");
const childrenInput = document.querySelector("[data-children]");
const priceGuestsInput = document.querySelector("[data-guests-price]");
const priceEstimate = document.querySelector("[data-price-estimate]");
const priceDetails = document.querySelector("[data-price-details]");
const summaryGuests = document.querySelector("[data-summary-guests]");
const summaryNights = document.querySelector("[data-summary-nights]");
const summarySeason = document.querySelector("[data-summary-season]");
const summaryStatus = document.querySelector("[data-summary-status]");
const seasonNote = document.querySelector("[data-season-note]");

const bookingEmail = "alexander_hjelm@hotmail.com";
[
    helpText,
    requestSelection,
    calendarGrid,
    calendarStatus,
    monthLabel,
    priceEstimate,
    priceDetails,
    summaryGuests,
    summaryNights,
    summarySeason,
    summaryStatus,
    seasonNote,
].forEach((element) => element?.setAttribute("data-no-translate", ""));

const monthNames = {
    fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    nl: ["januari","februari","maart","april","mei","juni","juli","augustus","september","oktober","november","december"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    sv: ["Januari", "Februari", "Mars", "April", "Maj", "Juni", "Juli", "Augusti", "September", "Oktober", "November", "December"],
    de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
};
const weekdayNames = {
    fr: ["lun.","mar.","mer.","jeu.","ven.","sam.","dim."],
    nl: ["ma","di","wo","do","vr","za","zo"],
    en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    sv: ["Mån", "Tis", "Ons", "Tor", "Fre", "Lör", "Sön"],
    de: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
};
const pricing = window.lakeHousePricing;

let bookedDates = new Set();
let visibleMonth = new Date();
const requestedMonth = new URLSearchParams(window.location?.search || '').get('month');
if (/^20\d{2}-(0[1-9]|1[0-2])$/.test(requestedMonth || '')) {
    const [year, month] = requestedMonth.split('-').map(Number);
    visibleMonth = new Date(year, month - 1, 1);
}
let requestSending = false;
let requestComplete = false;
let syncingGuests = false;
let availabilityUpdatedAt = "";
let availabilityLoaded = false;
let availabilityLoadFailed = false;
let coverageStart = "";
let coverageEnd = "";

visibleMonth.setDate(1);
visibleMonth.setHours(0, 0, 0, 0);

function currentLanguage() {
    return window.siteI18n?.getCurrentLanguage?.() || "en";
}

function tr(text, replacements = {}) {
    if (window.siteI18n?.t) {
        return window.siteI18n.t(text, replacements);
    }

    return Object.entries(replacements).reduce((translated, [key, value]) => (
        translated.replaceAll(`{${key}}`, value)
    ), text);
}

function guestLabel(value) {
    const guests = Number(value);
    if (!guests) {
        return tr("Not selected");
    }

    const language = currentLanguage();
    if (language === "sv") {
        return guests === 1 ? "1 gäst" : `${guests} gäster`;
    }
    if (language === "de") {
        return guests === 1 ? "1 Gast" : `${guests} Gäste`;
    }
    if (language === "fr") return guests === 1 ? "1 voyageur" : `${guests} voyageurs`;
    if (language === "nl") return guests === 1 ? "1 gast" : `${guests} gasten`;
    return guests === 1 ? "1 guest" : `${guests} guests`;
}

function nightLabel(value) {
    const nights = Number(value);
    if (!nights) {
        return tr("Not selected");
    }

    const language = currentLanguage();
    if (language === "sv") {
        return nights === 1 ? "1 natt" : `${nights} nätter`;
    }
    if (language === "de") {
        return nights === 1 ? "1 Nacht" : `${nights} Nächte`;
    }
    if (language === "fr") return nights === 1 ? "1 nuit" : `${nights} nuits`;
    if (language === "nl") return nights === 1 ? "1 nacht" : `${nights} nachten`;
    return nights === 1 ? "1 night" : `${nights} nights`;
}

function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function parseDateKey(key) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
}

function addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
}

function formatValue(formData, key, fallback = "Not provided") {
    const value = String(formData.get(key) || "").trim();
    return value || tr(fallback);
}

function getSelectedGuests() {
    return guestsInput.value || priceGuestsInput.value;
}

function syncGuestControls(value) {
    if (syncingGuests) {
        return;
    }

    syncingGuests = true;
    guestsInput.value = value;
    priceGuestsInput.value = value;
    adultsInput.value = value;
    childrenInput.value = "0";
    childrenInput.setCustomValidity("");
    syncingGuests = false;
}

function syncPartyComposition() {
    const adults = Number(adultsInput.value), children = Number(childrenInput.value);
    const valid = Number.isInteger(adults) && adults >= 1 && Number.isInteger(children) && children >= 0 && adults + children <= 6;
    childrenInput.setCustomValidity(valid ? "" : tr("Please choose at least one adult and no more than six guests in total."));
    guestsInput.value = valid ? String(adults + children) : "";
    priceGuestsInput.value = guestsInput.value;
    updateSummary();
    renderCalendar();
    return valid;
}

// Only calendar facts enter analytics; never contact details or form messages.
let lastTrackedMonth = "", lastTrackedArrival = "", lastTrackedRange = "";
let calendarInView = typeof IntersectionObserver === "undefined";
function calendarFacts(month = visibleMonth) {
    const today = toDateKey(new Date());
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    let available = 0, unavailable = 0, unknown = 0, arrivals = 0;
    for (let day = first; day.getMonth() === first.getMonth(); day = addDays(day, 1)) {
        const key = toDateKey(day);
        if (key < today) continue;
        if (!availabilityLoaded || availabilityLoadFailed || !coverageStart || !coverageEnd || key < coverageStart || key >= coverageEnd) unknown++;
        else if (bookedDates.has(key)) unavailable++;
        else {
            available++;
            const end = toDateKey(addDays(day, minimumStay(key)));
            if (!hasUnavailableBetween(key, end)) arrivals++;
        }
    }
    const status = unknown ? "unknown" : !available && !unavailable ? "past" : !available ? "no_available_nights" : !arrivals ? "no_available_stays" : unavailable ? "partly_available" : "available";
    return {calendar_month: toDateKey(first).slice(0, 7), calendar_status: status,
        available_nights: available, unavailable_nights: unavailable, unknown_nights: unknown,
        bookable_arrivals: arrivals};
}
function emitCalendarAnalytics(type, params) {
    const detail = {params, sent: false};
    window.dispatchEvent(new CustomEvent(type, {detail}));
    return detail.sent;
}
function trackCalendarMonth() {
    if (!calendarInView || !availabilityLoaded) return;
    const facts = calendarFacts(), key = JSON.stringify(facts);
    if (key !== lastTrackedMonth && emitCalendarAnalytics("lakehouse-calendar-month-viewed", facts)) lastTrackedMonth = key;
}
function trackDateSelection() {
    const arrival = checkInInput.value, departure = checkOutInput.value;
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(arrival) || arrival < toDateKey(new Date()) || isUnavailable(parseDateKey(arrival))) return;
    const facts = calendarFacts(parseDateKey(arrival));
    if (arrival !== lastTrackedArrival && emitCalendarAnalytics("lakehouse-calendar-date-selected", {...facts, arrival_date: arrival})) lastTrackedArrival = arrival;
    const nights = nightsBetween(arrival, departure), key = arrival + "/" + departure;
    if (!nights || hasUnavailableBetween(arrival, departure) || key === lastTrackedRange) return;
    if (emitCalendarAnalytics("lakehouse-booking-dates-selected", {...facts, arrival_date: arrival, departure_date: departure, stay_nights: nights,
        selection_status: nights < minimumStay(arrival) ? "below_minimum_stay" : "available"})) lastTrackedRange = key;
}
let lastTrackedPrice = '';
let guestSelection = 'default';
let requestStarted = false;
function startBookingRequest() {
    if (requestStarted) return;
    requestStarted = emitCalendarAnalytics("lakehouse-booking-start", {});
}

function nightsBetween(checkIn, checkOut) {
    if (!checkIn || !checkOut) {
        return null;
    }

    const start = new Date(`${checkIn}T12:00:00`);
    const end = new Date(`${checkOut}T12:00:00`);
    const nights = Math.round((end - start) / 86400000);
    return nights > 0 ? nights : null;
}

// Minimum stay is determined by arrival date, matching the Airbnb calendar.
function minimumStay(checkIn) {
    return (checkIn >= "2027-02-21" && checkIn <= "2027-02-27")
        || (checkIn >= "2027-03-04" && checkIn <= "2027-03-06") ? 3 : 2;
}

function minimumStayMessage(checkIn) {
    const nights = minimumStay(checkIn);
    return ({
        fr: `Minimum ${nights} nuits pour cette date d’arrivée. Choisissez un départ ultérieur.`,
        sv: `Minst ${nights} nätter vid vald ankomst. Välj ett senare utcheckningsdatum.`,
        en: `Minimum ${nights} nights for this arrival date. Choose a later check-out date.`,
        de: `Mindestens ${nights} Nächte bei diesem Anreisedatum. Wählen Sie ein späteres Abreisedatum.`,
        nl: `Minimaal ${nights} nachten bij deze aankomstdatum. Kies een latere vertrekdatum.`
    })[currentLanguage()] || `Minimum ${nights} nights for this arrival date. Choose a later check-out date.`;
}

function formatSek(amount) {
    return new Intl.NumberFormat(currentLanguage() === "fr" ? "fr-FR" : currentLanguage() === "nl" ? "nl-NL" : currentLanguage() === "sv" ? "sv-SE" : currentLanguage() === "de" ? "de-DE" : "en-GB", {
        style: "currency",
        currency: pricing.currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    }).format(amount);
}

function formatShortSek(amount) {
    // Calendar guide prices are rounded; the stay total retains öre precision.
    return new Intl.NumberFormat(currentLanguage(), { maximumFractionDigits: 0 }).format(amount);
}

function getNightPrice(date, guests = "", stayNights = 0) {
    const key = toDateKey(date);
    if (key < pricing.firstDate || key > pricing.lastDate) return null;
    const base = pricing.nightlyPrices[key.slice(0, 7)]?.[date.getDate() - 1];
    if (!Number.isFinite(base)) return null;
    const extraGuests = skiWeekendNight(key) ? 0 : Math.max(0, (Number(guests) || 1) - pricing.includedGuests);
    const vmNight = key >= "2027-02-24" && key < "2027-03-10";
    const excluded = pricing.monthlyDiscountExclusions.some(range => key >= range.start && key < range.end);
    const rate = stayNights >= 28 && (vmNight || !excluded) ? pricing.monthlyDiscount
        : vmNight && stayNights >= 7 ? 0.10 : 0;
    return { amount: Math.round((base * (1 - rate) + extraGuests * pricing.extraGuestNightly) * 100) / 100 };
}


const skiCopy = {
 fr:["Escapade au ski en Dalécarlie","15 % de remise sur l’hébergement","Séjournez au moins deux nuits entre le 4 et le 24 janvier 2027, avec un départ au plus tard le 24 janvier. Par exemple, du 14 au 17 ou du 21 au 24 janvier. Ménage et linge au tarif habituel.","Remise de janvier (15 %)"],
 sv:["Skidweekend i Dalarna","15 % rabatt på boendet","Minst två nätter mellan 4 och 24 januari 2027. Utcheckning senast 24 januari. Exempelvis 14–17 eller 21–24 januari. Städning och sängkläder till ordinarie pris.","Januarirabatt (15 %)"],
 en:["Ski getaway in Dalarna","15% off accommodation","Stay at least two nights between 4 and 24 January 2027. Check out by 24 January. For example, 14–17 or 21–24 January. Standard cleaning and linen fees apply.","January discount (15%)"],
 de:["Skiurlaub in Dalarna","15 % auf den Übernachtungspreis sparen","Mindestens zwei Nächte vom 4. bis 24. Januar 2027. Abreise spätestens am 24. Januar. Zum Beispiel 14.–17. oder 21.–24. Januar. Reinigung und Bettwäsche zum regulären Preis.","Januarrabatt (15 %)"],
 nl:["Skiweekend in Dalarna","15% korting op je verblijf","Minimaal twee nachten tussen 4 en 24 januari 2027. Uitchecken uiterlijk 24 januari. Bijvoorbeeld 14–17 of 21–24 januari. Schoonmaak en bedlinnen tegen het normale tarief.","Januarikorting (15%)"]
};
function skiOpen() {
    return Date.now() < Date.parse("2027-01-24T00:00:00+01:00");
}
function skiNight(key) { return key >= "2027-01-04" && key < "2027-01-24"; }
function skiWeekendNight(key) { return key >= "2027-01-07" && key < "2027-01-10"; }
function skiRate(cents, percentage = 15) { return Math.round(cents * percentage / 100); }
const skiWeekendCopy = {
  "sv": [
    "Kanonerbjudande 7–10 januari: 20 % rabatt på boendet och inget persontillägg för upp till 6 gäster!",
    "Minst två nätter. Inget persontillägg för nätterna 7–9 januari; ordinarie städ- och sängklädesavgifter gäller.",
    "Tre nätter för 6 gäster: 9 430 kr inklusive städning och sängkläder."
  ],
  "en": [
    "Special ski weekend 7–10 January: 20% off accommodation and no extra guest fee for up to 6 guests!",
    "Minimum two nights. No extra guest fee for nights 7–9 January; regular cleaning and linen fees apply.",
    "Three nights for 6 guests: SEK 9,430 including cleaning and bed linen."
  ],
  "de": [
    "Skiwochenende 7.–10. Januar: 20 % Rabatt auf die Unterkunft und kein Personenaufschlag für bis zu 6 Gäste!",
    "Mindestens zwei Nächte. Kein Personenaufschlag für die Nächte 7.–9. Januar; reguläre Reinigungs- und Bettwäschegebühren.",
    "Drei Nächte für 6 Gäste: 9.430 SEK inklusive Reinigung und Bettwäsche."
  ],
  "fr": [
    "Offre spéciale du 7 au 10 janvier : 20 % de remise sur l’hébergement et aucun supplément jusqu’à 6 personnes !",
    "Deux nuits minimum. Aucun supplément par personne pour les nuits du 7 au 9 janvier ; ménage et linge au tarif habituel.",
    "Trois nuits pour 6 personnes : 9 430 SEK, ménage et linge de lit inclus."
  ],
  "nl": [
    "Topaanbieding 7–10 januari: 20% korting op je verblijf en geen gastentoeslag voor maximaal 6 gasten!",
    "Minimaal twee nachten. Geen gastentoeslag voor de nachten 7–9 januari; reguliere schoonmaak- en bedlinnenkosten.",
    "Drie nachten voor 6 gasten: SEK 9.430 inclusief schoonmaak en bedlinnen."
  ]
};
function skiWeekendAvailable() {
    if (!availabilityLoaded || availabilityLoadFailed) return false;
    const today = toDateKey(new Date());
    return [["2027-01-07","2027-01-09"],["2027-01-08","2027-01-10"]].some(([start,end]) => start >= today && !hasUnavailableBetween(start,end));
}
function skiDiscountLabel(estimate, language = currentLanguage()) {
    const label = (skiCopy[language] || skiCopy.en)[3];
    return label.replace("15", estimate?.skiPercentage || "15");
}
function showSkiOffer(show) {
    let banner = document.querySelector(".ski-offer");
    if (!show) { banner?.remove(); return; }
    if (!banner) {
        banner = document.createElement("div");
        banner.className = "ski-offer";
        banner.setAttribute("data-no-translate","");
        document.querySelector("#availability").prepend(banner);
    }
    const [title, deal, terms] = skiCopy[currentLanguage()] || skiCopy.en;
    const [weekendTitle, weekendTerms, weekendExample] = skiWeekendCopy[currentLanguage()] || skiWeekendCopy.en;
    const fullWeekendAvailable = toDateKey(new Date()) <= "2027-01-07" && !hasUnavailableBetween("2027-01-07","2027-01-10");
    const weekendText = skiWeekendAvailable() ? '<div class="ski-weekend-special"><strong>'+weekendTitle+'</strong><span>'+weekendTerms+'</span>'+(fullWeekendAvailable ? '<span>'+weekendExample+'</span>' : '')+'</div>' : "";
    banner.innerHTML = '<div class="ski-pair"><img alt="" src="/ski-alpine.webp"><img alt="" src="/ski-nordic.webp"></div><div>'+weekendText+'<b>'+title+'</b><strong>'+deal+'</strong>'+terms+'</div>';
}

function getStayEstimate(checkIn, checkOut, guests) {
    const nights = nightsBetween(checkIn, checkOut);
    if (!nights) return null;
    let subtotal = 0, specialCents = 0;
    for (let day = parseDateKey(checkIn); day < parseDateKey(checkOut); day = addDays(day, 1)) {
        const price = getNightPrice(day, guests, nights);
        if (!price) return null;
        subtotal += price.amount;
        if (skiWeekendNight(toDateKey(day))) specialCents += Math.round(price.amount * 100);
    }
    const lengthDiscount = nights >= 28 ? pricing.monthlyDiscount : 0;
    const comparisonCents = Math.round(subtotal * 100);
    const eligible = skiOpen() && nights >= 2 && skiNight(checkIn) && checkOut <= "2027-01-24";
    const skiDiscount = eligible ? (skiRate(comparisonCents - specialCents) + skiRate(specialCents,20)) / 100 : 0;
    const skiPercentage = eligible && specialCents ? (specialCents === comparisonCents ? "20" : "15–20") : "15";
    const accommodation = (comparisonCents - Math.round(skiDiscount * 100)) / 100;
    const cleaning = pricing.cleaning;
    const linen = (Number(guests) || 0) * pricing.linenPerGuest;
    const total = Math.round((accommodation + cleaning + linen) * 100) / 100;
    return { skiDiscount, skiPercentage, total, accommodation, cleaning, linen, comparison: comparisonCents / 100,
        lengthDiscount, nights,
        average: accommodation / nights, labels: [] };
}

function getSeasonSummary() {
    return tr("Direct booking rate");
}

function bookingPriceNote() { return ({"sv":"Totalpriset inkluderar städning (850 kr per vistelse) och sängkläder (150 kr per gäst).","en":"The total includes cleaning (SEK 850 per stay) and bed linen (SEK 150 per guest).","fr":"Le total comprend le ménage (850 SEK par séjour) et le linge de lit (150 SEK par personne).","nl":"De totaalprijs is inclusief schoonmaak (850 SEK per verblijf) en bedlinnen (150 SEK per gast).","de":"Im Gesamtpreis enthalten sind Reinigung (850 SEK pro Aufenthalt) und Bettwäsche (150 SEK pro Gast)."})[currentLanguage()] || "The total includes cleaning (SEK 850 per stay) and bed linen (SEK 150 per guest)."; }

function getSeasonNote() {
    return tr("Final price is confirmed before booking.");
}

function isUnavailable(date) {
    const key = toDateKey(date);
    return !availabilityLoaded || availabilityLoadFailed || !coverageStart || !coverageEnd
        || key < coverageStart || key >= coverageEnd || bookedDates.has(key);
}

function collectUnavailableDates(availability) {
    const dates = new Set(availability.booked_dates || []);
    for (const range of availability.blocked_ranges || []) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(range.start) || !/^\d{4}-\d{2}-\d{2}$/.test(range.end) || range.end <= range.start) {
            throw new Error("Invalid blocked range");
        }
        for (let day = parseDateKey(range.start); day < parseDateKey(range.end); day = addDays(day, 1)) dates.add(toDateKey(day));
    }
    return dates;
}

function validateSelection() {
    const checkIn = checkInInput.value;
    const checkOut = checkOutInput.value;
    const today = toDateKey(new Date());
    const startBlocked = checkIn && (checkIn < today || isUnavailable(parseDateKey(checkIn)));
    const rangeBlocked = checkIn && checkOut && hasUnavailableBetween(checkIn, checkOut);
    const endInvalid = checkOut && (!nightsBetween(checkIn, checkOut) || rangeBlocked);
    const tooShort = checkIn && checkOut && nightsBetween(checkIn, checkOut) < minimumStay(checkIn);
    checkOutInput.min = checkIn ? toDateKey(addDays(parseDateKey(checkIn), minimumStay(checkIn))) : coverageStart;
    checkInInput.setCustomValidity(startBlocked ? tr("These dates are unavailable. Choose other dates.") : "");
    checkOutInput.setCustomValidity(endInvalid ? tr("These dates are unavailable. Choose other dates.") : tooShort ? minimumStayMessage(checkIn) : "");
    const ready = availabilityLoaded && !availabilityLoadFailed && coverageStart && coverageEnd;
    const valid = Boolean(ready && checkIn && checkOut && getSelectedGuests() && !startBlocked && !endInvalid && !tooShort);
    form.querySelector("button[type='submit']").disabled = !valid || requestSending || requestComplete;
    sendRequestLink.setAttribute("aria-disabled", String(!valid));
    return valid;
}

function hasUnavailableBetween(checkIn, checkOut) {
    if (!checkIn || !checkOut) {
        return false;
    }

    let day = parseDateKey(checkIn);
    const end = parseDateKey(checkOut);

    while (day <= end) {
        if (isUnavailable(day)) {
            return true;
        }
        day = addDays(day, 1);
    }

    return false;
}

function isSelectedRangeDate(key) {
    if (!checkInInput.value || !checkOutInput.value) {
        return false;
    }

    return key >= checkInInput.value && key <= checkOutInput.value;
}

function showStayTotal(total, guests, nights) {
    const language = currentLanguage();
    const [label, unit] = ({
        sv: ["Totalpris", "per person och natt"],
        en: ["Total price", "per person per night"],
        fr: ["Prix total", "par personne et par nuit"],
        de: ["Gesamtpreis", "pro Person und Nacht"],
        nl: ["Totaalprijs", "per persoon per nacht"]
    })[language] || ["Total price", "per person per night"];
    document.querySelector("[data-total-label]").textContent = label;
    document.querySelector("[data-total-amount]").textContent = formatSek(Math.round(total));
    document.querySelector("[data-total-share]").textContent = formatSek(Math.round(total / (guests * nights))) + " " + unit;
    document.querySelector("[data-stay-total]").hidden = false;
}

function updateSummary() {
    priceEstimate.hidden = false;
    document.querySelector("[data-stay-total]").hidden = true;
    window.lakeHouseEuro?.render(null, currentLanguage());
    validateSelection();
    const priceLabels = { accommodation: "Accommodation", cleaning: "Cleaning", linen: "Bed linen" };
    document.querySelectorAll("[data-price-label]").forEach(element => { element.textContent = tr(priceLabels[element.dataset.priceLabel]); });
    const checkIn = checkInInput.value;
    const checkOut = checkOutInput.value;
    const guests = getSelectedGuests();
    const nights = nightsBetween(checkIn, checkOut);
    const unavailable = hasUnavailableBetween(checkIn, checkOut);
    const tooShort = nights && nights < minimumStay(checkIn);
    const estimate = tooShort ? null : getStayEstimate(checkIn, checkOut, guests);

    document.querySelectorAll("[data-price-breakdown] strong").forEach(element => {
        const key = element.dataset.priceValue;
        element.textContent = estimate && guests && !unavailable ? formatSek(estimate[key]) : "—";
    });
    const promo = document.querySelector("[data-ski-row]");
    promo.style.display = estimate?.skiDiscount && guests && !unavailable ? "" : "none";
    promo.firstElementChild.textContent = skiDiscountLabel(estimate);
    promo.lastElementChild.textContent = estimate?.skiDiscount ? "−" + formatSek(estimate.skiDiscount) : "";
    const lengthNote = document.querySelector("[data-length-discount]");
    lengthNote.textContent = estimate && guests && !unavailable && estimate.lengthDiscount
        ? bookingPriceNote() : "";
    summaryGuests.textContent = guests ? guestLabel(guests) : tr("Not selected");
    summaryNights.textContent = nights ? nightLabel(nights) : tr("Not selected");
    summarySeason.textContent = estimate ? getSeasonSummary(estimate.labels) : tr("Not selected");
    requestSelection.textContent = estimate && guests && !unavailable
        ? tr("Your request: {checkIn} to {checkOut}, {nights}, {guests}, estimated total {total}.", {
            checkIn,
            checkOut,
            nights: nightLabel(nights),
            guests: guestLabel(guests),
            total: formatSek(estimate.total),
        })
        : tr("Choose dates and guests above to include them in your request.");

    if (!availabilityLoaded) {
        const loading = tr("Loading availability...");
        summaryStatus.textContent = loading;
        priceEstimate.textContent = loading;
        priceDetails.textContent = "";
        seasonNote.textContent = "";
        return;
    }

    if (availabilityLoadFailed) {
        summaryStatus.textContent = tr("Calendar unavailable");
        priceEstimate.textContent = tr("Calendar unavailable");
        priceDetails.textContent = tr("Dates cannot be selected until availability has loaded. Please try again later.");
        seasonNote.textContent = "";
        return;
    }

    if (!checkIn || !checkOut) {
        summaryStatus.textContent = tr("Choose dates");
        priceEstimate.textContent = tr("Choose dates");
        priceDetails.textContent = tr("Choose dates and guests to see the total, including cleaning and bed linen.");
        seasonNote.textContent = bookingPriceNote();
        return;
    }

    if (!nights) {
        summaryStatus.textContent = tr("Date issue");
        priceEstimate.textContent = tr("Check dates");
        priceDetails.textContent = tr("Check-out must be after check-in.");
        seasonNote.textContent = tr("Please choose a later check-out date.");
        return;
    }

    if (tooShort) {
        summaryStatus.textContent = nightLabel(minimumStay(checkIn));
        priceEstimate.textContent = tr("Check dates");
        priceDetails.textContent = minimumStayMessage(checkIn);
        seasonNote.textContent = "";
        return;
    }

    if (!guests) {
        summaryStatus.textContent = tr("Choose number of guests");
        priceEstimate.textContent = tr("Choose number of guests");
        priceDetails.textContent = tr("Select the number of guests to calculate the estimated price.");
        seasonNote.textContent = checkIn < "2027-01-10" && checkOut > "2027-01-07" ? ((skiWeekendCopy[currentLanguage()] || skiWeekendCopy.en)[1]) : tr("The first guest is included. Each additional guest costs 239 SEK per night.");
        return;
    }

    if (unavailable) {
        summaryStatus.textContent = tr("Unavailable");
        priceEstimate.textContent = tr("Dates unavailable");
        priceDetails.textContent = tr("These dates overlap with unavailable nights. Please choose another stay.");
        seasonNote.textContent = tr("The Airbnb calendar marks at least one selected night as unavailable.");
        return;
    }

    if (!estimate) {
        summaryStatus.textContent = tr("Price on request");
        priceEstimate.textContent = tr("Price on request");
        priceDetails.textContent = tr("A verified price is not available for every selected night. Send a request for a quote.");
        seasonNote.textContent = getSeasonNote();
        return;
    }

    showStayTotal(estimate.total, guests, nights);
    const priceKey = [checkIn, checkOut, guests, estimate.total].join('/');
    if (priceKey !== lastTrackedPrice && emitCalendarAnalytics('lakehouse-booking-price-displayed', {guest_selection: guestSelection})) lastTrackedPrice = priceKey;
    window.lakeHouseEuro?.render(estimate.total, currentLanguage());
    summaryStatus.textContent = tr("Looks available");
    priceEstimate.hidden = true;
    priceDetails.textContent = tr("Accommodation averages {average} per night for {nights}, including {guests}. Cleaning and bed linen are included in the total below.", {
        average: formatSek(Math.round(estimate.average)),
        nights: nightLabel(nights),
        guests: guestLabel(guests),
    });
    seasonNote.textContent = getSeasonNote(estimate.labels);
}

function isoWeekNumber(date) {
    const thursday = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
    return Math.ceil(((thursday - yearStart) / 86400000 + 1) / 7);
}

function renderCalendar() {
    trackCalendarMonth();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    showSkiOffer(year === 2027 && month === 0 && skiOpen());
    const firstDay = new Date(year, month, 1);
    const offset = (firstDay.getDay() + 6) % 7;
    const start = addDays(firstDay, -offset);

    const language = currentLanguage();
    const localizedMonths = monthNames[language] || monthNames.en;
    const localizedWeekdays = weekdayNames[language] || weekdayNames.en;

    monthLabel.textContent = `${localizedMonths[month]} ${year}`;
    calendarGrid.innerHTML = "";
    calendarGrid.setAttribute("aria-busy", String(!availabilityLoaded));

    const weekLabel = {fr: "Semaine",sv: "Vecka", en: "Week", de: "Kalenderwoche"}[language] || "Week";
    const weekHeader = document.createElement("div");
    weekHeader.className = "calendar-weekday calendar-week-heading";
    weekHeader.textContent = {fr: "Sem.",sv: "V.", en: "Wk", de: "KW"}[language] || "Wk";
    weekHeader.setAttribute("aria-label", weekLabel);
    calendarGrid.appendChild(weekHeader);

    localizedWeekdays.forEach((name) => {
        const weekday = document.createElement("div");
        weekday.className = "calendar-weekday";
        weekday.textContent = name;
        calendarGrid.appendChild(weekday);
    });

    for (let i = 0; i < 42; i += 1) {
        const day = addDays(start, i);
        if (i % 7 === 0) {
            const week = document.createElement("div");
            week.className = "calendar-week-number";
            week.textContent = String(isoWeekNumber(day));
            week.setAttribute("aria-label", `${weekLabel} ${week.textContent}`);
            calendarGrid.appendChild(week);
        }
        const key = toDateKey(day);
        const button = document.createElement("button");
        const outsideMonth = day.getMonth() !== month;
        const past = day < today;

        button.type = "button";
        button.className = "calendar-day";
        button.dataset.date = key;
        if (outsideMonth) button.classList.add("outside-month");
        if (past) button.classList.add("past");

        if (!availabilityLoaded) {
            button.disabled = true;
            button.innerHTML = `<span class="calendar-date">${day.getDate()}</span><span class="calendar-rate" aria-hidden="true">&nbsp;</span>`;
            button.setAttribute("aria-label", `${key}: ${tr("Loading availability...")}`);
            calendarGrid.appendChild(button);
            continue;
        }

        const unavailable = isUnavailable(day);
        const crossesBlockedDate = checkInInput.value && !checkOutInput.value && key > checkInInput.value
            && hasUnavailableBetween(checkInInput.value, key);

        const nightPrice = getNightPrice(day, getSelectedGuests(), nightsBetween(checkInInput.value, checkOutInput.value) || 0);
        if (nightPrice && skiOpen() && skiNight(key) && (!checkOutInput.value || !checkInInput.value || (skiNight(checkInInput.value) && checkOutInput.value <= "2027-01-24"))) {
            nightPrice.amount -= skiRate(Math.round(nightPrice.amount * 100), skiWeekendNight(key) ? 20 : 15) / 100;
        }
        const guide = unavailable && !past ? "×" : nightPrice && !past ? formatShortSek(nightPrice.amount) : "—";
        button.innerHTML = `<span class="calendar-date">${day.getDate()}</span><span class="calendar-rate">${guide}</span>`;
        button.setAttribute("aria-label", `${key}: ${unavailable ? tr("Unavailable") : nightPrice ? formatSek(nightPrice.amount) : tr("Price on request")}`);

        if (unavailable) {
            button.classList.add("unavailable");
        }
        if (!unavailable && (checkInInput.value === key || checkOutInput.value === key)) {
            button.classList.add("selected");
        }
        if (!unavailable && isSelectedRangeDate(key) && !hasUnavailableBetween(checkInInput.value, checkOutInput.value)) {
            button.classList.add("range-selected");
        }

        if (crossesBlockedDate && !unavailable) button.classList.add("range-unavailable");
        button.disabled = past || unavailable || Boolean(crossesBlockedDate);
        button.addEventListener("click", () => selectDate(key));
        calendarGrid.appendChild(button);
    }
}

function selectDate(key) {
    if (key < toDateKey(new Date()) || isUnavailable(parseDateKey(key))) return;
    if (checkInInput.value && !checkOutInput.value && key > checkInInput.value && hasUnavailableBetween(checkInInput.value, key)) return;
    if (!checkInInput.value || checkOutInput.value || key < checkInInput.value) {
        checkInInput.value = key;
        checkOutInput.value = "";
    } else if (key > checkInInput.value) {
        checkOutInput.value = key;
    }

    trackDateSelection();
    updateSummary();
    renderCalendar();
}

function moveMonth(direction) {
    visibleMonth.setMonth(visibleMonth.getMonth() + direction);
    renderCalendar();
}

function focusNextRequestField() {
    const nextField = form.querySelector("input[name='first_name'], input[name='guest_email'], textarea[name='message']");

    form.scrollIntoView({ behavior: "smooth", block: "start" });

    if (nextField) {
        window.setTimeout(() => nextField.focus({ preventScroll: true }), 450);
    }
}

function updateCalendarStatus() {
    if (availabilityLoadFailed) {
        calendarStatus.textContent = tr("Availability could not be loaded. Date selection is temporarily closed.");
        return;
    }

    if (availabilityLoaded && availabilityUpdatedAt) {
        const updated = new Date(availabilityUpdatedAt);
        calendarStatus.textContent = tr("Calendar updated {date}. Send a request; we confirm availability personally.", {
            date: updated.toLocaleDateString(currentLanguage() === "fr" ? "fr-FR" : currentLanguage() === "nl" ? "nl-NL" : currentLanguage() === "en" ? "en-GB" : currentLanguage() === "fr" ? "fr-FR" : currentLanguage() === "nl" ? "nl-NL" : currentLanguage() === "sv" ? "sv-SE" : "de-DE"),
        });
        return;
    }

    if (availabilityLoaded) {
        calendarStatus.textContent = tr("Availability sync is prepared. Dates will update after the Airbnb calendar secret is added in GitHub.");
        return;
    }

    calendarStatus.textContent = tr("Loading availability...");
}

function usesDirectSubmission() {
    return Boolean(window.lakeBookingForm?.accessKey);
}

function updateHelpTextDefault() {
    if (!helpText.classList.contains("error")) {
        helpText.textContent = usesDirectSubmission() ? tr("Send your request directly to us. We will review your plans and reply personally.") : tr("Your email app will open with your request ready to send. Please send the email to complete your enquiry.");
    }
}

async function calendarFetch(url) {
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try {const response=await fetch(url,{cache:'no-store',signal:controller.signal});if(!response.ok)throw Error('Calendar unavailable');return await response.json();}
    finally {clearTimeout(timer);}
}
async function loadOwnerDates() {
    const result = new Set(); let token = '';
    const pages=new Set();
    do {
        if(pages.has(token))throw Error('Invalid calendar pagination');pages.add(token);
        const data = await calendarFetch('https://firestore.googleapis.com/v1/projects/lake-house-dalarna-cleaning/databases/(default)/documents/ownerAvailability?pageSize=100'+(token?'&pageToken='+encodeURIComponent(token):''));
        if(!data || (data.documents && !Array.isArray(data.documents))) throw new Error('Invalid owner calendar');
        for(const document of data.documents||[]) {
            const f=document.fields;
            if(typeof f?.active?.booleanValue!=='boolean') throw new Error('Invalid owner range');
            if(!f.active.booleanValue) continue;
            const start=f.start?.stringValue,end=f.end?.stringValue;
            if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||start>=end) throw new Error('Invalid owner range');
            if(toDateKey(parseDateKey(start))!==start||toDateKey(parseDateKey(end))!==end||nightsBetween(start,end)>730)throw Error('Invalid owner dates');
            for(let day=parseDateKey(start);toDateKey(day)<end;day=addDays(day,1)) result.add(toDateKey(day));
        }
        token=data.nextPageToken||'';
    } while(token);
    return result;
}
async function loadAvailability() {
    try {
        const availability = await calendarFetch(`/availability.json?v=${Date.now()}`);
        if (!availability.coverage_start || !availability.coverage_end || !availability.updated_at
            || !Number.isFinite(Date.parse(availability.updated_at))) throw new Error("Calendar data is invalid");
        const ownerDates = await loadOwnerDates();
        bookedDates = collectUnavailableDates(availability);
        for (const day of ownerDates) bookedDates.add(day);
        coverageStart = availability.coverage_start;
        coverageEnd = availability.coverage_end;
        checkInInput.min = coverageStart;
        checkOutInput.min = coverageStart;
        checkInInput.max = toDateKey(addDays(parseDateKey(coverageEnd), -1));
        checkOutInput.max = checkInInput.max;
        availabilityUpdatedAt = availability.updated_at || "";
        availabilityLoaded = true;
        availabilityLoadFailed = false;
    } catch (error) {
        availabilityLoaded = true;
        availabilityLoadFailed = true;
    }

    updateCalendarStatus();
    renderCalendar();
    updateSummary();
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (requestSending || requestComplete || form.querySelector("[name=botcheck]")?.checked) return;
    const reviewedPromo = document.querySelector("[data-ski-row]").style.display !== "none";
    requestSending=true;
    validateSelection();
    await loadAvailability();
    requestSending=false;

    if (!validateSelection()) {
        helpText.textContent = tr("These dates are unavailable. Choose other dates.");
        helpText.classList.add("error");
        form.reportValidity();
        return;
    }

    if (!syncPartyComposition() || !form.reportValidity()) return;
    const formData = new FormData(form);
    const checkIn = formatValue(formData, "check_in");
    const checkOut = formatValue(formData, "check_out");
    const guests = formatValue(formData, "guests");
    const name = `${formatValue(formData, "first_name")} ${formatValue(formData, "last_name")}`;
    const adults = formatValue(formData, "adults");
    const children = String(formData.get("children") || "0");
    const country = formatValue(formData, "country");
    const email = formatValue(formData, "guest_email");
    const phone = formatValue(formData, "guest_phone");
    const message = formatValue(formData, "message");
    const nights = nightsBetween(checkIn, checkOut);
    const estimate = getStayEstimate(checkIn, checkOut, guests);
    if (reviewedPromo && !estimate?.skiDiscount) {
        helpText.textContent = ({fr:"Vérifiez le prix actualisé puis renvoyez la demande.",sv:"Priset har ändrats. Kontrollera summan och skicka igen.",de:"Bitte den neuen Preis prüfen und erneut senden.",nl:"Controleer de nieuwe prijs en verstuur opnieuw."})[currentLanguage()] || "Please review the updated price and submit again.";
        return;
    }

    if (!nights) {
        helpText.textContent = tr("Please choose a check-out date after check-in.");
        helpText.classList.add("error");
        return;
    }

    if (hasUnavailableBetween(checkIn, checkOut)) {
        helpText.textContent = tr("These dates appear unavailable. Please choose another stay or ask about alternatives.");
        helpText.classList.add("error");
        return;
    }

    const subject = currentLanguage() === "nl" ? `Boekingsaanvraag Lake House Dalarna ${checkIn} tot ${checkOut}` : `Booking request Lake House Dalarna ${checkIn} to ${checkOut}`;
    const body = currentLanguage() === "nl" ? [
 "Hallo Alexander,", "", "Ik wil graag een boekingsaanvraag sturen voor Lake House Dalarna.", "",
 `Aankomst: ${checkIn}`, `Vertrek: ${checkOut}`, `Nachten: ${nights}`,
 `Gasten: ${guests} (${adults} volwassenen, ${children} kinderen)`,
 `Geschatte totaalprijs: ${estimate ? formatSek(estimate.total) : "Op aanvraag"}`,
 `Verblijf: ${estimate ? formatSek(estimate.comparison) : "Op aanvraag"}`,
        ...(estimate?.skiDiscount ? [skiDiscountLabel(estimate, currentLanguage() === "nl" ? "nl" : "en") + ": −" + formatSek(estimate.skiDiscount)] : []),
 `Schoonmaak: ${formatSek(pricing.cleaning)} per verblijf`, `Beddengoed: ${formatSek(Number(guests) * pricing.linenPerGuest)}`, "",
 `Naam: ${name}`, `E-mail: ${email}`, `Telefoon / WhatsApp: ${phone}`, `Land: ${country}`, "", "Over ons en ons verblijf:", message, "",
 "Laat ons weten of deze data beschikbaar zijn en wat de definitieve prijs is.",
 "Ik begrijp dat het verblijf pas bevestigd is na uw persoonlijke boekingsbevestiging."
 ].join("\n") : [
        "Hello Alexander,",
        "",
        "I would like to send a direct booking request for Lake House Dalarna.",
        "",
        `Check-in: ${checkIn}`,
        `Check-out: ${checkOut}`,
        `Nights: ${nights}`,
        `Guests: ${guests} (${adults} adults, ${children} children)`,
        `Estimated price: ${estimate ? `${formatSek(estimate.total)} total (${formatSek(estimate.average)} accommodation per night average)` : "Not calculated"}`,
        `Accommodation: ${estimate ? formatSek(estimate.comparison) : "Price on request"}`,
        ...(estimate?.skiDiscount ? [skiDiscountLabel(estimate, currentLanguage() === "nl" ? "nl" : "en") + ": −" + formatSek(estimate.skiDiscount)] : []),
        `Cleaning: ${formatSek(pricing.cleaning)} per stay`,
        `Bed linen: ${formatSek(Number(guests) * pricing.linenPerGuest)}`,
        "",
        `Name: ${name}`,
        `Email: ${email}`,
        `Phone / WhatsApp: ${phone}`,
        `Country: ${country}`,
        "",
        "About us / our stay:",
        message,
        "",
        "Please let me know if these dates are available and what the total price would be.",
        "I understand that my stay is confirmed only after your personal booking confirmation.",
    ].join("\n");

    const requestBody = body;
    const emailUrl = `mailto:${bookingEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(requestBody)}`;
    const emailFallback = document.querySelector("[data-email-fallback]");
    emailFallback.href = emailUrl;
    emailFallback.onclick = async event => {
        event.preventDefault();
        if(requestSending)return;
        requestSending=true;
        await loadAvailability();
        requestSending=false;
        if(!validateSelection()||checkInInput.value!==checkIn||checkOutInput.value!==checkOut||String(getSelectedGuests())!==guests){
            emailFallback.hidden=true;
            helpText.textContent=tr("These dates are unavailable. Choose other dates.");
            helpText.classList.add('error');return;
        }
        window.location.href=emailUrl;
    };
    if (usesDirectSubmission()) {
        requestSending = true;
        validateSelection();
        emailFallback.hidden = true;
        helpText.classList.remove("error");
        helpText.textContent = tr("Sending your request…");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
            window.dispatchEvent(new Event('lakehouse-booking-request-attempt'));
            const response = await fetch("https://api.web3forms.com/submit", {
                method: "POST",
                headers: {"Content-Type":"application/json", "Accept":"application/json"},
                signal: controller.signal,
                body: JSON.stringify({
                    access_key: window.lakeBookingForm.accessKey,
                    subject, from_name: "Lake House Dalarna booking request",
                    name, email, phone, country, adults, children,
                    arrival: checkIn, departure: checkOut, guests,
                    message: requestBody, botcheck: false
                })
            });
            const result = await response.json();
            if (!response.ok || result.success !== true) throw new Error("Request not accepted");
            requestComplete = true;
            helpText.textContent = tr("Thank you — we have received your request. We will reply personally. Your stay is not confirmed yet.");
            window.dispatchEvent(new Event("lakehouse-booking-received"));
        } catch {
            window.dispatchEvent(new Event('lakehouse-booking-request-failed'));
            helpText.textContent = tr("We could not confirm receipt of your request. Your details are still here. Please try again or send it by email.");
            helpText.classList.add("error");
            emailFallback.hidden = false;
        } finally {
            clearTimeout(timeout);
            requestSending = false;
            validateSelection();
        }
        return;
    }

    helpText.textContent = tr("Your request is ready in your email app. Please send it there; your stay is not yet confirmed.");
    helpText.classList.remove("error");

    window.dispatchEvent(new Event("lakehouse-booking-submit"));
    window.dispatchEvent(new Event("lakehouse-contact-intent"));
    window.location.href = emailUrl;
});

function handleRequestInteraction(event) {
    requestComplete = false;
    document.querySelector('[data-email-fallback]').hidden=true;
    const field = event.target;
    if (["first_name", "last_name", "guest_email", "guest_phone", "country", "message"].includes(field?.name) && field.value.trim()) startBookingRequest();
    trackDateSelection();
    validateSelection();
}
form.addEventListener("input", handleRequestInteraction);
form.addEventListener("change", handleRequestInteraction);
function handleGuestChange(event) {
    if (event.isTrusted) {
        guestSelection = 'changed';
        emitCalendarAnalytics('lakehouse-booking-guests-changed', {
            guest_field: event.target === adultsInput ? 'adults' : 'children'
        });
    }
    syncPartyComposition();
}
adultsInput.addEventListener("change", handleGuestChange);
childrenInput.addEventListener("change", handleGuestChange);

prevButton.addEventListener("click", () => moveMonth(-1));
nextButton.addEventListener("click", () => moveMonth(1));
sendRequestLink.addEventListener("click", (event) => {
    event.preventDefault();
    updateSummary();
    helpText.classList.remove("error");
    if (!validateSelection()) {
        helpText.textContent = tr("Choose an available date range and guests before continuing.");
        helpText.classList.add("error");
        return;
    }

    if (!checkInInput.value || !checkOutInput.value || !getSelectedGuests()) {
        helpText.textContent = tr("Choose dates and guests above, then add your contact details here.");
    } else {
        helpText.textContent = tr("Your selected dates, guests and estimated price are included in the request.");
    }

    focusNextRequestField();
});
checkInInput.addEventListener("change", () => {
    checkOutInput.value = "";
    trackDateSelection();
    updateSummary();
    renderCalendar();
});
checkOutInput.addEventListener("change", () => {
    trackDateSelection();
    updateSummary();
    renderCalendar();
});
guestsInput.addEventListener("change", () => {
    syncGuestControls(guestsInput.value);
    updateSummary();
    renderCalendar();
});
priceGuestsInput.addEventListener("change", () => {
    syncGuestControls(priceGuestsInput.value);
    updateSummary();
    renderCalendar();
});

window.addEventListener("site-language-change", () => {
    updateCalendarStatus();
    updateHelpTextDefault();
    renderCalendar();
    updateSummary();
});

if (typeof IntersectionObserver !== "undefined") {
    new IntersectionObserver(entries => {
        calendarInView = entries.some(entry => entry.isIntersecting);
        if (calendarInView) trackCalendarMonth();
    }).observe(calendarGrid);
}
window.addEventListener("lakehouse-analytics-ready", () => {trackCalendarMonth();trackDateSelection();updateSummary();});

if (!adultsInput.value) syncGuestControls("2");
else guestSelection = 'restored';
updateHelpTextDefault();
updateCalendarStatus();
renderCalendar();
updateSummary();
loadAvailability();


