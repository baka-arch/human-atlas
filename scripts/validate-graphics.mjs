import assert from 'node:assert/strict';
import {AdaptiveQuality,resolution} from '../app/graphics.ts';
const adaptive=new AdaptiveQuality();
let now=0;
function draw(count,interval){
  for(let i=0;i<count;i++){now+=interval;adaptive.sample(interval,now);}
}
draw(23,45);
assert.equal(adaptive.level,'Balanced');
adaptive.interrupt();
draw(23,45);
assert.equal(adaptive.level,'Balanced');
draw(1,45);
assert.equal(adaptive.level,'Low');
draw(96,16);
assert.equal(adaptive.level,'Low');
now+=8000;
draw(95,16);
assert.equal(adaptive.level,'Low');
draw(1,16);
assert.equal(adaptive.level,'Balanced');
assert.equal(resolution('Ultra',4096,2048,3,2048),.5);
assert.equal(resolution('Low',390,844,3,4096),.75);
console.log('Interrupted windows, pressure, hysteresis, cooldown, recovery and hardware bounds passed.');
