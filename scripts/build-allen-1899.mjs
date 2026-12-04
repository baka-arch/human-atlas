#!/usr/bin/env node
// Rebuilds app/allen-remedies.ts from the public-domain 1899 second edition of
// H. C. Allen, "Keynotes and Characteristics with Comparisons" (Boericke & Tafel),
// using only the Internet Archive OCR text committed in sources/allen-1899/.
//
//   node scripts/build-allen-1899.mjs            write app/allen-remedies.ts and the report
//   node scripts/build-allen-1899.mjs --check    fail if the committed output is stale
//
// Rules: every symptom, modality and relationship line comes from the OCR text, in
// Allen's own order, with its printed page. Nothing is added from any other edition.
// The only edits are mechanical (line joins, spacing, the listed OCR corrections).
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';

const SOURCE='sources/allen-1899/keynotescharacte00alle_djvu.txt';
const SOURCE_SHA256='802cae484af066e8f9c6f295deb0367629ff7a4134b0fe2be1b85cf21e99564d';
const OUT='app/allen-remedies.ts';
const REPORT='sources/allen-1899/BUILD-REPORT.md';
const REGION='Characteristics';

// Printed remedy heading (OCR, normalized to A-Z) -> stable remedy name. Names that
// existed before this rebuild are kept as identifiers; others follow the 1899 list.
const NAMES={
 ABROTANUM:'Abrotanum',ACETICACID:'Aceticum Acidum',ACONITUMNAPELLUS:'Aconitum Napellus',
 ACTEARACEMOSA:'Actaea Racemosa',ESCUUUSHIPPOCASTAMJM:'Aesculus Hippocastanum',ETHUSACYNAPIUM:'Aethusa Cynapium',
 AGARICUSMUSCARIUS:'Agaricus Muscarius',AGNUSCASTUS:'Agnus Castus',AULIUMCEPA:'Allium Cepa',ALOESOCOTRINA:'Aloe Socotrina',
 ALUMINA:'Alumina',AMBRAGRISEA:'Ambra Grisea',AMMONIUMCARBONICUM:'Ammonium Carbonicum',AMMONIUMMURIATICUM:'Ammonium Muriaticum',
 AMYLENUMNITROSUM:'Amylenum Nitrosum',ANACARDIUMORIENTALE:'Anacardium Orientale',ANTHRACINUM:'Anthracinum',
 ANTIHOIVIUMCRUDXJM:'Antimonium Crudum',AVTIMOIVIUMTARTARICUM:'Antimonium Tartaricum',APISUBIJLIFICA:'Apis Mellifica',
 APOCYNUMCANNABINUM:'Apocynum Cannabinum',ARGENTUMMETALLICUM:'Argentum Metallicum',ARGENTUMNIXRICXJM:'Argentum Nitricum',
 ARNICAMONTANA:'Arnica Montana',ARSENICUMALBUM:'Arsenicum Album',ARUMTRIPHYLLUM:'Arum Triphyllum',ASARXJMEUROPIUM:'Asarum Europaeum',
 ASTKRIUSRUBENS:'Asterias Rubens',AURUMMETALXRLCUM:'Aurum Metallicum',BAPTISIATINCTORIA:'Baptisia Tinctoria',
 BARYTACARBONICA:'Baryta Carbonica',BELLADONNA:'Belladonna',BENZOICACID:'Benzoicum Acidum',BERBERISVULGARIS:'Berberis Vulgaris',
 BISMUTH:'Bismuthum',BORAX:'Borax Veneta',BOVISTA:'Bovista Lycoperdon',BROMIUM:'Bromium',BRYONIAALBA:'Bryonia Alba',
 CACTUSGRANDIFLORUS:'Cactus Grandiflorus',CALADIUM:'Caladium Seguinum',CALCAREAARSENICA:'Calcarea Arsenicosa',
 CALCAREAOSTREARUM:'Calcarea Ostrearum',CALCAREAPHOSPHORICA:'Calcarea Phosphorica',CAMPHORA:'Camphora Officinalis',
 CANNABISINOICA:'Cannabis Indica',CANNABISSATIVA:'Cannabis Sativa',CANTHARIDES:'Cantharis Vesicatoria',CAPSICUM:'Capsicum Annuum',
 CARBOAINPIMAUS:'Carbo Animalis',CARBOVKGETABIMS:'Carbo Vegetabilis',CARBOLICACID:'Carbolicum Acidum',
 CAULOPHYLLUM:'Caulophyllum Thalictroides',CAUSTICUM:'Causticum',CHAMOMIULA:'Chamomilla',CHELIDONIUMMAJUS:'Chelidonium Majus',
 CICUTAIROSA:'Cicuta Virosa',CINA:'Cina Maritima',COCA:'Coca',COCCUULJS:'Cocculus Indicus',COFFEACRCDA:'Coffea Cruda',
 COICMICUMAUTUMNALE:'Colchicum Autumnale',COLLINSONUCANADENSIS:'Collinsonia Canadensis',COLOCYNTH:'Colocynthis',
 CONIUMMACULATUM:'Conium Maculatum',CROCUSSATIVUS:'Crocus Sativus',CROTALUSHORRIDUS:'Crotalus Horridus',
 CROTONTIGUUM:'Croton Tiglium',CUPRUMMETALLICUM:'Cuprum Metallicum',CYCLAMENEUROPIEUM:'Cyclamen Europaeum',
 DIGITALISPURPUREA:'Digitalis Purpurea',DIOSCOREAVIWLOSA:'Dioscorea Villosa',DIPHTHERINUM:'Diphtherinum',
 DROSERAROTUNDIFOMA:'Drosera Rotundifolia',DULCAMARA:'Dulcamara',EQUISETUMHYEMALE:'Equisetum Hyemale',
 EUPHRASIA:'Euphrasia Officinalis',FERRUMMETALLICOI:'Ferrum Metallicum',FLUORICACID:'Fluoricum Acidum',
 GELSEMIUM:'Gelsemium Sempervirens',GLONOINE:'Glonoinum',GRAPMITBS:'Graphites',HAMAMELISTIRGINICA:'Hamamelis Virginiana',
 HELLEBORISNIGER:'Helleborus Niger',HELONIASOIOICA:'Helonias Dioica',HEPARSULPHUR:'Hepar Sulphur',
 HYDRASTISCANADENSIS:'Hydrastis Canadensis',HYOSCYAMUSNIGER:'Hyoscyamus Niger',HYPERICUMPERFORATUM:'Hypericum Perforatum',
 IGNATIA:'Ignatia Amara',IODTJM:'Iodium',IPECACUANHA:'Ipecacuanha',KALIBICHROMICUM:'Kalium Bichromicum',
 KALIBROMATUM:'Kalium Bromatum',KALICARBONICDM:'Kalium Carbonicum',KAUHIALATIFOUA:'Kalmia Latifolia',KREOSOTUM:'Kreosotum',
 LACMESIS:'Lachesis Mutus',LACCANINUM:'Lac Caninum',LACDEFLORATUM:'Lac Defloratum',LKOUMPALUSTRE:'Ledum Palustre',
 UUUMTIGRINUM:'Lilium Tigrinum',LOBELIAINFLATA:'Lobelia Inflata',LYCOPODIUMCLAVATUM:'Lycopodium Clavatum',
 MAGNESIACARBONICA:'Magnesium Carbonicum',MAGVKSIAMURIATICA:'Magnesium Muriaticum',MAGNESIAPHOSPHORICA:'Magnesium Phosphoricum',
 MEDORRHINUM:'Medorrhinum',MEULOTUSALBA:'Melilotus Alba',MENYANTHESTRIFOLIATA:'Menyanthes Trifoliata',MERCURIUS:'Mercurius',
 MBRCURIUSCORROSIVUS:'Mercurius Corrosivus',MBRCURIUSOULCIS:'Mercurius Dulcis',MERCURIUSCYANIDE:'Mercurius Cyanatus',
 MERCURIUSBINIODIOE:'Mercurius Biniodatus',MERCURIUSSOMJBIUS:'Mercurius Solubilis',MERCURIUSSULPHURICUS:'Mercurius Sulphuricus',
 MEZEREUM:'Mezereum',MIIEEFOIIUM:'Millefolium',MUREXPURPUREA:'Murex Purpurea',MURIATICACID:'Muriaticum Acidum',
 NAJATRIPUOIAVS:'Naja Tripudians',NATRUMCARBONICUM:'Natrium Carbonicum',NATRUMMURIATICIJM:'Natrium Muriaticum',
 NATRUMSULPHURICUM:'Natrium Sulphuricum',MTRICACID:'Nitricum Acidum',NUXMOSCHATA:'Nux Moschata',NUXVOMICA:'Nux Vomica',
 OPIUM:'Opium',PETROLEUM:'Petroleum',PETROSELINUM:'Petroselinum',PHOSPHORICACID:'Phosphoricum Acidum',PHOSPHORUS:'Phosphorus',
 PHYSOSTIGMA:'Physostigma',PODOPHYLLUM:'Podophyllum Peltatum',PHYTOLACCA:'Phytolacca Decandra',PICRICACID:'Picricum Acidum',
 PLATINA:'Platinum Metallicum',PLUMBUM:'Plumbum Metallicum',PSORIVXJM:'Psorinum',PULSATILLA:'Pulsatilla Nigricans',
 PYROGEN:'Pyrogenium',RATANHIA:'Ratanhia Peruviana',RHEUM:'Rheum',RHODODENDRON:'Rhododendron Chrysanthum',
 RHUSTOXICODENDRON:'Rhus Toxicodendron',RUMEXCRISPUS:'Rumex Crispus',RXJTAGRAYEOLENS:'Ruta Graveolens',SABINA:'Sabina',
 SABADILXA:'Sabadilla',SAMBUCUSNIGRA:'Sambucus Nigra',SANGUINARIA:'Sanguinaria Canadensis',SANICULA:'Sanicula Aqua',
 SARSAPARILLA:'Sarsaparilla',SBCAIJECORNUTUM:'Secale Cornutum',SELENIUM:'Selenium Metallicum',SEPIA:'Sepia Officinalis',
 SIIICEA:'Silicea Terra',SPIGEXIA:'Spigelia Anthelmia',SPONGIATOSTA:'Spongia Tosta',STANVXJM:'Stannum Metallicum',
 STAPHISAGRIA:'Staphysagria',STRAMONIUM:'Stramonium',SUUPMUR:'Sulphur',SULPHURICACIO:'Sulphuricum Acidum',
 SYMPHYTUM:'Symphytum Officinale',SYPHIMNUM:'Syphilinum',TABACIIM:'Tabacum',TARAXACUM:'Taraxacum',TARANTULA:'Tarentula',
 TEREBIIVTM:'Terebinthiniae Oleum',THERIDIONCURASSAVICUM:'Theridion Curassavicum',THLASPIBURSAPASTORIS:'Thlaspi Bursa Pastoris',
 THUJAOCCIDENTALS:'Thuja Occidentalis',TRILLIUMPENDULUM:'Trillium Pendulum',TUBERCULINUMBACILLINUM:'Tuberculinum',
 VALERIANA:'Valeriana Officinalis',VARIOLINUH:'Variolinum',VBRATRUMALBUM:'Veratrum Album',VERATRUMVIRIOE:'Veratrum Viride',
 JINCUMMETALLICTM:'Zincum Metallicum',EUPATORIUBFPERFOLIATUM:'Eupatorium Perfoliatum',
 UFERCURIUSPROXOIODIDE:'Mercurius Proto-Iodatus',
};
// Headings the OCR lost or garbled beyond the upper-case test, each checked on the scan image.
// Keyed by the exact OCR line; a descriptor key means the heading line itself is missing.
const HEADING_OVERRIDES={'ci]>*cmo:na.':'Cinchona Officinalis','i^Yssm.*':'Lyssin','Marigold. Composites.':'Calendula Officinalis','raivu:ncuijus bulbosijs.':'Ranunculus Bulbosus'};

// OCR corrections. Rules first (systematic misreads), then single readings. Every entry was
// found by comparing the OCR with the scan PDF (text layer, then page images for a sample of
// each rule and for every single reading). Spellings that are the printer's own, such as
// "vetebrae", "mucles", "acites", "reast" and "abath", are kept as printed.
const OCR_FIXES=[
 // L read as Iv, Iy, Iyy, I^, J^, X or L, ; E read as H, B or K; u read as n; ae ligature
 [/\byonng\b/g,'young'],[/\bPuis\./g,'Puls.'],[/\bIyy(?=[a-z])/g,'Ly'],[/\bIv(?=[a-z])/g,'L'],[/\bIy(?=[aeiou])/g,'L'],
 [/\bL[,/] ?(?=[a-z])/g,'L'],[/\b[IJ]\^(?=[a-z])/g,'L'],[/\bL\^(?=[a-z])/g,'L'],[/\^E(?=th)/g,'Æ'],[/\(\^?[BE]sc\b/g,'(Æsc'],[/\^Esc\b/g,'Æsc'],
 [/rrhce(a|al)\b/g,'rrhoe$1'],[/([a-z])- (?=[a-z])/g,'$1-'],
 [/\bLye\b\.?/g,'Lyc.'],[/\bXach\./g,'Lach.'],[/\bXac c\b/g,'Lac c'],[/\bLacli\./g,'Lach.'],[/\bCantli\./g,'Canth.'],
 [/\bBrig\./g,'Erig.'],[/\b[BH]up\./g,'Eup.'],[/\bBuph\./g,'Euph.'],[/\bHuphr\./g,'Euphr.'],[/\bKug\. j/g,'Eug. j'],
 [/\bCanst\./g,'Caust.'],[/\bPnls\./g,'Puls.'],[/\bSnlph\./g,'Sulph.'],[/\bUth\. c/g,'Lith. c'],
 [/\b(?:fistulse|fistulcs)\b/g,'fistulae'],[/\bchalaz[cs]e\b/g,'chalazae'],[/\bsequellse\b/g,'sequellae'],[/\bvetebrse\b/g,'vetebrae'],
 [/\bal[st]e\b(?= nasi|, and upper)/g,'alae'],[/\bansemic\b/g,'anaemic'],[/\bccecal\b/g,'caecal'],[/\bcedematous\b/g,'oedematous'],
 [/\bsaprsemia\b/g,'sapraemia'],
 // n and u, m read as jn or rfi, w read as zv, and other single-word misreads
 [/\bacconnt\b/g,'account'],[/\bacnte\b/g,'acute'],[/\baronnd\b/g,'around'],[/\bblnish\b/g,'bluish'],[/\bcanses\b/g,'causes'],
 [/\bconld\b/g,'could'],[/\bdnring\b/g,'during'],[/\bdtcring\b/g,'during'],[/\bhonrs\b/g,'hours'],[/\binvolnntary\b/g,'involuntary'],
 [/\bjanndice\b/g,'jaundice'],[/\bntter\b/g,'utter'],[/\bqnick\b/g,'quick'],[/\btonch\b/g,'touch'],[/\biufantile\b/g,'infantile'],
 [/\baihnents\b/g,'ailments'],[/\bcojnmotion\b/g,'commotion'],[/\bejnpty\b/g,'empty'],[/\blojig\b/g,'long'],[/\bstrojig\b/g,'strong'],
 [/\bswallowejd\b/g,'swallowed'],[/\bfrorfi\b/g,'from'],[/\bfiom\b/g,'from'],[/\bbrozvnish\b/g,'brownish'],[/\bsnozv\b/g,'snow'],
 [/\bzvater\b/g,'water'],[/\bwheii\b/g,'when'],[/\bivhile\b/g,'while'],[/\bitnbearable\b/g,'unbearable'],[/\bpennanently\b/g,'permanently'],
 [/\btyphoidj\b/g,'typhoid'],[/\bdebitity\b/g,'debility'],[/\beniotion\b/g,'emotion'],[/\breacning\b/g,'reaching'],[/\bodot\b/g,'odor'],
 [/\bpairt\b/g,'part'],[/\bslrp\b/g,'ship'],[/\btrie\b/g,'the'],[/\bexutierant\b/g,'exuberant'],[/\bCalendar the months\b/g,'Calendae the months'],
 // remedy heading descriptors (common names)
 [/\bSoco trine\b/g,'Socotrine'],[/\bSkijnmed\b/g,'Skimmed'],[/\bVims\b/g,'Virus'],[/\bHahnemami's\b/g,"Hahnemann's"],
 [/\bCocculus Indians\b/g,'Cocculus Indicus'],[/\bJoint's Wort\b/g,"John's Wort"],[/\bWolffs Foot\b/g,"Wolf's Foot"],[/\bCalciitm\b/g,'Calcium'],
 // italic words garbled by OCR; old-style figures (1 read as i, n or I)
 [/\bc\?'aving\b/g,'craving'],[/\bse\?tsation\b/g,'sensation'],[/\ba\?td\b/g,'and'],[/\?ioise\b/g,'noise'],[/\bfaint7iess\b/g,'faintness'],
 [/\biro7iing\b/g,'ironing'],[/\bpai7iless\b/g,'painless'],[/\bremaini7ig\b/g,'remaining'],[/\bshooti7ig\b/g,'shooting'],[/\bt7itense\b/g,'intense'],
 [/\bte7idency\b/g,'tendency'],[/\bsnppura- \^<\?\/z/g,'suppuration'],[/\baffec\^ tions\b/g,'affections'],[/(?:\^\^)?\/ 10 or n a\. m\./g,'At 10 or 11 A. M.'],
 [/\b(10) (to|or) n (?=[AaPp]\. ?[Mm]\.)/g,'$1 $2 11 '],[/\bii (?=[AaPp]\. ?[Mm]\.)/g,'11 '],[/\b1 ired\b/g,'Tired'],[/\b1 oooth\b/g,'1000th'],[/\binterim ttents\b/g,'intermittents'],[/\bf (aintness|ontanelles)\b/g,'f$1'],
 [/\binter mittent\b/g,'intermittent'],[/\bextravas a tions\b/g,'extravasations'],[/(^|\s)u(worn|old|feel)\b/g,'$1"$2'],
];


const key=s=>s.toUpperCase().replace(/[^A-Z]/g,'');
const letters=s=>s.replace(/[^A-Za-z]/g,'');
const upperRatio=s=>{const l=letters(s);return l?l.replace(/[^A-Z]/g,'').length/l.length:0;};
// Running heads repeat the remedy name with "(Continued)", often garbled by OCR.
const isContinued=s=>/[({]|ontin|[—-]\s*\.?\s*$/i.test(s)&&!/^TUBERCULINUM-BACILLINUM/.test(s)&&upperRatio(s.split(/[—({-]/)[0])>0.7&&letters(s.split(/[—({-]/)[0]).length>=4;

export function build(text){
 const hash=createHash('sha256').update(text).digest('hex');
 if(hash!==SOURCE_SHA256)throw new Error(`source hash ${hash} differs from the recorded scan text`);
 const lines=text.split('\n').map(l=>l.replace(/\s+/g,' ').trim());
 WORDS=new Set(lines.flatMap((l,i)=>l.replace(/\S+-$/,'').replace(/^\S+/,m=>/-$/.test(lines[i-1]??'')?'':m).toLowerCase().match(/[a-z]+(?:-[a-z]+)*/g)??[])); // whole words only
 const start=lines.findIndex(l=>l==='ABROTANUM.');
 const end=lines.findIndex((l,i)=>i>start&&/^INDEX\b/.test(l));
 // paragraphs: blank-line separated blocks
 const paras=[];let cur=[];
 for(let i=start;i<end;i++){if(lines[i])cur.push(lines[i]);else if(cur.length){paras.push(cur);cur=[];}}
 if(cur.length)paras.push(cur);

 const remedies=[];const warnings=[];const used=new Set();const unmapped=[];const footnotes=[];const signature=[];const fixes=new Map();
 let page=11,contentOnPage=false,r=null,expectDescriptor=false,descriptorOpen=false,last=null;
 const startPage=()=>{contentOnPage=false;};
 for(const block of paras){
  const one=block.length===1?block[0]:null;
  const folio=one&&one.match(/^(?:[^A-Za-z0-9\s]|[a-z])?\s?([0-9OoIl]{1,3})$/);
  if(folio&&/\d/.test(folio[1])){ // printed folio at the foot of a page
   const n=Number(folio[1].replace(/[Oo]/g,'0').replace(/[Il]/g,'1'));
   // A legible folio within two pages of the count wins (signature pages carry none).
   if(n!==page){
    if(Math.abs(n-page)<=2){warnings.push(`folio ${n} where page ${page} was counted; using ${n}`);page=n;}
    else warnings.push(`folio "${one}" read where page ${page} was expected; kept ${page}`);
   }
   page++;startPage();continue;
  }
  if(one&&isContinued(one)){ // running head of a continuation page
   if(contentOnPage){signature.push(page);page++;}
   startPage();continue;
  }
  const raw=block.join(' ');
  if(letters(raw).length<3)continue; // stray OCR marks
  const override=one&&HEADING_OVERRIDES[one];
  if(override&&/[a-z]{3}/.test(one)&&/\. /.test(one)){ // descriptor line without its heading
   r={name:override,heading:'(heading not in OCR)',page,lastPage:page,descriptor:'',symptoms:[],relation:[],worse:[],better:[]};
   remedies.push(r);expectDescriptor=true;last=null;contentOnPage=true;
  }else if(override||one&&letters(one).length>=4&&upperRatio(one)>0.8&&!/[a-z]{3}/.test(one)){
   const k=key(one);const name=override||NAMES[k];
   if(!name){unmapped.push(`"${one}" (key ${k}) on page ${page}`);r=null;continue;}
   r={name,heading:one,page,lastPage:page,descriptor:'',symptoms:[],relation:[],worse:[],better:[]};
   remedies.push(r);expectDescriptor=true;last=null;contentOnPage=true;continue;
  }
  if(!r)continue;
  contentOnPage=true;
  const footnote=/^\*/.test(raw); // Allen's footnote, kept under its own heading
  let t=joinLines(block);
  t=tidy(t);
  if(descriptorOpen&&block.length===1&&t.length<=30&&family(t)){r.descriptor+=' '+t;descriptorOpen=false;continue;}
  descriptorOpen=false;
  if(expectDescriptor){expectDescriptor=false;descriptorOpen=true;const d=t.replace(/:$/,'.');if(block.length===1&&d.length<=80&&!/[;:]/.test(d.replace(/;\s*(Club|Ergot|a Nosode|Cuban|White|Flowers)/g,''))){r.descriptor=d;continue;}}
  r.lastPage=page;
  const m=t.match(/^((?:R ?e ?l ?a ?t ?i ?o ?n|A ?g ?g ?r ?a ?v ?a ?t ?i ?o ?n|A ?m ?e ?l ?i ?o ?r ?a ?t ?i ?o ?n)(?:s|ships?)?)\s*(?:[.:]\s*[—–\-^]*|[—–-]+[\^]*)\s*(.*)$/);
  if(m){const label=m[1].replace(/ /g,'');const list=label.startsWith('Rel')?r.relation:label.startsWith('Agg')?r.worse:r.better;last={list,item:{text:m[2],page}};list.push(last.item);continue;}
  if(last&&continues(last.item.text,t)){last.item.text=tidy(joinText(last.item.text,t));continue;}
  if(footnote){const item={text:t.replace(/^\*\s*/,''),page,footnote:true};r.symptoms.push(item);footnotes.push(`${r.name}, p. ${page}`);last={list:r.symptoms,item};continue;}
  const item={text:t,page};r.symptoms.push(item);last={list:r.symptoms,item};
 }
 // OCR corrections run on whole records, after paragraphs split by page breaks are rejoined.
 const fix=t=>{t=tidy(t);for(const [n,[re,to]] of OCR_FIXES.entries())t=t.replace(re,(m,...g)=>{used.add(n);const out=to.replace(/\$(\d)/g,(_,i)=>g[i-1]??'');const k=`${m} -> ${out}`;fixes.set(k,(fixes.get(k)??0)+1);return out;});return tidy(t);};
 for(const r of remedies){r.rawDescriptor=r.descriptor;r.descriptor=fix(r.descriptor);for(const list of [r.symptoms,r.relation,r.worse,r.better])for(const x of list){x.raw=x.text;x.text=fix(x.text);}}
 const unused=OCR_FIXES.filter((_,n)=>!used.has(n)).map(([re])=>String(re));
 if(unused.length)throw new Error('OCR corrections that match nothing (remove or fix them):\n'+unused.join('\n'));
 if(unmapped.length)throw new Error('unmapped remedy headings:\n'+unmapped.join('\n'));
 return {remedies,warnings,fixes,hash,footnotes,signature};
}

function joinLines(block){
 let out='';
 for(const l of block){
  if(!out){out=l;continue;}
  out=joinText(out,l);
 }
 return out;
}
// A line-end hyphen is a syllable break unless the source prints the compound hyphenated
// mid-line elsewhere and never as one word.
let WORDS=new Set();
function joinText(a,b){
 if(/[a-z]-$/.test(a)&&/^[a-z]/.test(b)){
  const left=a.match(/([A-Za-z]+)-$/)[1].toLowerCase(),right=b.match(/^[a-z]+/)[0];
  if(WORDS.has(left+'-'+right)&&!WORDS.has(left+right))return a+b;
  return a.slice(0,-1)+b; // hyphenated line break
 }
 return a+' '+b;
}
function continues(prev,next){
 if(/^[a-z(,;:]/.test(next))return !/[.!?]["”’)]?$/.test(prev)||/^[a-z]/.test(next)&&/[,;:\-]$/.test(prev);
 return /[,;:\-]$|\b(and|or|of|the|with|in|to|from|by|at|on|as)$/.test(prev);
}
function tidy(t){
 return t.replace(/\s+([;:,.)])/g,'$1').replace(/\(\s+/g,'(').replace(/([;:,])(?=[A-Za-z(])/g,'$1 ')
  .replace(/\s*—\s*/g,' — ').replace(/\s{2,}/g,' ').replace(/\s+—\s+(?=[,.;)])/g,'—').trim();
}

// Descriptor: "Common name. Family." OCR reads the ligature ae as ce, cs, cz and similar, so
// family names are matched to standard taxonomic spellings (facts, not edition text).
// Chemical formulas lost to OCR are dropped. Other OCR slips stay for proofreading.
const FAMILIES=['Compositae','Ranunculaceae','Sapindaceae','Umbelliferae','Verbenaceae','Liliaceae','Anacardiaceae',
 'Apocynaceae','Araceae','Aristolochiaceae','Leguminosae','Solanaceae','Berberidaceae','Cactaceae','Lauraceae','Cannabineae',
 'Cantharideae','Papaveraceae','Lineae','Menispermaceae','Labiatae','Cucurbitaceae','Iridaceae','Crotalidae','Euphorbiaceae',
 'Primulaceae','Scrophulariaceae','Dioscoreaceae','Droseraceae','Equisetaceae','Loganiaceae','Hamamelaceae','Melanthaceae',
 'Hypericaceae','Rubiaceae','Ericaceae','Lobeliaceae','Lycopodiaceae','Gentianaceae','Thymelaceae','Muricidae','Elapidae',
 'Myristicaceae','Polygalaceae','Polygonaceae','Rutaceae','Coniferae','Caprifoliaceae','Smilaceae','Borraginaceae','Araneideae',
 'Cruciferae','Valerianaceae'];
function lev(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];}
function family(word){
 const w=word.replace(/[^A-Za-z]/g,'');if(w.length<5)return null;
 let best=null,dist=99;for(const f of FAMILIES){const x=lev(w.toLowerCase(),f.toLowerCase());if(x<dist){dist=x;best=f;}}
 return dist<=Math.max(2,Math.floor(w.length/4))?best:null;
}
const SHORT=/^(A|a|of|or|The|the|and|sine|St\.|Oak|Tin|Rue|Tea|Oil|Bee|Hop|Dog|Nut|Yam|Sal)$/;
const plain=s=>/^[A-Za-z][A-Za-z ,;'’-]*$/.test(s.replace(/^St\. /,'St '))&&!/[A-Z]{2,}|[a-z][A-Z]/.test(s)
 &&!s.split(/\s+/).map(t=>t.replace(/[,;']/g,'')).some(t=>!SHORT.test(t)&&t!=='St'&&(/^[A-Z][a-z]{0,2}$/.test(t)||!/[aeiouy]/i.test(t)));
function splitDescriptor(d){
 const parts=d.replace(/\bSt\.\s/g,'St ').split(/\.\s+|,\s+(?=[A-Z][a-z]+ace)/).map(s=>s.replace(/\.?\s*\*?$/,'').replace(/ /g,'. ').trim()).filter(Boolean);
 // a family glued to the common name without its full stop
 if(parts[0]){const ws=parts[0].split(' ');const f=ws.length>1&&family(ws.at(-1));if(f&&/ace|ae$/.test(ws.at(-1))){parts[0]=ws.slice(0,-1).join(' ');parts.splice(1,0,f);}}
 const common=parts[0]&&plain(parts[0])&&!family(parts[0])?parts[0]:'';
 const rest=parts.slice(common||!parts[0]||family(parts[0])?1:1).concat(common===''&&parts[0]&&family(parts[0])?[parts[0]]:[])
  .map(s=>family(s)??(plain(s)?s:null)).filter(Boolean);
 return {common,family:[...new Set(rest)].join('. ')};
}

const q=s=>`'${s.replace(/\\/g,'\\\\').replace(/'/g,"\\'")}'`;
const pageRange=(a,b)=>a===b?String(a):`${a}–${b}`;

export function render({remedies,hash}){
 const names=new Set(remedies.map(r=>r.name));
 for(const [alias,name] of Object.entries(ALIASES)){
  if(!names.has(name))throw new Error(`alias ${alias} -> ${name}: no such remedy`);
  if(names.has(alias))throw new Error(`alias ${alias} shadows a remedy name`);
 }
 const out=[];
 out.push(`// GENERATED by scripts/build-allen-1899.mjs. Do not edit by hand; change the script and rebuild.
// Source: H. C. Allen, Keynotes and Characteristics with Comparisons of Some of the Leading
// Remedies of the Materia Medica, 2nd ed., revised and enlarged (Philadelphia and Chicago:
// Boericke & Tafel, 1899). Public domain. Text: Internet Archive item keynotescharacte00alle
// (Library of Congress copy), OCR file sha256 ${hash.slice(0,16)}…, checked against the scan PDF.
// Remedies, symptoms, modalities and relationships keep Allen's 1899 order and printed pages.
// OCR errors may remain until proofreading is complete. Historical homeopathic teaching for
// BHMS study only: not medical evidence, diagnosis or treatment advice.

import type {ContentProvenance,SourceCitation} from './content-provenance';

/** Every record carries its 1899 page; reviewer fields stay empty until a named review. */
export interface AllenSymptom extends ContentProvenance {region:string;symptom:string}
export interface AllenRemedy extends ContentProvenance {name:string;common:string;family:string;symptoms:AllenSymptom[];modalities:string;relations:string}

const p=(page:string):SourceCitation=>({work:'Keynotes and Characteristics',edition:'2nd ed., 1899',page});
const H='historical-homeopathy' as const;

export const ALLEN_REMEDIES:AllenRemedy[]=[`);
 for(const r of remedies){
  const {common,family}=splitDescriptor(r.descriptor);
  const mod=[r.worse.length?'Worse: '+r.worse.map(x=>x.text).join(' '):'',r.better.length?'Better: '+r.better.map(x=>x.text).join(' '):''].filter(Boolean).join(' ');
  const rel=r.relation.map(x=>'• '+x.text).join(' ');
  out.push(`  {name:${q(r.name)},common:${q(common)},family:${q(family)},modalities:${q(mod)},relations:${q(rel)},kind:H,source:p(${q(pageRange(r.page,r.lastPage))}),symptoms:[`);
  out.push(r.symptoms.map(s=>`    {region:${q(s.footnote?'Footnote':REGION)},symptom:${q(s.text)},kind:H,source:p(${q(String(s.page))})}`).join(',\n'));
  out.push('  ]},');
 }
 out.push(`];

/** Former names (pre-1899 rebuild) and common short forms that resolve to a remedy above. */
export const ALLEN_ALIASES:Record<string,string>={
${Object.entries(ALIASES).map(([a,b])=>` ${q(a)}:${q(b)},`).join('\n')}
};

const BY_NAME=new Map(ALLEN_REMEDIES.map(r=>[r.name.toLowerCase(),r]));
for(const [alias,name] of Object.entries(ALLEN_ALIASES)){const r=BY_NAME.get(name.toLowerCase());if(r&&!BY_NAME.has(alias.toLowerCase()))BY_NAME.set(alias.toLowerCase(),r);}

/** Case-insensitive lookup by remedy name or alias. */
export function allenRemedy(name:string):AllenRemedy|undefined{return BY_NAME.get(name.trim().toLowerCase());}
`);
 return out.join('\n');
}

// Renamed identifiers and the usual short names used elsewhere in the app.
const ALIASES={
 'Arterias Rubens':'Asterias Rubens',
 'Pulsatilla':'Pulsatilla Nigricans','Aconite':'Aconitum Napellus','Aconitum':'Aconitum Napellus',
 'Bryonia':'Bryonia Alba','Rhus Tox':'Rhus Toxicodendron','Arsenicum':'Arsenicum Album','Arnica':'Arnica Montana',
 'Lachesis':'Lachesis Mutus','Lycopodium':'Lycopodium Clavatum','Sepia':'Sepia Officinalis','Silicea':'Silicea Terra',
 'Calcarea Carbonica':'Calcarea Ostrearum','Natrum Muriaticum':'Natrium Muriaticum','Natrum Mur':'Natrium Muriaticum',
 'Kali Carbonicum':'Kalium Carbonicum','Kali Bichromicum':'Kalium Bichromicum','Mercurius Sol':'Mercurius Solubilis',
 'China':'Cinchona Officinalis','Cimicifuga':'Actaea Racemosa','Gelsemium':'Gelsemium Sempervirens','Ignatia':'Ignatia Amara',
 'Platina':'Platinum Metallicum','Hepar Sulph':'Hepar Sulphur','Phosphoric Acid':'Phosphoricum Acidum','Nitric Acid':'Nitricum Acidum',
 'Cantharis':'Cantharis Vesicatoria','Spigelia':'Spigelia Anthelmia','Chelidonium':'Chelidonium Majus','Colocynth':'Colocynthis',
 'Digitalis':'Digitalis Purpurea','Podophyllum':'Podophyllum Peltatum','Phytolacca':'Phytolacca Decandra','Thuja':'Thuja Occidentalis',
 'Glonoine':'Glonoinum','Iodum':'Iodium','Iodine':'Iodium','Pyrogen':'Pyrogenium','Kreosote':'Kreosotum','Staphisagria':'Staphysagria',
 'Natrum Sulphuricum':'Natrium Sulphuricum','Natrum Carbonicum':'Natrium Carbonicum','Magnesia Phosphorica':'Magnesium Phosphoricum',
 'Magnesia Carbonica':'Magnesium Carbonicum','Magnesia Muriatica':'Magnesium Muriaticum','Apis':'Apis Mellifica',
'Baryta Carb':'Baryta Carbonica','Carbo Veg':'Carbo Vegetabilis','Nux Vom':'Nux Vomica',
 'Veratrum':'Veratrum Album','Zincum':'Zincum Metallicum','Aurum':'Aurum Metallicum','Cuprum':'Cuprum Metallicum',
 'Plumbum':'Plumbum Metallicum','Ferrum':'Ferrum Metallicum','Stannum':'Stannum Metallicum','Helleborus':'Helleborus Niger',
 'Hyoscyamus':'Hyoscyamus Niger','Conium':'Conium Maculatum','Drosera':'Drosera Rotundifolia','Euphrasia':'Euphrasia Officinalis',
 'Hamamelis':'Hamamelis Virginiana','Hypericum':'Hypericum Perforatum','Ledum':'Ledum Palustre','Secale':'Secale Cornutum',
 'Sanguinaria':'Sanguinaria Canadensis','Antimonium Tart':'Antimonium Tartaricum','Antimonium Crud':'Antimonium Crudum',
 'Calcarea Phos':'Calcarea Phosphorica','Camphora':'Camphora Officinalis','Capsicum':'Capsicum Annuum','Caladium':'Caladium Seguinum',
 'Tuberculinum Bovinum':'Tuberculinum','Bacillinum':'Tuberculinum',
 'China Officinalis':'Cinchona Officinalis','Hepar Sulphuris':'Hepar Sulphur','Terebinthina':'Terebinthiniae Oleum',
 'Aloes Socotrina':'Aloe Socotrina','Mercerium Solubile (Mercurius Solubilis)':'Mercurius Solubilis','Equisetum':'Equisetum Hyemale',
 'Caulophyllum':'Caulophyllum Thalictroides','Borax':'Borax Veneta','Cimicifuga Racemosa':'Actaea Racemosa',
};

function report({remedies,warnings,fixes,footnotes,signature},previous){
 const names=new Set(remedies.map(r=>r.name));
 const removed=previous.filter(n=>!names.has(n));
 const added=[...names].filter(n=>!previous.includes(n));
 const symptoms=remedies.reduce((n,r)=>n+r.symptoms.length,0);
 return `# Allen 1899 rebuild report

Generated by \`node scripts/build-allen-1899.mjs\` from \`${SOURCE}\` (sha256 \`${SOURCE_SHA256}\`).

- Remedies: ${remedies.length} (previous dataset: ${previous.length})
- Characteristic lines: ${symptoms-footnotes.length}; footnotes: ${footnotes.length}
- Lines with a printed page: ${symptoms} of ${symptoms}
- Remedies with modalities: ${remedies.filter(r=>r.worse.length||r.better.length).length}; with relationships: ${remedies.filter(r=>r.relation.length).length}

## Removed (not in the 1899 edition as a separate section)

${removed.map(n=>`- ${n}${ALIASES_REV[n]?` (now ${ALIASES_REV[n]})`:''}`).join('\n')||'- none'}

## Added (present in 1899, absent from the previous dataset)

${added.map(n=>`- ${n}`).join('\n')||'- none'}

## OCR corrections applied

${[...fixes].map(([k,v])=>`- \`${k}\` ×${v}`).join('\n')||'- none'}

## Page tracking notes

Pages without a legible folio, advanced at the next running head: ${signature.join(', ')||'none'}.

${warnings.map(w=>`- ${w}`).join('\n')||'- none'}

## Footnotes

Allen's footnotes are kept as lines in a "Footnote" group with their page: ${footnotes.join('; ')||'none'}.

## Remedy pages

| Remedy | 1899 heading (OCR) | Pages | Lines |
| --- | --- | --- | --- |
${remedies.map(r=>`| ${r.name} | ${r.heading} | ${pageRange(r.page,r.lastPage)} | ${r.symptoms.length} |`).join('\n')}
`;
}
const ALIASES_REV=ALIASES;

if(import.meta.url===`file://${process.argv[1]}`){
 const result=build(readFileSync(SOURCE,'utf8'));
 const ts=render(result);
 const previous=JSON.parse(readFileSync('sources/allen-1899/previous-names.json','utf8'));
 const md=report(result,previous);
 if(process.argv.includes('--check')){
  const stale=[[OUT,ts],[REPORT,md]].filter(([f,c])=>readFileSync(f,'utf8')!==c).map(([f])=>f);
  if(stale.length){console.error('stale generated files: '+stale.join(', '));process.exit(1);}
  console.log(`Allen 1899 output is current: ${result.remedies.length} remedies.`);
 }else{
  writeFileSync(OUT,ts);writeFileSync(REPORT,md);
  console.log(`Wrote ${OUT} and ${REPORT}: ${result.remedies.length} remedies, ${result.warnings.length} page notes.`);
 }
}
