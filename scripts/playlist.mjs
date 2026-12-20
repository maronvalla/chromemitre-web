import https from 'node:https'
import fs from 'node:fs'

const FOLDER=process.env.DRIVE_FOLDER||'1Zl8fFGkiwjMqXtPv0EJms63h4_tUvFkX'
const FILE=new URL('../playlist.json',import.meta.url)
const unesc=s=>s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(m,e)=>{const x=e.toLowerCase();if(x==='amp')return '&';if(x==='lt')return '<';if(x==='gt')return '>';if(x==='quot')return '"';if(x==='apos')return "'";return String.fromCodePoint(x[0]==='#x'?parseInt(x.slice(2),16):parseInt(x.slice(1),10))}).replace(/<[^>]*>/g,'').trim()
const get=u=>new Promise((res,rej)=>{const q=https.get(u,{headers:{'User-Agent':'Mozilla/5.0 ChromeMitre-playlist'}},r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>r.statusCode===200?res(d):rej(new Error('HTTP '+r.statusCode)))});q.setTimeout(20000,()=>q.destroy(new Error('timeout')));q.on('error',rej)})

const html=await get('https://drive.google.com/embeddedfolderview?id='+encodeURIComponent(FOLDER))
const videos=[]
for(const part of html.split('<div class="flip-entry" id="entry-').slice(1)){
  const id=part.slice(0,part.indexOf('"')),tm=/<div class="flip-entry-title">([\s\S]*?)<\/div>/.exec(part),mm=/drive-thirdparty\.googleusercontent\.com\/\d+\/type\/([^"]+)/.exec(part)
  if(!tm||!/^[A-Za-z0-9_-]{10,}$/.test(id))continue
  const name=unesc(tm[1]),mime=mm?mm[1]:'',ext=(name.split('.').pop()||'').toLowerCase()
  if(!['mp4','m4v','webm'].includes(ext)||(mime&&!/^video\//i.test(mime)))continue
  videos.push({name:name.replace(/\.[^.]+$/,'').slice(0,48)||'Video',id,url:'https://drive.usercontent.google.com/download?id='+encodeURIComponent(id)+'&export=download&confirm=t'})
}
videos.sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true,sensitivity:'base'}))
if(videos.length>24){console.log('la carpeta supera 24 videos: no toco playlist.json');process.exit(0)}
if(!videos.length){console.log('carpeta sin videos: no toco playlist.json');process.exit(0)}
const prev=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):null
if(prev&&JSON.stringify(prev.videos)===JSON.stringify(videos)){console.log('sin cambios: '+videos.length+' videos');process.exit(0)}
fs.writeFileSync(FILE,JSON.stringify({updated:new Date().toISOString(),folder:FOLDER,videos},null,1)+'\n')
console.log('playlist.json: '+videos.length+' video(s)')