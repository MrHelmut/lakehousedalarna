/* Local, stateless preparation only. No Stripe API calls or payment creation. */
const select = (name) => document.querySelector(name);
const adminForm = select("[data-admin-form]");
const checkInInput = select("[data-admin-check-in]");
const checkOutInput = select("[data-admin-check-out]");
const guestsInput = select("[data-admin-guests]");
const totalInput = select("[data-admin-total-input]");
const paidInput = select("[data-admin-paid]");
const kindInput = select("[data-admin-kind]");
const partialInput = select("[data-admin-partial]");
const partialField = select("[data-admin-partial-field]");
const languageInput = select("[data-admin-language]");
const nameInput = select("[data-admin-guest-name]");
const noteInput = select("[data-admin-note]");
const totalOutput = select("[data-admin-total]");
const nightsOutput = select("[data-admin-nights]");
const agreedOutput = select("[data-admin-agreed]");
const paidOutput = select("[data-admin-paid-line]");
const paymentOutput = select("[data-admin-payment]");
const balanceOutput = select("[data-admin-balance]");
const stripeOutput = select("[data-stripe-output]");
const emailOutput = select("[data-email-output]");
const helpOutput = select("[data-admin-help]");
const copyStripeButton = select("[data-copy-stripe]");
const copyEmailButton = select("[data-copy-email]");

const formatSek = (amount) => new Intl.NumberFormat("sv-SE", {
    style: "currency", currency: "SEK", maximumFractionDigits: 0,
}).format(amount);
const wholeNumber = (value) => value !== "" && Number.isSafeInteger(Number(value));
const kinds = {
    full: { sv: "Hela beloppet", en: "Full payment" },
    deposit: { sv: "Handpenning", en: "Booking deposit" },
    installment: { sv: "Delbetalning", en: "Instalment" },
    final: { sv: "Slutbetalning", en: "Final payment" },
};

function paymentPlan(total, paid, kind, partial) {
    if (!wholeNumber(total) || Number(total) <= 0 ||
        !wholeNumber(paid) || Number(paid) < 0 ||
        Number(paid) >= Number(total) || !kinds[kind]) return null;
    total = Number(total);
    paid = Number(paid);
    const remaining = total - paid;
    let amount;
    if (kind === "full") {
        if (paid !== 0) return null;
        amount = total;
    } else if (kind === "final") {
        if (paid === 0) return null;
        amount = remaining;
    } else {
        if (!wholeNumber(partial) || Number(partial) <= 0 ||
            Number(partial) >= remaining) return null;
        if (kind === "deposit" && paid !== 0) return null;
        if (kind === "installment" && paid === 0) return null;
        amount = Number(partial);
    }
    return { total, paid, amount, balance: remaining - amount };
}

function validNights(checkIn, checkOut) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) return null;
    const nights = (Date.parse(checkOut + "T00:00:00Z") - Date.parse(checkIn + "T00:00:00Z")) / 86400000;
    return Number.isInteger(nights) && nights > 0 ? nights : null;
}

function buildOutputs() {
    const kind = kindInput.value;
    const isPartial = kind === "deposit" || kind === "installment";
    partialField.hidden = !isPartial;
    partialInput.disabled = !isPartial;
    const nights = validNights(checkInInput.value, checkOutInput.value);
    const guestCount = Number(guestsInput.value);
    const plan = paymentPlan(totalInput.value, paidInput.value, kind, partialInput.value);
    const ready = nights && Number.isInteger(guestCount) && guestCount >= 1 && guestCount <= 6 && plan;
    copyStripeButton.disabled = copyEmailButton.disabled = !ready;
    nightsOutput.textContent = nights ? String(nights) : "-";
    agreedOutput.textContent = wholeNumber(totalInput.value) && Number(totalInput.value) > 0 ? formatSek(Number(totalInput.value)) : "-";
    paidOutput.textContent = wholeNumber(paidInput.value) && Number(paidInput.value) >= 0 ? formatSek(Number(paidInput.value)) : "-";
    if (!ready) {
        totalOutput.textContent = "Kontrollera uppgifterna";
        paymentOutput.textContent = balanceOutput.textContent = "-";
        stripeOutput.textContent = emailOutput.textContent = "Fyll i giltiga datum, antal gäster och de överenskomna beloppen.";
        helpOutput.textContent = "Handpenning: inget tidigare betalt. Delbetalning: beloppet måste understiga resterande saldo. Slutbetalning: hela återstående beloppet.";
        return;
    }
    const period = checkInInput.value + " – " + checkOutInput.value;
    const title = "Lake House Dalarna – " + kinds[kind].en + " – " + period;
    const lang = languageInput.value === "sv" ? "sv" : "en";
    const name = nameInput.value.trim();
    const note = noteInput.value.trim();
    const balance = formatSek(plan.balance);
    const amount = formatSek(plan.amount);
    totalOutput.textContent = paymentOutput.textContent = amount;
    balanceOutput.textContent = balance;
    stripeOutput.textContent = [
        "STRIPE – ONLY LAKEHOUSEDALARNA",
        "Account: Lakehousedalarna (NOT ferienhausliebe.de)",
        "Product name: " + title,
        "Description: " + guestCount + " guests, " + nights + " nights. " + kinds[kind].en + ".",
        "One-time amount: " + plan.amount + " SEK",
        "Quantity: 1 (not adjustable)",
        "Limit: one completed payment",
        "Verify account, amount, currency and live/test mode before sharing.",
        "Check actual payment in Stripe before marking it received. Follow agreed booking terms.",
    ].join("\n");
    if (lang === "sv") {
        emailOutput.textContent = [
            name ? "Hej " + name + "!" : "Hej!",
            "",
            "Tack för er bokningsförfrågan. Här kommer betalningsunderlaget för den överenskomna vistelsen " + period + " för " + guestCount + " gäster.",
            "Överenskommet totalpris: " + formatSek(plan.total),
            "Redan betalt: " + formatSek(plan.paid),
            kinds[kind].sv + ": " + amount,
            "Återstår efter denna betalning: " + balance,
            "",
            "Säker kortbetalning via Stripe: [KLISTRA IN VERIFIERAD BETALNINGSLÄNK HÄR]",
            "Bokningen och eventuell återstående betalning följer våra skriftligt överenskomna villkor.",
            note,
            "",
            "Vänliga hälsningar,",
            "Alexander",
            "Lake House Dalarna",
        ].join("\n");
    } else {
        emailOutput.textContent = [
            name ? "Hello " + name + "!" : "Hello!",
            "",
            "Thank you for your booking request. Here are the payment details for your agreed stay " + period + " for " + guestCount + " guests.",
            "Agreed total: " + plan.total + " SEK",
            "Already paid: " + plan.paid + " SEK",
            kinds[kind].en + ": " + plan.amount + " SEK",
            "Remaining after this payment: " + plan.balance + " SEK",
            "",
            "Secure card payment via Stripe: [PASTE VERIFIED PAYMENT LINK HERE]",
            "The booking and any remaining payment follow our agreed written terms.",
            note,
            "",
            "Kind regards,",
            "Alexander",
            "Lake House Dalarna",
        ].join("\n");
    }
    helpOutput.textContent = "Kontrollera bokningen och beloppet. Skapa länken i rätt Stripe-konto. Skicka inte en testlänk till gästen.";
}

async function copyText(text, label) {
    try {
        await navigator.clipboard.writeText(text);
        helpOutput.textContent = label + " kopierat.";
    } catch {
        helpOutput.textContent = "Kopiering misslyckades. Markera texten och kopiera manuellt.";
    }
}

adminForm.addEventListener("submit", (event) => event.preventDefault());
adminForm.addEventListener("input", buildOutputs);
adminForm.addEventListener("change", buildOutputs);
copyStripeButton.addEventListener("click", () => { if (!copyStripeButton.disabled) copyText(stripeOutput.textContent, "Stripe-underlag"); });
copyEmailButton.addEventListener("click", () => { if (!copyEmailButton.disabled) copyText(emailOutput.textContent, "Gästmeddelande"); });
buildOutputs();