/**
 * Normalises typed study searches and the text they are matched against. Phone keyboards add
 * a trailing space after a completed word and type curly apostrophes; the corpora use neither.
 */
export function foldText(text:string):string{
 return text.toLowerCase().replace(/[\u2018\u2019]/g,"'").replace(/\s+/g,' ').trim();
}

/** Adds a symptom once, ignoring case and spacing. Returns the same list when nothing changes. */
export function addPhrase(list:string[],phrase:string):string[]{
 const clean=phrase.replace(/\s+/g,' ').trim();
 return !clean||list.some(item=>foldText(item)===foldText(clean))?list:[...list,clean];
}
