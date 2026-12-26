import type { Dictionary } from './types';

export const fr: Dictionary = {
  meta: {
    title: 'TapLens — Tracker gratuit de parties Magic, compatible avec endstep.cc',
    description:
      'Tracker gratuit de parties de Magic: The Gathering pour Chrome, Edge et Brave, compatible avec endstep.cc. Overlay en jeu avec probabilités de pioche, cartes et archétype de l’adversaire, et votre mémoire de sideboard.',
    ogAlt: 'Overlay TapLens avec l’archétype adverse et les probabilités de pioche',
  },
  /** Same copy once the Firefox add-on is live on AMO (lib/availability.ts › FIREFOX_ADDON). */
  firefox: {
    description:
      'Tracker gratuit de parties de Magic: The Gathering pour Chrome, Edge, Brave et Firefox, compatible avec endstep.cc. Overlay en jeu avec probabilités de pioche, cartes et archétype de l’adversaire, et votre mémoire de sideboard.',
    trust: 'Chrome · Edge · Brave · Firefox',
    installFrom: 'Installer depuis',
    chromeStore: 'Chrome Web Store',
    firefoxStore: 'Modules complémentaires pour Firefox',
    faqBrowsers:
      'Chrome, Microsoft Edge, Brave et les autres navigateurs basés sur Chromium compatibles avec les extensions Manifest V3, ainsi que Firefox 142 ou ultérieur. Safari n’est pas encore pris en charge.',
  },
  skipLink: 'Aller au contenu',
  nav: {
    label: 'Principal',
    features: 'Fonctionnalités',
    pricing: 'Tarifs',
    faq: 'FAQ',
    about: 'À propos',
    cta: 'Ajouter au navigateur',
  },
  hero: {
    eyebrow: 'Extension de navigateur · Gratuite',
    compat: 'Compatible avec',
    title: ['Jouez la partie.', 'TapLens prend les notes.'],
    lede: 'Un tracker de parties de Magic: The Gathering dans votre navigateur : probabilités de pioche, cartes et archétype probable de l’adversaire, et votre dernier sideboard dans ce matchup — dans un overlay qui se réduit à une icône quand vous n’en avez pas besoin. Gratuit pour tous.',
    cta: 'Ajouter à votre navigateur — c’est gratuit',
    secondary: 'Voir les fonctionnalités',
    trust: [
      'Aucun compte requis',
      'Vos données restent sur votre appareil',
      'Chrome · Edge · Brave · Firefox bientôt',
    ],
    demoCaption:
      'Démo interactive avec des données d’exemple (UW Control contre Mono-Red, manche 2) : faites glisser ses bords ou ses coins pour le redimensionner ; réduit au minimum, avec son bouton ou Échap, il se replie en lentille.',
  },
  features: {
    title: 'Tout ce qu’il vous faut. Rien de superflu.',
    lede: 'Toutes ces fonctionnalités sont déjà dans l’extension, gratuites pour tous.',
    soon: 'Bientôt disponible',
    items: [
      {
        kicker: 'Automatique',
        title: 'Détection des matchs',
        body: 'Matchs, manches, commencer ou piocher : tout est enregistré sans appuyer sur un bouton.',
      },
      {
        kicker: 'En temps réel',
        title: 'Overlay en jeu',
        body: 'Probabilités de pioche de votre deck, cartes adverses avec leurs copies et les cartes révélées de la main, et archétype probable, comparé aux decks du métagame (en Duel Commander, par son commandant). Se réduit à une icône ; essayez le chaleureux thème Tabletop.',
      },
      {
        kicker: 'Entre les manches',
        title: 'Mémoire de sideboard',
        body: 'Apprise de vos vrais changements de sideboard dans chaque matchup (deck, format, archétype adverse) et affichée entre les manches, à côté de votre guide et de vos notes.',
      },
      {
        kicker: 'Decks',
        title: 'Chaque deck en un coup d’œil',
        body: 'Taux de victoire, détail par matchup et decklist de chaque deck, sur un historique illimité qui reste sur votre appareil. Collez une liste pour l’importer, nom et format détectés ; partagez un deck en image.',
      },
      {
        kicker: 'Statistiques',
        title: 'Des taux de victoire qui comptent',
        body: 'Global, par archétype adverse, en commençant ou en piochant. Confirmez l’archétype en un clic après le match et ajoutez une note à chaque match.',
      },
      {
        kicker: 'Tournoi',
        title: 'Export PDF',
        body: 'Deux pages prêtes à imprimer : votre decklist, puis vos guides de sideboard. Généré sur votre appareil.',
      },
    ],
  },
  privacy: {
    title: 'Confidentialité dès la conception. Pas qu’un slogan.',
    body: 'Vos parties, decks, guides de sideboard et notes restent dans votre navigateur. Les statistiques de sideboard anonymes sont désactivées tant que vous ne les activez pas et ne contiennent que cartes, archétypes et résultats — jamais de noms d’utilisateur, jamais d’adresses IP.',
    openSource:
      'Inutile de nous croire sur parole. TapLens est open source sous licence Apache-2.0 et chacun peut vérifier ce qu’il fait de vos données.',
    openSourceLink: 'Lire le code source',
    points: [
      'Aucun cookie de traçage',
      'Instantanés de diagnostic sans données personnelles',
      'Statistiques anonymes uniquement si vous les activez',
    ],
  },
  pricing: {
    title: 'Gratuit. Tout.',
    lede: 'Aucune offre payante, aucune limite : chaque fonctionnalité, disponible aujourd’hui ou bientôt, est gratuite pour tous.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'pour toujours',
      note: 'Toutes les fonctionnalités, sans limite.',
      cta: 'Installer gratuitement',
      items: [
        'Détection automatique des matchs',
        'Overlay avec cartes adverses, archétype et probabilités',
        'Historique illimité sur l’appareil',
        'Taux de victoire global, par deck, en commençant ou en piochant',
        'Decklist PDF et guide de sideboard',
        'Mémoire de sideboard par matchup, affichée entre les manches',
        'Compte gratuit facultatif avec synchronisation cloud',
        'Signalement de bugs avec diagnostic anonyme',
      ],
    },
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
        q: 'Qu’est-ce que TapLens ?',
        a: 'Une extension de navigateur gratuite qui enregistre vos parties de Magic: The Gathering sur le client web endstep.cc. Elle détecte seule matchs et manches, affiche dans un overlay en jeu les probabilités de pioche ainsi que les cartes et l’archétype probable de l’adversaire, retient vos changements de sideboard dans chaque matchup et garde taux de victoire, decks et notes sur votre appareil.',
      },
      {
        q: 'TapLens est-il gratuit ?',
        a: 'Oui, entièrement : il n’y a aucune offre payante. Chaque fonctionnalité, disponible aujourd’hui ou signalée « Bientôt disponible », est gratuite pour tous.',
      },
      {
        q: 'Quels navigateurs sont pris en charge ?',
        a: 'Chrome, Microsoft Edge, Brave et les autres navigateurs basés sur Chromium compatibles avec les extensions Manifest V3. Firefox arrive bientôt ; Safari n’est pas encore pris en charge.',
      },
      {
        q: 'Avec quel client de jeu est-il compatible ?',
        a: 'TapLens est compatible avec le client web endstep.cc. C’est un projet indépendant, qui n’est ni affilié à Endstep ou à Wizards of the Coast, ni approuvé par eux.',
      },
      {
        q: 'Où mes données sont-elles stockées ?',
        a: 'Dans votre navigateur (IndexedDB), sur votre appareil : parties, decks, guides de sideboard et notes. Le PDF y est aussi généré. Un compte gratuit et facultatif pour synchroniser vos appareils est prévu : il restera désactivé tant que vous ne l’activez pas.',
      },
      {
        q: 'Quelles données TapLens collecte-t-il ?',
        a: 'Rien, sauf si vous le choisissez. Si vous activez les statistiques de sideboard anonymes dans l’extension, elle n’envoie que les cartes entrées et sorties, les archétypes, le format, le numéro de manche, commencer/piocher, le résultat et la semaine : aucun nom d’utilisateur, aucune adresse IP, aucun identifiant. Vous pouvez les désactiver à tout moment.',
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
    source: 'Code source (Apache-2.0)',
    support: 'Assistance',
    vat: 'N° TVA',
    rea: 'REA',
    capital: 'Capital social',
    disclaimer:
      'TapLens est un projet indépendant, qui n’est ni affilié à Endstep ou à Wizards of the Coast, ni sponsorisé ou approuvé par eux. Magic: The Gathering est une marque de Wizards of the Coast LLC.',
    madeBy: 'Un produit de',
  },
  updates: {
    title: 'Nouvelles versions',
    hint: 'Un e-mail à chaque nouvelle version. Rien d’autre, et un clic suffit pour se désabonner.',
    label: 'Adresse e-mail',
    placeholder: 'vous@exemple.fr',
    submit: 'Me prévenir',
    consent:
      'Nous envoyons d’abord un e-mail de confirmation : rien ne se passe tant que vous ne confirmez pas.',
    privacyLink: 'Comment nous traitons votre adresse',
    honeypot: 'Laissez ce champ vide',
    page: {
      title: 'Nouvelles versions · TapLens',
      description: 'Recevez un e-mail à chaque nouvelle version de TapLens.',
      heading: 'Recevoir les nouvelles versions',
      intro: 'Un e-mail à chaque nouvelle version de TapLens, avec ce qui a changé. Rien d’autre.',
      back: 'Retour à TapLens',
      checkEmail: {
        title: 'Consultez votre boîte de réception',
        body: 'Si l’adresse est valide, un e-mail de confirmation est en route. Ouvrez le lien qu’il contient dans les 48 heures pour confirmer.',
      },
      confirmed: {
        title: 'Abonnement confirmé',
        body: 'Vous recevrez un e-mail à chaque nouvelle version de TapLens. Chaque e-mail contient un lien de désabonnement.',
      },
      expired: {
        title: 'Ce lien ne fonctionne plus',
        body: 'Les liens de confirmation sont valables 48 heures. Demandez-en un nouveau ci-dessous.',
      },
      invalid: {
        title: 'Vérifiez l’adresse',
        body: 'Cela ne ressemble pas à une adresse e-mail valide. Réessayez ci-dessous.',
      },
      busy: {
        title: 'Trop de demandes en ce moment',
        body: 'Nous limitons les e-mails de confirmation pour protéger toutes les boîtes de réception. Réessayez dans une heure.',
      },
      error: {
        title: 'Un problème est survenu',
        body: 'Votre demande n’a pas abouti. Réessayez dans quelques minutes.',
      },
      confirm: {
        title: 'Confirmez votre abonnement',
        body: 'Appuyez sur le bouton pour recevoir un e-mail à chaque nouvelle version de TapLens.',
        button: 'Confirmer l’abonnement',
        noscript:
          'La confirmation nécessite JavaScript : activez-le pour cette page, puis rouvrez le lien de l’e-mail.',
      },
    },
  },
  support: {
    title: 'Assistance · TapLens',
    description: 'De l’aide avec TapLens : signalez un bug depuis l’extension ou écrivez-nous.',
    heading: 'Assistance',
    intro:
      'Quelque chose ne fonctionne pas, ou une idée à partager ? Voici le moyen le plus rapide de nous joindre.',
    reportHeading: 'Signaler un bug depuis l’extension',
    reportSteps: [
      'Ouvrez la fenêtre de TapLens et choisissez « Signaler un bug ».',
      'Vérifiez l’instantané de diagnostic : il ne contient aucune donnée personnelle et rien n’est envoyé avant que vous appuyiez sur « Envoyer le signalement ».',
      'Après l’envoi, vous voyez une référence : gardez-la si vous souhaitez un suivi.',
    ],
    emailHeading: 'Écrivez-nous',
    emailBody:
      'Si l’envoi depuis l’extension échoue, ou si vous préférez l’e-mail : dans la fenêtre du signalement, choisissez « Copier et ouvrir la page d’assistance », puis collez l’instantané copié dans un e-mail à notre intention, avec ce qui s’est passé et votre référence si vous en avez une. Idées et suggestions sont les bienvenues à la même adresse.',
    emailButton: 'Écrire un e-mail',
    emailSubject: 'Assistance TapLens',
    privacy: 'Nous utilisons votre adresse et votre message uniquement pour vous répondre.',
    privacyLink: 'Politique de confidentialité',
    back: 'Retour à TapLens',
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
            'L’extension TapLens enregistre l’historique des parties, les decks (decklists), les guides de sideboard et leurs notes, les changements de sideboard qu’elle mémorise pour chaque matchup, les statistiques et les préférences uniquement dans votre navigateur (IndexedDB et `chrome.storage`), y compris le deck et les changements de sideboard qu’elle lit dans le client de jeu pendant vos parties. Ces données ne sont jamais envoyées à nos serveurs. L’export PDF (decklist et guides de sideboard) est généré sur votre appareil.',
          ],
          items: [],
        },
        {
          heading: '3. Données traitées, finalités et bases juridiques',
          paragraphs: [],
          items: [
            '**Statistiques de sideboard anonymes** (désactivées par défaut : envoyées uniquement si vous les activez dans l’extension) : cartes entrées et sorties du sideboard, archétypes (le vôtre et celui de l’adversaire), format, numéro de manche, commencer/piocher, résultat et semaine ISO. Elles ne contiennent aucun nom d’utilisateur, aucune adresse IP ni aucun identifiant d’appareil ou de session et servent uniquement à calculer les suggestions agrégées de la communauté ; nous ne conservons pas l’adresse IP avec elles (voir « Journaux techniques des requêtes au serveur » ci-dessous). Base juridique : votre consentement (art. 6, par. 1, point a du RGPD et art. 122 du Code italien de la vie privée, qui transpose l’art. 5, par. 3 de la directive ePrivacy), que vous pouvez retirer à tout moment avec le même interrupteur, sans effet sur les envois antérieurs. Dans Firefox, elles ne sont en outre envoyées que si vous accordez l’autorisation de collecte de données du navigateur.',
            '**Signalements de bugs** (uniquement à votre initiative) : version de l’extension, type et version du navigateur, événements de diagnostic expurgés des adresses e-mail, des URL avec paramètres, des adresses IP et des jetons, ainsi que la description que vous rédigez. Vous pouvez vérifier l’instantané avant de l’envoyer. Base juridique : votre demande d’assistance (art. 6, paragraphe 1, point b) du RGPD). Après l’envoi, vous voyez une référence aléatoire qui identifie le signalement, pas vous. Si vous nous écrivez plutôt par e-mail (par exemple depuis la page d’assistance), nous utilisons votre adresse et votre message uniquement pour vous répondre.',
            '**Journaux techniques des requêtes au serveur** : les requêtes vers notre backend (statistiques anonymes, signalements de bugs, inscriptions aux nouveautés) sont traitées par les Edge Functions de Supabase. Comme tout serveur web, Supabase enregistre automatiquement des journaux techniques de chaque requête, y compris l’adresse IP et le user agent, que nous ne consultons que pour la sécurité, la prévention des abus et le diagnostic des pannes ; ils sont supprimés automatiquement sous 7 jours. Nous ne copions jamais l’adresse IP dans notre base de données et ne la relions jamais à ce que vous envoyez. Base juridique : art. 6, par. 1, point f du RGPD, intérêt légitime à la sécurité et au fonctionnement du service.',
            '**E-mails de mise à jour** : adresse e-mail, uniquement avec votre consentement, donné en confirmant le lien de l’e-mail que nous vous envoyons après l’inscription (double opt-in), que vous pouvez retirer à tout moment au moyen du lien figurant dans chaque e-mail (art. 6, paragraphe 1, point a) du RGPD). Comme preuve du consentement et pour limiter les abus, nous conservons un enregistrement pseudonymisé : une empreinte à clé de l’adresse (jamais l’adresse elle-même) avec les dates des e-mails de confirmation et de votre confirmation.',
            '**Site web** : le site est statique et n’utilise ni cookies de profilage ni outils de mesure d’audience. L’hébergeur peut traiter des journaux techniques de sécurité (adresse IP, user agent) pendant la durée strictement nécessaire (art. 6, paragraphe 1, point f) du RGPD, intérêt légitime à assurer la sécurité du service).',
            '**Mise à jour du catalogue des archétypes** : au plus une fois par jour et jamais pendant un match, l’extension télécharge depuis notre site le catalogue public des archétypes, pour reconnaître decks et formats hors connexion. La requête ne contient aucune donnée personnelle, aucun cookie, identifiant ni donnée de jeu ; comme pour toute visite du site, l’hébergeur peut traiter l’adresse IP dans des journaux techniques de sécurité pendant la durée strictement nécessaire (art. 6, paragraphe 1, point f) du RGPD, intérêt légitime à maintenir la fonction à jour et le service sûr).',
            '**Métagame d’endstep.cc et vos decks sur ce site** : au plus une fois par heure et seulement pour les formats modifiés, l’extension lit directement sur endstep.cc ses statistiques publiques de métagame (archétypes et cartes les plus jouées), sans cookie ni donnée vous concernant, pour reconnaître les archétypes adverses sous les mêmes noms que sur ce site. Sur endstep.cc, elle lit aussi la liste complète de vos propres decks enregistrés nouveaux ou modifiés, avec la session à laquelle vous êtes déjà connecté ; rien ne nous est envoyé et les listes restent sur votre appareil. endstep.cc est un tiers indépendant : comme pour toute requête, il reçoit votre adresse IP, selon sa propre politique de confidentialité (art. 6, paragraphe 1, point f) du RGPD, intérêt légitime aux fonctions que vous utilisez).',
            '**Vos adversaires, vos matchs sur endstep.cc et votre classement, sur votre appareil uniquement** : pour vous montrer votre bilan contre un adversaire, ne jamais enregistrer deux fois le même match et tracer votre classement dans le temps, l’extension conserve dans votre navigateur : les identifiants qu’endstep.cc attribue à vos matchs ; une empreinte à clé (hash) du nom d’utilisateur de votre adversaire au lieu du nom lui-même, calculée avec une clé aléatoire créée sur votre appareil qui ne le quitte jamais, donc sans signification ailleurs ; et, pour les matchs classés, votre propre cote, votre rang et votre statut provisoire au début du match, qu’elle lit sur endstep.cc avec la session déjà ouverte. Seulement à votre demande, elle importe vos matchs passés depuis votre historique sur endstep.cc (date, format, classé ou non, score, résultat, deck et adversaire, ce dernier conservé uniquement sous forme de cette empreinte). Les noms d’utilisateur ne servent qu’un instant à calculer l’empreinte et ne sont jamais enregistrés. Rien de tout cela ne nous est envoyé, synchronisé avec un compte ni inclus dans les statistiques anonymes ou les rapports de bug, et les empreintes sont exclues des sauvegardes. Base juridique : art. 6(1)(f) RGPD, intérêt légitime pour les fonctions que vous utilisez ; vous pouvez supprimer ces données à tout moment en supprimant vos matchs ou en désinstallant l’extension.',
          ],
        },
        {
          heading: '4. Sous-traitants et transferts',
          paragraphs: [
            'Nous faisons appel à des prestataires désignés sous-traitants au sens de l’art. 28 du RGPD : Cloudflare (hébergement du site), Supabase (statistiques anonymes, signalements de bugs et inscriptions aux nouveautés, région UE), Resend (envoi d’e-mails). Tout transfert hors de l’UE repose sur le cadre de protection des données UE-États-Unis ou sur des clauses contractuelles types.',
          ],
          items: [],
        },
        {
          heading: '5. Durée de conservation',
          paragraphs: [
            'Les données locales restent sur votre appareil jusqu’à ce que vous désinstalliez l’extension ou les supprimiez dans les réglages. Les statistiques de sideboard anonymes sont supprimées automatiquement 12 mois après la semaine à laquelle elles se rapportent. L’adresse e-mail pour les nouveautés est conservée jusqu’à votre désinscription ou jusqu’à ce que vous nous demandiez de la supprimer ; l’enregistrement d’une demande jamais confirmée est supprimé après 30 jours. Les signalements de bugs sont supprimés dans les 12 mois suivant leur clôture. Les journaux techniques des requêtes au serveur de Supabase sont supprimés sous 7 jours. Les sauvegardes chiffrées de notre base de données sont stockées sur Cloudflare R2, en Europe (région Europe de l’Est), et supprimées après 30 jours : les données supprimées de la base disparaissent ainsi aussi des sauvegardes sous 30 jours. Les e-mails d’assistance ne sont conservés que le temps nécessaire au traitement de votre demande.',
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
          paragraphs: [
            'Les e-mails de nouveautés sont réservés aux personnes ayant atteint l’âge du consentement numérique dans leur pays (art. 8 du RGPD ; 14 ans en Italie). L’extension ne nécessite aucun compte et ne vous demande pas votre âge.',
          ],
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
    /** Optional account + sync (ADR-0017): published only with PUBLIC_ACCOUNT_SYNC (lib/legal.ts). */
    privacyAccount: {
      localFirstNote:
        'Exception, uniquement si vous le choisissez : avec le compte gratuit facultatif, les données que vous synchronisez (parties, decks et guides de sideboard avec leurs notes) sont aussi conservées sur nos serveurs pour que vous puissiez les utiliser sur vos autres appareils (section 10).',
      section: {
        heading: '10. Compte gratuit facultatif et synchronisation',
        paragraphs: [
          'Le compte est facultatif et gratuit : TapLens fonctionne entièrement sans lui. Si vous en créez un depuis la fenêtre de l’extension, nous traitons :',
        ],
        items: [
          '**Adresse e-mail**, pour vous envoyer un code de connexion à 6 chiffres et identifier votre compte. Elle n’est jamais utilisée à des fins de marketing ni affichée à d’autres utilisateurs ou dans notre tableau de bord d’administration. Base juridique : fourniture du service que vous avez demandé (art. 6, par. 1, point b RGPD).',
          '**Données synchronisées** : les parties (cartes adverses vues, archétypes, résultats, dates et vos notes), decks et guides de sideboard tenus à jour entre vos appareils. Chaque enregistrement ne peut être lu et modifié que par votre compte (sécurité au niveau des lignes) ; nous ne voyons que des totaux agrégés. Base juridique : art. 6, par. 1, point b RGPD. Les identifiants des matchs d’endstep.cc, les empreintes des adversaires et votre classement ne sont jamais synchronisés.',
          '**Données de sécurité du service de connexion** : date de création du compte et de dernière connexion, et l’adresse IP des demandes de connexion dans des journaux de sécurité de courte durée, pour prévenir les abus (art. 6, par. 1, point f, intérêt légitime à la sécurité du service).',
          '**Sous-traitants** : Supabase (base de données et authentification, région UE) et Resend (envoi des codes de connexion). Tout transfert hors de l’UE repose sur l’EU-US Data Privacy Framework ou sur les clauses contractuelles types.',
          '**Conservation et suppression** : le compte et les données synchronisées sont conservés jusqu’à ce que vous supprimiez le compte. Vous pouvez le supprimer à tout moment depuis la fenêtre de l’extension : le compte et tous les enregistrements synchronisés sont effacés immédiatement, tandis que les données sur vos appareils restent où elles sont.',
          '**Âge** : le compte est réservé aux personnes ayant atteint l’âge du consentement numérique dans leur pays (14 ans en Italie).',
        ],
      },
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
            'L’extension enregistre vos préférences (par exemple l’état de l’overlay, la langue ou votre choix concernant les statistiques anonymes) dans `chrome.storage` sur votre appareil. Ce ne sont pas des cookies et elles ne sont pas partagées.',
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
