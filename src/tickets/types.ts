export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
export type TicketChannel = 'web' | 'api';
export type GatewayResult = 'approved' | 'declined';

/** UI labels (PRD §2.1). The API uses the raw status value. */
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

/** Statuses that occupy a seat (R05). */
export const OCCUPYING_STATUSES: readonly TicketStatus[] = ['pending', 'confirmed'];

export interface Ticket {
  id: string;
  eventId: string;
  userId: number | null;
  buyerEmail: string;
  channel: TicketChannel;
  code: string;
  status: TicketStatus;
  /** Price of the event at purchase time (R03, R12). */
  priceCents: number;
  cardLast4: string;
  gatewayResult: GatewayResult;
  gatewayRespondAt: Date;
  /** Check-in time (F05); `checkedIn` in the API = `checkedInAt !== null`. */
  checkedInAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TicketRow {
  id: string;
  event_id: string;
  user_id: number | null;
  buyer_email: string;
  channel: TicketChannel;
  code: string;
  status: TicketStatus;
  price_cents: number;
  card_last4: string;
  gateway_result: GatewayResult;
  gateway_respond_at: Date;
  checked_in_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export const TICKET_COLUMNS =
  'id, event_id, user_id, buyer_email, channel, code, status, price_cents, card_last4, gateway_result, gateway_respond_at, checked_in_at, created_at, updated_at';

export function toTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    eventId: row.event_id,
    userId: row.user_id,
    buyerEmail: row.buyer_email,
    channel: row.channel,
    code: row.code,
    status: row.status,
    priceCents: row.price_cents,
    cardLast4: row.card_last4,
    gatewayResult: row.gateway_result,
    gatewayRespondAt: row.gateway_respond_at,
    checkedInAt: row.checked_in_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
