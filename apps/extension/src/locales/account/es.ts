import type { AccountMessages } from '../types';

export const esAccount: AccountMessages = {
  accountHint:
    'Gratis y opcional: copia tus partidas, mazos y guías en tu cuenta (servidores en la UE) para usarlos en tus otros dispositivos. Sin cuenta todo se queda en este dispositivo.',
  accountPrivacy: 'Política de privacidad',
  accountEmail: 'Correo electrónico',
  accountSendCode: 'Enviar código de acceso',
  accountCodeSent: 'Hemos enviado un código de 6 dígitos a {email}.',
  accountCode: 'Código de 6 dígitos',
  accountSignIn: 'Iniciar sesión',
  accountOtherEmail: 'Usar otro correo',
  accountSignedIn: 'Sesión iniciada como {email}',
  accountLastSync: 'Última sincronización: {time}',
  accountNeverSynced: 'Aún sin sincronizar',
  accountPending: '{n} cambios pendientes de sincronizar',
  accountSyncNow: 'Sincronizar ahora',
  accountSyncing: 'Sincronizando…',
  accountSignOut: 'Cerrar sesión',
  accountDelete: 'Eliminar cuenta',
  accountDeleteHint:
    'Elimina para siempre tu cuenta y todas las copias en la nube. Los datos de este dispositivo se quedan.',
  accountDeleteConfirm: 'Eliminar mi cuenta y los datos en la nube',
  accountDeleted: 'Cuenta eliminada. Tus datos en este dispositivo siguen aquí.',
  accountInvalidEmail: 'Introduce un correo electrónico válido.',
  accountInvalidCode: 'El código es incorrecto o ha caducado. Revísalo o pide uno nuevo.',
  accountRateLimited: 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.',
  accountNoConsent: 'Firefox necesita tu permiso para enviar tu correo y tus datos de juego a tu cuenta.',
  accountFailed: 'Algo ha fallado. Revisa tu conexión y vuelve a intentarlo.',
};
