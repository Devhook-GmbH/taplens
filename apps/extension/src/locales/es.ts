import type { ExtensionMessages } from './types';

export const es: ExtensionMessages = {
  store: {
    name: 'TapLens — Tracker de partidas de Magic',
    description:
      'Registro automático de partidas de Magic: The Gathering, arquetipo rival y probabilidades de robo. Compatible con endstep.cc.',
  },
  popup: {
    title: 'Tus partidas',
    matches: 'Partidas',
    winRate: 'Winrate',
    onThePlay: 'Empiezas',
    onTheDraw: 'Robas',
    empty: 'Aún no hay partidas. Empieza a jugar y TapLens la registrará automáticamente.',
    telemetry: 'Compartir estadísticas anónimas de sideboard',
    telemetryHint:
      'Desactivado hasta que lo actives. Solo cartas, arquetipos y resultados: ni nombres de usuario ni IP.',
    language: 'Idioma',
    languageAuto: 'Automático (navegador)',
    reportBug: 'Informar de un error',
    reportTitle: 'Informar de un error',
    close: 'Cerrar',
    snapshotTitle: 'Snapshot de diagnóstico (sin datos personales)',
    copyAndOpen: 'Copiar y abrir el formulario',
    copied: 'Copiado: pégalo en el formulario',
    website: 'Sitio web',
    statsError:
      'Las estadísticas no están disponibles ahora. Tus partidas están a salvo: vuelve a abrir TapLens.',
    retry: 'Reintentar',
    snapshotError: 'No se pudo generar el snapshot de diagnóstico. Inténtalo de nuevo en un momento.',
    copyError: 'No se pudo copiar: selecciona el texto de arriba y cópialo manualmente.',
    description: '¿Qué ha pasado? (opcional)',
    descriptionHint:
      'Los correos electrónicos, los enlaces con parámetros y los tokens se eliminan automáticamente.',
    send: 'Enviar informe',
    sending: 'Enviando…',
    sent: 'Gracias, tu informe se ha enviado.',
    sendError: 'No se pudo enviar. Inténtalo de nuevo, o copia el snapshot y usa el formulario.',
  },
};
