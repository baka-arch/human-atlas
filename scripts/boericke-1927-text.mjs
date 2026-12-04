// Shared reader for the OCR text of W. Boericke, Pocket Manual of Homoeopathic Materia
// Medica, 9th ed. (Boericke & Runyon, 1927). Used by build-boericke-1927.mjs and
// verify-boericke-1927-pages.mjs. Only William Boericke's materia medica section is read;
// the text stops before Oscar E. Boericke's repertory, which this project does not use.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

export const SOURCE='sources/boericke-1927/pocket-manual-1927-ocr.txt';
export const SOURCE_SHA256='af329e2ff79349d956a32403245b9f1b6d654e69554ec8321d859c0e35a3c43c';
export const WORK='Pocket Manual of Homoeopathic Materia Medica';
export const EDITION='9th ed., 1927';

// Pathology-file remedy name -> printed section heading in the 1927 materia medica.
// Remedies with no section in the 1927 text are absent here and are dropped.
export const HEADINGS={
 'Aconitum Napellus':'ACONITUM NAPELLUS','Aesculus Hippocastanum':'AESCULUS HIPPOCASTANUM','Allium Cepa':'ALLIUM CEPA',
 'Aloes Socotrina':'ALOE','Antimonium Crudum':'ANTIMONIUM CRUDUM','Antimonium Tartaricum':'ANTIMONIUM TARTARICUM',
 'Apis Mellifica':'APIS MELLIFICA','Argentum Nitricum':'ARGENTUM NITRICUM','Arsenicum Album':'ARSENICUM ALBUM',
 'Aurum Muriaticum Natronatum':'AURUM MURIATICUM NATRONATUM','Baryta Carbonica':'BARYTA CARB','Belladonna':'BELLADONNA',
 'Berberis Vulgaris':'BERBERIS VULGARIS','Blatta Orientalis':'BLATTA ORIENTALIS','Borax':'BORAX','Bryonia Alba':'BRYONIA',
 'Bufo Rana':'BUFO','Cactus Grandiflorus':'CACTUS GRANDIFLORUS','Calcarea Carbonica':'CALCAREA CARBONICA',
 'Cannabis Sativa':'CANNABIS SATIVA','Cantharis':'CANTHARIS','Carduus Marianus':'CARDUUS MARIANUS','Caulophyllum':'CAULOPHYLLUM',
 'Causticum':'CAUSTICUM','Ceanothus Americanus':'CEANOTHUS','Chamomilla':'CHAMOMILLA','Chelidonium Majus':'CHELIDONIUM MAJUS',
 'China Officinalis':'CINCHONA OFFICINALIS','Cicuta Virosa':'CICUTA VIROSA','Cimicifuga Racemosa':'CIMICIFUGA RACEMOSA',
 'Colchicum Autumnale':'COLCHICUM','Conium Maculatum':'CONIUM','Crataegus Oxyacantha':'CRATAEGUS',
 'Cuprum Metallicum':'CUPRUM METALLICUM','Digitalis Purpurea':'DIGITALIS','Equisetum':'EQUISETUM','Euphrasia':'EUPHRASIA',
 'Fraxinus Americanus':'FRAXINUS AMERICANA','Fucus Vesiculosus':'FUCUS VESICULOSUS','Glonoine':'GLONOINE',
 'Gnaphalium Polycephalum':'GNAPHALIUM','Graphites':'GRAPHITES','Hamamelis':'HAMAMELIS VIRGINICA',
 'Hepar Sulphuris':'HEPAR SULPHURIS CALCAREUM','Hypericum Perforatum':'HYPERICUM','Ignatia Amara':'IGNATIA','Iodum':'IODUM',
 'Ipecacuanha':'IPECACUANHA','Iris Versicolor':'IRIS VERSICOLOR','Kali Bichromicum':'KALI BICHROMICUM',
 'Kali Muriaticum':'KALI MURIATICUM','Kalmia Latifolia':'KALMIA LATIFOLIA','Lachesis Mutus':'LACHESIS',
 'Latrodectus Mactans':'LATRODECTUS MACTANS','Ledum Palustre':'LEDUM','Lilium Tigrinum':'LILIUM TIGRINUM',
 'Lycopodium':'LYCOPODIUM','Magnesia Phosphorica':'MAGNESIA PHOSPHORICA','Mercurius Solubilis':'MERCURIUS',
 'Mercerium Solubile (Mercurius Solubilis)':'MERCURIUS','Mezereum':'MEZEREUM','Natrum Muriaticum':'NATRUM MURIATICUM',
 'Natrum Sulphuricum':'NATRUM SULPHURICUM','Nitricum Acidum':'NITRICUM ACIDUM','Nux Vomica':'NUX VOMICA','Ocimum Canum':'OCIMUM CANUM',
 'Phosphoric Acid':'PHOSPHORICUM ACIDUM','Phosphoricum Acidum':'PHOSPHORICUM ACIDUM','Phosphorus':'PHOSPHORUS',
 'Phytolacca':'PHYTOLACCA','Pulsatilla':'PULSATILLA','Rhus Toxicodendron':'RHUS TOXICODENDRON','Robinia Pseudacacia':'ROBINIA',
 'Ruta Graveolens':'RUTA GRAVEOLENS','Sabal Serrulata':'SABAL SERRULATA','Sarsaparilla':'SARSAPARILLA','Sepia Officinalis':'SEPIA',
 'Spongia Tosta':'SPONGIA TOSTA','Stramonium':'STRAMONIUM','Sulphur':'SULPHUR','Syzygium Jambolanum':'SYZYGIUM JAMBOLANUM',
 'Terebinthina':'TEREBINTHINA','Thuja Occidentalis':'THUJA OCCIDENTALIS','Thyroidinum':'THYROIDINUM','Uranium Nitricum':'URANIUM NITRICUM',
};

const FOLIO_LINE=/^\s*(\d{1,4})\s*$/,FOLIO_TAIL=/(\S)\s+(\d{1,4})\s*$/;
const CAPS_LINE=/^[A-Z0-9(][A-Z0-9 .,'&()=\-]*$/;
// A running head left at the end of a text line (e.g. "... haemorrhage, ACALYPHA INDICA-ACETANILIDUM").
const HEAD_TAIL=/\s+[A-Z][A-Z0-9.,'&]{2,}(?:[ -]+[A-Z0-9.,'&]{2,})*\s*-?\s*$/;

export function loadSource(){
 const raw=readFileSync(SOURCE);
 const hash=createHash('sha256').update(raw).digest('hex');
 if(hash!==SOURCE_SHA256)throw new Error(`${SOURCE} changed: sha256 ${hash}`);
 const all=raw.toString('utf8').replace(/^﻿/,'').split('\n');
 const start=all.findIndex((l,i)=>/^MATERIA MEDICA\s*$/.test(l.trim())&&/^ABIES CANADENSIS/.test(all[i+1]?.trim()??''));
 const end=all.findIndex(l=>/^Dose\..*\bREPERTORY\s*$/.test(l.trim()));
 if(start<0||end<0)throw new Error('materia medica boundaries not found');
 const lines=[];let page=1;
 for(let i=start+1;i<=end;i++){
  let text=all[i].replace(/\s+$/,'');
  if(i===end)text=text.replace(/\s*REPERTORY$/,'');
  const folio=text.match(FOLIO_LINE);
  if(folio){const v=+folio[1];if(v>page&&v<=page+3){page=v;continue;}}
  const tail=text.match(FOLIO_TAIL);
  let next=page;
  if(tail){const v=+tail[2];if(v>page&&v<=page+3){text=text.slice(0,-tail[0].length+1);next=v;}}
  const nextLine=all[i+1]?.trim()??'';
  if(next!==page||FOLIO_LINE.test(nextLine)&&+nextLine>page&&+nextLine<=page+3)text=text.replace(HEAD_TAIL,m=>/[a-z]/.test(m)?m:'');
  lines.push({n:i+1,page,text});
  page=next;
 }
 return {hash,lines};
}

/** Index of the line that opens a remedy's section, or -1. */
export function sectionStart(lines,heading){
 const re=new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\s*(?:[-=(].*)?$`);
 const hits=lines.map((l,i)=>re.test(l.text.trim())?i:-1).filter(i=>i>=0);
 // The real heading follows the previous section's Dose paragraph; running heads do not.
 const afterDose=hits.find(i=>lines.slice(Math.max(0,i-8),i).some(l=>/^Dose\b/.test(l.text.trim())));
 return afterDose??hits[0]??-1;
}

/** Lines of one section: from its heading through the end of its Dose paragraph. */
export function sectionLines(lines,heading){
 const s=sectionStart(lines,heading);
 if(s<0)return null;
 let i=s+1,dose=false;
 for(;i<lines.length&&i<s+900;i++){
  const t=lines[i].text.trim();
  const isCaps=CAPS_LINE.test(t)&&/[A-Z]{3}/.test(t)&&!/^\(/.test(t);
  if(dose&&isCaps)break;
  // A section without a Dose paragraph ends where the next heading and its common name begin.
  const next=lines[i+1]?.text.trim()??'';
  if(isCaps&&i>s+2&&!t.startsWith(heading)&&/^\([^)]{2,60}\)\s*\d*$/.test(next))break;
  if(/^Dose\b/.test(t))dose=true;
 }
 return lines.slice(s,i);
}

/** Running text of a section with a page for every character offset. */
export function sectionText(sec){
 let text='';const pages=[];
 for(const [k,l] of sec.entries()){
  const t=l.text.trim().replace(/\s+/g,' ');
  if(k===0)continue;
  if(!t||CAPS_LINE.test(t)&&!/[a-z]/.test(t)&&!/^\(/.test(t))continue; // running heads, stray folios
  if(/^\([^)]*\)\s*$/.test(t)&&k<4)continue; // common-name line under the heading
  if(text){
   if(/[A-Za-z]-$/.test(text)&&/^[a-z]/.test(t))text=text.slice(0,-1);
   else text+=' ';
  }
  const from=text.length;text+=t;
  for(let c=from;c<text.length;c++)pages[c]=l.page;
  if(from>0)pages[from-1]??=l.page;
 }
 // Common-name lines of the next section that the OCR placed after this Dose paragraph.
 const tail=text.match(/(?:\s*\([^()]*\))+\s*$/);
 const dose=text.lastIndexOf('Dose');
 if(tail&&dose>=0&&tail.index>dose)text=text.slice(0,tail.index);
 return {text,pages};
}

/** Section text before its Relationship paragraph (Compare: lines name other remedies). */
export function beforeRelationship(text){
 const i=text.search(/Relationship\.\s?-/);
 return i>0?text.slice(0,i):text;
}

/**
 * [start,end) offsets of sentences. Breaks after ". " before a capital outside brackets,
 * and at rubric labels such as "Stomach.-"; the label itself is not part of a sentence.
 * With clauses=true, also breaks at "; " outside brackets.
 */
export function sentences(text,clauses=false){
 const out=[];let start=0,depth=0,opened=0;
 const push=(a,b)=>{const t=text.slice(a,b);const lead=t.length-t.trimStart().length;if(t.trim())out.push([a+lead,a+t.trimEnd().length]);};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(depth>0&&i-opened>200)depth=0; // an OCR-damaged bracket never closes
  if(c==='['||c==='('){if(!depth)opened=i;depth++;}else if((c===']'||c===')')&&depth>0)depth--;
  if(i===0||/[.\]]\s$/.test(text.slice(i-2,i))){
   const rub=/^[A-Z][a-z]+(?: (?:and|of) [A-Za-z]+)?\.\s?-+\s?/.exec(text.slice(i,i+40));
   if(rub){push(start,i);start=i+rub[0].length;i=start-1;depth=0;continue;}
  }
  if(depth===0&&c==='.'&&text[i+1]===' '&&/[A-Z[]/.test(text[i+2]??'')){push(start,i+1);start=i+2;}
  else if(clauses&&depth===0&&c===';'&&text[i+1]===' '){push(start,i);start=i+2;}
 }
 push(start,text.length);
 return out;
}
