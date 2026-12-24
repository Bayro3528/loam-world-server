// Keeps chat and names friendly. The list is the same one the arcade uses for player names.
const BAD = ['fuck','shit','bitch','cunt','dick','pussy','cock','porn','rape','rapist','nigger','nigga','faggot','fag','dyke','tranny','kike','spic','chink','gook','wetback','beaner','coon','hitler','nazi','kkk','jihad','isis','pedo','loli','cum','jizz','twat','wank','bollocks','bastard','piss','tits','boob','vagina','penis','anal','dildo','boner','milf','hentai','orgy','nude','sex','horny','masturbat','retard','spastic','midget','suicide','killyourself','kys','schoolshoot','terrorist','genocide','columbine'];
const SAFE = /^(bass|class|glass|grass|pass|compass|assassin|button|butter|hello|shell|analyst|shitake|shiitake|sexton|sussex|essex|middlesex|cocktail|cockpit|peacock|hancock|raccoon|cocoon|tycoon|grapes?|draped?s?|scraped?|drapes|therapist|document|circumstance|cucumber|accumulate|spice|spices|spicy|suspicious|conspicuous|dickens|canal|analog|analyse|analysis|titsey|lollipop|encyclopedia|torpedo)s?$/;
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const plain = (t) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[013457@$!]/g, (c) => LEET[c] ?? c).replace(/[^a-z]/g, '');
const squeeze = (t) => t.replace(/(.)\1+/g, '$1');
/** One word on its own. Short words must match whole, longer ones may hide inside. */
export function badWord(w) { const a = plain(w); if (a.length < 3 || SAFE.test(a)) return false; const b = squeeze(a); return BAD.some((x) => { const y = squeeze(x); return a === x || b === y || a === x + 's' || (x.length > 3 && (a.includes(x) || (y.length > 3 && b.includes(y)))); }); }
/** Hides rude words, links and contact details. Returns the text to show. */
export function tidyChat(text) {
  let t = String(text).normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  t = t.replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link]').replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|gg|io|co|uk|xyz|me|tv|app|dev|ru|info|link|site|online|shop)\b(?:\/\S*)?/gi, '[link]').replace(/\S+@\S+\.\S+/g, '[email]').replace(/\+?\d[\d ()-]{8,}\d/g, '[number]');
  t = t.replace(/(?:^|(?<=\s))(?:\S[\s._-]+){2,}\S(?=\s|$)/g, (m) => (badWord(m) ? '****' : m)); // letters with gaps between them
  return t.split(' ').map((w) => (/^\[/.test(w) ? w : badWord(w) ? '****' : w)).join(' ');
}
export const okName = (t) => { const s = String(t); return !s.split(/[\s_-]+/).some(badWord) && !badWord(s); };
export function cleanName(t, fallback, max = 32) { const s = String(t ?? '').normalize('NFKC').replace(/[^\p{L}\p{N} _'!?.,&()-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max); return s && okName(s) && !/\w\.(com|net|org|gg|io)\b/i.test(s) ? s : fallback; }
