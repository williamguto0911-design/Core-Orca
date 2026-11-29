import {request} from 'node:https';
import {gzipSync,gunzipSync} from 'node:zlib';
const BASE='https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional';
const LIMIT=8*1024*1024;
function call(method,path,credentials,body){return new Promise((resolve,reject)=>{
 if(!['HEAD','GET','POST'].includes(method))return reject(Error('METODO')); const url=new URL(BASE+path); if(url.hostname!=='sefin.producaorestrita.nfse.gov.br')return reject(Error('HOST'));
 const req=request(url,{method,key:credentials.key,cert:credentials.cert,rejectUnauthorized:true,minVersion:'TLSv1.2',ALPNProtocols:['http/1.1'],agent:false,headers:{accept:'application/json',...(body?{'content-type':'application/json','content-length':Buffer.byteLength(body)}:{})}},res=>{
  console.log('SEFIN_TLS: '+(res.socket?.authorized?'SERVIDOR_VALIDADO':'NAO_CONFIRMADO')); console.log('SEFIN_HTTP_VERSION: '+res.httpVersion); const chunks=[];let size=0;res.on('data',b=>{size+=b.length;if(size>LIMIT){res.destroy(Error('LIMIT'));return;}chunks.push(b)});res.on('error',reject);res.on('end',()=>{let json=null;try{json=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{} resolve({status:res.statusCode,json})});
 });const timer=setTimeout(()=>req.destroy(Error('TIMEOUT')),30000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end(body);
})}
function errorCodes(json){return [json?.erro,json?.Erro,...(Array.isArray(json?.erros)?json.erros:[]),...(Array.isArray(json?.alertas)?json.alertas:[])].map(e=>e?.Codigo??e?.codigo).filter(c=>typeof c==='string'&&/^[A-Z][0-9]{2,8}$/.test(c));}
function codes(json){console.log('SEFIN_JSON: '+(json?'SIM':'NAO'));for(const e of [json?.erro,json?.Erro,...(Array.isArray(json?.erros)?json.erros:[]),...(Array.isArray(json?.alertas)?json.alertas:[])]){const c=e?.Codigo??e?.codigo;if(typeof c==='string'&&/^[A-Z][0-9]{2,8}$/.test(c))console.log('SEFIN_CODIGO: '+c)}}
// JSON environment labels are distinct from the XML tpAmb enumeration.
function ambiente(json){
 const v=json?.tipoAmbiente;
 if(v===undefined)return 'AUSENTE';
 if(v===2)return 'RESTRITO'; if(v===1)return 'PRODUCAO';
 if(typeof v!=='string')return 'INVALIDO';
 const n=v.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[ _-]/g,'');
 if(['2','homologacao','producaorestrita'].includes(n))return 'RESTRITO';
 if(['1','producao'].includes(n))return 'PRODUCAO';
 return 'INVALIDO';
}
function diagnostico(json,consultaNegativa=false){
 const v=json?.tipoAmbiente;
 console.log('SEFIN_AMBIENTE_TIPO: '+(v===null?'null':Array.isArray(v)?'array':typeof v));
 // Log only short environment-like labels, never arbitrary JSON or credentials.
 const safe=typeof v==='string'&&v.length<=40&&/^[\p{L} _-]+$/u.test(v)?v:typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=99?String(v):v==='1'||v==='2'?v:v===null?'NULL':v===undefined?'AUSENTE':'OMITIDO';
 console.log('SEFIN_AMBIENTE_VALOR: '+safe);
 const amb=consultaNegativa&&v===0?'ZERO_CONSULTA_NEGATIVA':ambiente(json);console.log('SEFIN_AMBIENTE_RETORNO: '+amb);
 console.log('SEFIN_AMBIENTE_VALIDACAO: '+(['RESTRITO','ZERO_CONSULTA_NEGATIVA'].includes(amb)?'OK':amb==='AUSENTE'?'AUSENTE_HOST_E_XML_RESTRITOS':'FALHA'));
}
function consultaNegativa(head,get){
 const erros=[get.json?.erro,get.json?.Erro,...(Array.isArray(get.json?.erros)?get.json.erros:[])].filter(e=>e!=null);
 return head.status===404&&get.status===404&&erros.length>0&&erros.every(e=>(e?.Codigo??e?.codigo)==='E2404');
}
export function consultaLiberada(head,get){return consultaNegativa(head,get)&&(get.json?.tipoAmbiente===0||['RESTRITO','AUSENTE'].includes(ambiente(get.json)));}
export function autorizacaoRecebida(result){return result.status>=200&&result.status<300&&ambiente(result.json)==='RESTRITO'&&/^\d{50}$/.test(result.json?.chaveAcesso??'')&&typeof result.json?.nfseXmlGZipB64==='string';}
// Only fixed vocabulary is emitted; arbitrary server text and identifiers are masked.

export async function consultar(id,credentials){if(!/^DPS\d{42}$/.test(id))throw Error('ID');const path='/dps/'+id.slice(3);const h=await call('HEAD',path,credentials);const g=await call('GET',path,credentials);console.log('SEFIN_HEAD_HTTP: '+h.status);console.log('SEFIN_GET_HTTP: '+g.status);codes(g.json);return classificar(h,g);}
export function classificar(h,g){if(h.status===200&&g.status===200&&ambiente(g.json)==='RESTRITO'&&/^\d{50}$/.test(g.json?.chaveAcesso??''))return {status:'localizada',chave:g.json.chaveAcesso};if(consultaLiberada(h,g))return {status:'nao_localizada'};return {status:'indeterminada'};}

export async function recuperar(chave,credentials){if(!/^\d{50}$/.test(chave))throw Error('CHAVE');const r=await call('GET','/nfse/'+chave,credentials);if(!autorizacaoRecebida(r)||r.json.chaveAcesso!==chave)throw Error('RETORNO');return gunzipSync(Buffer.from(r.json.nfseXmlGZipB64,'base64'),{maxOutputLength:LIMIT}).toString('utf8');}

export async function emitirRestrita(xml,credentials){
 if(typeof xml!=='string'||Buffer.byteLength(xml)>100000||!xml.includes('<tpAmb>2</tpAmb>'))throw Error('XML');
 const r=await call('POST','/nfse',credentials,JSON.stringify({dpsXmlGZipB64:gzipSync(Buffer.from(xml)).toString('base64')}));
 console.log('SEFIN_POST_HTTP: '+r.status);codes(r.json);
 if(!autorizacaoRecebida(r))throw Error('POST_NAO_CONFIRMADO');
 return {status:'localizada',chave:r.json.chaveAcesso};
}
