// data.js - everything there is to learn, in the order it is taught. The recordings are made from
// this text (tools/clips.mjs), so a typo here is heard.
//
// # id | title | title in Spanish | the one idea of the unit
// w Spanish | English | picture | note         a word; nouns carry el or la
// p Spanish = other right answers | English | note       a phrase
const UNITS_SRC = `
# hola | Hello | Hola | Spanish is said as it is spelled. Five clean vowels: a (father), e (pet), i (see), o (more), u (moon). The h is silent, and j is a breathy h.
p Hola | Hi | The h is silent: "ola".
p Buenos días | Good morning | Until noon.
p Buenas tardes | Good afternoon | From noon until dark. Greet people when you walk into a shop; it's expected.
p Buenas noches | Good evening, good night | Both hello and goodbye.
p ¿Cómo estás? = ¿Cómo está? | How are you? (to a friend) | To an older person or a stranger: ¿Cómo está?
p Bien, gracias | Fine, thanks
p ¿Y tú? = ¿Y usted? | And you? (to a friend)
p Me llamo Ana | My name is Ana | "I call myself Ana."
p Mucho gusto | Nice to meet you | "Much pleasure."
p Nos vemos | See you | "We see each other." The everyday goodbye.

# cortesia | Being polite | Por favor | Mexican Spanish is very polite. These few phrases open more doors than any grammar.
p Por favor | Please
p Muchas gracias | Thank you very much
p De nada | You're welcome | "Of nothing."
p Perdón | Sorry | Also "pardon?" and "excuse me".
p Disculpe = Disculpa | Excuse me (to get attention) | How to start a question to a stranger, or call a waiter.
p Con permiso | Excuse me (to get past) | Said squeezing through a crowd or leaving a table.
p ¿Mande? | Pardon? What did you say? | Very Mexican. ¿Qué? on its own can sound blunt.
p No hay problema | No problem | hay = there is, there are. It sounds like "eye".
p Está bien | It's fine, OK
p Provecho = Buen provecho | Enjoy your meal | Said even to strangers as you pass their table.

# rescate | Rescue kit | Más despacio | With these you can stay in Spanish when you get lost, and that is where the learning happens.
p No entiendo | I don't understand | The ending -o means "I": entiendo, I understand.
p Más despacio, por favor | Slower, please
p ¿Cómo se dice esto? | How do you say this? | Point at something and collect a word.
p ¿Qué significa? = ¿Qué quiere decir? | What does it mean?
p ¿Me lo repite? = ¿Me lo puede repetir? = ¿Puede repetirlo? | Can you repeat that? | "To me it you-repeat?"
p Hablo un poco de español | I speak a little Spanish
p Estoy aprendiendo | I'm learning | People warm up when they hear this.
p No sé | I don't know
p ¿Habla inglés? = ¿Hablas inglés? | Do you speak English? (formal)

# comida | Food | La comida | Every noun is el or la. Usually -o goes with el and -a with la. Learn the pair as one word.
w el agua | water | 💧 | Feminine, but el because it starts with a stressed a: el agua fría.
w el café | coffee | ☕ | Café de olla comes with cinnamon and raw sugar.
w el pan | bread | 🍞 | Pan dulce, sweet bread, goes with the evening coffee.
w el huevo | egg | 🥚
w el queso | cheese | 🧀
w el pollo | chicken | 🍗 | ll sounds like the y in "yes".
w el pescado | fish (to eat) | 🐟 | A living one is un pez.
w la leche | milk | 🥛
w la cerveza | beer | 🍺 | Informally, una chela.
w el aguacate | avocado | 🥑
w el jitomate | tomato | 🍅 | In central Mexico the red one is jitomate; tomate is the green one in salsa verde.
w el maíz | corn | 🌽 | On the street: elote on the cob, esquites in a cup.

# quiero | I want | Quiero | One verb plus another gives you hundreds of sentences: quiero + comer. The second verb never changes.
p Quiero un café | I want a coffee
p Quiero comer | I want to eat
p No quiero | I don't want to | To say no, put no before the verb. That's all of it.
p ¿Quieres comer? | Do you want to eat? | -o is I, -es is you: quiero, quieres. A question only changes the melody.
p Necesito ayuda | I need help
p Tengo hambre | I'm hungry | "I have hunger."
p Tengo sed | I'm thirsty | "I have thirst."
p Tengo que ir | I have to go | tengo que + verb = I have to.
p ¿Puedo pasar? | Can I come in? | ¿Puedo...? asks permission for anything.
p Voy a pagar | I'm going to pay | voy a + verb is the only future you need for now.
p Me gustaría descansar = Quisiera descansar | I'd like to rest

# tacos | At the taquería | Los tacos | Waiters won't bring the bill until you ask. Leaving a customer in peace is good manners.
p Me da tres de pastor = Deme tres de pastor | Give me three al pastor | "To me you-give three": the normal, polite way to order.
p Con todo | With everything | Onion and cilantro.
p Sin cebolla | Without onion | con = with, sin = without.
w el cilantro | cilantro | 🌿
w la cebolla | onion | 🧅
w la salsa | salsa | 🫙 | The green one is often the hotter one.
w el limón | lime | 🍋 | In Mexico el limón is the small green one.
p ¿Pica mucho? = ¿Pica? | Is it very spicy? | picar = to sting. "Pica poquito" is not a promise.
p Para llevar | To go
p Para comer aquí | To eat here
p La cuenta, por favor | The bill, please | In the air, scribble with a pen: that works too.
p Está muy rico = Está rico | It's delicious

# numeros | Prices | ¿Cuánto cuesta? | From 16 on, numbers are sums: dieciséis is diez y seis, treinta y dos is thirty and two.
p ¿Cuánto cuesta? = ¿Cuánto cuesta esto? = ¿Cuánto es? | How much does it cost?
p ¿Cuánto es? = ¿Cuánto es en total? | How much is it in total?
p Son cincuenta pesos | That's fifty pesos | "They are fifty."
p ¿Acepta tarjeta? = ¿Aceptan tarjeta? | Do you take cards? | Many stalls don't.
p Solo efectivo | Cash only
p ¿Tiene cambio? | Do you have change? | A 500 note is hard to break at a stall.
p Es muy caro | It's very expensive
p Más barato | Cheaper | más + word makes "-er": más grande, bigger.
w el dinero | money | 💵 | Informally, la lana ("wool").
w la propina | tip | 🪙 | 10 to 15 % in restaurants.
w la tarjeta | card | 💳

# ciudad | Around town | La ciudad | estar says where things are: está aquí. ser says what they are: es grande.
p ¿Dónde está el baño? | Where is the bathroom?
p Está aquí | It's here
p A la derecha | To the right | Derecho, with -o, is straight ahead. One letter, another street.
p A la izquierda | To the left
p Todo derecho = Derecho | Straight ahead
p ¿Está lejos? | Is it far?
p Está cerca | It's close
w el camión | bus | 🚌 | In Mexico el camión is the bus as well as a truck. Elsewhere, autobús.
w el metro | subway | 🚇
w el carro | car | 🚗 | Or el coche. Both are fine in Mexico.
w el avión | plane | ✈️
w la iglesia | church | ⛪
w el mapa | map | 🗺️ | Ends in -a, and still el.
p Aquí está bien, gracias | Here is fine, thanks | What to tell the driver when you've arrived.

# gente | People | La gente | ser is for who you are: soy de Canadá. estar is for how you are now: estoy cansado.
p ¿De dónde eres? = ¿De dónde es? | Where are you from? (to a friend)
p Soy de Canadá | I'm from Canada | Swap in your own country.
p ¿A qué te dedicas? = ¿En qué trabajas? | What do you do for work?
p Trabajo en una oficina | I work in an office
p Estoy de vacaciones | I'm on holiday
p Vivo en la ciudad | I live in the city
p Estoy cansado = Estoy cansada | I'm tired | A woman says cansada.
w la mamá | mum | 👩 | Mamá is safer than madre, which appears in many swear words.
w el bebé | baby | 👶
w la abuela | grandmother | 👵
w el amigo | friend | 🧑‍🤝‍🧑 | A female friend: la amiga.
w el perro | dog | 🐶 | rr is rolled. With a single tap, pero means "but".
w el gato | cat | 🐱

# gustar | I like | Me gusta | "Me gusta" is really "it pleases me". The thing liked runs the sentence, so two things take gustan.
p Me gusta | I like it
p No me gusta | I don't like it
p Me gustan los tacos | I like tacos | Many tacos: gustan.
p Me gusta mucho México | I like Mexico a lot
p ¿Te gusta? = ¿Le gusta? | Do you like it? (to a friend)
p Me gusta bailar | I like to dance
p Me encanta | I love it | For things. For a person, te quiero.
p A mí también | Me too (I like it too) | Answers "me gusta". To "quiero..." answer yo también.
w la música | music | 🎵
w la playa | beach | 🏖️
w el libro | book | 📖
w el futbol | football, soccer | ⚽ | Said futBOL in Mexico, fútbol in Spain.

# tiempo | Time | La hora | Mexican time words stretch. Ahora is now; ahorita can be now, soon, later or never.
p ¿Qué hora es? | What time is it?
p Son las tres | It's three o'clock | But es la una, for one o'clock.
p ¿A qué hora abren? | What time do you open?
p Ahorita vengo | I'll be right back | Ahorita: any time from now to never.
p Hoy | Today
p Mañana | Tomorrow | La mañana is also the morning.
p Ayer | Yesterday
p Hasta mañana | See you tomorrow
p Todos los días | Every day
p Ya voy | I'm coming | "Already I go", so in Spanish you're going.
w el sol | sun | ☀️
w la luna | moon | 🌙
w el reloj | clock, watch | ⏰

# casa | At home | La casa | Adjectives follow the noun and match it: la casa roja, el carro rojo.
w la casa | house | 🏠 | "Mi casa es su casa."
w la puerta | door | 🚪
w la llave | key | 🔑 | Also the tap.
w la cama | bed | 🛏️
w la silla | chair | 🪑
w el baño | bathroom | 🚽
w el celular | mobile phone | 📱 | In Spain, el móvil.
w la computadora | computer | 💻 | In Spain, el ordenador.
w los lentes | glasses | 👓 | In Spain, las gafas.
p No hay agua caliente | There's no hot water
p No funciona | It doesn't work
p ¿Cuál es la clave del wifi? = ¿Cuál es la contraseña del wifi? | What's the wifi password?

# pasado | What happened | Ayer | For finished things the I form ends in a stressed -é or -í: compré, comí. The accent is the past tense.
p Ayer comí tacos | Yesterday I ate tacos
p Fui al mercado | I went to the market | a + el = al.
p Compré una camisa | I bought a shirt
p Me gustó mucho = Me encantó | I liked it a lot
p ¿Qué hiciste ayer? | What did you do yesterday? | Spain says "has hecho" for today. Mexico uses this form for both.
p No hice nada | I didn't do anything | "I didn't do nothing" is correct in Spanish.
p ¿Ya comiste? | Have you eaten yet? | A Mexican grandmother's hello.
p Todavía no | Not yet
p Llegué ayer | I arrived yesterday
p Perdí mi celular | I lost my phone
p Ya terminé | I've finished

# salud | Body and health | La salud | Aches go like gustar: me duele la cabeza, the head hurts me.
w la mano | hand | ✋ | Ends in -o, and still la.
w el pie | foot | 🦶
w el ojo | eye | 👁️
w la oreja | ear | 👂
w la boca | mouth | 👄
w el corazón | heart | ❤️
w el doctor | doctor | 🧑‍⚕️
w la medicina | medicine | 💊
p Me duele la cabeza | My head hurts
p Me siento mal | I feel ill
p Soy alérgico a la nuez = Soy alérgica a la nuez | I'm allergic to nuts | A woman says alérgica. For peanuts, al cacahuate.
p ¿Hay una farmacia cerca? | Is there a pharmacy nearby? | Pharmacies often have a cheap doctor next door.
p ¡Aguas! | Watch out! | Really Mexican: from "¡agua va!", shouted before emptying a bucket from the window.

# calle | Street Spanish | ¡Órale! | Words you'll hear all day and won't find in a textbook. Use them with friends, not with their grandmother.
p ¿Qué onda? | What's up? | "What wave?"
p ¡Órale! | Wow! OK! Let's go! | The tone decides which.
p ¿Neta? | Really? For real? | La neta: the truth.
p Está chido | It's cool | In the north: está padre, or con madre.
p ¡Qué padre! | How cool! | "How father!"
p No manches | No way! You're kidding! | "Don't stain." There's a much ruder version with the same start.
p ¿Qué pasó, güey? | What's up, dude? | güey sounds like "way". Friends only.
p Sale | OK, deal | Agreement: sale, va, sale y vale.
p Ni modo | Oh well, nothing to be done | A whole philosophy in two words.
p Echarle ganas | To give it your all | "¡Échale ganas!": you can do it.
p Tengo mucha chamba | I've got lots of work | chamba = work, everyday slang.
p ¡Qué oso! | How embarrassing | "What a bear."

# frases | Real conversation | Platicar | Little connecting words make you sound fluent long before you are: pues, o sea, entonces, es que.
p ¿Qué me recomienda? | What do you recommend? (formal) | The best question in any restaurant.
p Creo que sí | I think so
p Depende | It depends
p Tienes razón | You're right | "You have reason."
p No te preocupes = No se preocupe | Don't worry (to a friend)
p Vamos | Let's go
p Es que no tengo tiempo | It's just that I don't have time | Es que... begins every Mexican excuse.
p Entonces, ¿qué hacemos? | So, what do we do?
p ¿Me puede ayudar? = ¿Me ayuda? = ¿Puede ayudarme? | Can you help me? (formal)
p Te invito un café | Let me buy you a coffee | te invito means I'm paying.
p Yo también | Me too
p Que te vaya bien = Que le vaya bien | Take care (goodbye) | "May it go well for you." Said to whoever leaves.

# campo | Out and about | El camino | Now read the notes less and listen more. You know enough to guess, and guessing is most of listening.
w la montaña | mountain | ⛰️
w el volcán | volcano | 🌋 | Popocatépetl, "Don Goyo", smokes over Puebla.
w el árbol | tree | 🌳
w la flor | flower | 🌺
w la lluvia | rain | 🌧️ | June to September, most afternoons.
w el fuego | fire | 🔥
w el pájaro | bird | 🐦
w el caballo | horse | 🐴
w la vaca | cow | 🐮
w la mariposa | butterfly | 🦋 | The monarchs winter in Michoacán.
w el nopal | prickly pear cactus | 🌵 | On the flag and on the plate.
w la calavera | skull | 💀 | Sugar ones carry your name on Day of the Dead.
p Hace calor | It's hot (weather) | "It makes heat." Estoy caliente does not mean this.
p Hace mucho frío | It's very cold
`;

const cut = (s) => s.split('|').map((x) => x.trim());
export const UNITS = [];
for (const line of UNITS_SRC.trim().split('\n').map((l) => l.trim()).filter(Boolean)) {
  if (line[0] === '#') { const [id, title, es, tip] = cut(line.slice(1)); UNITS.push({ id, title, es, tip, items: [] }); continue; }
  const u = UNITS.at(-1), type = line[0], f = cut(line.slice(2)), [es, ...alts] = f[0].split('=').map((x) => x.trim());
  u.items.push({ id: `${type}:${es}`, type, es, alts, en: f[1], emoji: type === 'w' ? f[2] : '', note: (type === 'w' ? f[3] : f[2]) || '', unit: u.id });
}
export const ALL = UNITS.flatMap((u) => u.items);
export const ITEMS = new Map(ALL.map((i) => [i.id, i]));
export const DECK = ALL.filter((i) => i.type === 'w');                       // the lotería cards

/* ---------- the sentence machine: any start with any end ---------- */
export const STARTS = [['Quiero', 'I want to'], ['No quiero', 'I don’t want to'], ['¿Quieres', 'Do you want to'], ['Tengo que', 'I have to'], ['Voy a', 'I’m going to'],
  ['Vamos a', 'We’re going to'], ['Puedo', 'I can'], ['No puedo', 'I can’t'], ['Me gusta', 'I like to'], ['Me gustaría', 'I’d like to']];
export const ENDS = [['comer tacos', 'eat tacos'], ['tomar un café', 'have a coffee'], ['ir al centro', 'go downtown'], ['hablar español', 'speak Spanish'], ['pagar con tarjeta', 'pay by card'],
  ['descansar un rato', 'rest for a while'], ['comprar fruta', 'buy fruit'], ['ver una película', 'watch a film'], ['caminar por el parque', 'walk through the park'], ['bailar cumbia', 'dance cumbia'], ['cocinar en casa', 'cook at home'], ['viajar en camión', 'travel by bus']];
export const machine = (a, b) => { const q = STARTS[a][0][0] === '¿' ? '?' : ''; return { es: `${STARTS[a][0]} ${ENDS[b][0]}${q}`, en: `${STARTS[a][1]} ${ENDS[b][1]}${q}` }; };

/* ---------- scenes ---------- */
// The first reply is the right one: [Spanish, English]. The others are [Spanish, what it really says or why not].
export const SCENES = [
  { id: 'taxi', title: 'The taxi', emoji: '🚕', place: 'Outside the airport, late afternoon', turns: [
    ['Buenas tardes. ¿A dónde va?', 'Good afternoon. Where to?', 'Greet the driver and ask for the city centre', ['Buenas tardes. Al centro, por favor.', 'Good afternoon. To the centre, please.'], ['Buenas noches. Soy el centro.', '“Good evening. I am the city centre.” The driver looks impressed.'], ['Mañana, al dentista.', '“Tomorrow, to the dentist.” Not today’s plan.']],
    ['Claro. ¿Es su primera vez en México?', 'Sure. Is it your first time in Mexico?', 'Yes, and you’re learning Spanish', ['Sí, y estoy aprendiendo español.', 'Yes, and I’m learning Spanish.'], ['Sí, y soy un español.', '“Yes, and I am a Spaniard.” Your accent disagrees.'], ['No entiendo a México.', '“I don’t understand Mexico.” Deep, but not an answer.']],
    ['¡Qué padre! Habla muy bien. ¿Tiene calor?', 'How cool! You speak very well. Are you hot?', 'Yes, it’s very hot', ['Sí, hace mucho calor.', 'Yes, it’s very hot.'], ['Sí, estoy muy caliente.', '“Yes, I’m very aroused.” The classic mistake. Weather is hace calor; I’m hot is tengo calor.'], ['Sí, el calor es mi papá.', '“Yes, the heat is my dad.” Padre means cool here, not father.']],
    ['Ya casi llegamos. ¿Lo dejo en la esquina?', 'We’re nearly there. Shall I drop you at the corner?', 'Here is fine. Ask what you owe', ['Aquí está bien, gracias. ¿Cuánto es?', 'Here is fine, thanks. How much is it?'], ['Aquí estoy bien. ¿Cuántos años tiene?', '“I’m well here. How old are you?”'], ['Todo derecho hasta mañana.', '“Straight ahead until tomorrow.” That will cost you.']],
    ['Son doscientos pesos.', 'That’s two hundred pesos.', 'Ask if they take cards', ['¿Acepta tarjeta?', 'Do you take cards?'], ['¿Acepta tarea?', '“Do you accept homework?”'], ['¿Dónde está la tarjeta?', '“Where is the card?” That’s your job to know.']]] },
  { id: 'taqueria', title: 'The taquería', emoji: '🌮', place: 'A full counter at eleven at night', turns: [
    ['¡Pásele, pásele! ¿Qué le doy?', 'Come in, come in! What can I give you?', 'Order three al pastor', ['Me da tres de pastor, por favor.', 'Three al pastor, please.'], ['Me das miedo, por favor.', '“You scare me, please.”'], ['Soy tres pastores.', '“I am three shepherds.” Pastor is a shepherd, yes.']],
    ['¿Con todo?', 'With everything?', 'Yes, but no onion', ['Sí, pero sin cebolla.', 'Yes, but without onion.'], ['Sí, pero con cebolla y sin tacos.', '“Yes, but with onion and no tacos.”'], ['Sí, mi perro es una cebolla.', 'Pero is “but”. Perro is a dog, and this one is an onion.']],
    ['Ahí está la salsa. La verde es la buena.', 'There’s the salsa. The green one’s the good one.', 'Ask if it’s very spicy', ['¿Pica mucho?', 'Is it very spicy?'], ['¿Es muy caliente?', 'Caliente is hot from the stove. Chilli heat is pica.'], ['¿Pica Mucho es su hermano?', '“Is Pica Mucho your brother?”']],
    ['No, no pica nada.', 'No, it’s not spicy at all.', 'It was spicy. Ask for a water', ['¡Sí pica! ¿Me da un agua?', 'It IS spicy! Can I have a water?'], ['¡Aguas! ¿Me da un taco?', '¡Aguas! means “watch out!”. The whole counter ducks.'], ['Ni modo, soy agua.', '“Oh well, I am water.”']],
    ['Ja, ja. Aquí tiene. ¿Algo más?', 'Ha ha. Here you are. Anything else?', 'No. Ask for the bill', ['No, gracias. La cuenta, por favor.', 'No, thanks. The bill, please.'], ['No, gracias. El cuento, por favor.', '“A fairy tale, please.” Cuento is a story.'], ['No, gracias. Provecho.', '“Enjoy your meal.” Nice, but you’d be leaving without paying.']]] },
  { id: 'mercado', title: 'The market', emoji: '🧺', place: 'Saturday, among the fruit stalls', turns: [
    ['¿Qué va a llevar, marchante?', 'What will you take, my friend?', 'Ask how much the avocados are', ['¿Cuánto cuestan los aguacates?', 'How much are the avocados?'], ['¿Cuántos son los abogados?', '“How many lawyers are there?” Aguacate, avocado. Abogado, lawyer.'], ['¿Dónde cuesta el agua?', '“Where does the water cost?”']],
    ['A ochenta el kilo.', 'Eighty a kilo.', 'Say it’s a bit expensive', ['Está un poco caro, ¿no?', 'It’s a bit expensive, isn’t it?'], ['Está un poco carro, ¿no?', '“It’s a bit car, isn’t it?” One r too many.'], ['Está muy rico, ¿no?', '“It’s delicious, isn’t it?” You just raised the price.']],
    ['Bueno, para usted, a setenta.', 'All right, for you, seventy.', 'Deal: ask for half a kilo', ['Sale. Me da medio kilo.', 'Deal. Give me half a kilo.'], ['Sale. Me da medio miedo.', '“Deal. It half scares me.”'], ['Sale. Soy medio kilo.', '“Deal. I am half a kilo.”']],
    ['¿Para hoy o para mañana?', 'For today or for tomorrow?', 'For today (they’ll pick ripe ones)', ['Para hoy, por favor.', 'For today, please.'], ['Para ayer, por favor.', '“For yesterday, please.”'], ['Por la mañana me voy.', '“In the morning I leave.” Mañana, but the other one.']],
    ['Aquí tiene. ¿No tiene cambio?', 'Here you are. Don’t you have change?', 'Sorry, you don’t. Ask if they do', ['No, perdón. ¿Usted tiene cambio?', 'No, sorry. Do you have change?'], ['No, yo no cambio nunca.', '“No, I never change.” A song lyric, not an answer.'], ['Sí, estoy cambiado.', '“Yes, I’m changed.”']]] },
  { id: 'hotel', title: 'The hotel', emoji: '🏨', place: 'Reception, with a heavy bag', turns: [
    ['Buenas noches. ¿Tiene reservación?', 'Good evening. Do you have a booking?', 'Yes, for three nights', ['Sí, tengo una reservación para tres noches.', 'Yes, I have a booking for three nights.'], ['Sí, estoy reservado.', '“Yes, I am a reserved person.” Good to know.'], ['Sí, para tres leches.', '“Yes, for three milks.” That’s a cake. Also a good plan.']],
    ['Perfecto. ¿A nombre de quién?', 'Perfect. Under what name?', 'Say it’s under the name Ana', ['A nombre de Ana.', 'Under the name Ana.'], ['Mi hombre es Ana.', '“My man is Ana.” Hombre is man; nombre is name.'], ['No tengo nombre.', '“I have no name.” Mysterious.']],
    ['Su cuarto es el doce, a la izquierda.', 'Your room is number twelve, on the left.', 'Ask for the wifi password', ['Gracias. ¿Cuál es la clave del wifi?', 'Thanks. What’s the wifi password?'], ['Gracias. ¿Cuál es el clavo del wifi?', '“What is the nail of the wifi?”'], ['Gracias. ¿A la derecha?', 'They just said a la izquierda, left.']],
    ['Está en la tarjeta. ¿Todo bien con el cuarto?', 'It’s on the card. Is everything all right with the room?', 'There’s no hot water', ['Disculpe, no hay agua caliente.', 'Excuse me, there’s no hot water.'], ['Disculpe, soy agua caliente.', '“Excuse me, I am hot water.”'], ['Disculpe, no tengo hambre.', '“Excuse me, I’m not hungry.”']],
    ['Ahorita lo arreglamos.', 'We’ll fix it “ahorita”.', 'Thank them, and ask what time breakfast is', ['Gracias. ¿A qué hora es el desayuno?', 'Thanks. What time is breakfast?'], ['¿Ahorita es hoy?', '“Is ahorita today?” A fair question that has no answer.'], ['Gracias. ¿Qué hora desayuna?', '“Thanks. What does the hour eat for breakfast?”']]] },
  { id: 'fiesta', title: 'The party', emoji: '🎉', place: 'A friend of a friend’s rooftop', turns: [
    ['¡Hola! ¿Qué onda? Soy Diego.', 'Hi! What’s up? I’m Diego.', 'Say your name is Ana, and nice to meet you', ['¡Hola! Me llamo Ana. Mucho gusto.', 'Hi! My name is Ana. Nice to meet you.'], ['¡Hola! Te llamas Ana. Mucho gusto.', '“Your name is Ana.” Diego checks his ID.'], ['¡Hola! Me gustas mucho.', '“I fancy you a lot.” Mucho gusto is the safe one.']],
    ['¿De dónde eres?', 'Where are you from?', 'You’re from Canada, on holiday', ['Soy de Canadá. Estoy de vacaciones.', 'I’m from Canada. I’m on holiday.'], ['Estoy Canadá. Soy vacaciones.', 'Ser and estar swapped: soy de for origin, estoy for now.'], ['Soy de vacas.', '“I am made of cows.”']],
    ['¡Qué chido! ¿Te gusta México?', 'How cool! Do you like Mexico?', 'You love it, above all the food', ['Me encanta, sobre todo la comida.', 'I love it, especially the food.'], ['Me gusto mucho.', '“I like myself a lot.” Healthy.'], ['Me cansa, sobre todo la comida.', '“It tires me, especially the food.”']],
    ['¿Quieres bailar?', 'Do you want to dance?', 'You dance badly, but let’s go', ['Bailo muy mal, pero vamos.', 'I dance very badly, but let’s go.'], ['Estoy embarazada, pero vamos.', '“I’m pregnant, but let’s go.” Embarrassed is me da pena.'], ['Bailo muy mal, perro vamos.', '“I dance very badly, dog let’s go.” Pero, with one r.']],
    ['¡Eso! No bailas mal, güey.', 'That’s it! You don’t dance badly, dude.', 'You’re kidding! Offer him a beer', ['¡No manches! Te invito una chela.', 'No way! Let me buy you a beer.'], ['¡No manches! Tengo una abuela.', '“No way! I have a grandmother.” Lovely, but he’s thirsty.'], ['No me manches la camisa.', '“Don’t stain my shirt.” Literal, for once.']]] },
  { id: 'farmacia', title: 'The pharmacy', emoji: '💊', place: 'The morning after the green salsa', turns: [
    ['Buenos días. ¿En qué le puedo ayudar?', 'Good morning. How can I help you?', 'You feel ill: your stomach hurts', ['Me siento mal. Me duele el estómago.', 'I feel ill. My stomach hurts.'], ['Me siento en la silla. Me duele.', '“I sit on the chair. It hurts.”'], ['Soy malo. Me duele el estómago.', 'Soy malo is “I’m evil”. Me siento mal is “I feel ill”.']],
    ['¿Desde cuándo?', 'Since when?', 'Since yesterday. You ate a lot of tacos', ['Desde ayer. Comí muchos tacos.', 'Since yesterday. I ate a lot of tacos.'], ['Desde mañana. Como muchos tacos.', '“Since tomorrow. I eat a lot of tacos.”'], ['Desde ayer. Comió muchos tacos.', 'Comió is he or she ate. Comí is I ate.']],
    ['¿Tiene alguna alergia?', 'Do you have any allergies?', 'Yes, to nuts', ['Sí, a la nuez.', 'Yes, to nuts.'], ['Sí, a la nieve.', '“Yes, to snow.” In Mexico nieve is also sorbet. Sad either way.'], ['Sí, a los lunes.', '“Yes, to Mondays.” Who isn’t.']],
    ['Tome una cada ocho horas.', 'Take one every eight hours.', 'Ask them to repeat it more slowly', ['¿Me lo repite más despacio, por favor?', 'Can you repeat that more slowly, please?'], ['¿Me lo repite más espacio?', '“Can you repeat it more space?”'], ['Ocho cada una hora, sale.', '“Eight every hour, deal.” Please don’t.']],
    ['Una pastilla, cada ocho horas. Que se mejore.', 'One tablet, every eight hours. Get well soon.', 'Now you understand. Thank them warmly', ['Ya entendí. Muchas gracias.', 'Now I understand. Thank you very much.'], ['Ya me voy a dormir aquí.', '“I’m going to sleep here now.”'], ['No entiendo gracias.', '“I don’t understand thank you.”']]] },
];

/* ---------- the taco stand ---------- */
export const MEATS = [['pastor', '🍍', '#d9531e'], ['bistec', '🥩', '#8a4b2a'], ['carnitas', '🐷', '#c98b52'], ['pollo', '🍗', '#e2b04a'], ['suadero', '🐮', '#a8674a']];
export const TOPS = [['cebolla', '🧅'], ['cilantro', '🌿'], ['salsa', '🌶️']];
export const DRINKS = [['un agua de jamaica', '🌺', 'hibiscus water'], ['un agua de horchata', '🥛', 'rice and cinnamon water'], ['un refresco', '🥤', 'a soft drink']];
