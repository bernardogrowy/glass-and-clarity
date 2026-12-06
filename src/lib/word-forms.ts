/** Chega à forma de dicionário de uma palavra em inglês: "went" → "go", "studies" → "study". */

// Cada linha: forma base seguida das formas irregulares dela.
const IRREGULAR = `
arise arose arisen | awake awoke awoken | be am is are was were been | bear bore borne born
beat beaten | become became | begin began begun | bend bent | bet betting | bind bound | bite bit bitten
bleed bled | blow blew blown | break broke broken | breed bred | bring brought | build built
burn burnt | buy bought | catch caught | choose chose chosen | cling clung | come came | creep crept
deal dealt | dig dug | die dying | do does did done | draw drew drawn | dream dreamt | drink drank drunk
drive drove driven | eat ate eaten | fall fell fallen | feed fed | feel felt | fight fought | find found
flee fled | fling flung | fly flew flown | forbid forbade forbidden | forget forgot forgotten
forgive forgave forgiven | freeze froze frozen | get got gotten | give gave given | go goes went gone
grind ground | grow grew grown | hang hung | have has had | hear heard | hide hid hidden | hold held
keep kept | kneel knelt | know knew known | lay laid | lead led | lean leant | leap leapt | learn learnt
leave left | lend lent | lie lay lain lying | light lit | lose lost | make made | mean meant | meet met
mistake mistook mistaken | overcome overcame | pay paid | ride rode ridden | ring rang rung
rise rose risen | run ran | say said | see saw seen | seek sought | sell sold | send sent
shake shook shaken | shine shone | shoot shot | show shown | shrink shrank shrunk | sing sang sung
sink sank sunk | sit sat | sleep slept | slide slid | speak spoke spoken | speed sped | spend spent
spill spilt | spin spun | spit spat | spoil spoilt | spring sprang sprung | stand stood
steal stole stolen | stick stuck | sting stung | stink stank stunk | strike struck stricken
swear swore sworn | sweep swept | swim swam swum | swing swung | take took taken | teach taught
tear tore torn | tell told | think thought | throw threw thrown | tie tying | understand understood
wake woke woken | wear wore worn | weave wove woven | weep wept | win won | wind wound
withdraw withdrew withdrawn | write wrote written
child children | person people | man men | woman women | foot feet | tooth teeth | goose geese
mouse mice | louse lice | ox oxen | life lives | wife wives | knife knives | leaf leaves | half halves
self selves | shelf shelves | thief thieves | wolf wolves | loaf loaves | calf calves
phenomenon phenomena | criterion criteria | analysis analyses | crisis crises
good better best | bad worse worst | far farther farthest further furthest
`;

const BASE_BY_FORM = new Map(
  IRREGULAR.split(/[|\n]/).flatMap((group) => {
    const [base = "", ...forms] = group.trim().split(" ");
    return forms.map((form) => [form, base] as const);
  }),
);

const hasVowel = (text: string) => /[aeiouy]/.test(text);

/** Candidatos para o que sobra depois de tirar "-ing", "-ed" ou "-er". */
function stems(stem: string): string[] {
  if (/([b-df-hj-np-tv-z])\1$/.test(stem)) {
    const single = stem.slice(0, -1);
    // "falling" → "fall", mas "stopped" → "stop".
    return /[lsfzd]$/.test(stem) ? [stem, single] : [single, stem];
  }
  // Consoante-vogal-consoante costuma ter perdido um "e": "making" → "make".
  const lostE = /(^|[^aeiou])[aeiou][^aeiouwxy]$/.test(stem);
  return lostE ? [`${stem}e`, stem] : [stem, `${stem}e`];
}

function singleWord(word: string, known: boolean): string[] {
  const irregular = BASE_BY_FORM.get(word);
  if (irregular) return [irregular];

  const cut = (n: number) => word.slice(0, -n);
  if (/ie[sd]$/.test(word)) return [`${cut(3)}y`, cut(1)];
  if (word.endsWith("es")) {
    return /(ch|sh|ss|x|z|o)es$/.test(word) ? [cut(2), cut(1)] : [cut(1), cut(2)];
  }
  if (word.endsWith("s") && !word.endsWith("ss")) return [cut(1)];
  if (word.endsWith("ing")) return hasVowel(cut(3)) ? stems(cut(3)) : [];
  if (word.endsWith("eed")) return word.length >= 5 ? [cut(1)] : [];
  if (word.endsWith("ed")) return hasVowel(cut(2)) ? stems(cut(2)) : [];

  // "water" não é comparativo de "wat": só tenta "-er"/"-est" em palavra que o dicionário não tem.
  const suffix = known ? null : /(er|est)$/.exec(word)?.[0];
  if (!suffix) return [];
  const stem = cut(suffix.length);
  if (!hasVowel(stem)) return [];
  return stem.endsWith("i") ? [`${stem.slice(0, -1)}y`] : stems(stem);
}

/**
 * Formas base possíveis, da mais provável para a menos. `known` indica que o termo como foi escrito
 * já está no dicionário. Em expressões, flexiona o verbo ("gave up") ou o fim ("credit cards").
 */
export function baseForms(term: string, known: boolean): string[] {
  const words = term.split(" ");
  if (words.length === 1) return singleWord(term, known).filter((w) => w.length > 1);
  const [first = "", ...rest] = words;
  const last = words[words.length - 1] ?? "";
  return [
    ...singleWord(first, known).map((w) => [w, ...rest].join(" ")),
    ...singleWord(last, known).map((w) => [...words.slice(0, -1), w].join(" ")),
  ];
}
