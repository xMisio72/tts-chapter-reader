/**
 * How shorthand is pronounced, for word-for-word.ts. Everything is in lower
 * case and without spaces ("dividedby"), the way the texts are compared.
 *
 * Only forms that mean exactly the same belong here. What is missing is not
 * lost: the reading is refused and asked for again.
 */

/** Forms that mean the same words; the transcript may show either one. */
export const SAME_WORDS: [RegExp, string][] = [
  [/\be\.\s?g\.|\bfor example\b/giu, ' eg '],
  [/\bi\.\s?e\.|\bthat is\b/giu, ' ie '],
  [/\betc\.|\bet cetera\b/giu, ' etc '],
  [/\bvs\.|\bversus\b/giu, ' vs '],
  [/\bapprox\.|\bapproximately\b/giu, ' approx '],
  [/\bdr\.|\bdo[ck]tor\b/giu, ' dr '],
  [/\bmr\.|\bmister\b/giu, ' mr '],
  [/\bmrs\.|\bmissus\b/giu, ' mrs '],
  [/\bprof\.|\bprofessor\b/giu, ' prof '],
  [/\bno\.(?=\s?\p{N})|\bnumber\b/giu, ' number '],
  [/\bz\.\s?B\.|\bzum Beispiel\b/giu, ' zb '],
  [/\bd\.\s?h\.|\bdas heißt\b/giu, ' dh '],
  [/\bu\.\s?a\.|\bunter anderem\b/giu, ' ua '],
  [/\busw\.|\bund so weiter\b/giu, ' usw '],
  [/\bbzw\.|\bbeziehungsweise\b/giu, ' bzw '],
  // The model reads "ca." as "etwa".
  [/\bca\.|\bcirca\b|\betwa\b|\bungefähr\b/giu, ' ca '],
  [/\bnr\.|\bnummer\b/giu, ' nr '],
  [/\bzzgl\.|\bzuzüglich\b/giu, ' zzgl '],
  [/\binkl\.|\binklusive\b/giu, ' inkl '],
  [/\bMwSt\b|\bMehrwertsteuer\b/giu, ' mwst '],
  [/\bch\.(?=\s?\p{N})|\bchapter\b/giu, ' chapter '],
  [/\bpp\.(?=\s?\p{N})|\bpages\b/giu, ' pages '],
  [/\bp\.(?=\s?\p{N})|\bpage\b/giu, ' page '],
  [/\bKap\.|\bKapitel\b/giu, ' kapitel '],
  [/\bS\.(?=\s?\p{N})|\bSeiten?\b/gu, ' seite '],
];

/** A list of forms; `-` means that nothing needs to be said. */
const forms = (list: string) => list.split(' ').map((form) => (form === '-' ? '' : form));

/** Symbols. They may go unsaid only where nothing is lost. Each may also stay as it is. */
export const SYMBOLS: Record<string, string[]> = {
  '%': forms('percent prozent pourcent porciento porcento percento procent процент процента процентов'),
  '‰': forms('permille promille permil'),
  $: forms('dollar dollars usdollar usdollars dólar dólares dollari'),
  '€': forms('euro euros'),
  '£': forms('pound pounds pfund livres libras sterline'),
  '¥': forms('yen yuan'),
  '₹': forms('rupee rupees rupien'),
  '₩': forms('won'),
  '₽': forms('ruble rubles rubel'),
  '¢': forms('cent cents'),
  '°': forms('degree degrees grad degré degrés grado grados gradi'),
  '=': forms('equals equal isequalto is gleich ist istgleich égale igual uguale'),
  '+': forms('plus and und up anincreaseof'),
  minus: forms('minus negative menos moins meno'),
  /** A real minus sign between two numbers. */
  '−': forms('minus menos moins meno to bis'),
  '±': forms('plusminus plusorminus'),
  '×': forms('times by multipliedby mal fois por per'),
  '÷': forms('dividedby geteiltdurch durch'),
  '&': forms('and und et y e и'),
  '<': forms('lessthan islessthan smallerthan under below kleinerals istkleinerals unter'),
  '>': forms('greaterthan isgreaterthan morethan over above größerals istgrößerals über'),
  '≤': forms('lessthanorequalto islessthanorequalto atmost kleinergleich höchstens'),
  '≥': forms('greaterthanorequalto isgreaterthanorequalto atleast größergleich mindestens'),
  '≠': forms('isnotequalto notequalto doesnotequal ungleich istungleich'),
  '~': forms('about around roughly approx ca environ tilde'),
  '→': forms('- to then arrow leadsto pfeil zu'),
  '@': forms('at'),
  '#': forms('number nr sharp hash'),
  /** "#todo" */
  tag: forms('- hash hashtag'),
  '*': forms('- star asterisk'),
  '^': forms('tothe tothepowerof hoch caret'),
  /** A raised number behind a word, such as a footnote. */
  raised: forms('- tothe tothepowerof hoch'),
  '§': forms('section paragraph paragraf'),
  /** A slash between words ("and/or"), and one behind a number or unit ("10 / 2", "km/h"). */
  or: forms('- or oder and und per pro slash'),
  over: forms('per pro par por over slash dividedby durch geteiltdurch'),
  /** Between two numbers ("10-15", "555-1234"); with spaces around it may also be a minus ("10 - 5 = 5"). */
  range: forms('- to through until bis à a dash'),
  spaced: forms('- to through until bis à a dash minus menos moins meno'),
  /** In addresses ("example.com"). */
  dot: forms('- dot point punkt'),
  feet: forms('- feet foot fuß'),
  inches: forms('inch inches zoll'),
  /** A quotation mark that closes, or the inches in 6'2", which often go unsaid. */
  quote: forms('- inch inches zoll'),
};

const METER = 'meter meters metre metres metern mètre mètres metro metros metri';
const GRAM = 'gram grams gramm gramme grammes gramos grammi';
const LITER = 'liter liters litre litres litern litro litros litri';
const HOUR = 'hour hours stunde stunden uhr heure heures hora horas ora ore';
const MINUTE = 'minute minutes minuten minuto minutos minuti';
const SECOND = 'second seconds sekunde sekunden seconde secondes segundos secondi';
const MILLION = 'million millions millionen';
const BILLION = 'billion billions milliarde milliarden';

/** Every word with each of these in front. */
const pre = (prefixes: string, words: string) =>
  prefixes
    .split(' ')
    .flatMap((prefix) => words.split(' ').map((word) => prefix + word))
    .join(' ');

/** Units behind a number, in lower case; capitals only where they make another unit of it. */
export const UNITS = new Map(
  Object.entries({
    m: `${METER} ${MILLION} ${MINUTE}`,
    M: MILLION,
    km: pre('kilo kiló chilo', METER),
    cm: pre('centi zenti centí', METER),
    mm: pre('milli mili', METER),
    µm: pre('micro mikro', METER),
    nm: pre('nano', METER),
    // "m²", "km²" and "m³" arrive in this form.
    qm: pre('square quadrat', METER),
    kqm: pre('squarekilo quadratkilo', METER),
    cbm: pre('cubic kubik', METER),
    mi: 'mile miles meilen',
    ft: 'foot feet fuß',
    g: GRAM,
    kg: `kilo kilos ${pre('kilo chilo', GRAM)}`,
    mg: pre('milli mili', GRAM),
    µg: pre('micro mikro', GRAM),
    t: 'ton tons tonne tonnes tonnen',
    lb: 'pound pounds pfund',
    lbs: 'pounds pfund',
    oz: 'ounce ounces unzen',
    l: LITER,
    ml: pre('milli mili', LITER),
    cl: pre('centi zenti', LITER),
    h: HOUR,
    hr: HOUR,
    hrs: HOUR,
    std: HOUR,
    min: MINUTE,
    mins: MINUTE,
    s: SECOND,
    sec: SECOND,
    secs: SECOND,
    ms: pre('milli', SECOND),
    mph: 'milesperhour',
    // "°C" arrives in this form. German leaves Celsius out.
    gradc: `grad ${pre('degree degrees grad grados gradi degré degrés', 'celsius centigrade')}`,
    kw: 'kilowatt kilowatts',
    mW: 'milliwatt milliwatts',
    mw: 'megawatt megawatts',
    kwh: 'kilowatthour kilowatthours kilowattstunde kilowattstunden',
    hz: 'hertz',
    khz: 'kilohertz',
    mhz: 'megahertz',
    ghz: 'gigahertz',
    kb: 'kilobyte kilobytes',
    mb: 'megabyte megabytes',
    gb: 'gigabyte gigabytes',
    tb: 'terabyte terabytes',
    kcal: 'kilocalories kilokalorien calories kalorien',
    cal: 'calories kalorien',
    px: 'pixel pixels',
    usd: 'dollar dollars usdollars',
    eur: 'euro euros',
    gbp: 'pound pounds pfund',
    chf: 'francs franken swissfrancs',
    mio: MILLION,
    mrd: BILLION,
    bn: BILLION,
    b: BILLION,
    x: 'times mal fach fold fois',
  }).map(([unit, list]) => [unit.normalize('NFKC'), list.split(' ')]),
);

/** What can stand between a number and its currency ("$1.5M", "$2 billion"), as a regular expression. */
export const CURRENCY_UNITS = 'k|m|bn|b|mio|mrd|thousand|million|billion|trillion';

/** Behind a degree sign. */
export const DEGREES: Record<string, string[]> = { f: ['fahrenheit'], k: ['kelvin'] };

export const MONTHS = 'january february march april may june july august september october november december'.split(' ');
