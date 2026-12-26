interface ImportMetaEnv {
  readonly PUBLIC_SITE_URL: string;
  readonly PUBLIC_CHROME_WEB_STORE_URL: string;
  readonly PUBLIC_FIREFOX_ADD_ONS_URL: string;
  readonly PUBLIC_COMPANY_LEGAL_NAME: string;
  readonly PUBLIC_COMPANY_VAT_ID: string;
  readonly PUBLIC_COMPANY_ADDRESS: string;
  readonly PUBLIC_COMPANY_REA?: string;
  readonly PUBLIC_COMPANY_SHARE_CAPITAL?: string;
  readonly PUBLIC_COMPANY_URL: string;
  readonly PUBLIC_CONTACT_EMAIL: string;
  readonly PUBLIC_PRIVACY_EMAIL: string;
  readonly PUBLIC_SOURCE_REPO_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
