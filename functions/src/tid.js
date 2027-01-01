'use strict';
// Norsk tid, uansett hvor serveren står.
const DEL = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

/** «2027-02-01 18:30» */
const oslo = (ms = Date.now()) => DEL.format(new Date(ms)).replace(',', '');
/** «2027-02-01» */
const idag = () => oslo().slice(0, 10);

module.exports = { oslo, idag };
