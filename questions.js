// Banco exclusivo del servidor para SIN FILTROS (100 preguntas únicas: 30/30/40)
const AVATARS = ["😈", "🦊", "🔥", "👽", "🦄", "💀", "🐯", "🌶️", "⚡", "🪩", "🍾", "🐍"];

const QUESTIONS = {
  // NIVEL 1: SALSEO (30 preguntas: 21 de 1 trago [70%], 9 de 2 tragos [30%])
  salseo: [
    { text: "¿Quién del grupo es más probable que vuelva con su ex esta misma semana?", drinks: 2 },
    { text: "¿Quién revisa las historias de su ex desde una cuenta secundaria o en modo avión?", drinks: 1 },
    { text: "¿Quién del grupo se enamora a los cinco minutos de que alguien le haga un mínimo de caso?", drinks: 1 },
    { text: "¿Quién tiene el historial de búsquedas de TikTok o Instagram más vergonzoso ahora mismo?", drinks: 1 },
    { text: "¿Quién es más probable que haga ghosting después de decir 'me encantas'?", drinks: 2 },
    { text: "¿Quién acabará mandando un audio llorando o declarando su amor de borrachera esta noche?", drinks: 2 },
    { text: "¿Quién del grupo critica a alguien a muerte y luego le saluda con dos besos como si nada?", drinks: 2 },
    { text: "¿Quién es más probable que se invente una excusa cutre para escaquearse del plan e irse con un ligue?", drinks: 1 },
    { text: "¿Quién tarda tres días en contestar un WhatsApp pero está 24/7 subiendo stories?", drinks: 1 },
    { text: "¿Quién tiene más capturas de pantalla comprometedoras guardadas en su galería?", drinks: 2 },
    { text: "¿Quién del grupo es incapaz de guardar un secreto más de diez minutos cuando lleva dos copas?", drinks: 1 },
    { text: "¿Quién es más probable que le dé 'me gusta' sin querer a una foto de 2019 mientras cotillea?", drinks: 1 },
    { text: "¿Quién se pica más rápido cuando pierde a cualquier juego de mesa o de beber?", drinks: 1 },
    { text: "¿Quién es más probable que acabe pidiendo comida basura a las cinco de la mañana y se quede dormido antes de que llegue?", drinks: 1 },
    { text: "¿Quién ha tenido el crush más inexplicable o difícil de justificar de todo el grupo?", drinks: 2 },
    { text: "¿Quién del grupo cambia totalmente de personalidad cuando está delante de la persona que le gusta?", drinks: 1 },
    { text: "¿Quién es más probable que pierda el móvil, las llaves o la cartera antes de volver a casa?", drinks: 1 },
    { text: "¿Quién manda los audios más largos e infumables de cuatro minutos por cualquier tontería?", drinks: 1 },
    { text: "¿Quién es más probable que llegue tarde incluso a su propia boda?", drinks: 1 },
    { text: "¿Quién del grupo se gasta el dinero que no tiene en chupitos para todos cuando se viene arriba?", drinks: 1 },
    { text: "¿Quién ha mentido alguna vez diciendo 'estoy saliendo de casa' cuando aún estaba en la ducha?", drinks: 1 },
    { text: "¿Quién es más probable que ligue solo para que le inviten a una copa y luego desaparezca?", drinks: 2 },
    { text: "¿Quién tiene más fotos de fiesta que jamás deberían ver la luz del día?", drinks: 1 },
    { text: "¿Quién del grupo se cree DJ oficial en cada previa y nadie le aguanta la playlist?", drinks: 1 },
    { text: "¿Quién se ha liado con alguien alguna vez y al día siguiente ni se acordaba de su nombre?", drinks: 2 },
    { text: "¿Quién del grupo tarda dos horas en arreglarse para luego decir 'si voy súper natural'?", drinks: 1 },
    { text: "¿Quién es más probable que mande un mensaje al grupo que iba dirigido a su crush?", drinks: 2 },
    { text: "¿Quién siempre dice 'hoy salgo de tranquis' y es el último en volver a casa de día?", drinks: 1 },
    { text: "¿Quién tiene más chats archivados o silenciados para no contestar a gente pesada?", drinks: 1 },
    { text: "¿Quién del grupo se sabe todos los cotilleos del barrio antes de que pasen?", drinks: 1 }
  ],

  // NIVEL 2: PICANTE (30 preguntas: 15 de 1 trago [50%], 15 de 2 tragos [50%])
  picante: [
    { text: "¿Quién del grupo tiene más papeletas de haber mandado una foto subida de tono al chat equivocado?", drinks: 2 },
    { text: "¿Quién del grupo aguanta menos tiempo en la cama cuando la cosa se pone seria?", drinks: 2 },
    { text: "¿Quién es más probable que finja un orgasmo solo para terminar rápido e irse a dormir?", drinks: 2 },
    { text: "¿Quién del grupo tiene más opciones de abrirse un OnlyFans en secreto si anda mal de pasta?", drinks: 1 },
    { text: "¿Quién es más probable que se líe con el o la ex de un amigo del grupo si hay barra libre?", drinks: 2 },
    { text: "¿Quién del grupo lo hace con los calcetines puestos o sin quitarse la camiseta?", drinks: 1 },
    { text: "¿Quién esconde los fetiches más raros que jamás admitiría sobrio?", drinks: 2 },
    { text: "¿Quién es más probable que haya sido pillado en pleno acto por sus padres o compañeros de piso?", drinks: 1 },
    { text: "¿Quién se pone más intenso intentando ligar cuando pasa de la tercera copa?", drinks: 1 },
    { text: "¿Quién del grupo grita demasiado en la cama y ha tenido que dar explicaciones a los vecinos?", drinks: 1 },
    { text: "¿Quién le tiraría la caña sin pensárselo a alguien que está sentado ahora mismo en esta sala?", drinks: 2 },
    { text: "¿Quién tiene el récord de más citas de Tinder o Bumble en una misma semana?", drinks: 1 },
    { text: "¿Quién es más probable que mande el clásico mensaje de '¿estás despierto/a?' a las tres de la madrugada?", drinks: 1 },
    { text: "¿Quién del grupo besa peor o da unos morreos que dan más miedo que ganas?", drinks: 1 },
    { text: "¿Quién se ha acostado con alguien en un baño de discoteca o en un sitio público y lo repite?", drinks: 2 },
    { text: "¿Quién del grupo tiene más cara de angelito pero luego en la intimidad es un peligro público?", drinks: 1 },
    { text: "¿Quién es más probable que se quede a dormir con alguien y se escape de madrugada sin despedirse?", drinks: 1 },
    { text: "¿Quién ha utilizado la excusa de 'me he quedado sin batería' para evitar contar con quién pasó la noche?", drinks: 1 },
    { text: "¿Quién del grupo tiene un 'follamigo' fijo al que jura que solo ve como amigo?", drinks: 2 },
    { text: "¿Quién es más probable que haya tenido un lío secreto con alguien del trabajo o de clase?", drinks: 1 },
    { text: "¿Quién se pone más celoso cuando ve a su ligue hablando con otra persona aunque 'no sean nada'?", drinks: 1 },
    { text: "¿Quién del grupo ha borrado conversaciones enteras justo antes de quedar con su pareja o crush?", drinks: 2 },
    { text: "¿Quién es más probable que acabe la noche liándose con dos personas distintas sin que se enteren?", drinks: 2 },
    { text: "¿Quién del grupo dice ser súper exigente pero luego cae con cualquiera que le dé dos copas?", drinks: 2 },
    { text: "¿Quién es más probable que haya buscado vídeos subidos de tono justo antes de salir hoy?", drinks: 2 },
    { text: "¿Quién del grupo ha hecho la cobra o ha recibido una cobra épica delante de todo el mundo?", drinks: 1 },
    { text: "¿Quién tiene más probabilidades de liarse con alguien solo por darle celos a otra persona?", drinks: 2 },
    { text: "¿Quién del grupo usa las frases más cutres para intentar llevarse a alguien a casa?", drinks: 1 },
    { text: "¿Quién ha tenido que salir corriendo de casa ajena porque llegaba la pareja o los padres?", drinks: 2 },
    { text: "¿Quién del grupo se haría el tonto si alguien de esta mesa le propusiera un polvo rápido esta noche?", drinks: 2 }
  ],

  // NIVEL 3: CAOS / SIN FILTROS (40 preguntas: 20 de 2 tragos [50%], 14 de 3 [35%], 4 de 4 [10%], 2 extremas de 5 [5%])
  caos: [
    // 20 preguntas de 2 tragos (50%)
    { text: "¿Quién es más probable que participe en un trío o intercambio antes de que acabe el año?", drinks: 2 },
    { text: "¿Quién es más probable que acabe en el calabozo o expulsado por los porteros de la discoteca hoy?", drinks: 2 },
    { text: "¿Quién es más probable que exagere su tamaño o su experiencia sexual para quedar bien?", drinks: 2 },
    { text: "¿Quién del grupo tiene un perfil falso dedicado exclusivamente a espiar a su ex o a gente que odia?", drinks: 2 },
    { text: "¿Quién del grupo se ha arrepentido a los diez segundos de meterse en la cama con alguien pero siguió igual?", drinks: 2 },
    { text: "¿Quién del grupo tiene más papeletas de haber bloqueado a alguien justo después de acostarse?", drinks: 2 },
    { text: "¿Quién del grupo tiene la fantasía sexual más turbia que haría que el resto le mirase raro?", drinks: 2 },
    { text: "¿Quién es más probable que se despierte sin bragas ni calzoncillos en casa de un completo desconocido?", drinks: 2 },
    { text: "¿Quién ha fingido estar mucho más borracho de lo que estaba para justificar un lío lamentable?", drinks: 2 },
    { text: "¿Quién del grupo ha hecho un 'simpa' o se ha colado en un sitio sabiendo que podía liar una gorda?", drinks: 2 },
    { text: "¿Quién tiene más posibilidades de tener un hijo secreto o un susto de embarazo en los próximos doce meses?", drinks: 2 },
    { text: "¿Quién es más probable que salga hoy del local del brazo de alguien que acaba de conocer hace veinte minutos?", drinks: 2 },
    { text: "¿Quién del grupo ha buscado a alguien de esta sala en plan acosador profesional hasta saber hasta dónde vive?", drinks: 2 },
    { text: "¿Quién ha usado el móvil en mitad del acto o ha mirado la hora deseando que acabase?", drinks: 2 },
    { text: "¿Quién del grupo se ha quedado dormido en pleno polvo o justo antes de empezar?", drinks: 2 },
    { text: "¿Quién ha dicho el nombre equivocado en la cama y ha intentado disimularlo como un campeón?", drinks: 2 },
    { text: "¿Quién del grupo tiene una carpeta oculta con fotos o vídeos que si salen a la luz se muda de país?", drinks: 2 },
    { text: "¿Quién es más probable que vuelva a acostarse con alguien que le trató fatal solo por vicio?", drinks: 2 },
    { text: "¿Quién del grupo ha mentido en su edad o en su trabajo para impresionar a un ligue?", drinks: 2 },
    { text: "¿Quién ha salido de fiesta con ropa interior rota o de abuela jura y perjura que 'hoy no pasa nada'?", drinks: 2 },

    // 14 preguntas de 3 tragos (35%)
    { text: "¿Quién del grupo tiene más cuerpos en su historial y miente descaradamente diciendo que son la mitad?", drinks: 3 },
    { text: "¿Quién sería capaz de liarse con el padre o la madre de alguien de este grupo si estuviera bueno/a?", drinks: 3 },
    { text: "¿Quién del grupo se acostaría con alguien que no soporta solo por interés, enchufe o dinero?", drinks: 3 },
    { text: "¿Quién del grupo no aguantaría fiel ni veinticuatro horas en un viaje de verano sin pareja?", drinks: 3 },
    { text: "¿Quién ha puesto los cuernos alguna vez y todavía tiene la cara dura de negarlo ante todos?", drinks: 3 },
    { text: "¿Quién del grupo ha grabado o pedido grabar un vídeo íntimo y le da pánico que se filtre?", drinks: 3 },
    { text: "¿Quién tendría menos escrúpulos para liarse con la pareja actual de alguien que le cae mal?", drinks: 3 },
    { text: "¿Quién es más probable que pague por sexo o por contenido íntimo aunque jure que jamás lo haría?", drinks: 3 },
    { text: "¿Quién ha mentido diciendo 'te quiero' solo para conseguir llevárselo a la cama?", drinks: 3 },
    { text: "¿Quién del grupo sería el primero en traicionar a un amigo si se le cruza su crush delante?", drinks: 3 },
    { text: "¿Quién del grupo ha estado a punto de arruinar una amistad de años por puro egoísmo o envidia?", drinks: 3 },
    { text: "¿Quién del grupo ha tenido un lío con dos personas de la misma familia o del mismo círculo sin avisar?", drinks: 3 },
    { text: "¿Quién sería capaz de leer los mensajes privados de su mejor amigo si se deja el móvil desbloqueado?", drinks: 3 },
    { text: "¿Quién del grupo ha criticado a alguien de esta mesa a sus espaldas esta misma semana?", drinks: 3 },

    // 4 preguntas BOMBA de 4 tragos (10%)
    { text: "¿Quién del grupo se ha tocado alguna vez pensando en alguien que está ahora mismo aquí?", drinks: 4 },
    { text: "¿Quién es más probable que haya tenido una ETS o un susto gordo y no se lo haya contado a su ligue?", drinks: 4 },
    { text: "¿Quién de esta sala ha tenido fantasías reales con la pareja de otro miembro del grupo?", drinks: 4 },
    { text: "¿Quién del grupo vendería un secreto gravísimo de un amigo si la oferta fuese lo bastante buena?", drinks: 4 },

    // 2 preguntas BOMBA EXTREMA de 5 tragos (5%)
    { text: "¿Quién de esta mesa ha sido infiel o ha sido la tercera persona en una relación seria y sigue callado como un muerto?", drinks: 5 },
    { text: "¿A quién del grupo consideras más falso o manipulador cuando nadie está mirando?", drinks: 5 }
  ]
};

// --- RETOS DE CONFESIÓN (CARTA "CONFIESA O BEBE": 12 POR MODO) ---
const CONFESSIONS = {
  salseo: [
    "Di en voz alta el nombre de la última persona a la que buscaste en Instagram por puro cotilleo.",
    "Enseña la última foto o captura de pantalla de tu galería (sin hacer trampas) y explica el contexto.",
    "Confiesa a qué persona de este grupo le tendrías menos paciencia si vivierais juntos un mes.",
    "Lee en voz alta el último mensaje que mandaste a alguien que te gustaba o con quien ligabas.",
    "Di qué famosa o famoso te parece un 10 aunque al resto le parezca súper raro.",
    "Confiesa la excusa más patética que has usado para no quedar con alguien.",
    "Enseña tu lista de chats fijados de WhatsApp y explica por qué está ahí cada persona.",
    "Cuenta cuál fue tu momento más tierra trágame saliendo de fiesta.",
    "Di quién del grupo liga mejor y quién liga peor, mirándoles a la cara.",
    "Confiesa si alguna vez has vuelto a hablar con un ex por puro aburrimiento a las 3 de la mañana.",
    "Enseña las últimas tres búsquedas de tu TikTok o YouTube.",
    "Cuenta un secreto tonto sobre ti que nadie en esta sala sepa todavía."
  ],
  picante: [
    "Di sin rodeos con qué persona de esta sala te liarías si hoy no hubiera consecuencias mañana.",
    "Confiesa el sitio más raro o arriesgado donde te has liado o acostado con alguien.",
    "Puntúa del 1 al 10 tu último lío o polvo y cuenta brevemente por qué le pones esa nota.",
    "Di el nombre o inicial de una persona prohibida (ex de amigo, compi de curro o clase) con la que te gustaría liarte.",
    "Confiesa cuál es el fetiche o fantasía más subida de tono que sí te atreverías a probar.",
    "Cuenta la mentira más grande que has soltado para llevarte a alguien a casa.",
    "Di qué es lo que más te corta el rollo al instante en la cama.",
    "Confiesa si alguna vez has mandado una foto picante y te arrepentiste al segundo siguiente.",
    "Señala a la persona del grupo que crees que es más salvaje en la intimidad y explica por qué.",
    "Cuenta la vez que estuviste más cerca de que te pillaran en pleno acto.",
    "Di si alguna vez has fingido que te gustaba alguien solo por el morbo de acostarte con esa persona.",
    "Confiesa cuál ha sido tu cita de app de ligar más desastrosa pero más graciosa."
  ],
  caos: [
    "Confiesa en voz alta la cosa más turbia o egoísta que has hecho en una relación o ligue y jamás contaste.",
    "Di con total sinceridad a quién de esta sala NO le dejarías nunca a solas con tu pareja.",
    "Cuenta cuál ha sido el polvo del que más te arrepientes en toda tu vida y por qué fue tan mal.",
    "Confiesa el número real de personas con las que te has acostado (o di si alguna vez mentiste con la cifra).",
    "Di si alguna vez te has puesto celoso o has sentido atracción real por la pareja de alguien cercano.",
    "Confiesa qué parte de tu historial de chats borrarías ahora mismo si te cayera el móvil abierto en medio de la mesa.",
    "Señala a la persona del grupo a la que ves más capaz de poner unos cuernos y callárselo para siempre.",
    "Cuenta la mayor locura que has hecho por dinero, interés o despecho.",
    "Confiesa si alguna vez te has masturbado pensando en alguien que conoces en persona y di de qué círculo es.",
    "Di la verdad más incómoda que piensas sobre la persona sentada a tu izquierda.",
    "Confiesa cuál ha sido la mayor guarrada o traición que hiciste en una noche de borrachera.",
    "Enseña durante 5 segundos el último DM o chat subido de tono que tengas guardado (o confiesa con quién fue)."
  ]
};

// --- CARTAS RELÁMPAGO (EXACTAMENTE 15: 5 POR MODO) ---
const LIGHTNING_CARDS = {
  salseo: [
    { title: "📱 MANOS ARRIBA", text: "El último en tocar el suelo con la mano bebe 1 trago. ¡YA!" },
    { title: "📸 STORY O TRAGO", text: "Quien tenga menos batería en el móvil ahora mismo bebe 2 tragos por vivir al límite." },
    { title: "👀 MIRADA ASESINA", text: "A la de tres, todos miráis a alguien del grupo. Quien reciba más miradas bebe 2 tragos." },
    { title: "💬 CHAT PELIGROSO", text: "Todos los que tengan al menos un mensaje sin leer de hace más de 24 horas beben 1 trago." },
    { title: "🍻 BRINDIS DE EXES", text: "Beben 2 tragos todos los que hayan cotilleado a su ex en redes durante el último mes." }
  ],
  picante: [
    { title: "🔥 SOLTEROS AL PODER", text: "Todos los solteros de la sala brindan y beben 1 trago; los que tengan pareja beben 2 por envidia." },
    { title: "💋 BESO O TRAGO", text: "A la de tres, cada uno señala a quien crea que besa mejor. Los dos más señalados reparten 2 tragos cada uno." },
    { title: "🛏️ MADRUGADA PICANTE", text: "Beben 2 tragos todos los que hayan mandado un mensaje de '¿estás despierto/a?' alguna vez." },
    { title: "📱 TINDER CHECK", text: "Todo el que tenga instalada una app de citas ahora mismo bebe 2 tragos sin rechistar." },
    { title: "🌶️ VERDAD RÁPIDA", text: "El jugador a la derecha del Host debe decir su último crush en 3 segundos o beber 3 tragos." }
  ],
  caos: [
    { title: "💀 FONDO DE SINCERIDAD", text: "Todos los que hayan mentido en alguna respuesta o votación hoy beben 3 tragos. La conciencia no perdona." },
    { title: "🚨 REDADA DE GALERÍA", text: "Quien tenga alguna foto comprometedora o picante guardada en su móvil ahora mismo bebe 2 tragos (o la borra en directo)." },
    { title: "💣 BOMBA EN LA MESA", text: "El Host elige a dos personas del grupo que tendrían química en la cama: esos dos beben 2 tragos." },
    { title: "😈 SIN COARTADA", text: "Beben 3 tragos todos los que alguna vez se hayan liado con alguien cuyo nombre ni recuerdan hoy." },
    { title: "🔥 TODOS AL SUELO", text: "Beben 2 tragos todos los que se hayan acostado con alguien en las últimas dos semanas; los demás beben 1 por sequía." }
  ]
};

// --- PREGUNTAS PARA MODO EQUIPOS / TELEPATÍA (20 POR NIVEL = 60 ÚNICAS) ---
const TEAM_QUESTIONS = {
  salseo: [
    { plural: "con más probabilidades de volver con su ex esta semana", singular: "con más probabilidades de volver con su ex esta semana" },
    { plural: "que más cotillean las historias de su ex en redes", singular: "que más cotillea las historias de su ex en redes" },
    { plural: "que se enamoran más rápido cuando alguien les hace caso", singular: "que se enamora más rápido cuando alguien le hace caso" },
    { plural: "con el historial de búsquedas en redes más vergonzoso", singular: "con el historial de búsquedas en redes más vergonzoso" },
    { plural: "más propensos a hacer ghosting después de ilusionar", singular: "más propensa a hacer ghosting después de ilusionar" },
    { plural: "con más papeletas de mandar un audio llorando de borrachera", singular: "con más papeletas de mandar un audio llorando de borrachera" },
    { plural: "más falsos criticando a alguien y luego saludándole con dos besos", singular: "más falsa criticando a alguien y luego saludándole con dos besos" },
    { plural: "que más se escaquean del plan con excusas para irse con un ligue", singular: "que más se escaquea del plan con excusas para irse con un ligue" },
    { plural: "que tardan días en contestar un WhatsApp pero viven subiendo stories", singular: "que tarda días en contestar un WhatsApp pero vive subiendo stories" },
    { plural: "con más capturas comprometidas guardadas en la galería", singular: "con más capturas comprometidas guardadas en la galería" },
    { plural: "que menos aguantan un secreto después de dos copas", singular: "que menos aguanta un secreto después de dos copas" },
    { plural: "más propensos a darle 'me gusta' sin querer a una foto de 2019", singular: "más propensa a darle 'me gusta' sin querer a una foto de 2019" },
    { plural: "que más se pican cuando pierden jugando", singular: "que más se pica cuando pierde jugando" },
    { plural: "que más cosas pierden de fiesta (móvil, llaves o cartera)", singular: "que más cosas pierde de fiesta (móvil, llaves o cartera)" },
    { plural: "que mandan los audios más largos e infumables", singular: "que manda los audios más largos e infumables" },
    { plural: "más impuntuales incluso para llegar a su propia boda", singular: "más impuntual incluso para llegar a su propia boda" },
    { plural: "que más cambian de personalidad delante de su crush", singular: "que más cambia de personalidad delante de su crush" },
    { plural: "que más tiempo tardan en arreglarse antes de salir", singular: "que más tiempo tarda en arreglarse antes de salir" },
    { plural: "que más veces dicen 'hoy salgo de tranquis' y vuelven de día", singular: "que más veces dice 'hoy salgo de tranquis' y vuelve de día" },
    { plural: "con más chats archivados para evitar contestar a gente pesada", singular: "con más chats archivados para evitar contestar a gente pesada" }
  ],
  picante: [
    { plural: "con más probabilidades de ligar esta noche", singular: "con más probabilidades de ligar esta noche" },
    { plural: "que menos aguantan en la cama cuando la cosa se pone seria", singular: "que menos aguanta en la cama cuando la cosa se pone seria" },
    { plural: "con más papeletas de haber mandado una foto picante al chat equivocado", singular: "con más papeletas de haber mandado una foto picante al chat equivocado" },
    { plural: "más propensos a fingir un orgasmo para terminar rápido", singular: "más propensa a fingir un orgasmo para terminar rápido" },
    { plural: "que antes se abrirían un OnlyFans si anduvieran mal de pasta", singular: "que antes se abriría un OnlyFans si anduviera mal de pasta" },
    { plural: "con los fetiches más raros que jamás admitirían sobrios", singular: "con los fetiches más raros que jamás admitiría sobria" },
    { plural: "que más intensos se ponen intentando ligar con tres copas", singular: "que más intensa se pone intentando ligar con tres copas" },
    { plural: "que más gritan en la cama", singular: "que más grita en la cama" },
    { plural: "con más citas de Tinder o Bumble en una misma semana", singular: "con más citas de Tinder o Bumble en una misma semana" },
    { plural: "que más veces mandan el mensaje de '¿estás despierto/a?' de madrugada", singular: "que más veces manda el mensaje de '¿estás despierto/a?' de madrugada" },
    { plural: "que peor besan o dan morreos más cuestionables", singular: "que peor besa o da morreos más cuestionables" },
    { plural: "que más se han liado en sitios públicos o baños de discoteca", singular: "que más se ha liado en sitios públicos o baños de discoteca" },
    { plural: "con más cara de angelito pero que en la intimidad son un peligro", singular: "con más cara de angelito pero que en la intimidad es un peligro" },
    { plural: "más propensos a escaparse de madrugada sin despedirse", singular: "más propensa a escaparse de madrugada sin despedirse" },
    { plural: "que más celos sienten aunque 'no sean nada' con su ligue", singular: "que más celos siente aunque 'no sea nada' con su ligue" },
    { plural: "que más conversaciones han borrado justo antes de quedar", singular: "que más conversaciones ha borrado justo antes de quedar" },
    { plural: "que dicen ser más exigentes pero caen con cualquiera tras dos copas", singular: "que dice ser más exigente pero cae con cualquiera tras dos copas" },
    { plural: "que más se han liado con alguien solo para dar celos a otro", singular: "que más se ha liado con alguien solo para dar celos a otro" },
    { plural: "con las frases más cutres para intentar llevarse a alguien a casa", singular: "con las frases más cutres para intentar llevarse a alguien a casa" },
    { plural: "más dispuestos a tener un polvo rápido esta misma noche sin compromiso", singular: "más dispuesta a tener un polvo rápido esta misma noche sin compromiso" }
  ],
  caos: [
    { plural: "con más cuerpos en su historial aunque mientan diciendo que son menos", singular: "con más cuerpos en su historial aunque mienta diciendo que son menos" },
    { plural: "más capaces de liarse con el padre o la madre de un amigo", singular: "más capaz de liarse con el padre o la madre de un amigo" },
    { plural: "con más probabilidades de hacer un trío antes de acabar el año", singular: "con más probabilidades de hacer un trío antes de acabar el año" },
    { plural: "que se han tocado pensando en alguien de esta habitación", singular: "que se ha tocado pensando en alguien de esta habitación" },
    { plural: "con más papeletas de acabar expulsados por los porteros hoy", singular: "con más papeletas de acabar expulsada por los porteros hoy" },
    { plural: "más capaces de acostarse con alguien que odian por puro interés", singular: "más capaz de acostarse con alguien que odia por puro interés" },
    { plural: "que más exageran su experiencia o tamaño en la cama", singular: "que más exagera su experiencia o tamaño en la cama" },
    { plural: "que menos aguantarían fieles en un viaje de verano sin pareja", singular: "que menos aguantaría fiel en un viaje de verano sin pareja" },
    { plural: "con más cuernos puestos a sus espaldas sin haberlos confesado jamás", singular: "con más cuernos puestos a sus espaldas sin haberlos confesado jamás" },
    { plural: "con un perfil falso activo para espiar a su ex o enemigos", singular: "con un perfil falso activo para espiar a su ex o enemigos" },
    { plural: "con más miedo a que se filtre un vídeo o foto íntima suya", singular: "con más miedo a que se filtre un vídeo o foto íntima suya" },
    { plural: "con menos escrúpulos para liarse con la pareja de alguien que les cae mal", singular: "con menos escrúpulos para liarse con la pareja de alguien que le cae mal" },
    { plural: "que más veces han dicho 'te quiero' solo para llevarse a alguien a la cama", singular: "que más veces ha dicho 'te quiero' solo para llevarse a alguien a la cama" },
    { plural: "con las fantasías sexuales más turbias de todo el grupo", singular: "con las fantasías sexuales más turbias de todo el grupo" },
    { plural: "más capaces de traicionar a un amigo si se les cruza su crush delante", singular: "más capaz de traicionar a un amigo si se le cruza su crush delante" },
    { plural: "que más veces han fingido ir más borrachos para justificar un lío", singular: "que más veces ha fingido ir más borracha para justificar un lío" },
    { plural: "con una carpeta oculta tan turbia que si sale se mudan de país", singular: "con una carpeta oculta tan turbia que si sale se muda de país" },
    { plural: "que más veces han dicho el nombre equivocado en pleno acto", singular: "que más veces ha dicho el nombre equivocado en pleno acto" },
    { plural: "más propensos a bloquear a alguien justo después de acostarse", singular: "más propensa a bloquear a alguien justo después de acostarse" },
    { plural: "más falsos o manipuladores cuando nadie está mirando", singular: "más falsa o manipuladora cuando nadie está mirando" }
  ]
};

module.exports = { QUESTIONS, CONFESSIONS, LIGHTNING_CARDS, TEAM_QUESTIONS, AVATARS };
