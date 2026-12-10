'use strict';
const {createHmac,randomBytes,timingSafeEqual}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const COOKIE='__Host-ipo-session';
const TTL=8*60*60;
const files=new Set(['scheduler.html','scheduler.css','scheduler-entry.css','scheduler-engine.js','scheduler-draft.js','scheduler-rule-revision.js','scheduler-prospectus-revision.js','scheduler-feedback-revision.js','scheduler-feedback-batch2.js','scheduler-prospectus-grouping.js','scheduler-meeting-cycle.js','scheduler-flexible-planning.js','scheduler-public-holidays.js','cloud-config.js','scheduler-cloud-library.js','scheduler-execution-revision.js','scheduler-event-responsibilities.js','scheduler-financial-planning.js','scheduler-app.js']);
const attempts=new Map();
const load=file=>readFileSync(resolve(__dirname,'..',file),'utf8');
const digest=(key,value)=>createHmac('sha256',key).update(value).digest('hex');
const equal=(a,b)=>typeof b==='string'&&/^[0-9a-f]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
const noCache={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'};
const response=(res,status,body='',headers={})=>{res.writeHead(status,{...noCache,...headers});res.end(body);};
const html={'Content-Type':'text/html; charset=UTF-8'};
function signIn(message=''){
  const raw=load('scheduler.html'),index=raw.indexOf('</main>');
  return raw.slice(0,index+7)
    .replace('<form id="entry-form">','<form id="entry-form" method="post" action="/api/workspace">')
    .replace('id="entry-name"','id="entry-name" name="name"')
    .replace('id="entry-number"','id="entry-number" name="number"')
    .replace('仅在当前标签页登记，不上传姓名或工号。','姓名和工号仅用于本次登录校验。')
    .replace('</form>',(message?'<p role="alert">'+message+'</p>':'')+'</form>')+'</body></html>';
}
function authenticated(req,key){
  const cookies=(req.headers.cookie||'').split(';').map(c=>c.trim());
  const token=cookies.find(c=>c.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
  const match=/^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(token||'');
  return !!match&&Number(match[1])>Math.floor(Date.now()/1000)&&equal(digest(key,'session:'+match[1]+'.'+match[2]),match[3]);
}
function allowAttempt(req,now){
  const ip=String(req.headers['x-vercel-forwarded-for']||req.socket?.remoteAddress||'unknown');
  for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);
  if(!attempts.has(ip)&&attempts.size>=4096)return false;
  const current=attempts.get(ip)||{count:0,until:now+600000};
  attempts.set(ip,current);return ++current.count<=8;
}
async function bodyParams(req){
  if(!String(req.headers['content-type']).toLowerCase().startsWith('application/x-www-form-urlencoded'))return null;
  if(req.body&&typeof req.body==='object'&&!Buffer.isBuffer(req.body))return new URLSearchParams(req.body);
  if(typeof req.body==='string'||Buffer.isBuffer(req.body))return new URLSearchParams(req.body.toString());
  let body='';for await(const chunk of req){body+=chunk;if(body.length>2048)return null;}return new URLSearchParams(body);
}
module.exports=async function workspace(req,res){
  const url=new URL(req.url,'https://ipo.invalid'),asset=url.searchParams.get('asset')||url.pathname.slice(1);
  const key=process.env.IPO_ENTRY_SIGNING_KEY,expected=process.env.IPO_ENTRY_CREDENTIAL_MAC;
  if(req.method==='POST'){
    if(!['api/workspace','api/workspace.js'].includes(asset))return response(res,405);
    if(!/^[\da-f]{64}$/.test(key||'')||!/^[\da-f]{64}$/.test(expected||''))return response(res,503,signIn('登录暂不可用。'),html);
    if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return response(res,403);
    if(!allowAttempt(req,Date.now()))return response(res,429,signIn('尝试次数过多，请稍后再试。'),{...html,'Retry-After':'600'});
    const form=await bodyParams(req);
    const name=form?.get('name')?.trim(),number=form?.get('number')?.trim();
    if(!(name&&name.length<=80&&/^[0-9]{1,20}$/.test(number||'')&&equal(digest(key,'login:'+JSON.stringify([name,number])),expected)))
      return response(res,401,signIn('姓名或工号不正确。'),html);
    const content=(Math.floor(Date.now()/1000)+TTL)+'.'+randomBytes(16).toString('hex');
    return response(res,303,'',{Location:'/scheduler.html','Set-Cookie':COOKIE+'='+content+'.'+digest(key,'session:'+content)+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+TTL});
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return response(res,405,'',{Allow:'GET, HEAD, POST'});
  if(asset==='scheduler.css'||asset==='scheduler-entry.css')return response(res,200,load(asset),{'Content-Type':'text/css; charset=UTF-8'});
  const page=['','scheduler.html','index.html','api/workspace','api/workspace.js'].includes(asset);
  if(!/^[\da-f]{64}$/.test(key||'')||!authenticated(req,key)){
    return page?response(res,200,signIn(),html):response(res,401,'需要登录。',{'Content-Type':'text/plain; charset=UTF-8'});
  }
  if(page){
    const raw=load('scheduler.html').replace(' class="await-entry"','')
      .replace(/<main id="entry"[\s\S]*?<\/main>/,'').replace(/<script src="scheduler-entry\.js[^"]*"><\/script>/,'');
    return response(res,200,raw,html);
  }
  if(!files.has(asset))return response(res,404);
  return response(res,200,load(asset),{'Content-Type':asset.endsWith('.css')?'text/css; charset=UTF-8':'text/javascript; charset=UTF-8'});
};
