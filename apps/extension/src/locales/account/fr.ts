import type { AccountMessages } from '../types';

export const frAccount: AccountMessages = {
  accountHint:
    'Gratuit et facultatif : copie vos parties, decks et guides dans votre compte (serveurs dans l’UE) pour les utiliser sur vos autres appareils. Sans compte, tout reste sur cet appareil.',
  accountPrivacy: 'Politique de confidentialité',
  accountEmail: 'E-mail',
  accountSendCode: 'Envoyer le code de connexion',
  accountCodeSent: 'Nous avons envoyé un code à 6 chiffres à {email}.',
  accountCode: 'Code à 6 chiffres',
  accountSignIn: 'Se connecter',
  accountOtherEmail: 'Utiliser un autre e-mail',
  accountSignedIn: 'Connecté en tant que {email}',
  accountLastSync: 'Dernière synchronisation : {time}',
  accountNeverSynced: 'Pas encore synchronisé',
  accountPending: '{n} modifications à synchroniser',
  accountSyncNow: 'Synchroniser maintenant',
  accountSyncing: 'Synchronisation…',
  accountSignOut: 'Se déconnecter',
  accountDelete: 'Supprimer le compte',
  accountDeleteHint:
    'Supprime définitivement votre compte et toutes les copies dans le cloud. Les données de cet appareil restent.',
  accountDeleteConfirm: 'Supprimer mon compte et les données du cloud',
  accountDeleted: 'Compte supprimé. Vos données sur cet appareil sont toujours là.',
  accountInvalidEmail: 'Saisissez une adresse e-mail valide.',
  accountInvalidCode: 'Ce code est incorrect ou expiré. Vérifiez-le ou demandez-en un nouveau.',
  accountRateLimited: 'Trop de tentatives. Attendez une minute et réessayez.',
  accountNoConsent:
    'Firefox a besoin de votre autorisation pour envoyer votre e-mail et vos données de jeu à votre compte.',
  accountFailed: 'Une erreur est survenue. Vérifiez votre connexion et réessayez.',
};
