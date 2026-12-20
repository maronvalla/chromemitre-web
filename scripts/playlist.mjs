import https from 'node:https'
import fs from 'node:fs'

const FOLDER=process.env.DRIVE_FOLDER||'1Zl8fFGkiwjMqXtPv0EJms63h4_tUvFkX'
const HERE=new URL('..',import.meta.url)
const LIST=new URL('playlist.json',HERE),MEDIA=new URL('media/',HERE),MAX=80*1048576
const unesc=s=>s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(m,e)=>{const x=e.toLowerCase();if(x==='amp')return '&';if(x==='lt')return '<';if(x==='gt')return '>';if(x==='quot')return '"';if(x==='apos')return "'";return String.fromCodePoint(x[0]==='#x'?parseInt(x.slice(2),16):parseInt(x.slice(1),10))}).replace(/<[^>]*>/g,'').trim()
const request=(u,method='GET')=>new Promise((res,rej)=>{const q=https.request(u,{method,headers:{'User-Agent':'Mozilla/5.0 ChromeMitre-playlist'}},r=>res({status:r.statusCode,headers:r.headers,stream:r}));q.setTimeout(60000,()=>q.destroy(new Error('timeout')));q.on('error',rej);q.end()})
function readAll(s,bin){return new Promise((res,rej)=>{const c=[];s.on('data',x=>c.push(x));s.on('end',()=>res(bin?Buffer.concat(c):Buffer.concat(c).toString('utf8')));s.on('error',rej)})}
async function download(u){
  const {status,headers,stream}=await request(u)
  if(status!==200)throw new Error('HTTP '+status)
  const ct=headers['content-type']||''
  if(!/^video\//i.test(ct))throw new Error('content-type '+ct)
  const chunks=[];let n=0
  await new Promise((res,rej)=>{stream.on('data',c=>{n+=c.length;if(n>MAX){stream.destroy();rej(new Error('archivo supera 80 MB'))}else chunks.push(c)});stream.on('end',res);stream.on('error',rej)})
  return {buf:Buffer.concat(chunks),etag:headers.etag||''}
}
const mp4Seconds=b=>{const p=b.indexOf('mvhd');if(p<0||p+24>b.length)return 0;let ts,dur;if(b[p+4]===1){if(p+36>b.length)return 0;ts=b.readUInt32BE(p+24);dur=Number(b.readBigUInt64BE(p+28))}else{ts=b.readUInt32BE(p+16);dur=b.readUInt32BE(p+20)}return ts&&dur&&dur!==0xFFFFFFFF?dur/ts:0}
const webmSeconds=b=>{const p=b.indexOf(Buffer.from([0x44,0x89,0x88]));if(p<0||p+11>b.length)return 0;const d=b.readDoubleBE(p+3);return d>0&&d<1e9?d/1000:0}
const magic=(b,ext)=>ext==='webm'?(b[0]===0x1a&&b[1]===0x45&&b[2]===0xdf&&b[3]===0xa3):b.toString('latin1',4,8)==='ftyp'

const htmlReq=await request('https://drive.google.com/embeddedfolderview?id='+encodeURIComponent(FOLDER))
if(htmlReq.status!==200)throw new Error('carpeta HTTP '+htmlReq.status)
const html=await readAll(htmlReq.stream)
const found=[]
for(const part of html.split('<div class="flip-entry" id="entry-').slice(1)){
  const id=part.slice(0,part.indexOf('"')),tm=/<div class="flip-entry-title">([\s\S]*?)<\/div>/.exec(part),mm=/drive-thirdparty\.googleusercontent\.com\/\d+\/type\/([^"]+)/.exec(part)
  if(!tm||!/^[A-Za-z0-9_-]{10,}$/.test(id))continue
  const name=unesc(tm[1]),mime=mm?mm[1]:'',ext=(name.split('.').pop()||'').toLowerCase()
  if(!['mp4','m4v','webm'].includes(ext)||(mime&&!/^video\//i.test(mime)))continue
  found.push({name:name.replace(/\.[^.]+$/,'').slice(0,48)||'Video',id,ext,url:'https://drive.usercontent.google.com/download?id='+encodeURIComponent(id)+'&export=download&confirm=t'})
}
found.sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true,sensitivity:'base'}))
if(!found.length){console.log('carpeta sin videos: no toco playlist.json');process.exit(0)}
if(found.length>24){console.log('la carpeta supera 24 videos: no toco playlist.json');process.exit(0)}
fs.mkdirSync(MEDIA,{recursive:true})
const videos=[]
for(const it of found){
  const file=new URL(it.id+'.'+it.ext,MEDIA)
  try{
    const head=await request(it.url,'HEAD'),len=+head.headers['content-length']||0;head.stream.resume()
    let buf=null
    if(fs.existsSync(file)&&(!len||fs.statSync(file).size===len)){
      buf=fs.readFileSync(file);console.log('igual: '+it.name)
    }else{
      const d=await download(it.url);buf=d.buf
      if(!magic(buf,it.ext)||buf.length<16)throw new Error('no es un video valido')
      fs.writeFileSync(file,buf)
      console.log('bajo: '+it.name+' ('+(buf.length/1048576).toFixed(1)+' MB)')
    }
    const sec=it.ext==='webm'?webmSeconds(buf):mp4Seconds(buf)
    videos.push({name:it.name,id:it.id,seconds:sec>0?Math.min(3600,Math.max(3,Math.ceil(sec))):600,file:'media/'+it.id+'.'+it.ext,url:it.url})
  }catch(e){console.log('fallo '+it.name+': '+e.message);videos.push({name:it.name,id:it.id,seconds:600,url:it.url})}
}
const keep=new Set(videos.map(x=>x.file).filter(Boolean).map(p=>p.replace(/^media\//,'')))
for(const f of fs.readdirSync(MEDIA)){
  if(!keep.has(f))fs.rmSync(new URL(f,MEDIA),{force:true})
}
const prev=fs.existsSync(LIST)?JSON.parse(fs.readFileSync(LIST,'utf8')):null
if(prev&&JSON.stringify(prev.videos)===JSON.stringify(videos)){console.log('sin cambios en playlist.json: '+videos.length+' video(s)');process.exit(0)}
fs.writeFileSync(LIST,JSON.stringify({updated:new Date().toISOString(),folder:FOLDER,videos},null,1)+'\n')
console.log('playlist.json: '+videos.length+' video(s)')