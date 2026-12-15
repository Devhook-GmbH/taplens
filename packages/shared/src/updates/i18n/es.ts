import type { Messages } from '../../i18n/format.ts';
import type { en } from './en.ts';

export const es: Messages<typeof en> = {
  subject: 'Confirma los correos de novedades de TapLens',
  preview: 'Un clic para confirmar: después te avisaremos de cada nueva versión de TapLens.',
  heading: 'Confirma tu suscripción',
  body: 'Alguien, esperemos que tú, ha pedido recibir un correo cuando salga una nueva versión de TapLens. Confirma en la página que se abre para empezar a recibirlos.',
  button: 'Confirmar suscripción',
  validity: 'El enlace es válido durante {hours} horas.',
  ignore:
    '¿No lo has pedido tú? Ignora este correo: la suscripción no se activará y no volveremos a escribirte.',
};
