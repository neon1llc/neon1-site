// shared/booking-link.mjs - Tells which links book a call, so the visit counter can count them.

// Every event under neon1's Calendly account books a call, so the match is the account, not one event
export function isBookingLink(url) {
  return url.hostname === "calendly.com" && url.pathname.startsWith("/book-neon1/");
}
