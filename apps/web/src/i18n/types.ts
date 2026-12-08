export type Locale = 'it' | 'en';

export interface Faq {
  readonly q: string;
  readonly a: string;
}

export interface Feature {
  readonly title: string;
  readonly body: string;
  readonly kicker: string;
}

export interface Plan {
  readonly name: string;
  readonly price: string;
  readonly cadence: string;
  readonly note: string;
  readonly cta: string;
  readonly items: readonly string[];
}

export interface Dictionary {
  readonly meta: { readonly title: string; readonly description: string; readonly ogAlt: string };
  readonly nav: {
    readonly features: string;
    readonly pricing: string;
    readonly faq: string;
    readonly cta: string;
  };
  readonly hero: {
    readonly eyebrow: string;
    readonly title: readonly [string, string];
    readonly lede: string;
    readonly cta: string;
    readonly secondary: string;
    readonly trust: readonly string[];
    readonly demoCaption: string;
  };
  readonly features: { readonly title: string; readonly lede: string; readonly items: readonly Feature[] };
  readonly privacy: { readonly title: string; readonly body: string; readonly points: readonly string[] };
  readonly pricing: {
    readonly title: string;
    readonly lede: string;
    readonly free: Plan;
    readonly pro: Plan;
    readonly lifetime: string;
  };
  readonly faq: { readonly title: string; readonly items: readonly Faq[] };
  readonly footer: {
    readonly tagline: string;
    readonly legal: string;
    readonly privacy: string;
    readonly cookies: string;
    readonly vat: string;
    readonly rea: string;
    readonly capital: string;
    readonly disclaimer: string;
    readonly madeBy: string;
  };
  readonly langSwitch: { readonly label: string; readonly target: string };
}
