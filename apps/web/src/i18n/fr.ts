import type { Dictionary } from './types';

export const fr: Dictionary = {
  meta: {
    title: 'TapLens — Tracker gratuit de parties Magic, compatible avec endstep.cc',
    description:
      'Extension gratuite pour Chrome, Edge et Brave : suit automatiquement vos parties de Magic: The Gathering, affiche les cartes de l’adversaire, estime son archétype et calcule vos probabilités de pioche en temps réel.',
    ogAlt: 'Overlay TapLens avec l’archétype adverse et les probabilités de pioche',
  },
  skipLink: 'Aller au contenu',
  nav: {
    label: 'Principal',
    features: 'Fonctionnalités',
    pricing: 'Tarifs',
    faq: 'FAQ',
    about: 'À propos',
    cta: 'Ajouter à Chrome',
  },
  hero: {
    eyebrow: 'Extension de navigateur · Gratuite',
    compat: 'Compatible avec',
    title: ['Jouez la partie.', 'TapLens prend les notes.'],
    lede: 'Chaque match suivi automatiquement. Cartes adverses, archétype probable et probabilités de pioche dans un overlay qui se réduit à une icône quand vous n’en avez pas besoin.',
    cta: 'Ajouter à Chrome — c’est gratuit',
    secondary: 'Voir les fonctionnalités',
    trust: ['Aucun compte requis', 'Vos données restent sur votre appareil', 'Chrome · Edge · Brave'],
    demoCaption: 'Démo interactive : essayez de réduire l’overlay et de changer d’onglet.',
  },
  features: {
    title: 'Tout ce qu’il vous faut. Rien de superflu.',
    lede: 'L’offre gratuite inclut plus que ce que les autres trackers font payer.',
    items: [
      {
        kicker: 'Automatique',
        title: 'Détection des matchs',
        body: 'Matchs, manches, commencer ou piocher : tout est enregistré sans appuyer sur un bouton.',
      },
      {
        kicker: 'En temps réel',
        title: 'Overlay en jeu',
        body: 'Cartes adverses vues, estimation de l’archétype et probabilités de pioche. Se réduit à une icône.',
      },
      {
        kicker: 'En un clic',
        title: 'Validation de l’archétype',
        body: 'Confirmez l’archétype adverse en une seconde après le match, pour des statistiques fiables.',
      },
      {
        kicker: 'Illimité',
        title: 'Historique local',
        body: 'Chaque match reste sur votre appareil — sans limite, sans cloud obligatoire.',
      },
      {
        kicker: 'Statistiques',
        title: 'Des taux de victoire qui comptent',
        body: 'Global, par deck, par archétype adverse, en commençant ou en piochant.',
      },
      {
        kicker: 'Tournoi',
        title: 'Export PDF',
        body: 'Decklist et guide de sideboard, prêts à imprimer.',
      },
    ],
  },
  privacy: {
    title: 'Confidentialité dès la conception. Pas qu’un slogan.',
    body: 'Vos matchs restent dans votre navigateur. Les statistiques de sideboard anonymes ne contiennent que des cartes, des archétypes et des résultats — jamais de noms d’utilisateur, jamais d’adresses IP. Désactivez-les quand vous le souhaitez.',
    points: [
      'Aucun cookie de traçage',
      'Instantanés de diagnostic sans données personnelles',
      'Désactivation en un clic',
    ],
  },
  pricing: {
    title: 'Généreux par défaut.',
    lede: 'Le tracker complet est gratuit, pour toujours. Pro y ajoute l’intelligence collective de la communauté.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'pour toujours',
      note: 'Tout le tracker, sans limite.',
      cta: 'Installer gratuitement',
      items: [
        'Détection automatique des matchs',
        'Overlay avec cartes adverses, archétype et probabilités',
        'Historique illimité sur l’appareil',
        'Taux de victoire global, par deck, en commençant ou en piochant',
        'Decklist PDF et guide de sideboard',
        'Signalement de bugs avec diagnostic anonyme',
      ],
    },
    pro: {
      name: 'Pro',
      price: '1,99 €',
      cadence: 'par mois',
      note: 'Pour celles et ceux qui préparent sérieusement leurs tournois.',
      cta: 'Passer à Pro',
      items: [
        'Tout ce qu’inclut Free',
        'Rappel avant la Game 2/3 : comment vous avez sidé la dernière fois',
        'Sideboard recommandé d’après les données anonymes de la communauté',
        'Synchronisation cloud entre appareils',
      ],
    },
    lifetime: 'Également disponible en licence Lifetime à paiement unique.',
  },
  about: {
    title: 'Qui sommes-nous',
    body: [
      'TapLens est conçu, développé et maintenu par {company}.',
      'C’est un projet indépendant, non affilié à Endstep ni à Wizards of the Coast. L’assistance, les signalements de bugs et les demandes relatives à la vie privée sont traités directement par notre équipe, sans intermédiaire.',
    ],
    company: 'Visiter le site de {company}',
    contact: 'Nous écrire',
  },
  faq: {
    title: 'Questions fréquentes',
    items: [
      {
        q: 'TapLens est-il gratuit ?',
        a: 'Oui. Le tracker complet — détection automatique, overlay, historique illimité, statistiques et export PDF — est gratuit pour toujours. Pro (1,99 €/mois ou Lifetime) ajoute les recommandations de sideboard de la communauté et la synchronisation cloud.',
      },
      {
        q: 'Quels navigateurs sont pris en charge ?',
        a: 'Chrome, Microsoft Edge, Brave et les autres navigateurs basés sur Chromium compatibles avec les extensions Manifest V3.',
      },
      {
        q: 'Avec quel client de jeu est-il compatible ?',
        a: 'TapLens est compatible avec le client web endstep.cc. C’est un projet indépendant, qui n’est ni affilié à Endstep ou à Wizards of the Coast, ni approuvé par eux.',
      },
      {
        q: 'Où mes données sont-elles stockées ?',
        a: 'Dans votre navigateur (IndexedDB), sur votre appareil. Avec Pro, vous pouvez activer la synchronisation cloud, chiffrée en transit.',
      },
      {
        q: 'Quelles données TapLens collecte-t-il ?',
        a: 'Uniquement des statistiques de sideboard anonymes : cartes, archétypes, numéro de manche, commencer/piocher et résultat. Aucun nom d’utilisateur, aucune adresse IP, aucun identifiant. Vous pouvez les désactiver dans les paramètres.',
      },
      {
        q: 'Comment signaler un problème ?',
        a: 'Utilisez le bouton « Signaler un bug » de l’extension : il génère un instantané de diagnostic expurgé de toute donnée personnelle, que vous pouvez vérifier avant l’envoi.',
      },
    ],
  },
  footer: {
    tagline: 'Le tracker Magic qui sait se faire oublier.',
    legal: 'Mentions légales',
    privacy: 'Politique de confidentialité',
    cookies: 'Politique relative aux cookies',
    vat: 'N° TVA',
    rea: 'REA',
    capital: 'Capital social',
    disclaimer:
      'TapLens est un projet indépendant, qui n’est ni affilié à Endstep ou à Wizards of the Coast, ni sponsorisé ou approuvé par eux. Magic: The Gathering est une marque de Wizards of the Coast LLC.',
    madeBy: 'Un produit de',
  },
  langSwitch: { label: 'Langue' },
  notFound: {
    meta: 'Page introuvable.',
    title: 'Mise au point ratée.',
    body: 'La page que vous cherchez n’existe pas.',
    home: 'Retour à l’accueil',
  },
  legal: {
    updated: 'Dernière mise à jour',
    reviewNote:
      'Version provisoire, en attente de relecture par un conseil juridique. Les traductions sont fournies pour des raisons de commodité : en cas de divergence, la version italienne prévaut.',
    privacy: {
      title: 'Politique de confidentialité',
      description:
        'Comment TapLens traite les données à caractère personnel conformément au règlement (UE) 2016/679 (RGPD).',
      sections: [
        {
          heading: '1. Responsable du traitement',
          paragraphs: [
            '**{company}**, {address}, N° TVA {vatId}. Contact pour la protection des données : [{privacyEmail}](mailto:{privacyEmail}).',
          ],
          items: [],
        },
        {
          heading: '2. Principe général : vos données restent sur votre appareil',
          paragraphs: [
            'L’extension TapLens enregistre l’historique des matchs, les decks et les statistiques uniquement dans votre navigateur (IndexedDB et `chrome.storage`). Ces données ne sont pas envoyées à nos serveurs, sauf si vous activez la synchronisation cloud de l’offre Pro.',
          ],
          items: [],
        },
        {
          heading: '3. Données traitées, finalités et bases juridiques',
          paragraphs: [],
          items: [
            '**Statistiques de sideboard anonymes** (activées par défaut, désactivables à tout moment) : cartes entrées et sorties du sideboard, archétypes, numéro de manche, commencer/piocher, résultat et semaine ISO. Elles ne contiennent aucun nom d’utilisateur, aucune adresse IP ni aucun identifiant d’appareil ou de session. Il s’agit de données anonymes, utilisées pour calculer les suggestions agrégées de la communauté. L’adresse IP nécessaire à l’acheminement de la requête n’est pas enregistrée. Leur envoi repose sur notre intérêt légitime à améliorer les suggestions (art. 6, par. 1, point f du RGPD) : vous pouvez vous y opposer à tout moment avec l’interrupteur de désactivation, qui arrête immédiatement tout envoi. Dans Firefox, elles ne sont envoyées que si vous accordez aussi l’autorisation de collecte de données.',
            '**Signalements de bugs** (uniquement à votre initiative) : version de l’extension, type et version du navigateur, événements de diagnostic expurgés des adresses e-mail, des URL avec paramètres, des adresses IP et des jetons, ainsi que la description que vous rédigez. Vous pouvez vérifier l’instantané avant de l’envoyer. Base juridique : votre demande d’assistance (art. 6, paragraphe 1, point b) du RGPD).',
            '**Compte Pro et paiements** : adresse e-mail et statut de l’abonnement ; les données de paiement sont traitées directement par Stripe et ne transitent jamais par nos systèmes. Base juridique : exécution du contrat (art. 6, paragraphe 1, point b) du RGPD) et respect des obligations fiscales (art. 6, paragraphe 1, point c) du RGPD).',
            '**E-mails de mise à jour** : adresse e-mail, uniquement avec votre consentement, que vous pouvez retirer à tout moment au moyen du lien figurant dans chaque e-mail (art. 6, paragraphe 1, point a) du RGPD).',
            '**Site web** : le site est statique et n’utilise ni cookies de profilage ni outils de mesure d’audience. L’hébergeur peut traiter des journaux techniques de sécurité (adresse IP, user agent) pendant la durée strictement nécessaire (art. 6, paragraphe 1, point f) du RGPD, intérêt légitime à assurer la sécurité du service).',
          ],
        },
        {
          heading: '4. Sous-traitants et transferts',
          paragraphs: [
            'Nous faisons appel à des prestataires désignés comme sous-traitants au sens de l’art. 28 du RGPD : Cloudflare (hébergement du site), Supabase (authentification, synchronisation Pro et signalements de bugs, région UE), Stripe (paiements), Resend (envoi d’e-mails). Tout éventuel transfert hors de l’UE repose sur le cadre de protection des données UE–États-Unis (EU-US Data Privacy Framework) ou sur des clauses contractuelles types.',
          ],
          items: [],
        },
        {
          heading: '5. Durée de conservation',
          paragraphs: [
            'Les données locales restent sur votre appareil jusqu’à ce que vous désinstalliez l’extension ou que vous les supprimiez dans les paramètres. Les données du compte Pro sont conservées pendant toute la durée de l’abonnement, puis pendant les durées imposées par la loi. Les signalements de bugs sont supprimés dans un délai de 12 mois à compter de leur clôture.',
          ],
          items: [],
        },
        {
          heading: '6. Vos droits',
          paragraphs: [
            'Vous pouvez exercer vos droits d’accès, de rectification, d’effacement, de limitation du traitement, de portabilité et d’opposition (articles 15 à 22 du RGPD) en écrivant à [{privacyEmail}](mailto:{privacyEmail}). Vous avez également le droit d’introduire une réclamation auprès de l’autorité italienne de protection des données, le Garante per la protezione dei dati personali ([garanteprivacy.it](https://www.garanteprivacy.it)), ou auprès de l’autorité de contrôle de votre pays.',
          ],
          items: [],
        },
        {
          heading: '7. Mineurs',
          paragraphs: ['Le service Pro n’est pas destiné aux enfants de moins de 14 ans.'],
          items: [],
        },
        {
          heading: '8. Décisions automatisées et caractère facultatif des données',
          paragraphs: [
            'TapLens ne prend aucune décision fondée exclusivement sur un traitement automatisé, y compris le profilage (art. 22 du RGPD). La fourniture de données est facultative : l’extension fonctionne entièrement sans rien nous envoyer.',
          ],
          items: [],
        },
        {
          heading: '9. Modifications de cette politique',
          paragraphs: [
            'Nous publions chaque modification sur cette page en mettant à jour la date en haut. Si une modification concerne le traitement de données déjà collectées, nous vous demanderons votre consentement lorsque la loi l’exige.',
          ],
          items: [],
        },
      ],
    },
    cookie: {
      title: 'Politique relative aux cookies',
      description: 'Comment TapLens utilise les cookies et les technologies similaires.',
      sections: [
        {
          heading: 'Aucun cookie, aucun bandeau',
          paragraphs: [
            'Ce site ne dépose aucun cookie de profilage, de mesure d’audience ou tiers et n’utilise aucun outil de traçage. C’est pourquoi nous ne vous demandons aucun consentement : il n’y a rien à accepter.',
          ],
          items: [],
        },
        {
          heading: 'Préférence de langue',
          paragraphs: [
            'Si vous choisissez une langue avec le sélecteur, le site la mémorise dans le stockage local de votre navigateur (`taplens.locale.v1`). Ce n’est pas un cookie : cette information ne nous est jamais transmise et sert uniquement à la fonctionnalité que vous avez demandée ; vous pouvez la supprimer en effaçant les données du site.',
          ],
          items: [],
        },
        {
          heading: 'Polices et ressources',
          paragraphs: [
            'Toutes les ressources, polices comprises, sont servies depuis notre propre domaine : aucune requête n’est envoyée à des services externes tels que Google Fonts pendant votre navigation.',
          ],
          items: [],
        },
        {
          heading: 'Extension',
          paragraphs: [
            'L’extension enregistre vos préférences (par exemple l’état de l’overlay, la langue ou la désactivation des statistiques) dans `chrome.storage` sur votre appareil. Ce ne sont pas des cookies et elles ne sont pas partagées.',
          ],
          items: [],
        },
        {
          heading: 'Contact',
          paragraphs: ['Pour toute question, écrivez à [{privacyEmail}](mailto:{privacyEmail}).'],
          items: [],
        },
      ],
    },
  },
};
