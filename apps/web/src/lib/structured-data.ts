import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import type { WebEnv } from '@taplens/shared/env';
import type { Dictionary, Locale } from '../i18n';
import { htmlLang, localePath } from '../i18n';
import { FEATURE_AVAILABILITY, FIREFOX_ADDON, supportedPlatforms, withAvailability } from './availability';

type JsonLd = Record<string, unknown>;

/** The license of the public repository (LICENSE at its root): a fact of the project, not configuration. */
export const LICENSE_URL = 'https://www.apache.org/licenses/LICENSE-2.0';

/**
 * schema.org graph for the home page: Organization + WebSite + SoftwareApplication + FAQPage +
 * WebPage (+ SoftwareSourceCode once the repository is public), cross-linked by @id so search and
 * generative engines resolve one entity per thing.
 */
export const homeJsonLd = (env: WebEnv, dict: Dictionary, locale: Locale): JsonLd => {
  const url = `${env.PUBLIC_SITE_URL}${localePath(locale)}`.replace(/\/$/, '');
  const orgId = `${env.PUBLIC_COMPANY_URL}#organization`;
  const appId = `${env.PUBLIC_SITE_URL}#software`;
  const image = `${env.PUBLIC_SITE_URL}/og.png`;
  const repo = env.PUBLIC_SOURCE_REPO_URL;
  const liveFeatures = withAvailability(dict.features.items, FEATURE_AVAILABILITY)
    .filter(({ soon }) => !soon)
    .map(({ item }) => `${item.title}: ${item.body}`);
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
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: env.PUBLIC_CONTACT_EMAIL,
          availableLanguage: Object.values(htmlLang),
        },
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
        '@id': appId,
        name: 'TapLens',
        url,
        description: dict.meta.description,
        image,
        screenshot: image,
        isAccessibleForFree: true,
        // Only shipped features: search engines and AI answers must not advertise what is coming.
        ...(liveFeatures.length > 0 && { featureList: liveFeatures }),
        softwareRequirements: `${ENDSTEP_ORIGIN} (web client)`,
        applicationCategory: 'BrowserApplication',
        applicationSubCategory: 'Game utility',
        operatingSystem: supportedPlatforms(),
        inLanguage: htmlLang[locale],
        installUrl: env.PUBLIC_CHROME_WEB_STORE_URL,
        // The store listings are the same product: lets engines merge them into one entity.
        sameAs: [
          env.PUBLIC_CHROME_WEB_STORE_URL,
          ...(FIREFOX_ADDON === 'live' ? [env.PUBLIC_FIREFOX_ADD_ONS_URL] : []),
        ],
        publisher: { '@id': orgId },
        // Open source: the license and the code are stated only while the repository is configured.
        ...(repo && { license: LICENSE_URL, subjectOf: { '@id': `${env.PUBLIC_SITE_URL}#source` } }),
        // TapLens is entirely free: a single zero-price offer, installed from the store.
        offers: {
          '@type': 'Offer',
          name: dict.pricing.free.name,
          price: '0',
          priceCurrency: 'EUR',
          url: env.PUBLIC_CHROME_WEB_STORE_URL,
          availability: 'https://schema.org/InStock',
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: dict.faq.items.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: dict.meta.title,
        description: dict.meta.description,
        inLanguage: htmlLang[locale],
        isPartOf: { '@id': `${env.PUBLIC_SITE_URL}#website` },
        about: { '@id': appId },
        primaryImageOfPage: image,
        publisher: { '@id': orgId },
      },
      ...(repo
        ? [
            {
              '@type': 'SoftwareSourceCode',
              '@id': `${env.PUBLIC_SITE_URL}#source`,
              name: 'TapLens',
              codeRepository: repo,
              license: LICENSE_URL,
              programmingLanguage: 'TypeScript',
              targetProduct: { '@id': appId },
              publisher: { '@id': orgId },
            },
          ]
        : []),
    ],
  };
};

/** Serialise JSON-LD safely for inline <script> embedding (prevents `</script>` breakout). */
export const serializeJsonLd = (data: JsonLd): string => JSON.stringify(data).replace(/</g, '\\u003c');
