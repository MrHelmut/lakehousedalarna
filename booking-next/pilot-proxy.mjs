// Private Cloud Shell web preview. The browser never receives an IAM or pilot token.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
const project='lake-house-dalarna-cleaning';
const port=Number(process.env.PORT||8080), origin=process.env.PILOT_ORIGIN, upstream=process.env.PILOT_API_URL;
if(!/^https:\/\/[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.cloudshell\.dev$/.test(origin||'')||!/^https:\/\/booking-next-private-test-api-[a-z0-9-]+\.(?:a|europe-north1)\.run\.app$/.test(upstream||'')||!Number.isInteger(port)||port<1024||port>65535)throw Error('Explicit private Cloud Shell origin and named Cloud Run test URL required');
const token=execFileSync('gcloud',['secrets','versions','access','latest','--secret=booking-next-test-pilot-token','--project='+project],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
if(!/^[a-f0-9]{64}$/.test(token))throw Error('Invalid pilot secret');
const page=await readFile(new URL('./pilot.html',import.meta.url));
const script=await readFile(new URL('./pilot-ui.mjs',import.meta.url));
const routes=new Set(['/quote','/start','/owner/requests','/owner/approve','/owner/decline','/owner/reconcile','/owner/mail-status','/owner/send-test-confirmation']);
const send=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));};
let identity,identityUntil=0;
function authorization(){if(Date.now()>=identityUntil){identity=execFileSync('gcloud',['auth','print-identity-token'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();if(!/^ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(identity))throw Error('IAM authorization unavailable');identityUntil=Date.now()+5*60000;}return 'Bearer '+identity;}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(req.method==='GET'&&['/','/checkout-return','/checkout-cancel'].includes(path)){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(page);return;}
  if(req.method==='GET'&&path==='/pilot-ui.mjs'){res.setHeader('Content-Type','text/javascript; charset=utf-8');res.end(script);return;}
  if(req.method!=='POST'||!routes.has(path))return send(res,404,{error:'Not found'});
  if(req.headers.origin!==origin||!String(req.headers['content-type']||'').startsWith('application/json'))return send(res,403,{error:'Private preview origin required'});
  try{
    let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>32768)return send(res,413,{error:'Too large'});chunks.push(chunk);}
    const response=await fetch(upstream+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),headers:{'Content-Type':'application/json',Authorization:authorization(),'x-booking-pilot-token':token},body:Buffer.concat(chunks)});
    if(!response.headers.get('content-type')?.includes('application/json'))return send(res,503,{error:'Private API not available'});
    send(res,response.status,await response.json());
  }catch{send(res,503,{error:'Private test API unavailable'});}
}).listen(port,'0.0.0.0',()=>console.log('Authenticated Cloud Shell preview: '+origin));
