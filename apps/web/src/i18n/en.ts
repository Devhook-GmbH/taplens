import type { Dictionary } from './types';

export const en: Dictionary = {
  meta: {
    title: 'TapLens — Automatic Magic match tracker for your browser',
    description:
      'Free extension for Chrome, Edge and Brave: automatically tracks your Magic: The Gathering matches, shows opponent cards, estimates their archetype and computes your draw odds in real time.',
    ogAlt: 'TapLens overlay with opponent archetype and draw probabilities',
  },
  nav: { features: 'Features', pricing: 'Pricing', faq: 'FAQ', cta: 'Add to Chrome' },
  hero: {
    eyebrow: 'Browser extension · Free',
    title: ['Play the game.', 'TapLens keeps the notes.'],
    lede: 'Every match tracked automatically. Opponent cards, likely archetype and draw odds in an overlay that shrinks to an icon when you don’t need it.',
    cta: 'Add to Chrome — it’s free',
    secondary: 'See features',
    trust: ['No account needed', 'Data stays on your device', 'Chrome · Edge · Brave'],
    demoCaption: 'Live demo: try collapsing the overlay and switching tabs.',
  },
  features: {
    title: 'Everything you need. Nothing you don’t.',
    lede: 'The free plan includes more than other trackers charge for.',
    items: [
      {
        kicker: 'Automatic',
        title: 'Match detection',
        body: 'Matches, games, play or draw: logged without pressing a button.',
      },
      {
        kicker: 'Real time',
        title: 'In-game overlay',
        body: 'Opponent cards seen, archetype estimate and draw odds. Collapses to an icon.',
      },
      {
        kicker: 'One tap',
        title: 'Archetype check',
        body: 'Confirm the opponent’s archetype in a second after the match, for stats you can trust.',
      },
      {
        kicker: 'Unlimited',
        title: 'Local history',
        body: 'Every match stays on your device — no limits, no mandatory cloud.',
      },
      {
        kicker: 'Stats',
        title: 'Win rates that matter',
        body: 'Overall, per deck, per opposing archetype and on the play vs on the draw.',
      },
      { kicker: 'Tournament', title: 'PDF export', body: 'Decklist and sideboard guide, ready to print.' },
    ],
  },
  privacy: {
    title: 'Privacy by design, not by slogan.',
    body: 'Your matches live in your browser. Anonymous sideboard stats contain only cards, archetypes and results — never usernames, never IP addresses. Turn them off anytime.',
    points: ['No tracking cookies', 'Diagnostic snapshots without personal data', 'One-click opt-out'],
  },
  pricing: {
    title: 'Generous by default.',
    lede: 'The complete tracker is free, forever. Pro adds the community’s collective intelligence.',
    free: {
      name: 'Free',
      price: '€0',
      cadence: 'forever',
      note: 'The whole tracker, no limits.',
      cta: 'Install free',
      items: [
        'Automatic match detection',
        'Overlay with opponent cards, archetype and odds',
        'Unlimited on-device history',
        'Win rate overall, per deck, play/draw',
        'PDF decklist and sideboard guide',
        'Bug reports with anonymous diagnostics',
      ],
    },
    pro: {
      name: 'Pro',
      price: '€1.99',
      cadence: 'per month',
      note: 'For players who prep tournaments seriously.',
      cta: 'Go Pro',
      items: [
        'Everything in Free',
        'Pre-Game 2/3 reminder: how you sided last time',
        'Recommended sideboarding from anonymous community data',
        'Cloud sync across devices',
      ],
    },
    lifetime: 'Also available as a one-time Lifetime licence.',
  },
  faq: {
    title: 'Frequently asked questions',
    items: [
      {
        q: 'Is TapLens free?',
        a: 'Yes. The complete tracker — automatic detection, overlay, unlimited history, stats and PDF export — is free forever. Pro (€1.99/month or Lifetime) adds community sideboard recommendations and cloud sync.',
      },
      {
        q: 'Which browsers are supported?',
        a: 'Chrome, Microsoft Edge, Brave and other Chromium-based browsers that support Manifest V3 extensions.',
      },
      {
        q: 'Which game client is it compatible with?',
        a: 'TapLens is compatible with the endstep.cc web client. It is an independent project, not affiliated with or endorsed by Endstep or Wizards of the Coast.',
      },
      {
        q: 'Where is my data stored?',
        a: 'In your browser (IndexedDB), on your device. With Pro you can enable cloud sync, encrypted in transit.',
      },
      {
        q: 'What data does TapLens collect?',
        a: 'Only anonymous sideboard statistics: cards, archetypes, game number, play/draw and result. No usernames, no IP addresses, no identifiers. You can opt out in settings.',
      },
      {
        q: 'How do I report a problem?',
        a: 'Use the “Report a bug” button in the extension: it builds a diagnostic snapshot scrubbed of any personal data, which you can review before sending.',
      },
    ],
  },
  footer: {
    tagline: 'The Magic tracker that stays out of your way.',
    legal: 'Legal',
    privacy: 'Privacy Policy',
    cookies: 'Cookie Policy',
    vat: 'VAT',
    rea: 'REA',
    capital: 'Share capital',
    disclaimer:
      'TapLens is an independent project, not affiliated with, sponsored or endorsed by Endstep or Wizards of the Coast. Magic: The Gathering is a trademark of Wizards of the Coast LLC.',
    madeBy: 'A product by',
  },
  langSwitch: { label: 'Italiano', target: 'it' },
};
