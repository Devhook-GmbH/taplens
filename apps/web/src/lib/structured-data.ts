import type { WebEnv } from '@taplens/shared/env';
import type { Dictionary, Locale } from '../i18n';
import { htmlLang, localePath } from '../i18n';

type JsonLd = Record<string, unknown>;

/** schema.org graph for the home page: Organization + WebSite + SoftwareApplication + FAQPage. */
export const homeJsonLd = (env: WebEnv, dict: Dictionary, locale: Locale): JsonLd => {
  const url = `${env.PUBLIC_SITE_URL}${localePath(locale)}`.replace(/\/$/, '');
  const orgId = `${env.PUBLIC_COMPANY_URL}#organization`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': orgId,
        name: env.PUBLIC_COMPANY_LEGAL_NAME,
        url: env.PUBLIC_COMPANY_URL,
        vatID: env.PUBLIC_COMPANY_VAT_ID,
        email: env.PUBLIC_CONTACT_EMAIL,
        address: env.PUBLIC_COMPANY_ADDRESS,
      },
      {
        '@type': 'WebSite',
        '@id': `${env.PUBLIC_SITE_URL}#website`,
        url: env.PUBLIC_SITE_URL,
        name: 'TapLens',
        inLanguage: htmlLang[locale],
        publisher: { '@id': orgId },
      },
      {
        '@type': 'SoftwareApplication',
        name: 'TapLens',
        url,
        description: dict.meta.description,
        applicationCategory: 'BrowserApplication',
        applicationSubCategory: 'Game utility',
        operatingSystem: 'Chrome, Microsoft Edge, Brave (Chromium, Manifest V3)',
        inLanguage: htmlLang[locale],
        installUrl: env.PUBLIC_CHROME_WEB_STORE_URL,
        publisher: { '@id': orgId },
        offers: [
          { '@type': 'Offer', name: dict.pricing.free.name, price: '0', priceCurrency: 'EUR' },
          {
            '@type': 'Offer',
            name: dict.pricing.pro.name,
            price: '1.99',
            priceCurrency: 'EUR',
            priceSpecification: {
              '@type': 'UnitPriceSpecification',
              price: '1.99',
              priceCurrency: 'EUR',
              billingDuration: 'P1M',
            },
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: dict.faq.items.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };
};

/** Serialise JSON-LD safely for inline <script> embedding (prevents `</script>` breakout). */
export const serializeJsonLd = (data: JsonLd): string => JSON.stringify(data).replace(/</g, '\\u003c');
