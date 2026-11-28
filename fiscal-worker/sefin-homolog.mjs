import {request} from 'node:https';
import {gzipSync,gunzipSync} from 'node:zlib';
const BASE='https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional';
const LIMIT=8*1024*1024;
function call(method,path,credentials,body){return new Promise((resolve,reject)=>{
 const url=new URL(BASE+path); if(url.hostname!=='sefin.producaorestrita.nfse.gov.br')return reject(Error('HOST'));
 const req=request(url,{method,key:credentials.key,cert:credentials.cert,rejectUnauthorized:true,minVersion:'TLSv1.2',ALPNProtocols:['http/1.1'],agent:false,headers:{accept:'application/json',...(body?{'content-type':'application/json','content-length':Buffer.byteLength(body)}:{})}},res=>{
  console.log('SEFIN_TLS: '+(res.socket?.authorized?'SERVIDOR_VALIDADO':'NAO_CONFIRMADO')); console.log('SEFIN_HTTP_VERSION: '+res.httpVersion); const chunks=[];let size=0;res.on('data',b=>{size+=b.length;if(size>LIMIT){res.destroy(Error('LIMIT'));return;}chunks.push(b)});res.on('error',reject);res.on('end',()=>{let json=null;try{json=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{} resolve({status:res.statusCode,json})});
 });const timer=setTimeout(()=>req.destroy(Error('TIMEOUT')),30000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end(body);
})}
function errorCodes(json){return [json?.erro,json?.Erro,...(Array.isArray(json?.erros)?json.erros:[]),...(Array.isArray(json?.alertas)?json.alertas:[])].map(e=>e?.Codigo??e?.codigo).filter(c=>typeof c==='string'&&/^[A-Z][0-9]{2,8}$/.test(c));}
function codes(json){console.log('SEFIN_JSON: '+(json?'SIM':'NAO'));for(const e of [json?.erro,json?.Erro,...(Array.isArray(json?.erros)?json.erros:[]),...(Array.isArray(json?.alertas)?json.alertas:[])]){const c=e?.Codigo??e?.codigo;if(typeof c==='string'&&/^[A-Z][0-9]{2,8}$/.test(c))console.log('SEFIN_CODIGO: '+c)}}
// Accept only the explicit restricted environment, numeric or textual.
function ambiente(json){const v=json?.tipoAmbiente;return v===2||v==='2'?'RESTRITO':v===undefined?'AUSENTE':v===1||v==='1'?'PRODUCAO':'INVALIDO';}
export function consultaLiberada(head,get){return head.status===404&&get.status===404&&errorCodes(get.json).includes('E2404')&&['RESTRITO','AUSENTE'].includes(ambiente(get.json));}
export async function transmitir({xml,id,credentials}){
 if(!/^DPS\d{42}$/.test(id))throw Error('ID');
 if(!/<tpAmb>2<\/tpAmb>/.test(xml.toString('utf8')))throw Error('AMBIENTE');
 const raw=xml.toString('utf8');
 if(!raw.includes('Id="'+id+'"'))throw Error('ID_XML');
 console.log('SEFIN_ID_XML: OK');
 console.log('SEFIN_ID_TAMANHO: '+id.length);
 console.log('SEFIN_ID_COMPONENTES: 7/1/14/5/15');
 console.log('SEFIN_ID_TIPO_INSCRICAO: '+id[10]);
 if(!/^[12]$/.test(id[10]))throw Error('ID_TIPO');
 const idConsulta=id.slice(3);
 console.log('SEFIN_ID_CONSULTA_TAMANHO: '+idConsulta.length);
 const path='/dps/'+idConsulta;
 const pre=await call('HEAD',path,credentials);console.log('SEFIN_HEAD_HTTP: '+pre.status);
 const old=await call('GET',path,credentials);console.log('SEFIN_GET_HTTP: '+old.status);codes(old.json);
 const amb=ambiente(old.json);console.log('SEFIN_AMBIENTE_RETORNO: '+(amb==='RESTRITO'?'2':amb));console.log('SEFIN_AMBIENTE_VALIDACAO: '+(amb==='RESTRITO'?'OK':amb==='AUSENTE'?'AUSENTE_HOST_E_XML_RESTRITOS':'FALHA'));
 if(pre.status===200||old.status===200){
  if(old.status===200&&/^\d{50}$/.test(old.json?.chaveAcesso??'')&&ambiente(old.json)==='RESTRITO'){console.log('SEFIN_DPS_JA_PROCESSADA: SIM');return;}
  throw Error('CONSULTA_EXISTENTE');
 }
 if(!consultaLiberada(pre,old)){console.log('SEFIN_ENVIO: BLOQUEADO_CONSULTA');throw Error('CONSULTA');}
 console.log('SEFIN_DUPLICIDADE: NAO_LOCALIZADA');
 const zipped=gzipSync(xml);if(!gunzipSync(zipped).equals(xml))throw Error('GZIP');console.log('GZIP_BASE64: OK');
 console.log('SEFIN_ETAPA: POST');
 let result;try{result=await call('POST','/nfse',credentials,JSON.stringify({dpsXmlGZipB64:zipped.toString('base64')}));}catch{console.log('SEFIN_ENVIO: RESULTADO_INDETERMINADO_CONSULTAR_ANTES_DE_REPETIR');throw Error('POST');}
 console.log('SEFIN_POST_HTTP: '+result.status);codes(result.json);
 if(result.status>=200&&result.status<300&&ambiente(result.json)==='RESTRITO'&&/^\d{50}$/.test(result.json?.chaveAcesso??'')&&typeof result.json?.nfseXmlGZipB64==='string'){
  const nfse=gunzipSync(Buffer.from(result.json.nfseXmlGZipB64,'base64'),{maxOutputLength:LIMIT});if(!nfse.length)throw Error('RETORNO');console.log('SEFIN_AUTORIZACAO: RETORNO_RECEBIDO');return;
 }
 console.log('SEFIN_ENVIO: NAO_CONFIRMADO');throw Error('RETORNO');
}
