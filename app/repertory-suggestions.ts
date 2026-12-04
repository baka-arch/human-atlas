// Repertory suggestion chips. Each phrase is printed verbatim (ignoring case) in one line of
// William Boericke's Pocket Manual of Homoeopathic Materia Medica, 9th ed., 1927, as rebuilt in
// app/bhms-pathology-data.ts, and carries that line's remedy and printed page. Chosen on
// 2026-12-04 to replace the former untraced phrases; selection is project work under the
// repository MIT licence, the wording is Boericke's (public domain).
// scripts/validate-content-sources.mjs fails if a phrase stops matching its cited line or
// stops returning a keyword hit. Oscar E. Boericke's repertory is not used.

import type {SourceCitation} from './content-provenance';

export interface RepertorySuggestion{
 phrase:string;
 /** Remedy whose 1927 section prints the phrase, named as in app/bhms-pathology-data.ts. */
 remedy:string;
 field:'keynote'|'modalities';
 source:SourceCitation;
}

const b=(page:string):SourceCitation=>({work:'Pocket Manual of Homoeopathic Materia Medica',edition:'9th ed., 1927',page});

export const REPERTORY_SUGGESTIONS:RepertorySuggestion[]=[
 {phrase:'burning relieved by heat',remedy:'Arsenicum Album',field:'keynote',source:b('79')},
 {phrase:'after midnight',remedy:'Arsenicum Album',field:'modalities',source:b('82')},
 {phrase:'stitching pains',remedy:'Bryonia Alba',field:'keynote',source:b('132')},
 {phrase:'aggravated by any motion',remedy:'Bryonia Alba',field:'keynote',source:b('132')},
 {phrase:'cold applications',remedy:'Pulsatilla',field:'modalities',source:b('539')},
 {phrase:'red sand in urine',remedy:'Lycopodium',field:'keynote',source:b('409')},
 {phrase:'from right to left',remedy:'Lycopodium',field:'modalities',source:b('412')},
 {phrase:'never-get-done feeling',remedy:'Mercerium Solubile (Mercurius Solubilis)',field:'keynote',source:b('434')},
 {phrase:'sour eructations',remedy:'Robinia Pseudacacia',field:'keynote',source:b('557')},
 {phrase:'bending double',remedy:'Magnesia Phosphorica',field:'modalities',source:b('418')},
 {phrase:'lying on left side',remedy:'Phosphorus',field:'keynote',source:b('509')},
 {phrase:'as from an iron band',remedy:'Cactus Grandiflorus',field:'keynote',source:b('138')},
 {phrase:'cannot bear anything around waist',remedy:'Lachesis Mutus',field:'keynote',source:b('388')},
 {phrase:'urging to urinate',remedy:'Cantharis',field:'keynote',source:b('164')},
 {phrase:'weight and pain in stomach',remedy:'Nux Vomica',field:'keynote',source:b('476')},
];

export function suggestionCitation(s:RepertorySuggestion):string{
 return `Printed in Boericke 1927, ${s.remedy}, p. ${s.source.page}`;
}
