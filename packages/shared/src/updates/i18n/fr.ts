import type { Messages } from '../../i18n/format.ts';
import type { en } from './en.ts';

export const fr: Messages<typeof en> = {
  subject: 'Confirmez les e-mails de mise à jour de TapLens',
  preview: 'Un clic pour confirmer : vous recevrez ensuite un e-mail à chaque nouvelle version de TapLens.',
  heading: 'Confirmez votre abonnement',
  body: 'Quelqu’un, vous espérons-le, a demandé à recevoir un e-mail à chaque nouvelle version de TapLens. Confirmez sur la page qui s’ouvre pour commencer à les recevoir.',
  button: 'Confirmer l’abonnement',
  validity: 'Le lien est valable {hours} heures.',
  ignore:
    'Vous n’avez rien demandé ? Ignorez cet e-mail : l’abonnement ne sera pas activé et nous ne vous écrirons plus.',
};
