/**
 * Whether a broadcast to the subscribers segment would reach anyone, from the first page of its
 * contacts. Resend refuses to send to a segment with no contacts (422 validation_error); a product
 * with no subscribers yet is a normal state, not a failed release.
 */
export type AudienceState = 'empty' | 'all-unsubscribed' | 'reachable';

export const audienceState = (
  contacts: ReadonlyArray<{ readonly unsubscribed: boolean }>,
  hasMore: boolean,
): AudienceState => {
  if (contacts.some((c) => !c.unsubscribed)) return 'reachable';
  // More pages may hold a subscriber: let Resend decide rather than skip a real audience.
  if (hasMore) return 'reachable';
  return contacts.length === 0 ? 'empty' : 'all-unsubscribed';
};
