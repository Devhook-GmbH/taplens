import type { ExtensionMessages } from './types';

export const fr: ExtensionMessages = {
  store: {
    name: 'TapLens — Tracker de parties Magic',
    description:
      'Suivi automatique de vos parties de Magic: The Gathering, archétype adverse et probabilités de pioche. Compatible endstep.cc.',
  },
  popup: {
    title: 'Vos matchs',
    matches: 'Matchs',
    winRate: 'Taux de victoire',
    onThePlay: 'En commençant',
    onTheDraw: 'En piochant',
    empty: 'Aucun match pour l’instant. Lancez une partie : TapLens la suivra automatiquement.',
    telemetry: 'Partager des stats de sideboard anonymes',
    telemetryHint:
      'Désactivé tant que vous ne l’activez pas. Uniquement cartes, archétypes et résultats : aucun nom d’utilisateur, aucune IP.',
    language: 'Langue',
    languageAuto: 'Automatique (navigateur)',
    reportBug: 'Signaler un bug',
    reportTitle: 'Signaler un bug',
    close: 'Fermer',
    snapshotTitle: 'Instantané de diagnostic (sans données personnelles)',
    copyAndOpen: 'Copier et ouvrir le formulaire',
    copied: 'Copié — collez-le dans le formulaire',
    website: 'Site web',
    statsError:
      'Statistiques indisponibles pour le moment. Vos matchs sont en sécurité — essayez de rouvrir TapLens.',
    retry: 'Réessayer',
    snapshotError: 'Impossible de générer l’instantané de diagnostic. Réessayez dans un instant.',
    copyError: 'Échec de la copie — sélectionnez le texte ci-dessus et copiez-le manuellement.',
    description: 'Que s’est-il passé ? (facultatif)',
    descriptionHint: 'Les e-mails, liens avec paramètres et jetons sont supprimés automatiquement.',
    send: 'Envoyer le signalement',
    sending: 'Envoi…',
    sent: 'Merci, votre signalement a été envoyé.',
    sendError: 'Échec de l’envoi. Réessayez, ou copiez l’instantané et utilisez le formulaire.',
  },
};
