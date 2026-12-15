import type { Messages } from '../../i18n/format.ts';
import type { en } from './en.ts';

export const it: Messages<typeof en> = {
  subject: 'Conferma le email di aggiornamento di TapLens',
  preview: 'Un clic per confermare: poi ti avviseremo a ogni nuova versione di TapLens.',
  heading: 'Conferma l’iscrizione',
  body: 'Qualcuno, speriamo tu, ha chiesto di ricevere un’email quando esce una nuova versione di TapLens. Conferma nella pagina che si apre per iniziare a riceverle.',
  button: 'Conferma l’iscrizione',
  validity: 'Il link è valido per {hours} ore.',
  ignore:
    'Non l’hai chiesto tu? Ignora questa email: l’iscrizione non verrà attivata e non ti scriveremo più.',
};
