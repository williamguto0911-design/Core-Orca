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
export function descricaoSegura(msg){
 if(typeof msg!=='string')return 'AUSENTE';
 const allowed=new Set('o a os as um uma de do da dos das em no na nos nas ao aos para por pelo pela e ou que se com sem nao deve devera pode ser estar esta esta cadastrado cadastrada cadastro nacional contribuinte contribuintes municipio municipal municipios emitente emissor prestador servico servicos cnpj cpf mei microempreendedor individual inscricao federal informado informada correspondente pertence pertencente localizado localizada encontrado encontrada existe existente habilitado habilitada autorizado autorizada ativo ativa optante simples regime tributario diferente divergente invalido invalida obrigatorio obrigatoria permitido permitida somente ambiente homologacao producao restrita dps nfse codigo possui possuir consta constar vinculado vinculada vinculo estabelecimento domicilio fiscal situacao regular irregular data competencia emissao identificado identificada identificacao igual incorreto incorreta nao consta'.split(' '));
 return msg.slice(0,500).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z]+|[0-9]+|[^\s]/g)?.map(t=>allowed.has(t)?t:'[omitido]').join(' ')||'VAZIA';
}
export function municipioHomologValido(id,raw){return id.slice(3,10)==='4208302' && /<cLocEmi>4208302<\/cLocEmi>/.test(raw);}
export async function transmitir({xml,id,credentials, somenteConsulta=false}){
 if(!/^DPS\d{42}$/.test(id))throw Error('ID');
 if(!/<tpAmb>2<\/tpAmb>/.test(xml.toString('utf8')))throw Error('AMBIENTE');
 const raw=xml.toString('utf8');
 if(!raw.includes('Id="'+id+'"'))throw Error('ID_XML');
 if(!municipioHomologValido(id,raw))throw Error('MUNICIPIO');
 console.log('SEFIN_MUNICIPIO_EMISSOR: 4208302');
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
 diagnostico(old.json,consultaNegativa(pre,old));
 if(pre.status===200||old.status===200){
  if(old.status===200&&/^\d{50}$/.test(old.json?.chaveAcesso??'')&&ambiente(old.json)==='RESTRITO'){console.log('SEFIN_DPS_JA_PROCESSADA: SIM');const recovered=await call('GET','/nfse/'+old.json.chaveAcesso,credentials);return extrairNota(recovered,old.json.chaveAcesso);}
  throw Error('CONSULTA_EXISTENTE');
 }
 if(!consultaLiberada(pre,old)){console.log('SEFIN_ENVIO: BLOQUEADO_CONSULTA');throw Error('CONSULTA');}
 console.log('SEFIN_DUPLICIDADE: NAO_LOCALIZADA');if(somenteConsulta)throw Error('NOTA_NAO_LOCALIZADA');
 const zipped=gzipSync(xml);if(!gunzipSync(zipped).equals(xml))throw Error('GZIP');console.log('GZIP_BASE64: OK');
 console.log('SEFIN_ETAPA: POST');
 let result;try{result=await call('POST','/nfse',credentials,JSON.stringify({dpsXmlGZipB64:zipped.toString('base64')}));}catch{console.log('SEFIN_ENVIO: RESULTADO_INDETERMINADO_CONSULTAR_ANTES_DE_REPETIR');throw Error('POST');}
 console.log('SEFIN_POST_HTTP: '+result.status);codes(result.json);diagnostico(result.json);
 for(const e of [result.json?.erro,result.json?.Erro,...(Array.isArray(result.json?.erros)?result.json.erros:[])]){
  const c=e?.Codigo??e?.codigo; if(c!=='E0041')continue;
  const msg=e?.Descricao??e?.descricao??e?.Mensagem??e?.mensagem;
  console.log('SEFIN_E0041_DESCRICAO_PRESENTE: '+(typeof msg==='string'&&msg.length?'SIM':'NAO'));
  if(typeof msg==='string'){console.log('SEFIN_E0041_DESCRICAO_SEGURA: '+descricaoSegura(msg));const safe=msg.replace(/[\p{N}]/gu,'*').replace(/[\r\n\t]/g,' ').replace(/[<>]/g,'').slice(0,500); /* Do not log arbitrary server text: only fixed rule vocabulary. */ console.log('SEFIN_E0041_DESCRICAO_TAMANHO: '+safe.length);const n=msg.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); for(const word of ['municipio','emitente','cnpj','mei','cadastro','assinatura','certificado'])if(n.includes(word))console.log('SEFIN_E0041_TERMO: '+word.toUpperCase());}
 }
 if(autorizacaoRecebida(result)){
  const nota=extrairNota(result);console.log('SEFIN_AUTORIZACAO: RETORNO_RECEBIDO');return nota;
 }
 console.log('SEFIN_POST_CHAVE_PRESENTE: '+(/^\d{50}$/.test(result.json?.chaveAcesso??'')?'SIM':'NAO'));
 console.log('SEFIN_POST_XML_PRESENTE: '+(typeof result.json?.nfseXmlGZipB64==='string'?'SIM':'NAO'));
 console.log('SEFIN_ENVIO: NAO_CONFIRMADO_CONSULTAR_ANTES_DE_REPETIR');throw Error('RETORNO');
}

export function extrairNota(result,esperada){
 if(!autorizacaoRecebida(result))throw Error('RETORNO');
 const chave=result.json.chaveAcesso;if(esperada&&chave!==esperada)throw Error('RETORNO');
 const xml=gunzipSync(Buffer.from(result.json.nfseXmlGZipB64,'base64'),{maxOutputLength:LIMIT}).toString('utf8');
 if(!xml.trim()||!/<(?:\w+:)?NFSe(?:\s|>)/.test(xml)||!xml.includes('NFS'+chave))throw Error('RETORNO');
 return {chave,xml};
}
