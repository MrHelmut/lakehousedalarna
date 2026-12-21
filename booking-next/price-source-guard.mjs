import {createHash} from 'node:crypto';
const sources=['pricing-data.js','booking.js'];
export const sourceHash=value=>createHash('sha256').update(value.replace(/\r\n/g,'\n').trimEnd(),'utf8').digest('hex');
export function makePriceSourceGuard({hashes,fetcher=fetch}){
 if(!hashes||Object.keys(hashes).length!==2||!sources.every(s=>/^[a-f0-9]{64}$/.test(hashes[s]||'')))throw Error('Explicit approved price source hashes required');
 const expected=Object.freeze({...hashes});
 return async()=>{
  await Promise.all(sources.map(async name=>{
   const r=await fetcher('https://lakehousedalarna.com/'+name,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'text/javascript,application/javascript'}});
   if(!r.ok||r.headers?.get?.('content-length')&&Number(r.headers.get('content-length'))>200000)throw Error('Price source not verified');
   const reader=r.body?.getReader?.();if(!reader)throw Error('Price source not verified');
   const chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>200000)throw Error('Price source exceeds limit');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
   const body=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));if(sourceHash(body)!==expected[name])throw Error('Price source changed; use ordinary enquiry');
  }));
 };
}
