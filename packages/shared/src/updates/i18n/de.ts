import type { Messages } from '../../i18n/format.ts';
import type { en } from './en.ts';

export const de: Messages<typeof en> = {
  subject: 'Bestätige deine TapLens-Update-E-Mails',
  preview: 'Ein Klick zur Bestätigung: Danach erfährst du von jeder neuen TapLens-Version.',
  heading: 'Bestätige dein Abonnement',
  body: 'Jemand, hoffentlich du, möchte eine E-Mail erhalten, sobald eine neue Version von TapLens erscheint. Bestätige auf der Seite, die sich öffnet, um sie zu erhalten.',
  button: 'Abonnement bestätigen',
  validity: 'Der Link ist {hours} Stunden gültig.',
  ignore:
    'Nicht von dir angefordert? Ignoriere diese E-Mail: Das Abonnement wird nicht aktiviert und wir schreiben dir nicht erneut.',
};
