/** Minimal shape of `browser.permissions` used here (Firefox built-in data consent, FF ≥ 140). */
export interface PermissionsApi {
  contains(permissions: { data_collection: string[] }): Promise<boolean>;
}

/**
 * Firefox requires anonymous technical telemetry to be an OPTIONAL data-collection permission the
 * user grants. Fail closed: no API, an error or a denial all mean "no consent".
 */
export const hasTechnicalDataConsent = async (permissions: PermissionsApi | undefined): Promise<boolean> => {
  try {
    return (await permissions?.contains({ data_collection: ['technicalAndInteraction'] })) === true;
  } catch {
    return false;
  }
};
