// Official places to book or buy tickets, by place id. Every entry was opened and checked by hand (the page belongs to the venue or its operator).
// No resellers. A place without an entry simply has no Book button (it still has Open in Maps). Add an entry only after checking the page.
export const BOOKING = Object.freeze({
  "att-kul-013": "https://www.klbirdpark.com/buy-ticket/step1",
  "att-kul-019": "https://www.aquariaklcc.com",
  "att-kul-014": "https://www.iamm.org.my",
  "att-png-009": "https://www.penanghill.gov.my/index.php/en/tickets",
  "att-png-018": "https://www.entopia.com",
  "att-png-019": "https://www.tropicalspicegarden.com",
  "att-png-020": "https://www.escape.my",
  "att-png-004": "https://www.cheongfatttzemansion.com",
  "att-kdh-001": "https://panoramalangkawi.com/skycab/",
  "att-mlk-007": "https://www.menaratamingsari.com",
  "att-mlk-005": "https://melakarivercruise.my/",
  "att-jhr-011": "https://www.desarucoast.com",
  "att-sgr-002": "https://sunwaylagoon.com/etickets/",
  "att-phg-004": "https://www.gentingskyworlds.com",
  "att-prk-009": "https://sunwaylostworldoftambun.com",
  "att-sbh-030": "https://www.marimariculturalvillage.my/",
  "att-sbh-002": "https://www.sabahparks.org.my",
  "att-sbh-001": "https://www.sabahparks.org.my",
  "att-swk-008": "https://mulupark.com/plan-your-trip",
});
export const bookingUrl = (id) => (Object.prototype.hasOwnProperty.call(BOOKING, id) ? BOOKING[id] : null);
