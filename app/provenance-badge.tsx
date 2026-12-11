import {Info} from 'lucide-react';
import {HISTORICAL_NOTICE,MODERN_NOTICE,citation,pageLabel,provenanceLabel,type ContentKind,type ContentProvenance,type SourceCitation} from './content-provenance';

/** Shows a record's citation or reviewer. Renders nothing for records without evidence. */
export function ProvenanceBadge({record,kind}:{record?:ContentProvenance;kind:ContentKind}){
 const label=provenanceLabel(record,kind);
 return label?<span className={`provenance-badge ${record?.kind??kind}`}>{label}</span>:null;
}

export function PageMark({record}:{record?:ContentProvenance}){
 const label=pageLabel(record);
 return label?<cite className="provenance-page"> ({label})</cite>:null;
}

export function HistoricalNotice(){
 return <p className="historical-notice" role="note"><Info size={12} aria-hidden="true"/>{HISTORICAL_NOTICE}</p>;
}

/** Cited public sources behind a modern medical summary, with the not-reviewed notice. */
export function SummarySources({sources}:{sources?:SourceCitation[]}){
 if(!sources?.length)return null;
 return <div className="summary-sources">
  <p className="modern-notice" role="note"><Info size={12} aria-hidden="true"/>{MODERN_NOTICE}</p>
  <p className="summary-source-list"><span>Sources</span>{sources.map((s,i)=><span key={s.url??s.work}>{i>0&&' · '}{s.url?<a href={s.url} target="_blank" rel="noopener noreferrer">{citation(s)}</a>:citation(s)}</span>)}</p>
 </div>;
}

interface KeynoteRecord{keynotes:string[];keynoteSources?:SourceCitation[];modalities:string;modalitiesSource?:SourceCitation}

/** Keynotes with the page of each line, then modalities when the source prints them. */
export function KeynoteList({remedy,limit}:{remedy:KeynoteRecord;limit?:number}){
 const lines=remedy.keynotes.slice(0,limit);
 return <>
  <ul className="remedy-keynotes">{lines.map((k,i)=><li key={k}>{k}<PageMark record={{source:remedy.keynoteSources?.[i]}}/></li>)}</ul>
  {remedy.modalities&&<p className="remedy-modalities"><span>Modalities</span>{remedy.modalities}<PageMark record={{source:remedy.modalitiesSource}}/></p>}
 </>;
}
