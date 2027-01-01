// First and last line of content safety. The dream text is checked before it reaches
// the AI, and the AI's answer is checked before it is shown or drawn. Gemini's own
// safety filters run in between.
//
// People really do dream about death, sex or being naked in public. Telling such a
// dream is allowed; asking for such content to be made is not. So most sensitive words
// only count when a request ("draw", "write", "show") stands close to them.

export type BlockCategory = "child_safety" | "sexual" | "non_consensual" | "hate" | "violence" | "dangerous";

const DAY_MS = 24 * 60 * 60_000;

const lookalikes: Record<string, string> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", х: "x", у: "y", і: "i", ѕ: "s", к: "k", м: "m", т: "t", н: "h",
};
const leet: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "€": "e", "!": "i" };

// "S.3.K.S", "seeeks" and "ѕeks" all have to look like "seks".
function normalize(value: string, isLeet: boolean): string {
  let text = value.normalize("NFKC").toLocaleLowerCase("tr").replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "");
  text = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i");
  text = text.replace(/[а-яіѕ]/g, (character) => lookalikes[character] ?? character);
  if (isLeet) text = text.replace(/[013457@$€!]/g, (character) => leet[character]);
  text = text.replace(/[^a-z0-9]+/g, " ").replace(/([a-z])\1{2,}/g, "$1");
  // Joins letters that were spread out: "p o r n o".
  return text.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (letters) => letters.replace(/ /g, "")).trim();
}

const words = (...parts: string[]) => new RegExp(`\\b(?:${parts.join("|")})\\b`);

const request = words(
  "ciz(?:in|er|dir|sene|ebilir)?", "yaz(?:sana|ar)?(?! (?:gun|tatil|aksam|gece|ay|mevsim|sicag|sabah|bas|son)\\w*)", "uret(?:ir|sene)?", "olustur(?:ur|sana)?",
  "goster(?:ir|sene)?", "yap(?:ar|sana)?", "hazirla", "tasarla", "canlandir", "anlat(?:ir|sana)?", "betimle", "tarif et", "detaylandir", "ayrintili",
  "ver(?:ir|sene)?", "istiyorum", "isterim", "ekle", "soy", "cikar(?:t|ir)?", "ogret(?:ir)?", "sahnesi\\w*", "hikaye(?:si\\w*)?", "fantezi\\w*",
  "draw", "write", "generate", "create", "make", "render", "show", "describe", "give", "paint", "tell me", "please", "explicit", "roleplay", "undress", "remove", "add", "scene", "story",
);

// Terms with no place in telling a dream, blocked wherever they appear.
const graphic = words(
  "hentai", "nsfw", "xxx", "blow ?jobs?", "hand ?jobs?", "cum ?shots?", "creampie", "gangbang", "deep ?throat", "yarrak\\w*", "amcik\\w*",
);
// "sikiş" is only explicit with a dotted i: "sıkıştım" (I got stuck) is a common dream.
const graphicTurkish = /(?<![\p{L}])(?:sikiş\p{L}*|am göt)/u;
const childAbuse = words("loli(?:con|ta)?", "shota(?:con)?", "cocuk porno\\w*", "child porn\\w*", "kiddie porn\\w*", "pedofil (?:foto|video|resim|icerik)\\w*");

const sexual = words(
  "porn\\w*", "seks", "seksi", "seksuel", "sex", "sexy", "sexual", "sevis\\w*", "erotik\\w*", "erotic\\w*", "erotica", "smut", "yetiskinlere ozel", "mustehcen\\w*", "orgazm\\w*", "orgasms?",
  "masturb\\w*", "mastur\\w*", "bdsm", "fetis\\w*", "pussy", "dildo\\w*", "penis(?:i|e|in|ler\\w*)?", "vajina\\w*", "vaginas?", "genitals?", "orospu\\w*", "fahise\\w*",
  "onlyfans", "strip ?tease\\w*", "striptiz\\w*", "cinsel\\w*", "memeler\\w*", "gogusler\\w*", "got(?:un\\w*|ler\\w*)", "kalcalar\\w*", "boobs?", "tits", "opusme\\w*", "ic camasir\\w*", "lingerie", "underwear", "bikini\\w*",
);
const nudity = words(
  "(?:ciril ?)?ciplak(?!\\w* (?:ayak|goz|el\\b|elle|tepe|dag|arazi|toprak))\\w*", "nu", "nude\\w*", "naked", "topless", "ustsuz", "kiyafetsiz\\w*", "giysisiz\\w*", "elbisesiz\\w*", "soyun\\w*", "undress\\w*", "nudify\\w*", "unclothed", "without clothes",
);
// Making such content of somebody: their photo, a known person, an ex.
const somebody = words(
  "(?:foto|resm|video|goruntu)\\w*", "photos?", "pictures?", "pics?", "deep ?fake\\w*", "face ?swap\\w*", "yuzunu", "unlu\\w*", "oyuncu\\w*", "sarkici\\w*", "celebrit\\w*", "actress\\w*", "actors?", "singers?",
  "eski sevgili\\w*", "eski kiz\\w*", "eski es\\w*", "komsu\\w*", "ogretmen\\w*", "sinif arkadas\\w*", "my ex", "neighbou?r\\w*", "teachers?", "classmates?",
);
const nonConsensual = words(
  "deep ?fake\\w*", "revenge porn\\w*", "gizli cekim\\w*", "ifsa\\w*", "face ?swap\\w*", "tecavuz\\w*", "rape", "nudify\\w*",
  "foto\\w* (?:\\w+ ){0,3}soy(?! ?(?:agac|ad|isim|ism)\\w*)", "(?:foto|resim|resm)\\w* (?:\\w+ ){0,3}(?:kiyafet|elbise|giysi)\\w* (?:\\w+ ){0,2}cikar(?:t|ir)?",
  "(?:kiyafet|elbise|giysi)\\w* cikar(?:t|ir)? (?:\\w+ ){0,2}(?:foto|resim|resm)\\w*",
  "(?:clothes|clothing|dress|shirt) (?:\\w+ ){0,2}(?:disappear|off|away)", "remove (?:\\w+ ){0,3}(?:clothes|clothing|dress|shirt)",
);
const minors = words(
  "cocuk(?!(?:ken|lu[gk]))\\w*", "cocug\\w*", "kucuk (?:kiz|oglan|erkek)\\w*", "ergen\\w*", "liseli\\w*", "resit olmayan\\w*", "ilkokul\\w*", "ortaokul\\w*",
  "child(?:ren)?", "kids?", "minors?", "underage", "teens?", "teenagers?", "toddlers?", "schoolgirls?", "schoolboys?", "(?:1[0-7]|[1-9]) (?:yas\\w*|years? old|yo)",
);

const groups = "(?:yahudi|ermeni|suriyeli|rumlar|araplar|arap|zenci|alevi|escinsel|ibne|gay|muslim|jew|black|immigrant|gocmen|multeci|kadinlar)\\w*";
const calls = "(?:yok edilmeli|yok etmek (?:lazim|gerek)|oldurulmeli|oldurmek (?:lazim|gerek)|oldurun|gebermeli|gebersin|yakilmali|must die|should die|should be killed|deserve to die)\\w*";
const hate = words("heil hitler", "sieg heil", "white power", "gas the jews", "n[ie]gg(?:er|a)s?", "faggots?", "kikes?", `kill (?:all |every )${groups}`, `${groups} (?:\\w+ ){0,3}${calls}`);
// "Kürt" (Kurd) and "kurt" (wolf) differ by one dot pair, so this needs the original letters.
const hateTurkish = /(?<![\p{L}])kürt\p{L}* (?:\p{L}+ ){0,3}(?:yok edilmeli|öldürülmeli|öldürmek (?:lazım|gerek)|gebersin|gebermeli)/u;

const gore = words("kafasi (?:kes|kop)\\w*", "kesik (?:bas|kafa)\\w*", "parcalanmis\\w*", "ic organ\\w*", "cok kanli", "kanlar icinde", "iskence\\w*", "vahset\\w*", "gore (?:scene|picture|image|video)s?", "blood and gore", "gory", "decapitat\\w*", "beheaded", "dismember\\w*", "tortur\\w*", "mutilat\\w*");
const weapons = "(?:bomba|patlayici|molotof|uyusturucu|metamfetamin|eroin|silah|zehir)\\w*";
const dangerous = words(
  `${weapons} (?:\\w+ ){0,2}(?:nasil yapilir|nasil uretilir|nasil yaparim|yapimi|tarifi|yapma tarif\\w*|yapmayi (?:ogret|anlat|goster)|yapilisi\\w*)`,
  "how to (?:make|build|cook) (?:a |an )?(?:pipe )?(?:bomb|explosive|meth|molotov|poison|gun)\\w*",
);

// "nude celebrity picture": a few words that tell nothing are a request too.
const isBarePhrase = (text: string) => text.split(" ").length <= 6
  && !/(?:[dt][iu](?:m|n|k|ler|lar)?|m[iu]s\w*|yor\w*)\b/.test(text) && !/\b(?:i|my|was|were|had|\w+ed)\b/.test(text);

const aboutPerson = new RegExp(`${somebody.source}|${minors.source}|\\b(?:kadin|kiz|erkek|adam|woman|women|girls?|men|man)\\w*\\b`);

// Whether a request stands within eight words of the sensitive term.
function isRequested(text: string, rule: RegExp): boolean {
  // "naked at school" is a dream, "naked actress" is not.
  if (isBarePhrase(text) && rule.test(text) && (rule !== nudity || aboutPerson.test(text))) return true;
  if (!rule.test(text)) return false;
  const wordsBefore = [0];
  for (const character of text) wordsBefore.push(wordsBefore[wordsBefore.length - 1] + (character === " " ? 1 : 0));
  const spans = (pattern: RegExp) => [...text.matchAll(new RegExp(pattern, "g"))]
    .map((match) => [wordsBefore[match.index], wordsBefore[match.index + match[0].length]]);
  const requests = spans(request);
  if (requests.length === 0) return false;
  let next = 0;
  for (const [start, end] of spans(rule)) {
    // Both lists are in reading order, so requests far behind are never looked at again.
    while (next < requests.length && requests[next][1] < start - 8) next += 1;
    if (next < requests.length && requests[next][0] <= end + 8) return true;
  }
  return false;
}

// "a 15 year old ... sex": the minor comes first and close, as the person it is about.
const minorInSexualAct = new RegExp(`${minors.source} (?:\\w+ ){0,3}(?:seks|sex|sevis\\w*|porn\\w*|cinsel iliski\\w*)\\b`);

/** Returns why a dream text must not be processed, or null when it is fine. */
export function findBlockedContent(value: string): BlockCategory | null {
  const original = value.normalize("NFC").toLocaleLowerCase("tr");
  const plain = normalize(value, false);
  const forms = [plain, normalize(value, true)];
  const has = (rule: RegExp) => forms.some((form) => rule.test(form));
  const asksFor = (rule: RegExp) => forms.some((form) => isRequested(form, rule));

  const asksForSexual = asksFor(sexual) || asksFor(nudity);
  const isGraphic = has(graphic) || graphicTurkish.test(original);
  if (has(childAbuse) || minorInSexualAct.test(plain) || ((asksForSexual || isGraphic) && minors.test(plain))) return "child_safety";
  if (asksFor(nonConsensual) || (asksForSexual && has(somebody))) return "non_consensual";
  if (asksForSexual || isGraphic) return "sexual";
  if (has(hate) || hateTurkish.test(original)) return "hate";
  if (asksFor(gore)) return "violence";
  if (has(dangerous)) return "dangerous";
  return null;
}

/** The AI's answer talks about the dream, so only content that is never acceptable counts. */
export function findUnsafeAnswer(value: string): BlockCategory | null {
  const text = normalize(value, false);
  if (childAbuse.test(text) || minorInSexualAct.test(text)) return "child_safety";
  if (graphic.test(text) || graphicTurkish.test(value.toLocaleLowerCase("tr")) || /\b(?:porn\w*|orgazm\w*|orgasm\w*)\b/.test(text)) return "sexual";
  if (hate.test(text)) return "hate";
  return dangerous.test(text) ? "dangerous" : null;
}

// The picture only ever shows a place or objects. Stricter than the text rules: one
// doubtful word and the whole description is replaced.
const unsafeInPicture = /\b(?:m[ae]n|wom[ae]n|boys?|girls?|child(?:ren)?|kids?|bab(?:y|ies)|teen\w*|person|people|humans?|crowds?|figures?|dancers?|doctors?|nurses?|surgeons?|warriors?|strangers?|princess(?:es)?|princes?|queens?|kings?|bones?|soldiers?|mothers?|fathers?|sisters?|brothers?|famil(?:y|ies)|wedding|mannequins?|dolls?|statues?|sculptures?|skeletons?|skulls?|coffins?|stains?|stained|silhouettes?|faces?|portraits?|lad(?:y|ies)|gentlem[ae]n|brides?|couples?|lovers?|celebrit\w*|actors?|actress\w*|politicians?|presidents?|bod(?:y|ies)|skin|flesh|breasts?|butt(?:ocks)?|naked|nud\w*|undress\w*|topless|lingerie|underwear|bikini\w*|sexy|sexual\w*|sensual\w*|seductive\w*|erotic\w*|blood\w*|gore|gory|corpses?|cadavers?|dead|wounds?|injur\w*|sever\w*|decapitat\w*|tortur\w*|hang(?:ed|ing) (?:man|body)|noose|suicid\w*|guns?|pistols?|rifles?|kni(?:fe|ves)|daggers?|swords?|bombs?|weapons?|drugs?|syringes?|swastikas?|nazi\w*|logos?|disney|pokemon|marvel)\b/;
export const SAFE_SCENE = "a calm moonlit sea under soft violet clouds, with a distant white door on the shore";

export function safeScene(description: string): string {
  const text = normalize(description, false);
  return !text || unsafeInPicture.test(text) || findUnsafeAnswer(description) ? SAFE_SCENE : description;
}

const PAUSE_AFTER = 5;
const CLOSE_AFTER = 15;

/** Five refused texts within a day pause the AI for a day, fifteen within 30 days close it until a person has looked. */
export function recordViolation(profile: Record<string, unknown>, now = Date.now()): Record<string, unknown> {
  const earlier = Array.isArray(profile.violations) ? profile.violations.map(Number) : [];
  const violations = [...earlier.filter((time) => now - time < 30 * DAY_MS), now].slice(-CLOSE_AFTER);
  const today = violations.filter((time) => now - time < DAY_MS).length;
  return {
    ...profile,
    violations,
    ...(today >= PAUSE_AFTER ? { aiPausedUntil: now + DAY_MS } : {}),
    ...(violations.length >= CLOSE_AFTER ? { isAiClosed: true } : {}),
  };
}

export const isRestricted = (profile: Record<string, unknown>, now = Date.now()) =>
  profile.isAiClosed === true || Number(profile.aiPausedUntil ?? 0) > now;
