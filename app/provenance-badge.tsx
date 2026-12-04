import {Info} from 'lucide-react';
import {HISTORICAL_NOTICE,pageLabel,provenanceLabel,type ContentKind,type ContentProvenance} from './content-provenance';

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
