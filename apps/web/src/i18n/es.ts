import type { Dictionary } from './types';

export const es: Dictionary = {
  meta: {
    title: 'TapLens — Tracker gratuito de partidas de Magic, compatible con endstep.cc',
    description:
      'Extensión gratuita para Chrome, Edge y Brave: registra automáticamente tus partidas de Magic: The Gathering, muestra las cartas del rival, estima su arquetipo y calcula tus probabilidades de robo en tiempo real.',
    ogAlt: 'Overlay de TapLens con el arquetipo del rival y las probabilidades de robo',
  },
  skipLink: 'Ir al contenido',
  nav: {
    label: 'Principal',
    features: 'Funciones',
    pricing: 'Precios',
    faq: 'Preguntas',
    about: 'Quiénes somos',
    cta: 'Añadir a Chrome',
  },
  hero: {
    eyebrow: 'Extensión de navegador · Gratis',
    compat: 'Compatible con',
    title: ['Tú juega la partida.', 'TapLens toma nota.'],
    lede: 'Cada partida, registrada automáticamente. Cartas del rival, arquetipo probable y probabilidades de robo en un overlay que se reduce a un icono cuando no lo necesitas.',
    cta: 'Añadir a Chrome — es gratis',
    secondary: 'Ver funciones',
    trust: ['Sin necesidad de cuenta', 'Tus datos se quedan en tu dispositivo', 'Chrome · Edge · Brave'],
    demoCaption: 'Demo interactiva: prueba a contraer el overlay y a cambiar de pestaña.',
  },
  features: {
    title: 'Todo lo que necesitas. Nada que sobre.',
    lede: 'El plan gratuito incluye más de lo que otros trackers cobran.',
    items: [
      {
        kicker: 'Automático',
        title: 'Detección de partidas',
        body: 'Partidas, games, si empiezas o robas: todo queda registrado sin pulsar ningún botón.',
      },
      {
        kicker: 'En tiempo real',
        title: 'Overlay en la partida',
        body: 'Cartas del rival vistas, estimación del arquetipo y probabilidades de robo. Se reduce a un icono.',
      },
      {
        kicker: 'Un toque',
        title: 'Confirmación del arquetipo',
        body: 'Al terminar la partida confirmas el arquetipo del rival en un segundo, para tener estadísticas fiables.',
      },
      {
        kicker: 'Ilimitado',
        title: 'Historial local',
        body: 'Cada partida se queda en tu dispositivo: sin límites y sin nube obligatoria.',
      },
      {
        kicker: 'Estadísticas',
        title: 'Winrates que importan',
        body: 'En total, por mazo, por arquetipo rival y empezando frente a robando.',
      },
      {
        kicker: 'Torneo',
        title: 'Exportación a PDF',
        body: 'Lista de mazo y guía de sideboard, listas para imprimir.',
      },
    ],
  },
  privacy: {
    title: 'Privacidad desde el diseño, no como eslogan.',
    body: 'Tus partidas viven en tu navegador. Las estadísticas anónimas de sideboard contienen solo cartas, arquetipos y resultados: nunca nombres de usuario, nunca direcciones IP. Puedes desactivarlas cuando quieras.',
    points: [
      'Sin cookies de seguimiento',
      'Snapshots de diagnóstico sin datos personales',
      'Desactivación con un clic',
    ],
  },
  pricing: {
    title: 'Generoso por defecto.',
    lede: 'El tracker completo es gratis, para siempre. Pro añade la inteligencia colectiva de la comunidad.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'para siempre',
      note: 'Todo el tracker, sin límites.',
      cta: 'Instalar gratis',
      items: [
        'Detección automática de partidas',
        'Overlay con cartas del rival, arquetipo y probabilidades',
        'Historial ilimitado en tu dispositivo',
        'Winrate total, por mazo, empezando/robando',
        'Lista de mazo y guía de sideboard en PDF',
        'Informes de errores con diagnóstico anónimo',
      ],
    },
    pro: {
      name: 'Pro',
      price: '1,99 €',
      cadence: 'al mes',
      note: 'Para quien prepara los torneos en serio.',
      cta: 'Pásate a Pro',
      items: [
        'Todo lo del plan Free',
        'Recordatorio antes del Game 2/3: cómo cambiaste el sideboard la última vez',
        'Cambios de sideboard recomendados a partir de datos anónimos de la comunidad',
        'Sincronización en la nube entre dispositivos',
      ],
    },
    lifetime: 'También disponible como licencia Lifetime de pago único.',
  },
  about: {
    title: 'Quiénes somos',
    body: [
      'TapLens está diseñado, desarrollado y mantenido por {company}.',
      'Es un proyecto independiente, no afiliado a Endstep ni a Wizards of the Coast. El soporte, los informes de errores y las solicitudes de privacidad los gestiona directamente nuestro equipo, sin intermediarios.',
    ],
    company: 'Visita el sitio de {company}',
    contact: 'Escríbenos',
  },
  faq: {
    title: 'Preguntas frecuentes',
    items: [
      {
        q: '¿TapLens es gratis?',
        a: 'Sí. El tracker completo —detección automática, overlay, historial ilimitado, estadísticas y exportación a PDF— es gratis para siempre. Pro (1,99 € al mes o Lifetime) añade recomendaciones de sideboard de la comunidad y sincronización en la nube.',
      },
      {
        q: '¿Qué navegadores son compatibles?',
        a: 'Chrome, Microsoft Edge, Brave y otros navegadores basados en Chromium que admitan extensiones Manifest V3.',
      },
      {
        q: '¿Con qué cliente de juego es compatible?',
        a: 'TapLens es compatible con el cliente web endstep.cc. Es un proyecto independiente, no afiliado ni respaldado por Endstep ni por Wizards of the Coast.',
      },
      {
        q: '¿Dónde se guardan mis datos?',
        a: 'En tu navegador (IndexedDB), en tu dispositivo. Con Pro puedes activar la sincronización en la nube, cifrada en tránsito.',
      },
      {
        q: '¿Qué datos recopila TapLens?',
        a: 'Solo estadísticas anónimas de sideboard: cartas, arquetipos, número de game, si empiezas o robas y resultado. Ni nombres de usuario, ni direcciones IP, ni identificadores. Puedes desactivarlas en los ajustes.',
      },
      {
        q: '¿Cómo informo de un problema?',
        a: 'Usa el botón «Informar de un error» de la extensión: genera un snapshot de diagnóstico libre de cualquier dato personal, que puedes revisar antes de enviarlo.',
      },
    ],
  },
  footer: {
    tagline: 'El tracker de Magic que no te estorba.',
    legal: 'Aviso legal',
    privacy: 'Política de privacidad',
    cookies: 'Política de cookies',
    vat: 'NIF-IVA',
    rea: 'REA',
    capital: 'Capital social',
    disclaimer:
      'TapLens es un proyecto independiente, no afiliado, patrocinado ni respaldado por Endstep ni por Wizards of the Coast. Magic: The Gathering es una marca de Wizards of the Coast LLC.',
    madeBy: 'Un producto de',
  },
  langSwitch: { label: 'Idioma' },
  notFound: {
    meta: 'Página no encontrada.',
    title: 'Fuera de foco.',
    body: 'La página que buscas no existe.',
    home: 'Volver a la página de inicio',
  },
  legal: {
    updated: 'Última actualización',
    reviewNote:
      'Borrador pendiente de revisión jurídica. Las traducciones se ofrecen solo por comodidad: en caso de discrepancia, prevalece la versión italiana.',
    privacy: {
      title: 'Política de privacidad',
      description: 'Cómo trata TapLens los datos personales conforme al Reglamento (UE) 2016/679 (RGPD).',
      sections: [
        {
          heading: '1. Responsable del tratamiento',
          paragraphs: [
            '**{company}**, {address}, NIF-IVA {vatId}. Contacto de privacidad: [{privacyEmail}](mailto:{privacyEmail}).',
          ],
          items: [],
        },
        {
          heading: '2. Principio general: tus datos se quedan en tu dispositivo',
          paragraphs: [
            'La extensión TapLens guarda el historial de partidas, los mazos y las estadísticas exclusivamente en tu navegador (IndexedDB y `chrome.storage`). Estos datos no se envían a nuestros servidores, salvo que actives la sincronización en la nube del plan Pro.',
          ],
          items: [],
        },
        {
          heading: '3. Datos tratados, finalidades y bases jurídicas',
          paragraphs: [],
          items: [
            '**Estadísticas anónimas de sideboard** (activadas por defecto, desactivables en cualquier momento): cartas que entran y salen del sideboard, arquetipos, número de game, si empiezas o robas, resultado y semana ISO. No contienen nombre de usuario, dirección IP ni identificadores de dispositivo o de sesión. Son datos anónimos y se utilizan para calcular las sugerencias agregadas de la comunidad. La dirección IP necesaria para transportar la solicitud no se registra. Su envío se basa en nuestro interés legítimo en mejorar las sugerencias (art. 6.1.f RGPD): puedes oponerte en cualquier momento con el interruptor de exclusión, que detiene de inmediato cualquier envío. En Firefox solo se envían si además concedes el permiso de recopilación de datos.',
            '**Informes de errores** (solo por iniciativa tuya): versión de la extensión, tipo y versión del navegador, eventos de diagnóstico depurados de direcciones de correo electrónico, URL con parámetros, IP y tokens, y la descripción que escribas. Puedes revisar el snapshot antes de enviarlo. Base jurídica: tu solicitud de asistencia (art. 6.1.b) RGPD).',
            '**Cuenta Pro y pagos**: dirección de correo electrónico y estado de la suscripción; los datos de pago los trata directamente Stripe y nunca pasan por nuestros sistemas. Base jurídica: ejecución del contrato (art. 6.1.b) RGPD) y cumplimiento de obligaciones fiscales (art. 6.1.c) RGPD).',
            '**Correos electrónicos de actualizaciones**: dirección de correo electrónico, solo con tu consentimiento, que puedes retirar en cualquier momento mediante el enlace incluido en cada correo (art. 6.1.a) RGPD).',
            '**Sitio web**: el sitio es estático y no utiliza cookies de elaboración de perfiles ni herramientas de analítica. El proveedor de alojamiento puede tratar registros técnicos de seguridad (dirección IP, user agent) durante el tiempo estrictamente necesario (art. 6.1.f) RGPD, interés legítimo en la seguridad del servicio).',
          ],
        },
        {
          heading: '4. Encargados del tratamiento y transferencias',
          paragraphs: [
            'Recurrimos a proveedores designados encargados del tratamiento conforme al art. 28 RGPD: Cloudflare (alojamiento del sitio web), Supabase (autenticación, sincronización Pro e informes de errores, región UE), Stripe (pagos) y Resend (envío de correos electrónicos). Cualquier transferencia fuera de la UE se basa en el Marco de Privacidad de Datos UE-EE. UU. (EU-US Data Privacy Framework) o en cláusulas contractuales tipo.',
          ],
          items: [],
        },
        {
          heading: '5. Conservación',
          paragraphs: [
            'Los datos locales permanecen en tu dispositivo hasta que desinstales la extensión o los elimines desde los ajustes. Los datos de la cuenta Pro se conservan mientras dure la suscripción y, después, durante los plazos exigidos por la ley. Los informes de errores se eliminan en un plazo de 12 meses desde su cierre.',
          ],
          items: [],
        },
        {
          heading: '6. Tus derechos',
          paragraphs: [
            'Puedes ejercer tus derechos de acceso, rectificación, supresión, limitación del tratamiento, portabilidad y oposición (arts. 15–22 RGPD) escribiendo a [{privacyEmail}](mailto:{privacyEmail}). También tienes derecho a presentar una reclamación ante la autoridad italiana de protección de datos (Garante per la protezione dei dati personali, [garanteprivacy.it](https://www.garanteprivacy.it)) o ante la autoridad de control de tu país.',
          ],
          items: [],
        },
        {
          heading: '7. Menores',
          paragraphs: ['El servicio Pro no está dirigido a menores de 14 años.'],
          items: [],
        },
        {
          heading: '8. Decisiones automatizadas y carácter voluntario de los datos',
          paragraphs: [
            'TapLens no toma decisiones basadas únicamente en el tratamiento automatizado, incluida la elaboración de perfiles (art. 22 RGPD). Facilitar datos es voluntario: la extensión funciona por completo sin enviarnos nada.',
          ],
          items: [],
        },
        {
          heading: '9. Cambios en esta política',
          paragraphs: [
            'Publicamos cada cambio en esta página y actualizamos la fecha de la parte superior. Si un cambio afecta al tratamiento de datos ya recogidos, te pediremos el consentimiento cuando la ley lo exija.',
          ],
          items: [],
        },
      ],
    },
    cookie: {
      title: 'Política de cookies',
      description: 'Cómo utiliza TapLens las cookies y tecnologías similares.',
      sections: [
        {
          heading: 'Sin cookies, sin banner',
          paragraphs: [
            'Este sitio no instala cookies de elaboración de perfiles, de analítica ni de terceros, y no utiliza herramientas de seguimiento. Por eso no te pedimos ningún consentimiento: no hay nada que aceptar.',
          ],
          items: [],
        },
        {
          heading: 'Preferencia de idioma',
          paragraphs: [
            'Si eliges un idioma con el selector, el sitio lo recuerda en el almacenamiento local de tu navegador (`taplens.locale.v1`). No es una cookie, nunca se nos envía y solo sirve para la función que has solicitado; puedes eliminarla borrando los datos del sitio.',
          ],
          items: [],
        },
        {
          heading: 'Fuentes y recursos',
          paragraphs: [
            'Todos los recursos, incluidas las fuentes, se sirven desde nuestro propio dominio: mientras navegas no se envía ninguna solicitud a servicios externos como Google Fonts.',
          ],
          items: [],
        },
        {
          heading: 'Extensión',
          paragraphs: [
            'La extensión guarda tus preferencias (por ejemplo, el estado del overlay, el idioma o la desactivación de las estadísticas) en `chrome.storage` en tu dispositivo. No son cookies y no se comparten.',
          ],
          items: [],
        },
        {
          heading: 'Contacto',
          paragraphs: ['Para cualquier pregunta, escribe a [{privacyEmail}](mailto:{privacyEmail}).'],
          items: [],
        },
      ],
    },
  },
};
