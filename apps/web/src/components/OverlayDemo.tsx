import { demoOverlayModel, Overlay, type OverlayLocale } from '@taplens/ui';

/** The real extension overlay component, rendered as a live demo — the mockup can never drift. */
export const OverlayDemo = ({ locale }: { locale: OverlayLocale }) => (
  <Overlay model={demoOverlayModel} locale={locale} placement="inline" />
);
