import type { StorefrontStyle } from '../../types/reputation';

export type BrandFeatures = {
  ratio: number; left: number; top: number; right: number; bottom: number; color: string | null;
};
type RGB = [number, number, number];
const distance = (a:RGB,b:RGB) => (a[0]-b[0])**2 + (a[1]-b[1])**2 + (a[2]-b[2])**2;
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v));

/** Quantize visible artwork with k-means, then choose a frequent, saturated brand color. */
function brandColor(samples:RGB[]) {
  if (!samples.length) return null;
  const centers:RGB[]=[samples[0]];
  while (centers.length<4) {
    let farthest=0, next=samples[0];
    for (const sample of samples) {
      const nearest=Math.min(...centers.map(c=>distance(c,sample)));
      if(nearest>farthest){farthest=nearest; next=sample;}
    }
    if(farthest<36**2) break;
    centers.push(next);
  }
  let counts:number[]=[];
  for(let pass=0;pass<6;pass++) {
    const sums=centers.map(()=>[0,0,0]);counts=centers.map(()=>0);
    for(const sample of samples) {
      let k=0;
      for(let i=1;i<centers.length;i++) if(distance(sample,centers[i])<distance(sample,centers[k])) k=i;
      counts[k]++;
      for(let c=0;c<3;c++) sums[k][c]+=sample[c];
    }
    for(let i=0;i<centers.length;i++) if(counts[i]) centers[i]=sums[i].map(v=>Math.round(v/counts[i])) as RGB;
  }
  let best=-1,score=0;
  centers.forEach((rgb,i)=>{
    const chroma=Math.max(...rgb)-Math.min(...rgb);
    if(counts[i]<samples.length*.035 || chroma<24) return;
    const weight=counts[i]*(0.5+chroma/255);
    if(weight>score){best=i;score=weight;}
  });
  return best<0?null:'#'+centers[best].map(v=>v.toString(16).padStart(2,'0')).join('');
}

export function measureLogo(pixels:Uint8ClampedArray, width:number, height:number, ratio:number):BrandFeatures {
  const rgb=(i:number):RGB=>[pixels[i],pixels[i+1],pixels[i+2]];
  const base=rgb(0);
  let border=0,matching=0;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    if(x!==0 && y!==0 && x!==width-1 && y!==height-1) continue;
    const i=(width*y+x)*4;border++;
    if(pixels[i+3]>245 && distance(rgb(i),base)<14**2) matching++;
  }
  // Only neutral, nearly uniform opaque borders count as padding. Colored backgrounds are part of the mark.
  const blankBorder=matching>=border*.98 && Math.min(...base)>235;
  let left=width,top=height,right=0,bottom=0,count=0;
  const samples:RGB[]=[];
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=(y*width+x)*4, color=rgb(i);
    if(pixels[i+3]<24 || (blankBorder && distance(color,base)<23**2)) continue;
    left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);
    if(count++%3===0)samples.push(color);
  }
  if(!count) return {ratio,left:0,top:0,right:1,bottom:1,color:null};
  return {ratio,left:left/width,top:top/height,right:right/width,bottom:bottom/height,color:brandColor(samples)};
}

export async function analyzeLogo(src:string):Promise<BrandFeatures> {
  const img=new Image();img.crossOrigin='anonymous';img.src=src;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([img.decode(),new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(Error('A imagem demorou para abrir. Envie o arquivo da logo para continuar.')),8000);
    })]);
  } finally {clearTimeout(timer);}
  const ratio=img.naturalWidth/img.naturalHeight;
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,112/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('Não foi possível analisar a logo neste navegador.');
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return measureLogo(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,ratio);
}
export function fitLogo(f:BrandFeatures,shape?:StorefrontStyle['shape']) {
  const width=f.right-f.left,height=f.bottom-f.top;
  const frame=shape??(f.ratio*width/height>1.3?'wide':'soft');
  const aspect=frame==='wide'?1.85:1;
  const w=Math.min(1,f.ratio/aspect),h=Math.min(1,aspect/f.ratio);
  const z=clamp(Math.min(.92/(w*width),.90/(h*height)),.4,2.4);
  // A circle's corners would otherwise clip a square mark.
  const zoom=Math.round(100*(frame==='round'?Math.min(z,.95/Math.hypot(w*width,h*height)):z));
  const x=Math.round(clamp((.5-(f.left+f.right)/2)*w*zoom,-60,60));
  const y=Math.round(clamp((.5-(f.top+f.bottom)/2)*h*zoom,-60,60));
  return {shape:frame,zoom:clamp(zoom,40,240),x,y,size:frame==='wide'?96:88};
}

export function needsDarkBackdrop(pixels:Uint8ClampedArray) {
  let clear=0, ink=0, bright=0;
  for(let i=0;i<pixels.length;i+=4) {
    if(pixels[i+3]<32)clear++;
    if(pixels[i+3]<128)continue;
    ink++;
    if(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]>216)bright++;
  }
  return clear>pixels.length/4*.08 && !!ink && bright/ink>.85;
}

// Read the already displayed image. Older remote assets may disallow canvas reads.
export function logoNeedsDarkBackdrop(image:HTMLImageElement) {
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
  const ctx=canvas.getContext('2d');if(!ctx)return false;
  try {
    ctx.drawImage(image,0,0,32,32);
    return needsDarkBackdrop(ctx.getImageData(0,0,32,32).data);
  } catch {return false;}
}
