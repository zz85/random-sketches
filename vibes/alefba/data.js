// data.js - everything there is to learn, in the order it is taught.
//
// Transliteration: â as in "father", a as in "cat", e, o short; i "ee", u "oo"; kh as in "Bach",
// gh a g far back in the throat, zh as in "measure", ' a catch in the throat.
// A hyphen marks a small ending or prefix, and the stress falls just before it:
// khub-am (I'm well), mi-khâm (I want). Without one, the stress is on the last syllable.
// The audio is made from the transliteration (tools/clips.mjs), so a typo here is heard.

// glyph | name | sound | joins the next letter? | example word (one of the words below)
const LETTERS = `
ا|alef|â, or carries a, e, o at the start of a word|0|آب
ب|be|b|1|بابا
پ|pe|p|1|پا
ت|te|t|1|تب
ن|nun|n|1|نان
م|mim|m|1|من
د|dâl|d|0|دست
ر|re|r, a light tap|0|مادر
ی|ye|i ("ee"), or y|1|سیب
س|sin|s|1|سیب
ل|lâm|l|1|گل
و|vâv|u ("oo"), o, or v|0|دوست
ه|he|h; at the end of a word usually e|1|ماه
ک|kâf|k|1|کتاب
گ|gâf|g, as in "go"|1|گل
خ|khe|kh, as in "Bach"|1|خانه
ج|jim|j|1|پنجره
چ|che|ch|1|چای
ح|he|h, the same sound as ه|1|حالا
ش|shin|sh|1|شب
ز|ze|z|0|روز
ف|fe|f|1|برف
ق|ghâf|gh, far back in the throat|1|قهوه
غ|gheyn|gh, the same sound as ق|1|غذا
ع|eyn|a catch in the throat, often silent|1|عسل
ص|sâd|s, the same sound as س|1|صبح
ط|tâ|t, the same sound as ت|1|طلا
ث|se|s, the same sound as س|1|مثلاً
ذ|zâl|z, the same sound as ز|0|غذا
ض|zâd|z, the same sound as ز|1|مریض
ظ|zâ|z, the same sound as ز|1|ظهر
ژ|zhe|zh, as in "measure"|0|ژاکت
`;

// One line per item. l: letters by glyph; n: numbers;
// w: fa | tr | en | emoji | note;   p: en | literal or note | word|tr|gloss ; word|tr|gloss ...
const UNITS_SRC = `
# hello | Hello | سلام
p Hello | "Peace". Works at any hour, with anyone. | سلام|salâm|hello
p Are you well? | To a friend. The -i ending is "you are". | خوبی؟|khub-i?|well-you are
p I'm well, thanks | Everyone says mersi, borrowed from French. | خوبم،|khub-am,|well-I am ; مرسی|mersi|thanks
w بله|bale|yes|👍|Among friends, âre.
w نه|na|no|👎
p Goodbye | "God keep you". Said quickly it becomes khodâfez. | خداحافظ|khodâhâfez|goodbye

# abc1 | Letters 1 | ا ب
l ا ب پ ت ن
w آب|âb|water|💧|The hat on آ makes it a long â.
w بابا|bâbâ|dad|👨
w نان|nân|bread|🫓|Spoken: nun.
w پا|pâ|foot|🦶
w تب|tab|fever|🤒|Short a is not written: you see only t-b.

# num1 | 0 to 10 | ۱۲۳
n 0 1 2 3 4 5 6 7 8 9 10

# abc2 | Letters 2 | س م
l م د ر ی س
w من|man|I, me|🙋
w مادر|mâdar|mother|👩|To her face: mâmân.
w دست|dast|hand|✋
w سیب|sib|apple|🍎
w اسم|esm|name|📛

# polite | Polite | ممنون
p Thank you | More formal than mersi. | ممنون|mamnun|grateful
p You're welcome | "I make a request". | خواهش|khâhesh|request ; می‌کنم|mi-konam|I make
p Excuse me, sorry | Also how you call a waiter or stop a passer-by. | ببخشید|be-bakhshid|forgive
w لطفاً|lotfan|please|🙏
p Here you are, go ahead | Come in, sit down, help yourself, after you: all of these. | بفرمایید|be-farmâyid|please go ahead

# abc3 | Letters 3 | گ ل
l ل و ه ک گ
w گل|gol|flower|🌹
w دوست|dust|friend|🤝
w ماه|mâh|moon, month|🌙
w کتاب|ketâb|book|📖
w کوه|kuh|mountain|⛰️
w سگ|sag|dog|🐕

# people | People | ما
w تو|to|you (a friend)|👉
w شما|shomâ|you (polite, or several)|🫵|Use this with strangers and elders.
w او|u|he, she|🧑|Persian has no "he" or "she": one word for both.
w ما|mâ|we|👥
w پدر|pedar|father|👨‍🦳
w برادر|barâdar|brother|👦
w خواهر|khâhar|sister|👧|The و after خ is silent here.
w بچه|bachche|child|🧒

# abc4 | Letters 4 | خ ش
l خ ج چ ح ش ز
w خانه|khâne|house, home|🏠|Spoken: khune.
w چای|chây|tea|🍵
w شب|shab|night|🌃
w روز|ruz|day|☀️
w پنجره|panjare|window|🪟
w حالا|hâlâ|now|⏱️

# me | About me | من
p What's your name? | To a friend. | اسمت|esm-et|name-your ; چیه؟|chi-ye?|what-is
p My name is Sam | Put your own name in. The -e that ties esm to man is the ezafe: "name of me". | اسم|esm-e|name-of ; من|man|me ; سامه|sâm-e|Sam-is
p Nice to meet you | "I'm fortunate". | خوشبختم|khoshbakht-am|fortunate-I am
p Where are you from? | "People of where are you?" | اهل|ahl-e|people-of ; کجایی؟|kojâ-yi?|where-you are
p I know a little Persian | | یه‌کم|yekam|a little ; فارسی|fârsi|Persian ; بلدم|balad-am|knowing-I am
p I don't understand | | نمی‌فهمم|ne-mi-fahmam|not-I understand
p Again, please | | دوباره|dobâre|again ; لطفاً|lotfan|please
p Slower, please | | یواش‌تر|yavâshtar|slower ; لطفاً|lotfan|please

# abc5 | Letters 5 | ق ع
l ف ق غ ع ص ط ذ
w برف|barf|snow|❄️
w قهوه|ghahve|coffee|☕
w غذا|ghazâ|food|🍲
w عسل|asal|honey|🍯
w صبح|sobh|morning|🌅
w طلا|talâ|gold|🪙

# food | Food | غذا
w برنج|berenj|rice|🍚
w مرغ|morgh|chicken|🍗
w گوشت|gusht|meat|🥩
w ماهی|mâhi|fish|🐟
w پنیر|panir|cheese|🧀
w تخم‌مرغ|tokhm-e morgh|egg|🥚|"Seed of the hen".
w شیر|shir|milk|🥛|Also "lion", and "tap".
w نمک|namak|salt|🧂
w شکر|shekar|sugar|🍬

# num2 | 11 to 20 | ۱۵
n 11 12 13 14 15 16 17 18 19 20

# abc6 | Letters 6 | ژ ظ
l ث ض ظ ژ
w مثلاً|masalan|for example|💡
w لذیذ|laziz|delicious|😋
w مریض|mariz|ill|🤧
w ظهر|zohr|noon|🕛
w ژاکت|zhâkat|jacket, cardigan|🧥

# cafe | Café | چای
p One tea, please | | یک|yek|one ; چای|chây|tea ; لطفاً|lotfan|please
p I want water | Spoken form; written, می‌خواهم mi-khâham. | آب|âb|water ; می‌خوام|mi-khâm|I want
p Without sugar | | بدون|bedun-e|without ; شکر|shekar|sugar
p It's very tasty | | خیلی|kheyli|very ; خوشمزه‌ست|khoshmaze-st|tasty-is
p I don't eat meat | | من|man|I ; گوشت|gusht|meat ; نمی‌خورم|ne-mi-khoram|not-I eat
p The bill, please | | صورتحساب|surat-hesâb|bill ; لطفاً|lotfan|please
p Enjoy your meal | "Sip of life". Also the answer when someone thanks you for food. | نوش|nush-e|sip-of ; جان|jân|life

# fruit | Fruit & veg | میوه
w میوه|mive|fruit|🧺
w موز|mowz|banana|🍌
w پرتقال|porteghâl|orange (fruit)|🍊|Named after Portugal.
w انگور|angur|grapes|🍇
w لیمو|limu|lemon, lime|🍋
w هندوانه|hendevâne|watermelon|🍉|Spoken: hendune.
w خیار|khiyâr|cucumber|🥒|In Iran it's eaten as a fruit.
w گوجه|gowje|tomato|🍅
w پیاز|piyâz|onion|🧅
w هویج|havij|carrot|🥕

# num3 | Tens | ۵۰
n 30 40 50 60 70 80 90 100

# shop | Shopping | چند
p How much is this? | | این|in|this ; چنده؟|chand-e?|how much-is
p It's very expensive | | خیلی|kheyli|very ; گرونه|gerun-e|expensive-is
p Do you have a cheaper one? | | ارزون‌تر|arzuntar|cheaper ; دارید؟|dâr-id?|have-you
p I want this one | | همین|hamin|this very one ; رو|ro|(marks the object) ; می‌خوام|mi-khâm|I want
p Do you take cards? | | کارت|kârt|card ; قبول|ghabul|acceptance ; می‌کنید؟|mi-konid?|you do
p It's nothing (when asked the price) | Ta'arof: "it isn't worthy of you". A courtesy, so do pay. | قابل|ghâbel|worthy ; نداره|na-dâre|it has not

# colours | Colours | رنگ
w رنگ|rang|colour|🎨
w سفید|sefid|white|⚪
w سیاه|siyâh|black|⚫
w قرمز|ghermez|red|🔴
w آبی|âbi|blue|🔵|"Watery": âb + i.
w سبز|sabz|green|🟢
w زرد|zard|yellow|🟡
w نارنجی|nârenji|orange (colour)|🟠
w قهوه‌ای|ghahve'i|brown|🟤|"Coffee-ish".

# num4 | Hundreds | ۵۰۰
n 200 300 400 500 600 700 800 900 1000

# time | Time | امروز
w امروز|emruz|today|📅
w فردا|fardâ|tomorrow|➡️
w دیروز|diruz|yesterday|⬅️
w ساعت|sâ'at|hour, clock|🕐
p What time is it? | | ساعت|sâ'at|hour ; چنده؟|chand-e?|how many-is
w هفته|hafte|week|🗓️|From haft, seven.
w شنبه|shanbe|Saturday|1️⃣|The week starts here.
w یکشنبه|yek-shanbe|Sunday|2️⃣|One after Saturday.
w دوشنبه|do-shanbe|Monday|3️⃣|Two after Saturday, and so on to Thursday.
w سه‌شنبه|se-shanbe|Tuesday|4️⃣
w چهارشنبه|chahâr-shanbe|Wednesday|5️⃣
w پنجشنبه|panj-shanbe|Thursday|6️⃣
w جمعه|jom'e|Friday|7️⃣|The day off.

# places | Places | کجا
p Where is the toilet? | | دستشویی|dastshu'i|toilet ; کجاست؟|kojâ-st?|where-is
p Where is the metro station? | | ایستگاه|istgâh-e|station-of ; مترو|metro|metro ; کجاست؟|kojâ-st?|where-is
w خیابان|khiyâbân|street|🛣️|Spoken: khiyâbun.
w فرودگاه|forudgâh|airport|✈️
w هتل|hotel|hotel|🏨
w چپ|chap|left|◀️
w راست|râst|right|▶️|Also "true" and "straight".
w مستقیم|mostaghim|straight ahead|⬆️|What you call out to a shared taxi.
w اینجا|injâ|here|📍
w آنجا|ânjâ|there|🗺️|Spoken: unjâ.

# verbs | Verbs | رفتن
w هستم|hast-am|I am|🧍
w دارم|dâr-am|I have|🎒
w می‌خوام|mi-khâm|I want|🛒|Written می‌خواهم. The mi- marks the present.
w می‌رم|mi-ram|I go|🚶|Written می‌روم, mi-ravam.
w می‌خورم|mi-khoram|I eat, I drink|🍽️|One verb for both.
w می‌بینم|mi-binam|I see|👀
w می‌دونم|mi-dunam|I know|🧠|Written می‌دانم.
w نمی‌دونم|ne-mi-dunam|I don't know|🤷|ne- turns any of these into "not".
p I like tea | "I hold tea a friend". | چای|chây|tea ; دوست|dust|friend ; دارم|dâr-am|I have

# adj | Describing | خوب
w خوب|khub|good|😊
w بد|bad|bad|😞|Same sound and meaning as English, by pure coincidence.
w بزرگ|bozorg|big|🐘
w کوچک|kuchak|small|🐁|Spoken: kuchik.
w گرم|garm|warm, hot|🔥
w سرد|sard|cold|🧊
w زیبا|zibâ|beautiful|🦚|In everyday speech ghashang is more common.
w خسته|khaste|tired|🥱
w خوشحال|khoshhâl|happy|😄

# warm | Warm words | دل
p Good morning | | صبح|sobh|morning ; بخیر|bekheyr|to good
p Good night | | شب|shab|night ; بخیر|bekheyr|to good
p Well done, keep it up | "May you not be tired". Said to anyone at work: a shopkeeper, a driver. | خسته|khaste|tired ; نباشید|na-bâshid|may you not be
p Thank you (for something you made or did) | "May your hand not hurt". | دستت|dast-et|hand-your ; درد|dard|pain ; نکنه|na-kone|may it not do
p I miss you | "My heart has become tight for you". | دلم|del-am|heart-my ; برات|barâ-t|for-you ; تنگ|tang|tight ; شده|shode|has become
p I love you | | دوستت|dust-et|friend-you ; دارم|dâr-am|I have
p Happy Nowruz | New Year, on the first day of spring. | نوروز|nowruz|new day ; مبارک|mobârak|blessed
`;

export const NUM = {
  0: ['صفر', 'sefr'], 1: ['یک', 'yek'], 2: ['دو', 'do'], 3: ['سه', 'se'], 4: ['چهار', 'chahâr', 'Spoken: châr.'], 5: ['پنج', 'panj'],
  6: ['شش', 'shesh', 'Spoken: shish.'], 7: ['هفت', 'haft'], 8: ['هشت', 'hasht'], 9: ['نه', 'noh', 'Written like نه na, "no".'], 10: ['ده', 'dah'],
  11: ['یازده', 'yâzdah'], 12: ['دوازده', 'davâzdah'], 13: ['سیزده', 'sizdah'], 14: ['چهارده', 'chahârdah'], 15: ['پانزده', 'pânzdah', 'Spoken: punzdah.'],
  16: ['شانزده', 'shânzdah', 'Spoken: shunzdah.'], 17: ['هفده', 'hefdah'], 18: ['هجده', 'hejdah'], 19: ['نوزده', 'nuzdah'], 20: ['بیست', 'bist'],
  30: ['سی', 'si'], 40: ['چهل', 'chehel'], 50: ['پنجاه', 'panjâh'], 60: ['شصت', 'shast'], 70: ['هفتاد', 'haftâd'], 80: ['هشتاد', 'hashtâd'], 90: ['نود', 'navad'],
  100: ['صد', 'sad'], 200: ['دویست', 'devist'], 300: ['سیصد', 'sisad'], 400: ['چهارصد', 'chahârsad'], 500: ['پانصد', 'pânsad', 'Spoken: punsad.'],
  600: ['ششصد', 'sheshsad'], 700: ['هفتصد', 'haftsad'], 800: ['هشتصد', 'hashtsad'], 900: ['نهصد', 'nohsad'], 1000: ['هزار', 'hezâr'],
};

const faDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

function parse() {
  const letters = new Map(LETTERS.trim().split('\n').map((l) => {
    const [fa, tr, sound, joins, ex] = l.split('|');
    return [fa, { id: 'l:' + fa, type: 'l', fa, tr, en: sound, joins: joins === '1', ex }];
  }));
  const units = [], items = new Map();
  let unit;
  const add = (it) => {
    if (items.has(it.id)) throw new Error('twice in data.js: ' + it.id);
    it.unit = unit.id; items.set(it.id, it); unit.items.push(it);
  };
  for (const line of UNITS_SRC.trim().split('\n')) {
    if (!line.trim()) continue;
    const kind = line[0], rest = line.slice(2);
    if (kind === '#') {
      const [id, title, fa] = rest.split(' | ').map((s) => s.trim());
      units.push(unit = { id, title, fa, items: [] });
    } else if (kind === 'l') rest.split(' ').forEach((g) => add(letters.get(g)));
    else if (kind === 'n') rest.split(' ').map(Number).forEach((n) => add({ id: 'n:' + n, type: 'n', n, fa: NUM[n][0], tr: NUM[n][1], en: String(n), digits: faDigits(n), note: NUM[n][2] || '' }));
    else if (kind === 'w') {
      const [fa, tr, en, emoji = '', note = ''] = rest.split('|');
      add({ id: 'w:' + fa, type: 'w', fa, tr, en, emoji, note });
    } else if (kind === 'p') {
      const [, en, note, ws] = rest.match(/^(.*?) \| ?(.*?) ?\| (.*)$/);
      const words = ws.split(' ; ').map((w) => { const [fa, tr, gloss] = w.split('|'); return { fa, tr, gloss }; });
      const fa = words.map((w) => w.fa).join(' ');
      add({ id: 'p:' + fa, type: 'p', fa, tr: words.map((w) => w.tr).join(' '), en, note, words });
    }
  }
  return { units, items };
}

export const { units: UNITS, items: ITEMS } = parse();
export const ALL = [...ITEMS.values()];

// what the bazaar sells
export const GOODS = ['سیب', 'موز', 'پرتقال', 'انگور', 'لیمو', 'هندوانه', 'خیار', 'گوجه', 'پیاز', 'هویج', 'نان', 'ماهی', 'پنیر', 'تخم‌مرغ'].map((fa) => ITEMS.get('w:' + fa));
export { faDigits };
