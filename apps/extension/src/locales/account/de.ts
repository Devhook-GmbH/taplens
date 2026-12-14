import type { AccountMessages } from '../types';

export const deAccount: AccountMessages = {
  accountHint:
    'Kostenlos und optional: kopiert deine Matches, Decks und Guides in dein Konto (Server in der EU), um sie auf anderen Geräten zu nutzen. Ohne Konto bleibt alles auf diesem Gerät.',
  accountPrivacy: 'Datenschutzerklärung',
  accountEmail: 'E-Mail',
  accountSendCode: 'Anmeldecode senden',
  accountCodeSent: 'Wir haben einen 6-stelligen Code an {email} gesendet.',
  accountCode: '6-stelliger Code',
  accountSignIn: 'Anmelden',
  accountOtherEmail: 'Andere E-Mail verwenden',
  accountSignedIn: 'Angemeldet als {email}',
  accountLastSync: 'Zuletzt synchronisiert: {time}',
  accountNeverSynced: 'Noch nicht synchronisiert',
  accountPending: '{n} Änderungen warten auf Synchronisierung',
  accountSyncNow: 'Jetzt synchronisieren',
  accountSyncing: 'Wird synchronisiert…',
  accountSignOut: 'Abmelden',
  accountDelete: 'Konto löschen',
  accountDeleteHint:
    'Löscht dein Konto und jede Kopie in der Cloud endgültig. Die Daten auf diesem Gerät bleiben.',
  accountDeleteConfirm: 'Mein Konto und die Cloud-Daten löschen',
  accountDeleted: 'Konto gelöscht. Deine Daten auf diesem Gerät sind noch da.',
  accountInvalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
  accountInvalidCode: 'Der Code ist falsch oder abgelaufen. Prüfe ihn oder fordere einen neuen an.',
  accountRateLimited: 'Zu viele Versuche. Warte eine Minute und versuche es erneut.',
  accountNoConsent: 'Firefox braucht deine Erlaubnis, um E-Mail und Spieldaten an dein Konto zu senden.',
  accountFailed: 'Etwas ist schiefgelaufen. Prüfe deine Verbindung und versuche es erneut.',
};
