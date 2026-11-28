import {request} from 'node:https';
import {gzipSync,gunzipSync} from 'node:zlib';
const BASE='https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional';
const LIMIT=8*1024*1024;
function call(method,path,credentials,body){return new Promise((resolve,reject)=>{
 const url=new URL(BASE+path); if(url.hostname!=='sefin.producaorestrita.nfse.gov.br')return reject(Error('HOST'));
 const req=request(url,{method,key:credentials.key,cert:credentials.cert,rejectUnauthorized:true,minVersion:'TLSv1.2',ALPNProtocols:['http/1.1'],agent:false,headers:{accept:'application/json',...(body?{'content-type':'application/json','content-length':Buffer.byteLength(body)}:{})}},res=>{
  const chunks=[];let size=0;res.on('data',b=>{size+=b.length;if(size>LIMIT){res.destroy(Error('LIMIT'));return;}chunks.push(b)});res.on('error',reject);res.on('end',()=>{let json=null;try{json=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{} resolve({status:res.statusCode,json})});
 });const timer=setTimeout(()=>req.destroy(Error('TIMEOUT')),30000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end(body);
})}
function codes(json){for(const e of [...(Array.isArray(json?.erros)?json.erros:[]),...(Array.isArray(json?.alertas)?json.alertas:[])]){const c=e?.Codigo??e?.codigo;if(typeof c==='string'&&/^[A-Z][0-9]{2,8}$/.test(c))console.log('SEFIN_CODIGO: '+c)}}
export async function transmitir({xml,id,credentials}){
 if(!/^DPS\d{42}$/.test(id))throw Error('ID');
 if(!/<tpAmb>2<\/tpAmb>/.test(xml.toString('utf8')))throw Error('AMBIENTE');
 const path='/dps/'+id;
 const pre=await call('HEAD',path,credentials);console.log('SEFIN_HEAD_HTTP: '+pre.status);
 if(pre.status===200){const old=await call('GET',path,credentials);console.log('SEFIN_CONSULTA_HTTP: '+old.status);if(old.status===200&&/^\d{50}$/.test(old.json?.chaveAcesso??'')){console.log('SEFIN_DPS_JA_PROCESSADA: SIM');return;}throw Error('CONSULTA_EXISTENTE');}
 if(pre.status!==404){console.log('SEFIN_ENVIO: BLOQUEADO_CONSULTA');throw Error('CONSULTA');}
 const zipped=gzipSync(xml);if(!gunzipSync(zipped).equals(xml))throw Error('GZIP');console.log('GZIP_BASE64: OK');
 let result;try{result=await call('POST','/nfse',credentials,JSON.stringify({dpsXmlGZipB64:zipped.toString('base64')}));}catch{console.log('SEFIN_ENVIO: RESULTADO_INDETERMINADO_CONSULTAR_ANTES_DE_REPETIR');throw Error('POST');}
 console.log('SEFIN_POST_HTTP: '+result.status);codes(result.json);
 if(result.status>=200&&result.status<300&&/^\d{50}$/.test(result.json?.chaveAcesso??'')&&typeof result.json?.nfseXmlGZipB64==='string'){
  const nfse=gunzipSync(Buffer.from(result.json.nfseXmlGZipB64,'base64'),{maxOutputLength:LIMIT});if(!nfse.length)throw Error('RETORNO');console.log('SEFIN_AUTORIZACAO: RETORNO_RECEBIDO');return;
 }
 console.log('SEFIN_ENVIO: NAO_CONFIRMADO');throw Error('RETORNO');
}
