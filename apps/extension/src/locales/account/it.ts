import type { AccountMessages } from '../types';

export const itAccount: AccountMessages = {
  accountHint:
    'Gratuito e facoltativo: copia partite, mazzi e guide nel tuo account (server in UE) per usarli sugli altri dispositivi. Senza account tutto resta su questo dispositivo.',
  accountPrivacy: 'Informativa privacy',
  accountEmail: 'E-mail',
  accountSendCode: 'Invia il codice di accesso',
  accountCodeSent: 'Abbiamo inviato un codice di 6 cifre a {email}.',
  accountCode: 'Codice di 6 cifre',
  accountSignIn: 'Accedi',
  accountOtherEmail: 'Usa un’altra e-mail',
  accountSignedIn: 'Accesso eseguito come {email}',
  accountLastSync: 'Ultima sincronizzazione: {time}',
  accountNeverSynced: 'Non ancora sincronizzato',
  accountPending: '{n} modifiche da sincronizzare',
  accountSyncNow: 'Sincronizza ora',
  accountSyncing: 'Sincronizzazione…',
  accountSignOut: 'Esci',
  accountDelete: 'Elimina account',
  accountDeleteHint:
    'Elimina per sempre l’account e ogni copia nel cloud. I dati su questo dispositivo restano.',
  accountDeleteConfirm: 'Elimina il mio account e i dati nel cloud',
  accountDeleted: 'Account eliminato. I dati su questo dispositivo sono ancora qui.',
  accountInvalidEmail: 'Inserisci un indirizzo e-mail valido.',
  accountInvalidCode: 'Il codice è errato o scaduto. Controllalo o chiedine uno nuovo.',
  accountRateLimited: 'Troppi tentativi. Aspetta un minuto e riprova.',
  accountNoConsent: 'Firefox ha bisogno del tuo permesso per inviare e-mail e dati di gioco al tuo account.',
  accountFailed: 'Qualcosa è andato storto. Controlla la connessione e riprova.',
};
