/** Minimal shape of `browser.permissions` used here (Firefox built-in data consent, FF ≥ 140). */
export interface PermissionsApi {
  contains(permissions: { data_collection: string[] }): Promise<boolean>;
  request?(permissions: { data_collection: string[] }): Promise<boolean>;
}

const TECHNICAL = { data_collection: ['technicalAndInteraction'] };

/**
 * Firefox requires anonymous technical telemetry to be an OPTIONAL data-collection permission the
 * user grants. Fail closed: no API, an error or a denial all mean "no consent".
 */
export const hasTechnicalDataConsent = async (permissions: PermissionsApi | undefined): Promise<boolean> => {
  try {
    return (await permissions?.contains(TECHNICAL)) === true;
  } catch {
    return false;
  }
};

/**
 * Asks Firefox for the optional data-collection permission. Must run inside the user's click (no
 * await before it). Fail closed: no API, an error or a refusal all mean "no consent".
 */
export const requestTechnicalDataConsent = (permissions: PermissionsApi | undefined): Promise<boolean> => {
  try {
    const pending = permissions?.request?.(TECHNICAL);
    if (!pending) return Promise.resolve(false);
    return pending.then((granted) => granted === true).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
};

/**
 * The optional account sends the e-mail address and the player's own game data to their account:
 * on Firefox both are optional data-collection permissions, requested in the sign-in click.
 */
const ACCOUNT = { data_collection: ['personallyIdentifyingInfo', 'websiteContent'] };

export const hasAccountDataConsent = async (permissions: PermissionsApi | undefined): Promise<boolean> => {
  try {
    return (await permissions?.contains(ACCOUNT)) === true;
  } catch {
    return false;
  }
};

export const requestAccountDataConsent = (permissions: PermissionsApi | undefined): Promise<boolean> => {
  try {
    const pending = permissions?.request?.(ACCOUNT);
    if (!pending) return Promise.resolve(false);
    return pending.then((granted) => granted === true).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
};
