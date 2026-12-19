import { readFileSync, writeFileSync } from 'node:fs';
import { nativePanels } from './round27-weather.mjs';

const directory = new URL('./r33/',import.meta.url);

function measure(name,rect) {
  const {image,stride,width}=nativePanels(readFileSync(new URL(name+'-panels.png',directory)));
  const [left,top,w,h]=rect, count=w*h;
  const [R32,R33]=[0,1].map(panel=>{
    let sum=0,squares=0;
    for (let y=top;y<top+h;y++) for (let x=left;x<left+w;x++) {
      const i=y*stride+1+3*(x+panel*width/2);
      const value=.2126*image[i]+.7152*image[i+1]+.0722*image[i+2];
      sum+=value;
      squares+=value**2;
    }
    const mean=sum/count;
    return {mean:+mean.toFixed(3),sigma:+Math.sqrt(Math.max(0,squares/count-mean**2)).toFixed(3)};
  });
  return {rect,R32,R33};
}

export function paintReadback() {
  const baixa=[10,20,40].map(range=>({range,...measure('baixa-'+range,[35,33,28,21])}));
  return {baixa,avenidas:measure('avenidas-novas',[310,420,75,60])};
}

export function shopReadback() {
  const display=[[256,448,118,142],[355,430,33,27],[253,590,98,36]];
  const room=[[256,253,118,60],[355,365,33,23],[253,452,98,42]];
  return [10,20,30].map((range,i)=>({range,display:measure('shop-'+range,display[i]),
    room:measure('shop-'+range,room[i])}));
}

if (import.meta.main) {
  writeFileSync(new URL('paint.json',directory),JSON.stringify(paintReadback(),null,2)+'\n');
  writeFileSync(new URL('display.json',directory),JSON.stringify(shopReadback(),null,2)+'\n');
}
