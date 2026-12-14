/**
 * Optional account panel (ADR-0017): its own module, so only the lazily loaded account chunk
 * includes it and builds with the account flag off ship none of it. Other languages must match it.
 */
export const enAccount = {
  accountHint:
    'Free and optional: copies your matches, decks and guides to your account (EU servers) to use them on your other devices. Without an account everything stays on this device.',
  accountPrivacy: 'Privacy policy',
  accountEmail: 'E-mail',
  accountSendCode: 'Send sign-in code',
  accountCodeSent: 'We sent a 6-digit code to {email}.',
  accountCode: '6-digit code',
  accountSignIn: 'Sign in',
  accountOtherEmail: 'Use another e-mail',
  accountSignedIn: 'Signed in as {email}',
  accountLastSync: 'Last sync: {time}',
  accountNeverSynced: 'Not synced yet',
  accountPending: '{n} changes waiting to sync',
  accountSyncNow: 'Sync now',
  accountSyncing: 'Syncing…',
  accountSignOut: 'Sign out',
  accountDelete: 'Delete account',
  accountDeleteHint:
    'Deletes your account and every copy in the cloud, for good. The data on this device stays.',
  accountDeleteConfirm: 'Delete my account and cloud data',
  accountDeleted: 'Account deleted. Your data on this device is still here.',
  accountInvalidEmail: 'Enter a valid e-mail address.',
  accountInvalidCode: 'That code is wrong or expired. Check it, or ask for a new one.',
  accountRateLimited: 'Too many attempts. Wait a minute and try again.',
  accountNoConsent: 'Firefox needs your permission to send your e-mail and game data to your account.',
  accountFailed: 'Something went wrong. Check your connection and try again.',
} as const;
