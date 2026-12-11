/**
 * Software keyboard tracking for phones (Phase 8).
 *
 * Two keyboard models reach the page: an overlaying keyboard shrinks only the visual
 * viewport (mobile browsers), and Android's adjustResize with the Capacitor SystemBars
 * inset handling shrinks the WebView itself. `--keyboard-inset` carries the overlaying
 * part for surfaces that size themselves above it; `html[data-keyboard]` marks either kind
 * while an editable control has focus, so the phone layout can hand the bottom navigation's
 * space to the field being typed in.
 */
const EDITABLE='input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=range],[type=color],[type=file]),textarea,select,[contenteditable=""],[contenteditable=true]';
const THRESHOLD=120;
export function trackKeyboard(){
 const root=document.documentElement,viewport=window.visualViewport;
 let tallest={width:innerWidth,height:innerHeight},timer=0;
 const update=()=>{
  timer=0;
  // A width change is a rotation or window resize: start a new baseline for that width.
  if(innerWidth!==tallest.width)tallest={width:innerWidth,height:innerHeight};
  else if(innerHeight>tallest.height)tallest.height=innerHeight;
  const overlay=Math.max(0,Math.round(innerHeight-(viewport?.height??innerHeight)-(viewport?.offsetTop??0)));
  const resized=tallest.height-innerHeight;
  root.style.setProperty('--keyboard-inset',overlay+'px');
  const focused=document.activeElement instanceof Element&&document.activeElement.matches(EDITABLE);
  root.toggleAttribute('data-keyboard',focused&&(overlay>=THRESHOLD||resized>=THRESHOLD));
 };
 // focusout fires before the next element gains focus.
 const later=()=>{if(!timer)timer=window.setTimeout(update,0);};
 update();
 viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update);
 window.addEventListener('resize',update);document.addEventListener('focusin',update);document.addEventListener('focusout',later);
 return ()=>{
  clearTimeout(timer);
  viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);
  window.removeEventListener('resize',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',later);
  root.style.removeProperty('--keyboard-inset');root.removeAttribute('data-keyboard');
 };
}
