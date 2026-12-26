import type { Dictionary } from './types';

export const es: Dictionary = {
  meta: {
    title: 'TapLens — Tracker gratuito de partidas de Magic, compatible con endstep.cc',
    description:
      'Tracker gratuito de partidas de Magic: The Gathering para Chrome, Edge y Brave, compatible con endstep.cc. Overlay en la partida con probabilidades de robo, las cartas y el arquetipo del rival y tu memoria de sideboard.',
    ogAlt: 'Overlay de TapLens con el arquetipo del rival y las probabilidades de robo',
  },
  /** Same copy once the Firefox add-on is live on AMO (lib/availability.ts › FIREFOX_ADDON). */
  firefox: {
    description:
      'Tracker gratuito de partidas de Magic: The Gathering para Chrome, Edge, Brave y Firefox, compatible con endstep.cc. Overlay en la partida con probabilidades de robo, las cartas y el arquetipo del rival y tu memoria de sideboard.',
    trust: 'Chrome · Edge · Brave · Firefox',
    installFrom: 'Instalar desde',
    chromeStore: 'Chrome Web Store',
    firefoxStore: 'Complementos para Firefox',
    faqBrowsers:
      'Chrome, Microsoft Edge, Brave y otros navegadores basados en Chromium que admitan extensiones Manifest V3, además de Firefox 142 o posterior. Safari aún no es compatible.',
  },
  skipLink: 'Ir al contenido',
  nav: {
    label: 'Principal',
    features: 'Funciones',
    pricing: 'Precios',
    faq: 'Preguntas',
    about: 'Quiénes somos',
    cta: 'Añadir al navegador',
  },
  hero: {
    eyebrow: 'Extensión de navegador · Gratis',
    compat: 'Compatible con',
    title: ['Tú juega la partida.', 'TapLens toma nota.'],
    lede: 'Un tracker de partidas de Magic: The Gathering en tu navegador: probabilidades de robo, las cartas y el arquetipo probable del rival, y cómo cambiaste el sideboard la última vez en este matchup — en un overlay que se reduce a un icono cuando no lo necesitas. Gratis para todos.',
    cta: 'Añadir a tu navegador — es gratis',
    secondary: 'Ver funciones',
    trust: [
      'Sin necesidad de cuenta',
      'Tus datos se quedan en tu dispositivo',
      'Chrome · Edge · Brave · Firefox pronto',
    ],
    demoCaption:
      'Demo interactiva con datos de ejemplo (UW Control contra Mono-Red, game 2): arrastra sus bordes o esquinas para cambiar su tamaño; al reducirlo del todo, con su botón o con Esc se contrae en la lente.',
  },
  features: {
    title: 'Todo lo que necesitas. Nada que sobre.',
    lede: 'Todas estas funciones ya están en la extensión, gratis para todos.',
    soon: 'Próximamente',
    items: [
      {
        kicker: 'Automático',
        title: 'Detección de partidas',
        body: 'Partidas, games, si empiezas o robas: todo queda registrado sin pulsar ningún botón.',
      },
      {
        kicker: 'En tiempo real',
        title: 'Overlay en la partida',
        body: 'Probabilidades de robo de tu mazo, cartas del rival con copias y cartas reveladas de la mano, y arquetipo probable, comparado con los mazos del metagame (en Duel Commander, por su comandante). Se reduce a un icono; prueba el cálido tema Tabletop.',
      },
      {
        kicker: 'Entre games',
        title: 'Memoria de sideboard',
        body: 'Aprende cómo cambias de verdad el sideboard en cada matchup (mazo, formato, arquetipo rival) y te lo muestra entre games, junto a tu propia guía y tus notas.',
      },
      {
        kicker: 'Mazos',
        title: 'Cada mazo de un vistazo',
        body: 'Winrate, desglose por matchup y lista de cada mazo, sobre un historial ilimitado que se queda en tu dispositivo. Pega una lista para importarla, con nombre y formato detectados; comparte un mazo como imagen.',
      },
      {
        kicker: 'Estadísticas',
        title: 'Winrates que importan',
        body: 'En total, por arquetipo rival y empezando frente a robando. Al terminar la partida confirmas el arquetipo con un toque, y puedes añadir una nota a cada partida.',
      },
      {
        kicker: 'Torneo',
        title: 'Exportación a PDF',
        body: 'Dos páginas listas para imprimir: tu lista de mazo y luego tus guías de sideboard. Generado en tu dispositivo.',
      },
    ],
  },
  privacy: {
    title: 'Privacidad desde el diseño, no como eslogan.',
    body: 'Tus partidas, mazos, guías de sideboard y notas viven en tu navegador. Las estadísticas anónimas de sideboard están desactivadas hasta que las actives y solo contienen cartas, arquetipos y resultados: nunca nombres de usuario, nunca direcciones IP.',
    openSource:
      'No tienes que creernos: TapLens es de código abierto con licencia Apache-2.0, así que cualquiera puede comprobar qué hace con tus datos.',
    openSourceLink: 'Lee el código fuente',
    points: [
      'Sin cookies de seguimiento',
      'Snapshots de diagnóstico sin datos personales',
      'Estadísticas anónimas solo si las activas',
    ],
  },
  pricing: {
    title: 'Gratis. Todo.',
    lede: 'Sin planes de pago ni límites: cada función, disponible hoy o próximamente, es gratuita para todos.',
    free: {
      name: 'Free',
      price: '0 €',
      cadence: 'para siempre',
      note: 'Todas las funciones, sin límites.',
      cta: 'Instalar gratis',
      items: [
        'Detección automática de partidas',
        'Overlay con cartas del rival, arquetipo y probabilidades',
        'Historial ilimitado en tu dispositivo',
        'Winrate total, por mazo, empezando/robando',
        'Lista de mazo y guía de sideboard en PDF',
        'Memoria de sideboard por matchup, mostrada entre games',
        'Cuenta gratuita opcional con sincronización en la nube',
        'Informes de errores con diagnóstico anónimo',
      ],
    },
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
        q: '¿Qué es TapLens?',
        a: 'Una extensión gratuita para el navegador que registra tus partidas de Magic: The Gathering en el cliente web endstep.cc. Detecta sola partidas y games, muestra en un overlay en la partida las probabilidades de robo y las cartas y el arquetipo probable del rival, recuerda cómo cambias el sideboard en cada matchup y guarda winrates, mazos y notas en tu dispositivo.',
      },
      {
        q: '¿TapLens es gratis?',
        a: 'Sí, por completo: no hay ningún plan de pago. Todas las funciones, disponibles hoy o marcadas como «Próximamente», son gratuitas para todos.',
      },
      {
        q: '¿Qué navegadores son compatibles?',
        a: 'Chrome, Microsoft Edge, Brave y otros navegadores basados en Chromium que admitan extensiones Manifest V3. Firefox llegará pronto; Safari aún no es compatible.',
      },
      {
        q: '¿Con qué cliente de juego es compatible?',
        a: 'TapLens es compatible con el cliente web endstep.cc. Es un proyecto independiente, no afiliado ni respaldado por Endstep ni por Wizards of the Coast.',
      },
      {
        q: '¿Dónde se guardan mis datos?',
        a: 'En tu navegador (IndexedDB), en tu dispositivo: partidas, mazos, guías de sideboard y notas. El PDF también se genera allí. Está prevista una cuenta gratuita y opcional para sincronizar dispositivos: seguirá desactivada hasta que tú la actives.',
      },
      {
        q: '¿Qué datos recopila TapLens?',
        a: 'Nada, salvo que tú lo decidas. Si activas las estadísticas anónimas de sideboard en la extensión, solo envía las cartas que entran y salen, arquetipos, formato, número de game, si empiezas o robas, resultado y semana: ni nombres de usuario, ni direcciones IP, ni identificadores. Puedes desactivarlas en cualquier momento.',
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
    source: 'Código fuente (Apache-2.0)',
    support: 'Soporte',
    vat: 'NIF-IVA',
    rea: 'REA',
    capital: 'Capital social',
    disclaimer:
      'TapLens es un proyecto independiente, no afiliado, patrocinado ni respaldado por Endstep ni por Wizards of the Coast. Magic: The Gathering es una marca de Wizards of the Coast LLC.',
    madeBy: 'Un producto de',
  },
  updates: {
    title: 'Novedades de versiones',
    hint: 'Un correo cuando sale una nueva versión. Nada más, y te das de baja con un clic.',
    label: 'Correo electrónico',
    placeholder: 'tu@ejemplo.es',
    submit: 'Avísame',
    consent: 'Primero te enviamos un correo de confirmación: no pasa nada hasta que confirmes.',
    privacyLink: 'Cómo tratamos tu dirección',
    honeypot: 'Deja este campo vacío',
    page: {
      title: 'Novedades de versiones · TapLens',
      description: 'Recibe un correo cuando salga una nueva versión de TapLens.',
      heading: 'Recibe las novedades de versiones',
      intro: 'Un correo cuando sale una nueva versión de TapLens, con lo que ha cambiado. Nada más.',
      back: 'Volver a TapLens',
      checkEmail: {
        title: 'Revisa tu correo',
        body: 'Si la dirección es válida, te estamos enviando un correo de confirmación. Abre el enlace que contiene en un plazo de 48 horas para confirmar.',
      },
      confirmed: {
        title: 'Suscripción confirmada',
        body: 'Recibirás un correo cuando salga una nueva versión de TapLens. Cada correo incluye un enlace para darte de baja.',
      },
      expired: {
        title: 'Este enlace ya no funciona',
        body: 'Los enlaces de confirmación son válidos durante 48 horas. Pide uno nuevo aquí abajo.',
      },
      invalid: {
        title: 'Revisa la dirección',
        body: 'No parece una dirección de correo válida. Inténtalo de nuevo aquí abajo.',
      },
      busy: {
        title: 'Demasiadas solicitudes ahora mismo',
        body: 'Limitamos los correos de confirmación para proteger el buzón de todos. Inténtalo de nuevo dentro de una hora.',
      },
      error: {
        title: 'Algo ha salido mal',
        body: 'Tu solicitud no se ha completado. Inténtalo de nuevo en unos minutos.',
      },
      confirm: {
        title: 'Confirma tu suscripción',
        body: 'Pulsa el botón para recibir un correo con cada nueva versión de TapLens.',
        button: 'Confirmar suscripción',
        noscript:
          'Para confirmar hace falta JavaScript: actívalo para esta página y vuelve a abrir el enlace del correo.',
      },
    },
  },
  support: {
    title: 'Soporte · TapLens',
    description: 'Ayuda con TapLens: informa de un error desde la extensión o escríbenos.',
    heading: 'Soporte',
    intro: '¿Algo no funciona, o tienes una idea? Esta es la forma más rápida de contactarnos.',
    reportHeading: 'Informar de un error desde la extensión',
    reportSteps: [
      'Abre la ventana de TapLens y elige «Informar de un error».',
      'Revisa el snapshot de diagnóstico: no contiene datos personales y no se envía nada hasta que pulses «Enviar informe».',
      'Tras el envío verás una referencia: guárdala si quieres hacer un seguimiento.',
    ],
    emailHeading: 'Escríbenos',
    emailBody:
      'Si el envío desde la extensión falla, o prefieres el correo: en la ventana del informe elige «Copiar y abrir la página de soporte» y pega el snapshot copiado en un correo para nosotros, con lo que ocurrió y tu referencia si la tienes. Las ideas y sugerencias son bienvenidas en la misma dirección.',
    emailButton: 'Escribir un correo',
    emailSubject: 'Soporte de TapLens',
    privacy: 'Usamos tu dirección y tu mensaje solo para responderte.',
    privacyLink: 'Política de privacidad',
    back: 'Volver a TapLens',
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
            'La extensión TapLens guarda el historial de partidas, los mazos (listas), las guías de sideboard y sus notas, los cambios de sideboard que recuerda para cada matchup, las estadísticas y las preferencias solo en tu navegador (IndexedDB y `chrome.storage`), incluidos el mazo y los cambios de sideboard que lee del cliente de juego durante tus partidas. Estos datos nunca se envían a nuestros servidores. La exportación a PDF (lista de mazo y guías de sideboard) se genera en tu dispositivo.',
          ],
          items: [],
        },
        {
          heading: '3. Datos tratados, finalidades y bases jurídicas',
          paragraphs: [],
          items: [
            '**Estadísticas anónimas de sideboard** (desactivadas por defecto: solo se envían si las activas en la extensión): cartas que entran y salen del sideboard, arquetipos (el tuyo y el del rival), formato, número de game, si empiezas o robas, resultado y semana ISO. No contienen nombre de usuario, dirección IP ni identificadores de dispositivo o de sesión y solo sirven para calcular las sugerencias agregadas de la comunidad; no guardamos la dirección IP junto con ellas (ver «Registros técnicos de las solicitudes al servidor» más abajo). Base jurídica: tu consentimiento (art. 6.1.a RGPD y art. 122 del Código de privacidad italiano, que transpone el art. 5.3 de la Directiva ePrivacy), que puedes retirar en cualquier momento con el mismo interruptor, sin que ello afecte a los envíos anteriores. En Firefox, además, solo se envían si concedes el permiso de recopilación de datos del navegador.',
            '**Informes de errores** (solo por iniciativa tuya): versión de la extensión, tipo y versión del navegador, eventos de diagnóstico depurados de direcciones de correo electrónico, URL con parámetros, IP y tokens, y la descripción que escribas. Puedes revisar el snapshot antes de enviarlo. Base jurídica: tu solicitud de asistencia (art. 6.1.b) RGPD). Tras el envío ves una referencia aleatoria que identifica el informe, no a ti. Si en cambio nos escribes por correo electrónico (por ejemplo desde la página de soporte), usamos tu dirección y tu mensaje solo para responderte.',
            '**Registros técnicos de las solicitudes al servidor**: las solicitudes a nuestro backend (estadísticas anónimas, informes de errores, suscripciones a las novedades) las gestionan las Edge Functions de Supabase. Como cualquier servidor web, Supabase registra automáticamente datos técnicos de cada solicitud, incluidas la dirección IP y el user agent, que solo consultamos por seguridad, prevención de abusos y diagnóstico de fallos; se eliminan automáticamente en un plazo de 7 días. Nunca copiamos la dirección IP en nuestra base de datos ni la vinculamos con lo que envías. Base jurídica: art. 6.1.f) RGPD, interés legítimo en la seguridad y el funcionamiento del servicio.',
            '**Correos electrónicos de actualizaciones**: dirección de correo electrónico, solo con tu consentimiento, que das al confirmar el enlace del correo que te enviamos tras la suscripción (doble opt-in) y que puedes retirar en cualquier momento mediante el enlace incluido en cada correo (art. 6.1.a) RGPD). Como prueba del consentimiento y para limitar abusos conservamos un registro seudonimizado: un hash con clave de la dirección (nunca la dirección en sí) con las fechas de los correos de confirmación y de tu confirmación.',
            '**Sitio web**: el sitio es estático y no utiliza cookies de elaboración de perfiles ni herramientas de analítica. El proveedor de alojamiento puede tratar registros técnicos de seguridad (dirección IP, user agent) durante el tiempo estrictamente necesario (art. 6.1.f) RGPD, interés legítimo en la seguridad del servicio).',
            '**Actualización del catálogo de arquetipos**: como máximo una vez al día y nunca durante una partida, la extensión descarga de nuestro sitio el catálogo público de arquetipos, para reconocer mazos y formatos sin conexión. La solicitud no contiene datos personales, cookies, identificadores ni datos de juego; como en cualquier visita al sitio, el proveedor de alojamiento puede tratar la dirección IP en registros técnicos de seguridad durante el tiempo estrictamente necesario (art. 6.1.f) RGPD, interés legítimo en mantener la función actualizada y el servicio seguro).',
            '**Metagame de endstep.cc y tus mazos allí**: como máximo una vez por hora y solo para los formatos que cambiaron, la extensión lee directamente de endstep.cc sus estadísticas públicas de metagame (arquetipos y sus cartas más jugadas), sin cookies ni datos sobre ti, para reconocer los arquetipos rivales con los mismos nombres que ves allí. En endstep.cc también lee la lista completa de tus propios mazos guardados nuevos o modificados, con la sesión que ya tienes iniciada; no se nos envía nada y las listas se quedan en tu dispositivo. endstep.cc es un tercero independiente: como en cualquier solicitud, recibe tu dirección IP, según su propia política de privacidad (art. 6.1.f) RGPD, interés legítimo en las funciones que usas).',
            '**Tus rivales, tus partidas en endstep.cc y tu clasificación, solo en tu dispositivo**: para mostrarte tu balance contra un rival, no registrar nunca dos veces la misma partida y dibujar tu clasificación en el tiempo, la extensión guarda en tu navegador: los identificadores que endstep.cc asigna a tus partidas; una huella con clave (hash) del nombre de usuario de tu rival en lugar del nombre, calculada con una clave aleatoria creada en tu dispositivo que nunca sale de él, por lo que no significa nada en otro lugar; y, en las partidas clasificatorias, tu propia puntuación, posición y estado provisional al inicio de la partida, que lee en endstep.cc con la sesión que ya tienes abierta. Solo cuando lo pides, importa tus partidas anteriores desde tu historial de endstep.cc (fecha, formato, clasificatoria o no, marcador, resultado, mazo y rival, este último guardado solo como esa huella). Los nombres de usuario se usan solo un instante para calcular la huella y nunca se guardan. Nada de esto se nos envía, se sincroniza con una cuenta ni se incluye en las estadísticas anónimas ni en los informes de errores, y las huellas se excluyen de las copias de seguridad. Base jurídica: art. 6.1.f RGPD, interés legítimo en las funciones que usas; puedes borrar estos datos en cualquier momento eliminando tus partidas o desinstalando la extensión.',
          ],
        },
        {
          heading: '4. Encargados del tratamiento y transferencias',
          paragraphs: [
            'Recurrimos a proveedores designados como encargados del tratamiento conforme al art. 28 RGPD: Cloudflare (alojamiento del sitio), Supabase (estadísticas anónimas, informes de errores y suscripciones a las novedades, región UE), Resend (envío de correos). Cualquier transferencia fuera de la UE se basa en el Marco de Privacidad de Datos UE-EE. UU. o en Cláusulas Contractuales Tipo.',
          ],
          items: [],
        },
        {
          heading: '5. Conservación',
          paragraphs: [
            'Los datos locales permanecen en tu dispositivo hasta que desinstalas la extensión o los eliminas en los ajustes. Las estadísticas anónimas de sideboard se eliminan automáticamente 12 meses después de la semana a la que se refieren. La dirección de correo para las novedades se conserva hasta que te das de baja o nos pides que la eliminemos; el registro de una solicitud nunca confirmada se elimina a los 30 días. Los informes de errores se eliminan en un plazo de 12 meses desde su cierre. Los registros técnicos de las solicitudes al servidor de Supabase se eliminan en un plazo de 7 días. Las copias de seguridad cifradas de nuestra base de datos se guardan en Cloudflare R2, en Europa (región de Europa del Este), y se eliminan a los 30 días, por lo que los datos eliminados de la base de datos desaparecen también de las copias en un plazo de 30 días. Los correos de soporte se conservan solo el tiempo necesario para atender tu solicitud.',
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
          paragraphs: [
            'Los correos de novedades están reservados a quienes hayan alcanzado la edad de consentimiento digital en su país (art. 8 RGPD; 14 años en Italia). La extensión no requiere cuenta ni te pregunta la edad.',
          ],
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
    /** Optional account + sync (ADR-0017): published only with PUBLIC_ACCOUNT_SYNC (lib/legal.ts). */
    privacyAccount: {
      localFirstNote:
        'Excepción, solo si tú lo eliges: con la cuenta gratuita opcional, los datos que sincronizas (partidas, mazos y guías de sideboard con sus notas) también se guardan en nuestros servidores para que puedas usarlos en tus otros dispositivos (sección 10).',
      section: {
        heading: '10. Cuenta gratuita opcional y sincronización',
        paragraphs: [
          'La cuenta es opcional y gratuita: TapLens funciona por completo sin ella. Si creas una desde la ventana de la extensión, tratamos:',
        ],
        items: [
          '**Dirección de correo electrónico**, para enviarte un código de acceso de 6 cifras e identificar tu cuenta. Nunca se usa para marketing ni se muestra a otros usuarios o en nuestro panel de administración. Base jurídica: prestación del servicio que has solicitado (art. 6.1.b RGPD).',
          '**Datos sincronizados**: las partidas (cartas rivales vistas, arquetipos, resultados, fechas y tus notas), los mazos y las guías de sideboard que se mantienen al día entre tus dispositivos. Cada registro solo puede leerlo y modificarlo tu cuenta (seguridad a nivel de fila); nosotros solo vemos recuentos agregados. Base jurídica: art. 6.1.b RGPD. Los identificadores de partidas de endstep.cc, las huellas de los rivales y tu clasificación nunca se sincronizan.',
          '**Datos de seguridad del servicio de acceso**: fecha de creación de la cuenta y del último acceso, y la dirección IP de las solicitudes de acceso en registros de seguridad de corta duración, para prevenir abusos (art. 6.1.f, interés legítimo en la seguridad del servicio).',
          '**Encargados del tratamiento**: Supabase (base de datos y autenticación, región UE) y Resend (envío de los códigos de acceso). Cualquier transferencia fuera de la UE se basa en el EU-US Data Privacy Framework o en las Cláusulas Contractuales Tipo.',
          '**Conservación y eliminación**: la cuenta y los datos sincronizados se conservan hasta que elimines la cuenta. Puedes eliminarla en cualquier momento desde la ventana de la extensión: la cuenta y todos los registros sincronizados se borran de inmediato, mientras que los datos de tus dispositivos se quedan donde están.',
          '**Edad**: la cuenta está reservada a quienes hayan alcanzado la edad de consentimiento digital en su país (14 años en Italia).',
        ],
      },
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
            'La extensión guarda tus preferencias (por ejemplo, el estado del overlay, el idioma o tu elección sobre las estadísticas anónimas) en `chrome.storage` en tu dispositivo. No son cookies y no se comparten.',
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
