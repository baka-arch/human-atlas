// Per-record source and review metadata shared by the remedy and pathology corpora.
// Every field is optional: records gain values only when evidence exists (a scan
// page, a named reviewer and date). Never fill these with guesses.

/**
 * historical-homeopathy: traced historical homeopathic text.
 * modern-medical: modern medical explanation written from cited sources, not medically reviewed.
 * reviewed-medical: medical text signed off by a named reviewer.
 */
export type ContentKind='historical-homeopathy'|'modern-medical'|'reviewed-medical';
export interface SourceCitation{
 /** Short work title, e.g. "Keynotes and Characteristics". */
 work:string;
 /** Edition and year, e.g. "2nd ed., 1899". */
 edition:string;
 /** Page, section or paragraph in that edition, e.g. "42" or "§153". */
 page?:string;
 /** Web address of an online source, https only. */
 url?:string;
}
export interface ContentProvenance{
 source?:SourceCitation;
 kind?:ContentKind;
 reviewedBy?:string;
 /** ISO date, YYYY-MM-DD. */
 reviewedOn?:string;
}

export const HISTORICAL_NOTICE='Historical homeopathic teaching for BHMS study. Not medical evidence or treatment advice.';
export const MODERN_NOTICE='Modern medical summary from the cited public sources. Not yet medically reviewed; not diagnosis or treatment advice.';

export function contentKind(record:ContentProvenance|undefined,fallback:ContentKind):ContentKind{
 return record?.kind??fallback;
}

export function citation(source:SourceCitation):string{
 const page=source.page?(/^[§¶]/.test(source.page)?`, ${source.page}`:`, p. ${source.page}`):'';
 return `${source.work}, ${source.edition}${page}`;
}

/**
 * Badge text for a record, or null when the record carries no evidence to show.
 * Historical text is labelled by its scan citation; reviewed text by its reviewer.
 */
export function provenanceLabel(record:ContentProvenance|undefined,fallback:ContentKind):string|null{
 const kind=contentKind(record,fallback);
 if(kind==='historical-homeopathy')return record?.source?`Historical text · ${citation(record.source)}`:null;
 if(kind==='modern-medical')return 'Modern medicine · not medically reviewed';
 if(!record?.reviewedBy)return null;
 return `Reviewed by ${record.reviewedBy}${record.reviewedOn?`, ${record.reviewedOn}`:''}`;
}

/** Drop every historical-homeopathy record, for an anatomy-only build. */
export function withoutHistorical<T extends ContentProvenance>(records:readonly T[],fallback:ContentKind):T[]{
 return records.filter(r=>contentKind(r,fallback)!=='historical-homeopathy');
}

/** Compact page marker for one line of text, e.g. "p. 42", or null when untraced. */
export function pageLabel(record:ContentProvenance|undefined):string|null{
 const page=record?.source?.page;
 return page?(/^[§¶]/.test(page)?page:`p. ${page}`):null;
}
