import { demoOverlayModel, Overlay, type OverlayLocale } from '@taplens/ui';

/**
 * The real extension overlay component, rendered as a live demo — the mockup can never drift. Placed
 * `contained`: visitors drag, resize (edges, corners) and shrink it to the lens exactly as in game,
 * clamped to the positioned frame around it, so it can never overflow the page.
 */
export const OverlayDemo = ({ locale }: { locale: OverlayLocale }) => (
  <Overlay model={demoOverlayModel} locale={locale} placement="contained" />
);
