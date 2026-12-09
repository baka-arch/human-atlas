import {Gauge} from 'lucide-react';
import {DropdownMenu,DropdownMenuContent,DropdownMenuLabel,DropdownMenuRadioGroup,DropdownMenuRadioItem,DropdownMenuTrigger,DropdownMenuGroup} from '@/components/ui/dropdown-menu';
import {qualityModes,type Quality} from './graphics';

const hints:Record<Quality,string>={Auto:'Adjusts to performance',Low:'Least GPU work',Balanced:'Sharper',Ultra:'Sharpest'};

/** Viewer-surface shortcut to the same graphics preference as About → Graphics quality. */
export function QualityQuick({value,onChange,open,onOpenChange}:{value:Quality;onChange:(q:Quality)=>void;open:boolean;onOpenChange:(open:boolean)=>void}){
 return <DropdownMenu open={open} onOpenChange={next=>onOpenChange(next)}>
  <DropdownMenuTrigger className="quality-quick" aria-label={`Graphics: ${value}`} title="Graphics quality">
   <Gauge size={14} aria-hidden="true"/><span>{value}</span>
  </DropdownMenuTrigger>
  <DropdownMenuContent className="quality-menu" align="start" sideOffset={6}>
   <DropdownMenuGroup>
    <DropdownMenuLabel>Graphics quality</DropdownMenuLabel>
    <DropdownMenuRadioGroup value={value} onValueChange={next=>onChange(next as Quality)}>
     {qualityModes.map(mode=><DropdownMenuRadioItem key={mode} value={mode} closeOnClick>
      <span className="quality-option"><span>{mode}</span><small>{hints[mode]}</small></span>
     </DropdownMenuRadioItem>)}
    </DropdownMenuRadioGroup>
   </DropdownMenuGroup>
  </DropdownMenuContent>
 </DropdownMenu>;
}
