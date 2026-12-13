/**
 * English master dictionary for the landing page. Its shape and `{placeholders}` define the
 * contract every other language must satisfy (`Messages<typeof en>`, checked at build time).
 * Legal strings support a tiny markup rendered by lib/rich-text.ts: **bold**, `code`, [text](href).
 */
export const en = {
  meta: {
    title: 'TapLens — Free Magic match tracker, compatible with endstep.cc',
    description:
      'Free extension for Chrome, Edge and Brave: automatically tracks your Magic: The Gathering matches, shows opponent cards, estimates their archetype and computes your draw odds in real time.',
    ogAlt: 'TapLens overlay with opponent archetype and draw probabilities',
  },
  skipLink: 'Skip to content',
  nav: {
    label: 'Main',
    features: 'Features',
    pricing: 'Pricing',
    faq: 'FAQ',
    about: 'About',
    cta: 'Add to Chrome',
  },
  hero: {
    eyebrow: 'Browser extension · Free',
    compat: 'Compatible with',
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
  about: {
    title: 'Who builds TapLens',
    body: [
      'TapLens is designed, developed and maintained by {company}.',
      'It is an independent project, not affiliated with Endstep or Wizards of the Coast. Support, bug reports and privacy requests are handled directly by our team, without intermediaries.',
    ],
    company: 'Visit the {company} website',
    contact: 'Write to us',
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
  langSwitch: { label: 'Language' },
  notFound: {
    meta: 'Page not found.',
    title: 'Out of focus.',
    body: 'The page you are looking for does not exist.',
    home: 'Back to the home page',
  },
  legal: {
    updated: 'Last updated',
    reviewNote:
      'Draft pending review by legal counsel. Translations are provided for convenience: in case of discrepancies, the Italian version prevails.',
    privacy: {
      title: 'Privacy Policy',
      description: 'How TapLens processes personal data under Regulation (EU) 2016/679 (GDPR).',
      sections: [
        {
          heading: '1. Data controller',
          paragraphs: [
            '**{company}**, {address}, VAT {vatId}. Privacy contact: [{privacyEmail}](mailto:{privacyEmail}).',
          ],
          items: [],
        },
        {
          heading: '2. General principle: your data stays on your device',
          paragraphs: [
            'The TapLens extension stores match history, decks and statistics only in your browser (IndexedDB and `chrome.storage`). This data is not sent to our servers unless you enable cloud sync on the Pro plan.',
          ],
          items: [],
        },
        {
          heading: '3. Data processed, purposes and legal bases',
          paragraphs: [],
          items: [
            '**Anonymous sideboard statistics** (on by default, can be turned off at any time): cards sided in/out, archetypes, game number, play/draw, result and ISO week. They contain no username, IP address, device or session identifier. They are anonymous data used to compute the community’s aggregated suggestions. The IP address needed to transport the request is not recorded. Their transmission is based on our legitimate interest in improving the suggestions (Art. 6(1)(f) GDPR): you can object at any time with the opt-out switch, which stops any sending immediately. In Firefox they are sent only if you also grant the data-collection permission.',
            '**Bug reports** (only on your initiative): extension version, browser type and version, diagnostic events scrubbed of e-mails, URLs with parameters, IPs and tokens, and the description you write. You can review the snapshot before sending it. Legal basis: your support request (Art. 6(1)(b) GDPR).',
            '**Pro account and payments**: e-mail address and subscription status; payment data is processed directly by Stripe and never passes through our systems. Legal basis: performance of the contract (Art. 6(1)(b)) and tax obligations (Art. 6(1)(c)).',
            '**Update e-mails**: e-mail address, only with your consent, which you can withdraw at any time through the link in every e-mail (Art. 6(1)(a)).',
            '**Website**: the site is static and uses no profiling cookies or analytics tools. The hosting provider may process technical security logs (IP address, user agent) for the strictly necessary time (Art. 6(1)(f), legitimate interest in the security of the service).',
          ],
        },
        {
          heading: '4. Processors and transfers',
          paragraphs: [
            'We use providers appointed as processors under Art. 28 GDPR: Cloudflare (website hosting), Supabase (authentication, Pro sync and bug reports, EU region), Stripe (payments), Resend (e-mail delivery). Any transfer outside the EU relies on the EU-US Data Privacy Framework or Standard Contractual Clauses.',
          ],
          items: [],
        },
        {
          heading: '5. Retention',
          paragraphs: [
            'Local data stays on your device until you uninstall the extension or delete it in the settings. Pro account data is kept for the duration of the subscription and then for the periods required by law. Bug reports are deleted within 12 months of being closed.',
          ],
          items: [],
        },
        {
          heading: '6. Your rights',
          paragraphs: [
            'You can exercise your rights of access, rectification, erasure, restriction, portability and objection (Arts. 15–22 GDPR) by writing to [{privacyEmail}](mailto:{privacyEmail}). You also have the right to lodge a complaint with the Italian Data Protection Authority ([garanteprivacy.it](https://www.garanteprivacy.it)) or with the supervisory authority of your country.',
          ],
          items: [],
        },
        {
          heading: '7. Children',
          paragraphs: ['The Pro service is not intended for children under 14.'],
          items: [],
        },
        {
          heading: '8. Automated decisions and optional data',
          paragraphs: [
            'TapLens takes no decision based solely on automated processing, including profiling (Art. 22 GDPR). Providing data is optional: the extension works fully without sending anything to us.',
          ],
          items: [],
        },
        {
          heading: '9. Changes to this policy',
          paragraphs: [
            'We publish every change on this page and update the date at the top. If a change affects how data already collected is processed, we will ask for your consent where the law requires it.',
          ],
          items: [],
        },
      ],
    },
    cookie: {
      title: 'Cookie Policy',
      description: 'How TapLens uses cookies and similar technologies.',
      sections: [
        {
          heading: 'No cookies, no banner',
          paragraphs: [
            'This site sets no profiling, analytics or third-party cookies and uses no tracking tools. That is why we do not ask for any consent: there is nothing to accept.',
          ],
          items: [],
        },
        {
          heading: 'Language preference',
          paragraphs: [
            'If you pick a language with the selector, the site remembers it in your browser’s local storage (`taplens.locale.v1`). It is not a cookie, it is never sent to us and it only serves the feature you asked for; you can delete it by clearing the site data.',
          ],
          items: [],
        },
        {
          heading: 'Fonts and resources',
          paragraphs: [
            'All resources, fonts included, are served from our own domain: no request is sent to external services such as Google Fonts while you browse.',
          ],
          items: [],
        },
        {
          heading: 'Extension',
          paragraphs: [
            'The extension stores your preferences (for example the overlay state, the language or the statistics opt-out) in `chrome.storage` on your device. They are not cookies and are not shared.',
          ],
          items: [],
        },
        {
          heading: 'Contact',
          paragraphs: ['For any question write to [{privacyEmail}](mailto:{privacyEmail}).'],
          items: [],
        },
      ],
    },
  },
} as const;
