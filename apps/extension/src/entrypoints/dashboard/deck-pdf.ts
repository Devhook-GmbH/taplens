import type { Deck, MatchupPlan } from '@taplens/shared';
import type { PdfBlock, PdfOptions } from '@taplens/shared/pdf';
import { PUBLISHER_MARK } from '@taplens/ui';
import type { ExtensionMessages } from '../../locales';
import { deckSheet } from './deck-sheet';

/** The PDF writer is loaded only when a PDF is requested (separate chunk). */
export type PdfLoader = () => Promise<{
  buildTextPdf: (blocks: readonly PdfBlock[], options?: PdfOptions) => Uint8Array;
}>;
export const loadPdfWriter: PdfLoader = () => import('@taplens/shared/pdf');

/** Who publishes TapLens, from configuration (WXT_COMPANY_NAME / WXT_COMPANY_URL). */
export interface PdfPublisher {
  readonly publisher: string;
  readonly publisherUrl: string;
  readonly formatDate: (date: Date) => string;
}

/**
 * The 2-page deck sheet (ADR-0036) as a download: page 1 the decklist, page 2 the sideboard guide.
 * Built on this device; nothing is sent anywhere.
 */
export const downloadDeckPdf = async (
  deck: Deck,
  plans: readonly MatchupPlan[],
  s: ExtensionMessages['dashboard'],
  ctx: PdfPublisher & { archetypeName: (id: string) => string; loadPdf?: PdfLoader },
): Promise<void> => {
  const { buildTextPdf } = await (ctx.loadPdf ?? loadPdfWriter)();
  const sheet = deckSheet(deck, plans, s, {
    archetypeName: ctx.archetypeName,
    date: ctx.formatDate(new Date()),
    publisher: { name: ctx.publisher, url: ctx.publisherUrl, mark: PUBLISHER_MARK },
  });
  const bytes = buildTextPdf(sheet.blocks, sheet.options);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${deck.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'deck'}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
