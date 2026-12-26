// data.js - everything there is to learn, in the order it is taught.
//
// Georgian is written exactly as it is said, so the Latin spelling (`latin`) and the recordings
// are made from the script. Romanisation is the national one: an apostrophe marks a sound made
// with the breath held (k' t' p' ts' ch' q'); without it k t p ts ch let the breath out.

// letter | name | Latin | how it sounds | example word (one of the words below)
const LETTERS = `
ა|ანი|a|as in "father"|დედა
ბ|ბანი|b|b|ბებია
გ|განი|g|as in "go"|გული
დ|დონი|d|d|დედა
ე|ენი|e|as in "met"|ენა
ვ|ვინი|v|v, near a w after another consonant|თოვლი
ზ|ზენი|z|z|მზე
თ|თანი|t|t with a puff of breath, as in "top"|მთა
ი|ინი|i|as in "machine"|მინა
კ|კანი|k'|k with the breath held; no puff|კარი
ლ|ლასი|l|l|ლომი
მ|მანი|m|m|მამა
ნ|ნარი|n|n|ენა
ო|ონი|o|as in "more"|ლომი
პ|პარი|p'|p with the breath held; no puff|პური
ჟ|ჟანი|zh|as in "measure"|ჟურნალი
რ|რაე|r|r, a light tap|მარილი
ს|სანი|s|s|სახლი
ტ|ტარი|t'|t with the breath held; no puff|კატა
უ|უნი|u|as in "rule"|გული
ფ|ფარი|p|p with a puff, as in "pot"; never f|ფული
ქ|ქანი|k|k with a puff, as in "cat"|ქარი
ღ|ღანი|gh|a gargled g, like a French r|ღვინო
ყ|ყარი|q'|a k popped far back in the throat|ყავა
შ|შინი|sh|sh|შვილი
ჩ|ჩინი|ch|ch with a puff, as in "chat"|ჩაი
ც|ცანი|ts|ts with a puff, as in "cats"|ცა
ძ|ძილი|dz|as in "adze"|ძმა
წ|წილი|ts'|ts with the breath held; no puff|წყალი
ჭ|ჭარი|ch'|ch with the breath held; no puff|ჭიქა
ხ|ხანი|kh|as in "Bach"|ხე
ჯ|ჯანი|j|as in "jam"|ჯიბე
ჰ|ჰაე|h|h|ჰაერი
`;

// One line per item. # id | title | Georgian for the jar;  t: a tip shown before the unit;
// l: letters; n: numbers;  w: ka | en | emoji | note;  p: en | literal or note | word|gloss ; word|gloss ...
const UNITS_SRC = `
# hello | Hello | გამარჯობა
t Georgian is said as it is written: one letter, one sound, always. There are no capitals, no "the", and no "he" or "she". The stress is light, so give every syllable its turn.
p Hello | "Victory!" The everyday greeting, at any hour. | გამარჯობა|hello
p Hello (in reply) | "Victory to you too". Answer gamarjoba with this. | გაგიმარჯოს|hello back
p How are you? | To a friend. | როგორა|how ; ხარ?|you are
p Well, thanks | | კარგად,|well ; მადლობა|thanks
w კი|yes|👍|Politer: diakh. Among friends: ho.
w არა|no|👎
p Goodbye | "Until seeing". | ნახვამდის|until we meet

# abc1 | Letters 1 | ა მ
t Mama is dad and deda is mum. Everyone has to learn that twice.
l ა ი მ ნ დ ე
w მამა|dad, father|👨|Yes, really: mama is dad.
w დედა|mum, mother|👩
w და|sister; and|👧|One word, two meanings.
w მე|I, me|🙋
w ენა|tongue, language|👅|Deda ena, "mother tongue", is the book Georgians learn to read from.
w მინა|glass (the material)|🪟

# num1 | 0 to 10 | ათი
n 0 1 2 3 4 5 6 7 8 9 10

# abc2 | Letters 2 | ს ო
l რ ს ო ბ ლ
w ლომი|lion|🦁|Most nouns end in -i. It drops off when endings are added.
w ბებია|grandma|👵
w მარილი|salt|🧂
w ლობიო|beans|🫘|Also the bean stew, served in a clay pot.
w რა|what|❓
w სად|where|🧭

# polite | Polite | მადლობა
p Thank you (polite) | To a stranger, or several people. | გმადლობთ|I thank you
p You're welcome | "Of nothing". | არაფრის|of nothing
p Excuse me | To call a waiter or stop a passer-by. | უკაცრავად|excuse me
p Sorry | | ბოდიში|sorry
p Please | "If it is possible". Goes after what you ask for. | თუ|if ; შეიძლება|it is possible
p Come in, welcome | You'll hear it at every door. | მობრძანდით|please come in

# abc3 | Letters 3 | გ თ
l გ ვ უ თ ხ
w გული|heart|❤️
w ხე|tree|🌳
w მთა|mountain|⛰️|Words love to pile up consonants. This is a mild one.
w თოვლი|snow|❄️
w ხელი|hand|✋
w სახლი|house, home|🏠
w თბილისი|Tbilisi|🏙️|From tbili, warm: the city was founded on hot springs.

# people | People | ჩვენ
w შენ|you (a friend)|👉
w თქვენ|you (polite, or several)|🫵|Use this with strangers and elders.
w ის|he, she, it, that|🧑|One word for all of them.
w ჩვენ|we|👥
w მეგობარი|friend|🤝
w ბავშვი|child|🧒
w გოგონა|girl|👱‍♀️
w ბიჭი|boy|👦
w ცოლი|wife|👰
w ქმარი|husband|🤵

# abc4 | Letters 4 | კ ქ
t Now the first twins. For ქ (k) let out a puff of breath, as in English. For კ (k') hold your breath, close the throat and let the k click. A sheet of paper in front of your mouth should move for ქ and stay still for კ. The game Twins trains your ear for this.
l კ ქ ზ შ
w კარი|door|🚪
w ქარი|wind|🌬️|Only the first sound tells it from k'ari, door.
w მზე|sun|☀️
w ქალი|woman|👩‍🦰
w შვილი|child (son or daughter)|👶|Many surnames end in -shvili: child of.
w თევზი|fish|🐟
w შაქარი|sugar|🍬

# me | About me | მე
t The verb already says who: v- at the front is often I. And small endings do the work of "in" and "from": Amerik'a, Amerik'idan, from America.
p What's your name? | To a friend. | რა|what ; გქვია?|you are called
p My name is Sam | Put your own name in. Names ending in a consonant take an -i. | მე|me ; მქვია|I am called ; სემი|Sam
p Nice to meet you | | სასიამოვნოა|it is pleasant
p Where are you from? | | საიდან|from where ; ხარ?|you are
p I'm from America | -dan is "from": inglisidan, from England. | ამერიკიდან|America-from ; ვარ|I am
p I know a little Georgian | | ცოტა|a little ; ქართული|Georgian ; ვიცი|I know
p I don't understand | | არ|not ; მესმის|I understand
p Repeat that, please | | გაიმეორეთ,|repeat ; თუ|if ; შეიძლება|it is possible
p Slowly, please | | ნელა,|slowly ; თუ|if ; შეიძლება|it is possible
p Do you know English? | | ინგლისური|English ; იცით?|you know

# abc5 | Letters 5 | პ ყ
l ტ პ ფ ყ
w კატა|cat|🐈
w პური|bread|🍞|Baked on the wall of a round clay oven, a tone.
w ფული|money|💰
w ყავა|coffee|☕|The q' is the most Georgian sound of all. Swallow, then say k from down there.
w ყველი|cheese|🧀
w ფეხი|foot, leg|🦶
w ყვავილი|flower|🌼

# food | Food | ხინკალი
w ხაჭაპური|khachapuri, cheese bread|🫓|From khach'o, curd, and p'uri, bread.
w ხინკალი|khinkali, dumplings|🥟|Hold it by the knot, bite, drink the broth. Leave the knot.
w მწვადი|grilled meat on a skewer|🍢
w ხორცი|meat|🥩
w ქათამი|chicken|🍗
w კვერცხი|egg|🥚
w რძე|milk|🥛
w სალათი|salad|🥗
w სუპი|soup|🍲
w კარტოფილი|potato|🥔
w ნაყინი|ice cream|🍨
w ლუდი|beer|🍺
w ლიმონათი|lemonade|🥤|Try tarragon: green, and nothing like lemon.

# num2 | 11 to 20 | ოცი
t Met'i means "more". Eleven is t-ert-met'i, ten-one-more, and so on up to nineteen.
n 11 12 13 14 15 16 17 18 19 20

# abc6 | Letters 6 | წ ღ
l ც წ ძ ღ
w წყალი|water|💧|Two held consonants in a row: ts' and q'.
w ცა|sky|🌌
w ძმა|brother|👬
w ღვინო|wine|🍷|Georgians have made it for 8,000 years, in clay jars buried in the ground.
w ზღვა|sea|🌊
w ღამე|night|🌙
w ძაღლი|dog|🐕
w ცხენი|horse|🐎
w კაცი|man|👨‍🦱

# cafe | At a restaurant | მენიუ
t Say what you want, then tu sheidzleba. After a number the noun stays singular: ori khinkali, "two dumpling".
p The menu, please | | მენიუ,|menu ; თუ|if ; შეიძლება|it is possible
p One coffee, please | | ერთი|one ; ყავა,|coffee ; თუ|if ; შეიძლება|it is possible
p I want water | "Water is wanted by me". | წყალი|water ; მინდა|I want
p Without sugar | | შაქრის|of sugar ; გარეშე|without
p I don't eat meat | | ხორცს|meat ; არ|not ; ვჭამ|I eat
p It's very tasty | The -a at the end is "is". | ძალიან|very ; გემრიელია|tasty-is
p The bill, please | | ანგარიში,|bill ; თუ|if ; შეიძლება|it is possible
p Enjoy your meal | | გემრიელად|tastily ; მიირთვით|eat (polite)

# abc7 | Letters 7 | ჭ ჯ
t The last five. ჩ (ch) puffs, ჭ (ch') is held, ჯ (j) uses the voice. After this you can read anything in Georgian aloud.
l ჩ ჭ ჯ ჟ ჰ
w ჩაი|tea|🍵
w ჭიქა|glass (to drink from)|🥃
w ჯიბე|pocket|👖
w ჟურნალი|magazine|📰
w ჰაერი|air|💨
w ჩანთა|bag|👜

# signs | You know these | ტაქსი
t Read these aloud and you will understand them: they came from the same places as the English words. Borrowed p, t and k are usually written with the held letters, პ ტ კ.
w ტაქსი|taxi|🚕
w ბანკი|bank|🏦
w პარკი|park|🏞️
w მუზეუმი|museum|🏛️
w თეატრი|theatre|🎭
w ავტობუსი|bus|🚌
w ტელეფონი|telephone|📱
w ინტერნეტი|internet|🌐
w პოლიცია|police|👮
w რესტორანი|restaurant|🍽️
w მეტრო|metro|🚇
w ბილეთი|ticket|🎫

# supra | The feast | სუფრა
t A supra is a feast with rules. A tamada, the toastmaster, gives the toasts; you drink after each one, and gaumarjos! is all you need to join in.
p Cheers! | "Victory to it!" | გაუმარჯოს!|victory to it
p To Georgia! | | საქართველოს|to Georgia ; გაუმარჯოს!|victory
p To peace! | Often the first toast. | მშვიდობას|to peace ; გაუმარჯოს!|victory
p To friendship! | | მეგობრობას|to friendship ; გაუმარჯოს!|victory
w სუფრა|feast; tablecloth|🍇
w თამადა|toastmaster|🎩
w სტუმარი|guest|🧳
w ყანწი|drinking horn|📯|It can't be put down until it's empty.
p A guest is from God | The proverb behind all that food. | სტუმარი|guest ; ღვთისაა|God's-is

# num3 | Twenties | ორმოცი
t Georgian counts in twenties. 40 is or-m-otsi, two twenties; 60 is three, 80 is four. What is left goes on with da, "and": 50 is ormotsdaati, two twenties and ten. 75 is three twenties and fifteen.
n 30 40 50 60 70 80 90 100

# market | At the market | ბაზარი
w ბაზარი|market|🧺
w ვაშლი|apple|🍎
w მსხალი|pear|🍐
w ყურძენი|grapes|🍇
w ატამი|peach|🍑
w საზამთრო|watermelon|🍉|"For winter", though it's eaten all summer.
w ფორთოხალი|orange (fruit)|🍊|From Portugal, like the Persian and Turkish words.
w ლიმონი|lemon|🍋
w პომიდორი|tomato|🍅
w კიტრი|cucumber|🥒
w ხახვი|onion|🧅
w ნიორი|garlic|🧄
w ბადრიჯანი|aubergine|🍆|Fried, rolled round walnut paste: the star of the starters.
w ნიგოზი|walnut|🌰

# shop | Shopping | ლარი
p How much is this? | | ეს|this ; რა|what ; ღირს?|it costs
p It's very expensive | | ძალიან|very ; ძვირია|expensive-is
p Do you have a cheaper one? | | უფრო|more ; იაფი|cheap ; გაქვთ?|you have
p I want this | | ეს|this ; მინდა|I want
p Can I pay by card? | | ბარათით|by card ; გადახდა|paying ; შეიძლება?|is it possible
p Do you have change? | | ხურდა|change ; გაქვთ?|you have
w ლარი|lari (the money)|💵|1 lari is 100 tetri.
w მაღაზია|shop|🏪

# colours | Colours | ფერი
w ფერი|colour|🎨|Many colours are a thing plus peri.
w თეთრი|white|⚪|Also the small coin, 1/100 of a lari.
w შავი|black|⚫
w წითელი|red|🔴
w ლურჯი|blue|🔵
w მწვანე|green|🟢
w ყვითელი|yellow|🟡
w ყავისფერი|brown|🟤|"Coffee-colour".
w ნარინჯისფერი|orange (colour)|🟠
w ვარდისფერი|pink|🌸|"Rose-colour".
w ცისფერი|light blue|🔷|"Sky-colour".

# num4 | Hundreds | ასი
n 200 300 400 500 600 700 800 900 1000

# time | Time | დრო
t The week is counted from Saturday, shabati: Monday is or-shabati, the second day from it, then three, four and five. Friday is parask'evi, from the Greek.
w დღეს|today|📅
w ხვალ|tomorrow|➡️
w გუშინ|yesterday|⬅️
w ახლა|now|⏱️
w დილა|morning|🌅
w საღამო|evening|🌆
w საათი|hour, clock|🕐
p What time is it? | | რომელი|which ; საათია?|hour-is
w ორშაბათი|Monday|1️⃣|Ori, two.
w სამშაბათი|Tuesday|2️⃣|Sami, three.
w ოთხშაბათი|Wednesday|3️⃣|Otkhi, four.
w ხუთშაბათი|Thursday|4️⃣|Khuti, five.
w პარასკევი|Friday|5️⃣
w შაბათი|Saturday|6️⃣|The Sabbath.
w კვირა|Sunday; week|7️⃣|One word for both.

# places | Getting around | სად
t Endings again: -shi is in, -ze is on, -dan is from. Tbilisshi, in Tbilisi; Tbilisidan, from Tbilisi.
p Where is the toilet? | | სად|where ; არის|is ; ტუალეტი?|toilet
p Where is the metro? | | სად|where ; არის|is ; მეტრო?|metro
p Stop here, please | What you call out in a minibus, a marshrut'k'a. | აქ|here ; გააჩერეთ,|stop ; თუ|if ; შეიძლება|it is possible
w აქ|here|📍
w იქ|there|🗺️
w მარცხნივ|to the left|◀️|Six consonants, two vowels.
w მარჯვნივ|to the right|▶️
w პირდაპირ|straight ahead|⬆️
w ქუჩა|street|🛣️
w სასტუმრო|hotel|🏨|From st'umari, guest: "for guests".
w აფთიაქი|pharmacy|💊
w სადგური|station|🚉
w აეროპორტი|airport|✈️
w ეკლესია|church|⛪

# verbs | Verbs | მინდა
t Two kinds. What you do starts with v-: vch'am, I eat. What comes over you starts with m-, as if it happened to you: minda, I want; mak'vs, I have; miq'vars, I love.
w ვარ|I am|🧍
w მინდა|I want|🛒
w მაქვს|I have (a thing)|🎒
w მყავს|I have (someone, a pet, a car)|🐶|People, animals and, oddly, cars.
w მიყვარს|I love|😍
w მომწონს|I like|👌
w მივდივარ|I'm going|🚶
w ვჭამ|I eat|🍴
w ვსვამ|I drink|🥤
w ვხედავ|I see|👀
w ვცხოვრობ|I live|🏡
w ვმუშაობ|I work|💼
p I don't know | | არ|not ; ვიცი|I know
p I like Georgian wine | | ქართული|Georgian ; ღვინო|wine ; მომწონს|I like
p I love Georgia | | საქართველო|Georgia ; მიყვარს|I love

# adj | Describing | კარგი
w კარგი|good|😊|On its own: OK, fine.
w ცუდი|bad|😞
w დიდი|big|🐘
w პატარა|small|🐁
w ცხელი|hot|🔥
w ცივი|cold|🧊
w ლამაზი|beautiful|🦚
w ახალი|new|✨
w ძველი|old (of things)|🏺
w ბედნიერი|happy|😄
w დაღლილი|tired|🥱
w რთული|difficult|🧩|Kartuli rtulia, Georgian is hard. It rhymes, too.
w ადვილი|easy|🪶

# warm | Warm words | მიყვარხარ
p Good morning | | დილა|morning ; მშვიდობისა|of peace
p Good evening | | საღამო|evening ; მშვიდობისა|of peace
p Good night | | ღამე|night ; მშვიდობისა|of peace
p Have a good journey | | გზა|road ; მშვიდობისა|of peace
p I love you | | მიყვარხარ|I love you
p I missed you | | მომენატრე|I missed you
p Bravo! | | ყოჩაღ!|bravo
p Congratulations! | To a friend; politely, gilotsavt. | გილოცავ!|I congratulate you
p Of course | | რა|what ; თქმა|saying ; უნდა|it needs
`;

export const NUM = {
  0: ['ნული'], 1: ['ერთი'], 2: ['ორი'], 3: ['სამი'], 4: ['ოთხი'], 5: ['ხუთი'], 6: ['ექვსი'], 7: ['შვიდი'], 8: ['რვა'], 9: ['ცხრა'], 10: ['ათი'],
  11: ['თერთმეტი', 'Ten, one (erti), more.'], 12: ['თორმეტი', 'Ten, two (ori), more.'], 13: ['ცამეტი', 'Sami, three, has worn down.'], 14: ['თოთხმეტი', 'Ten, four (otkhi), more.'],
  15: ['თხუთმეტი', 'Ten, five (khuti), more.'], 16: ['თექვსმეტი', 'Ten, six (ekvsi), more.'], 17: ['ჩვიდმეტი', 'Shvidi, seven, has changed.'], 18: ['თვრამეტი', 'Rva, eight, turned round.'], 19: ['ცხრამეტი', 'Nine (tskhra), more.'],
  20: ['ოცი'], 30: ['ოცდაათი', 'Twenty and ten.'], 40: ['ორმოცი', 'Two twenties.'], 50: ['ორმოცდაათი', 'Two twenties and ten.'], 60: ['სამოცი', 'Three twenties.'],
  70: ['სამოცდაათი', 'Three twenties and ten.'], 80: ['ოთხმოცი', 'Four twenties.'], 90: ['ოთხმოცდაათი', 'Four twenties and ten.'],
  100: ['ასი'], 200: ['ორასი'], 300: ['სამასი'], 400: ['ოთხასი'], 500: ['ხუთასი'], 600: ['ექვსასი'], 700: ['შვიდასი'], 800: ['რვაასი'], 900: ['ცხრაასი'], 1000: ['ათასი'],
};

const L = LETTERS.trim().split('\n').map((l) => l.split('|'));
export const ALPHABET = L.map((l) => l[0]).join('');
const ROMAN = Object.fromEntries(L.map((l) => [l[0], l[2]]));
export const latin = (ka) => ka.replace(/[ა-ჰ]/g, (c) => ROMAN[c]);
export const clipOf = (ka) => ka.replace(/,$/, '');                          // the recording of a word cut out of a phrase

function parse() {
  const letters = new Map(L.map(([ka, name, tr, en, ex]) => [ka, { id: 'l:' + ka, type: 'l', ka, name, say: name, tr, en, ex, note: '' }]));
  const units = [], items = new Map(); let unit;
  const add = (it) => { if (items.has(it.id)) throw new Error('twice in data.js: ' + it.id); it.unit = unit.id; items.set(it.id, it); unit.items.push(it); };
  for (const line of UNITS_SRC.trim().split('\n')) {
    if (!line.trim()) continue;
    const kind = line[0], rest = line.slice(2);
    if (kind === '#') { const [id, title, ka] = rest.split(' | '); units.push(unit = { id, title, ka, tip: '', items: [] }); }
    else if (kind === 't') unit.tip = rest;
    else if (kind === 'l') rest.split(' ').forEach((g) => add(letters.get(g)));
    else if (kind === 'n') rest.split(' ').map(Number).forEach((n) => add({ id: 'n:' + n, type: 'n', n, ka: NUM[n][0], say: NUM[n][0], tr: latin(NUM[n][0]), en: String(n), note: NUM[n][1] || '' }));
    else if (kind === 'w') { const [ka, en, emoji = '', note = ''] = rest.split('|'); add({ id: 'w:' + ka, type: 'w', ka, say: ka, tr: latin(ka), en, emoji, note }); }
    else if (kind === 'p') {
      const [, en, note, ws] = rest.match(/^(.*?) \| ?(.*?) ?\| (.*)$/);
      const words = ws.split(' ; ').map((w) => { const [ka, gloss] = w.split('|'); return { ka, tr: latin(ka), gloss, say: clipOf(ka) }; }), ka = words.map((w) => w.ka).join(' ');
      add({ id: 'p:' + ka, type: 'p', ka, say: ka, tr: latin(ka), en, note, words });
    } else throw new Error('data.js: ' + line);
  }
  return { units, items };
}
export const { units: UNITS, items: ITEMS } = parse();
export const ALL = [...ITEMS.values()];

/* ---------- the games ---------- */
// what the kitchen can bring to the table
export const DISHES = ['ხაჭაპური', 'ხინკალი', 'მწვადი', 'სალათი', 'სუპი', 'პური', 'ყავა', 'ჩაი', 'ლუდი', 'ლიმონათი', 'ნაყინი', 'წყალი'].map((ka) => ITEMS.get('w:' + ka));

// words that differ in one sound only: ka|en|emoji ~ ka|en|emoji
export const TWINS = `
k|კ ქ გ|For ქ let the breath out. For კ hold it: the k clicks, and a sheet of paper before your lips stays still. გ hums.
კარი|door|🚪 ~ ქარი|wind|🌬️
კანი|skin|🧴 ~ ქანი|rock|🪨 ~ განი|width|↔️
კერა|hearth|🔥 ~ ქერა|blond|👱
t|ტ თ დ|თ puffs, ტ is held, and დ uses the voice: put a finger on your throat and it hums.
ტარო|corn cob|🌽 ~ თარო|shelf|📚
ტარი|handle|🔨 ~ თარი|lute|🪕 ~ დარი|fair weather|🌤️
p|პ ფ ბ|ფ is p with a puff, never f. პ is held. ბ hums.
პირი|mouth|👄 ~ ფირი|film|🎞️
ფარი|shield|🛡️ ~ ბარი|spade|⛏️
ts|წ ც ძ|ც is the end of "cats" with a puff. წ is held, sharp as a click. ძ hums.
წელი|year; waist|📆 ~ ცელი|scythe|🌾 ~ ძელი|beam|🪵
წერა|writing|✍️ ~ ცერა|thumb|👍
ch|ჭ ჩ|ჩ as in "chat". ჭ is held, short and hard.
ჭირი|plague|☠️ ~ ჩირი|dried fruit|🍑
ჭალა|riverside grove|🌳 ~ ჩალა|straw|🌾
q|ყ ხ ღ|ხ scrapes, ღ gargles, ყ pops, all far back in the mouth.
მაყალი|brazier|🔥 ~ მაღალი|tall|🦒
დაყრა|tipping out|🪣 ~ დახრა|tilting|📐
`.trim().split('\n').reduce((fam, line) => {
  if (line.includes('~')) fam.at(-1).sets.push(line.split(' ~ ').map((w) => { const [ka, en, emoji] = w.split('|'); return { ka, en, emoji, tr: latin(ka) }; }));
  else { const [id, title, tip] = line.split('|'); fam.push({ id, title, tip, sets: [] }); }
  return fam;
}, []);

// where the minibuses go: ka|name in English|what is there
export const TOWNS = `
თბილისი|Tbilisi|the capital
ბათუმი|Batumi|palm trees on the Black Sea
ქუთაისი|Kutaisi|the old western capital
მცხეთა|Mtskheta|the ancient capital
გორი|Gori|a fortress on a hill
თელავი|Telavi|wine country
ზუგდიდი|Zugdidi|the way to Svaneti
ფოთი|Poti|the port, Jason's Phasis
მესტია|Mestia|stone towers in the mountains
ბორჯომი|Borjomi|the mineral water
სიღნაღი|Sighnaghi|a walled town over the vineyards
ყაზბეგი|Kazbegi|the church under the glacier
რუსთავი|Rustavi|the steel town
ქობულეთი|Kobuleti|the long beach
ახალციხე|Akhaltsikhe|"New Castle"
გუდაური|Gudauri|ski slopes
წყალტუბო|Tskaltubo|baths and empty palaces
ჭიათურა|Chiatura|cable cars over a gorge
`.trim().split('\n').map((l) => { const [ka, en, about] = l.split('|'); return { ka, en, about, tr: latin(ka) }; });

/* ---------- the scenes ---------- */
// Each turn: what they say, in English, what you want to say, the right reply, and two wrong ones
// with what they really mean.
export const SCENES = [
  { id: 'taxi', title: 'The taxi', emoji: '🚕', place: 'Outside Tbilisi airport, late at night', turns: [
    ['გამარჯობა! სად მიდიხართ?', 'Hello! Where are you going?', 'Greet the driver back and ask for Rustaveli, the main avenue', ['გაგიმარჯოს! რუსთაველზე, თუ შეიძლება.', 'Hello! To Rustaveli, please.'], ['გაგიმარჯოს! რუსთაველიდან, თუ შეიძლება.', '“From Rustaveli, please.” -dan is from; -ze is on or to.'], ['ნახვამდის! მე რუსთაველი ვარ.', '“Goodbye! I am Rustaveli.” He wrote the national epic, 800 years ago.']],
    ['კარგი. საიდან ხართ?', 'All right. Where are you from?', 'You’re from America', ['ამერიკიდან ვარ.', 'I’m from America.'], ['ამერიკაში ვარ.', '“I’m in America.” Then this will be a long ride. -shi is in.'], ['ამერიკა ვარ.', '“I am America.” All of it?']],
    ['ქართული იცით?', 'Do you know Georgian?', 'A little. It’s difficult', ['ცოტა ვიცი. ქართული რთულია.', 'I know a little. Georgian is difficult.'], ['ცოტა ვჭამ. ქართული გემრიელია.', '“I eat a little. Georgian is tasty.” Vitsi is I know, vch’am is I eat.'], ['არ ვიცი, სად არის ქართული.', '“I don’t know where Georgian is.”']],
    ['ძალიან კარგად ლაპარაკობთ! პირდაპირ წავიდე?', 'You speak very well! Shall I go straight on?', 'No need. Ask them to stop here', ['აქ გააჩერეთ, თუ შეიძლება.', 'Stop here, please.'], ['იქ გააჩერეთ, თუ შეიძლება.', '“Stop there, please.” Ak is here, ik is there. You drive on.'], ['აქ მობრძანდით, თუ შეიძლება.', '“Do come in here, please.” But it’s the driver’s car.']],
    ['მოვედით. ოცდახუთი ლარი.', 'Here we are. Twenty-five lari.', 'Ask if you can pay by card', ['ბარათით გადახდა შეიძლება?', 'Can I pay by card?'], ['ბარათი ძალიან გემრიელია.', '“The card is very tasty.”'], ['ბარათი სად მიდის?', '“Where is the card going?”']]] },
  { id: 'restaurant', title: 'The restaurant', emoji: '🥟', place: 'A cellar full of long tables', turns: [
    ['საღამო მშვიდობისა! რას მიირთმევთ?', 'Good evening! What will you have?', 'Order five khinkali', ['ხუთი ხინკალი, თუ შეიძლება.', 'Five khinkali, please.'], ['ხუთი ხინკალი ვარ.', '“I am five khinkali.”'], ['ხუთი ხელი, თუ შეიძლება.', '“Five hands, please.” Useful for eating khinkali, but no.']],
    ['ხორცით თუ ყველით?', 'With meat or with cheese?', 'With cheese: you don’t eat meat', ['ყველით. ხორცს არ ვჭამ.', 'With cheese. I don’t eat meat.'], ['ყველით. ყველს არ ვჭამ.', '“With cheese. I don’t eat cheese.” The waiter puts down the pen.'], ['ხორცით. ხორცი არ ვარ.', '“With meat. I am not meat.” Good to have that settled.']],
    ['დასალევად რა გნებავთ?', 'What would you like to drink?', 'A glass of red wine', ['ერთი ჭიქა წითელი ღვინო.', 'A glass of red wine.'], ['ერთი წითელი ჭიქა.', '“One red glass.” It arrives, red and empty.'], ['ერთი ჭიქა წითელი ყველი.', '“A glass of red cheese.” Ghvino is wine, q’veli is cheese.']],
    ['აბა, გემრიელია?', 'Well, is it good?', 'Yes, very tasty', ['დიახ, ძალიან გემრიელია!', 'Yes, it’s very tasty!'], ['დიახ, ძალიან ძვირია!', '“Yes, it’s very expensive!” And the bill hasn’t even come.'], ['დიახ, მე გემრიელი ვარ!', '“Yes, I am tasty!”']],
    ['კიდევ გნებავთ რამე?', 'Would you like anything else?', 'No, thank you. Ask for the bill', ['არა, გმადლობთ. ანგარიში, თუ შეიძლება.', 'No, thank you. The bill, please.'], ['არა, გმადლობთ. ანგარიში არ მიყვარს.', '“No, thank you. I don’t love bills.” Nobody does.'], ['კი, კიდევ ხუთი ანგარიში.', '“Yes, five more bills.”']]] },
  { id: 'market', title: 'The market', emoji: '🍇', place: 'Among the fruit, on a Saturday morning', turns: [
    ['მობრძანდით! რა გინდათ?', 'Come in! What would you like?', 'Ask how much the grapes are', ['ყურძენი რა ღირს?', 'How much are the grapes?'], ['ყურძენო, რა გქვია?', '“Grape, what’s your name?” Perfect grammar, to the wrong listener.'], ['ყურძენი სად არის?', '“Where are the grapes?” You’re leaning on them.']],
    ['კილო ექვსი ლარი.', 'Six lari a kilo.', 'It’s expensive. Ask for a cheaper one', ['ძვირია. უფრო იაფი გაქვთ?', 'It’s expensive. Do you have a cheaper one?'], ['ძვირია. უფრო ძვირი გაქვთ?', '“It’s expensive. Do you have a more expensive one?” Of course they do.'], ['იაფია. ათი ლარი, თუ შეიძლება.', '“It’s cheap. Ten lari, please.” That’s not how haggling works.']],
    ['კარგი, თქვენთვის ხუთი ლარი.', 'All right, for you, five lari.', 'Good: you want two kilos', ['კარგი, ორი კილო მინდა.', 'Good, I want two kilos.'], ['კარგი, ორი კილო ვარ.', '“Good, I am two kilos.”'], ['კარგი, ორი ლარი მინდა.', '“Good, I want two lari.” So does the seller.']],
    ['აი, გასინჯეთ! ტკბილია?', 'Here, taste one! Is it sweet?', 'It’s sweet, and you like it a lot', ['ტკბილია! ძალიან მომწონს.', 'It’s sweet! I like it a lot.'], ['ტკბილი ხართ! ძალიან მომწონხართ.', '“You are sweet! I like you a lot.” One ending turned it into a proposal.'], ['ტკბილია! არ მომწონს.', '“It’s sweet! I don’t like it.”']],
    ['სულ ათი ლარი.', 'Ten lari in all.', 'You have twenty lari. Ask for change', ['ოცი ლარი მაქვს. ხურდა გაქვთ?', 'I have twenty lari. Do you have change?'], ['ოცი ლარი მყავს. ხურდა გყავთ?', 'Mq’avs is “I have” for the living. Your money is now a pet.'], ['ოცი ლარი მიყვარს.', '“I love twenty lari.” Then let it go gently.']]] },
  { id: 'hotel', title: 'The hotel', emoji: '🏨', place: 'Reception, with a heavy bag', turns: [
    ['გამარჯობა! დაჯავშნილი გაქვთ?', 'Hello! Do you have a booking?', 'Yes, for three nights', ['დიახ, სამი ღამით.', 'Yes, for three nights.'], ['დიახ, სამი წლით.', '“Yes, for three years.” There may be a discount.'], ['დიახ, სამი დედა.', '“Yes, three mothers.”']],
    ['თქვენი სახელი?', 'Your name?', 'Say your name is Ana', ['მე ანა მქვია.', 'My name is Ana.'], ['თქვენ ანა გქვიათ.', '“Your name is Ana.” M- is me, g- is you. The clerk checks the badge.'], ['მე სახელი არ მაქვს.', '“I have no name.” Mysterious.']],
    ['თქვენი ოთახი მეორე სართულზეა.', 'Your room is on the second floor.', 'Too fast. You didn’t understand: ask to hear it again, slowly', ['ბოდიში, არ მესმის. ნელა გაიმეორეთ, თუ შეიძლება.', 'Sorry, I don’t understand. Repeat it slowly, please.'], ['ბოდიში, არ მინდა. სწრაფად გაიმეორეთ.', '“Sorry, I don’t want it. Repeat it quickly.”'], ['ბოდიში, თქვენ არ გესმით.', '“Sorry, you don’t understand.” Bold.']],
    ['მეორე სართული, მარჯვნივ.', 'Second floor, on the right.', 'Thank them and ask for the wifi password', ['გმადლობთ. ვაიფაის პაროლი რა არის?', 'Thank you. What is the wifi password?'], ['გმადლობთ. ვაიფაი ვინ არის?', '“Thank you. Who is Wifi?” Ra is what, vin is who.'], ['გმადლობთ. მარცხნივ?', '“Thank you. On the left?” They just said marjvniv, on the right.']],
    ['პაროლი ბარათზეა. კიდევ რამე?', 'The password is on the card. Anything else?', 'Ask what time breakfast is', ['საუზმე რომელ საათზეა?', 'What time is breakfast?'], ['საუზმე გუშინ არის?', '“Is breakfast yesterday?” Then you’ve missed it.'], ['საუზმე ვარ.', '“I am breakfast.” Lock your door.']]] },
  { id: 'feast', title: 'The feast', emoji: '🍷', place: 'A friend’s grandmother’s house. Twelve people, forty plates', turns: [
    ['მობრძანდით, მობრძანდით! რა გქვიათ?', 'Come in, come in! What’s your name?', 'You’re called Sam, and it’s nice to meet them', ['მე სემი მქვია. სასიამოვნოა.', 'My name is Sam. Nice to meet you.'], ['მე სემი მიყვარს. სასიამოვნოა.', '“I love Sam. It’s pleasant.” Good for Sam.'], ['თქვენ სემი გქვიათ. სასიამოვნოა.', '“Your name is Sam.” Grandmother had another one in mind.']],
    ['დაჯექით! ხაჭაპური გინდათ?', 'Sit down! Do you want khachapuri?', 'Yes, with great pleasure', ['კი, დიდი სიამოვნებით!', 'Yes, with great pleasure!'], ['კი, ხაჭაპური ვარ!', '“Yes, I am khachapuri!”'], ['არა, ხაჭაპური ცუდია.', '“No, khachapuri is bad.” Twelve people stop eating.']],
    ['საქართველოს გაუმარჯოს!', 'To Georgia!', 'The tamada has raised a glass. Join in', ['გაუმარჯოს!', 'Cheers!'], ['გამარჯობა!', '“Hello!” The same root, victory, at the wrong moment.'], ['ნახვამდის!', '“Goodbye!” It’s only the second toast.']],
    ['კიდევ მიირთვით! ცოტა ჭამეთ.', 'Have some more! You’ve eaten so little.', 'Thank them: you can’t any more, it’s very tasty', ['გმადლობთ, აღარ შემიძლია. ძალიან გემრიელია.', 'Thank you, I can’t any more. It’s very tasty.'], ['გმადლობთ, მშია.', '“Thank you, I’m hungry.” Three more plates land.'], ['გმადლობთ, დაღლილია.', '“Thank you, it is tired.” The food has had a long evening.']],
    ['თქვენი სადღეგრძელო! თქვით რამე.', 'Your toast! Say something.', 'Drink to friendship', ['მეგობრობას გაუმარჯოს!', 'To friendship!'], ['ანგარიშს გაუმარჯოს!', '“To the bill!” There isn’t one. You’re a guest.'], ['მეგობარი მინდა!', '“I want a friend!” You have twelve now.']]] },
  { id: 'pharmacy', title: 'The pharmacy', emoji: '💊', place: 'The morning after the feast', turns: [
    ['გამარჯობა! რა გაწუხებთ?', 'Hello! What’s the trouble?', 'You have a headache', ['თავი მტკივა.', 'My head hurts.'], ['თავი მაქვს.', '“I have a head.” They can see that.'], ['თავი მიყვარს.', '“I love my head.”']],
    ['გუშინ რა დალიეთ?', 'What did you drink yesterday?', 'Admit it: you drank a lot of wine', ['ბევრი ღვინო დავლიე.', 'I drank a lot of wine.'], ['ბევრი ღვინო დალიეთ.', '“You drank a lot of wine.” The -v- in davlie is I. The pharmacist is hurt.'], ['ხვალ ღვინო დავლიე.', '“Tomorrow I drank wine.” Gushin is yesterday.']],
    ['გასაგებია. ალერგია გაქვთ?', 'I see. Do you have any allergies?', 'Yes, to walnuts', ['დიახ, ნიგოზზე.', 'Yes, to walnuts.'], ['დიახ, ორშაბათზე.', '“Yes, to Monday.” Who isn’t.'], ['დიახ, მყავს.', '“Yes, I have one”, as a pet. For things it’s makvs.']],
    ['ეს დღეში ორჯერ დალიეთ.', 'Take this twice a day.', 'Ask if you take it with water', ['წყალთან ერთად?', 'With water?'], ['ღვინოსთან ერთად?', '“With wine?” The answer is a long look.'], ['ძაღლთან ერთად?', '“Together with the dog?”']],
    ['დიახ, წყალთან ერთად. მალე გამოჯანმრთელდებით!', 'Yes, with water. You’ll be well soon!', 'Thank them very much and say goodbye', ['დიდი მადლობა, ნახვამდის!', 'Thank you very much, goodbye!'], ['დიდი მადლობა, გაუმარჯოს!', '“Thank you very much, cheers!” That’s how this started.'], ['დიდი თავი, ნახვამდის!', '“Big head, goodbye!”']]] },
];
