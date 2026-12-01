/* Generate the landing atlas from the bundled Natural Earth coastlines. Run from the repo root. */
const fs = require('node:fs');
const sharp = require('sharp');
const width = 2048, height = 1024;
const output = 'public/world-explorer/landing/';
const {features} = JSON.parse(fs.readFileSync('public/world-explorer/atlas-world.json','utf8'));
const polygons = features.flatMap(({geometry}) => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);
const paths = polygons.map(polygon => polygon.map(ring => ring.map(([lng,lat],i) =>
  (i?'L':'M')+((lng+180)*width/360).toFixed(1)+' '+((90-lat)*height/180).toFixed(1)).join('')+'Z').join(''));
const raster = (style) => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'">'+
  paths.map(path=>'<path d="'+path+'" '+style+' fill-rule="evenodd"/>').join('')+'</svg>');
const clamp = x => Math.max(0,Math.min(1,x));
const smooth = x => (x=clamp(x),x*x*(3-2*x));
function hash(x,y){let n=Math.imul(x,374761393)+Math.imul(y,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
const lerp=(a,b,t)=>a+(b-a)*t;
function noise(x,y){
  const a=Math.floor(x),b=Math.floor(y),u=smooth(x-a),v=smooth(y-b);
  return lerp(lerp(hash(a,b),hash(a+1,b),u),lerp(hash(a,b+1),hash(a+1,b+1),u),v);
}
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const zones=[
  // stylised biome belts, blended across political borders
  [12,24,43,13,[239,195,101]], [45,24,18,13,[239,192,100]], [23,-23,13,10,[206,175,89]],
  [133,-25,22,16,[222,157,82]], [-111,34,17,11,[205,157,87]], [-69,-23,7,16,[221,174,100]],
  [92,42,20,11,[212,183,107]],[-60,-5,25,15,[42,139,87]], [23,-2,17,10,[41,145,87]],
  [108,6,32,20,[46,150,96]], [82,32,15,5,[186,183,148]], [-72,-18,4,33,[162,152,104]],
  [11,46,9,4,[179,186,143]], [-42,74,21,14,[225,240,235]]
];
async function build(){
  const mask=await sharp(raster('fill="white"')).ensureAlpha().extractChannel(3).raw().toBuffer();
  const shore=await sharp(mask,{raw:{width,height,channels:1}}).blur(7).greyscale().raw().toBuffer();
  const borders=await sharp(raster('fill="none" stroke="white" stroke-width="1.1"')).ensureAlpha().extractChannel(3).raw().toBuffer();
  const pixels=Buffer.alloc(width*height*3);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,lon=x/width*360-180,lat=90-y/height*180;
    const detail=noise(x/19,y/16)*.54+noise(x/8,y/8)*.28+noise(x/3,y/3)*.18;
    const sea=mix([14,67,139],[38,145,186],clamp(shore[i]/182+detail*.19));
    let col=sea;
    if(mask[i]){
      let land=mix([129,183,94],[64,148,89],clamp(Math.abs(lat-32)/34));
      for(const [cx,cy,rx,ry,tint] of zones){
        const dist=((lon-cx)/rx)**2+((lat-cy)/ry)**2;
        land=mix(land,tint,smooth((1.16-dist+(detail-.5)*.55)*2));
      }
      const frost=smooth((Math.abs(lat)-65+(detail-.45)*8)/12);
      land=mix(land,[221,238,238],lat < -60?1:frost);
      const contour=noise(x/65+2*noise(x/28,y/22),y/39)*.65+detail*.35;
      const shade=.87+contour*.2+detail*.09;
      land=land.map(v=>v*shade);
      land=mix(land,[227,224,165],borders[i]/255*.27);
      col=mix(sea,land,mask[i]/255);
    }
    for(let k=0;k<3;k++)pixels[i*3+k]=Math.min(255,col[k]);
  }
  await sharp(pixels,{raw:{width,height,channels:3}}).webp({quality:90}).toFile(output+'terrain.webp');
  const cw=1024,ch=512,cloud=Buffer.alloc(cw*ch*4);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
    const i=(y*cw+x)*4;
    const wave=y+12*Math.sin(x*.014)+7*Math.sin(x*.033+y*.06);
    const n=noise(x/57,wave/9)*.57+noise(x/22,wave/4)*.28+noise(x/9,y/3)*.15;
    cloud[i]=246;cloud[i+1]=248;cloud[i+2]=255;cloud[i+3]=Math.round(smooth((n-.57)*3.9)*125);
  }
  await sharp(cloud,{raw:{width:cw,height:ch,channels:4}}).webp({quality:79,alphaQuality:88}).toFile(output+'clouds.webp');
}
build().catch(e=>{console.error(e);process.exitCode=1});
