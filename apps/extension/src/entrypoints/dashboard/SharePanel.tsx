import { useEffect, useRef, useState } from 'react';
import type { ExtensionMessages } from '../../locales';
import type { ShareCardInput } from './share-card';

type Strings = ExtensionMessages['dashboard'];

/** The share-card renderer is loaded only when a card is asked for (separate chunk). */
export type ShareCardLoader = () => Promise<{
  renderShareCard: (input: ShareCardInput) => Promise<Blob>;
  canCopyImage: () => boolean;
  copyImage: (blob: Blob) => Promise<void>;
}>;
export const loadShareCardRenderer: ShareCardLoader = () => import('./share-card');

const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/10 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400';

type State =
  | { status: 'busy' }
  | { status: 'error' }
  | { status: 'ready'; blob: Blob; url: string; copy: ((blob: Blob) => Promise<void>) | null };

/**
 * The deck's share card (PNG), drawn on this device when the panel opens: a preview, a download and,
 * where the browser allows images on the clipboard, a copy. Nothing is uploaded anywhere.
 */
export const SharePanel = ({
  s,
  card,
  alt,
  fileName,
  load = loadShareCardRenderer,
}: {
  s: Strings;
  card: ShareCardInput;
  /** Text alternative of the preview. */
  alt: string;
  fileName: string;
  load?: ShareCardLoader;
}) => {
  const [state, setState] = useState<State>({ status: 'busy' });
  const [copied, setCopied] = useState(false);
  // The card as it was when the panel opened: re-opening the panel draws it again.
  const input = useRef(card);

  // biome-ignore lint/correctness/useExhaustiveDependencies: drawn once per opening, from the card captured then.
  useEffect(() => {
    let live = true;
    let url: string | null = null;
    load()
      .then(async (renderer) => {
        const blob = await renderer.renderShareCard(input.current);
        if (!live) return;
        url = URL.createObjectURL(blob);
        setState({ status: 'ready', blob, url, copy: renderer.canCopyImage() ? renderer.copyImage : null });
      })
      .catch(() => live && setState({ status: 'error' }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  if (state.status === 'error')
    return (
      <p role="alert" className="text-sm text-ink-100">
        {s.shareError}
      </p>
    );
  if (state.status === 'busy') return <p aria-busy="true" className="h-11" />;

  const download = () => {
    const a = document.createElement('a');
    a.href = state.url;
    a.download = `${fileName.replace(/[^\w-]+/g, '-').toLowerCase() || 'deck'}.png`;
    a.click();
  };
  // Copy refused (permission, focus): the PNG is downloaded instead.
  const copy = () =>
    state.copy?.(state.blob).then(
      () => setCopied(true),
      () => download(),
    );

  return (
    <div className="space-y-3">
      <img
        src={state.url}
        alt={alt}
        width={600}
        height={338}
        className="h-auto w-full max-w-xl rounded-xl border border-ink-50/8"
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={download}>
          {s.shareDownload}
        </button>
        {state.copy && (
          <button type="button" className={button} onClick={() => void copy()}>
            {s.shareCopy}
          </button>
        )}
      </div>
      <p role="status" className="text-sm text-ink-200">
        {copied ? s.shareCopied : ''}
      </p>
    </div>
  );
};
