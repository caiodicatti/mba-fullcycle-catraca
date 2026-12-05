/**
 * Shared ticket services (PRD §2.6), provided by F03 for F04–F07:
 * - `getSeatStats(db, eventId)` → `{ capacity, occupied, available }` (R05)
 * - `availableSeatsMap(db, ids)`, `listEventsForSale(db)`, `getEventForSale(db, id)` (listings)
 * - `createPurchase(db, { eventId, cardNumber, buyerEmail, userId?, channel })` (R06, R07)
 * - `getTicketById(db, id)`, `findTicketByCode(db, code)`, `listTicketsByUser(db, userId)`
 * - `processDueTickets(db)` / `startGatewayWorker(db)` (R08, R11)
 */
export * from './gateway.js';
export * from './purchase.js';
export * from './queries.js';
export * from './seats.js';
export * from './types.js';
export * from './worker.js';
