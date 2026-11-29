import {request} from 'node:https';
const HOST='adn.producaorestrita.nfse.gov.br';
export function resumo(json){
 const out={}; const allowed=['aderenteEmissorNacional','situacaoEmissaoPadraoContribuintesRFB','permiteAproveitamentoDeCreditos'];
 function walk(o,depth=0){if(!o||typeof o!=='object'||depth>4)return;for(const [k,v] of Object.entries(o)){if(allowed.includes(k)&&(typeof v==='boolean'||Number.isInteger(v)&&v>=0&&v<=10))out[k]=v;else if(typeof v==='object')walk(v,depth+1);}}
 walk(json);return out;
}
export function consultaMunicipal(credentials,path){return new Promise((resolve,reject)=>{
 if(!['/parametrizacao/4202008/convenio','/parametros_municipais/4202008/convenio'].includes(path))return reject(Error('ROTA'));
 const req=request({hostname:HOST,path,method:'GET',key:credentials.key,cert:credentials.cert,rejectUnauthorized:true,minVersion:'TLSv1.2',ALPNProtocols:['http/1.1'],agent:false,headers:{accept:'application/json'}},res=>{let size=0;const chunks=[];res.on('data',b=>{size+=b.length;if(size>1024*1024)res.destroy(Error('LIMIT'));else chunks.push(b)});res.on('error',reject);res.on('end',()=>{let json;try{json=JSON.parse(Buffer.concat(chunks))}catch{}resolve({status:res.statusCode,json});});});const timer=setTimeout(()=>req.destroy(Error('TIMEOUT')),20000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
 });}
export async function diagnosticar(credentials,call=consultaMunicipal){
 console.log('DIAG_MUNICIPIO: 4202008');
 try{let r=await call(credentials,'/parametrizacao/4202008/convenio');console.log('DIAG_CONVENIO_HTTP: '+r.status);if(r.status===404){r=await call(credentials,'/parametros_municipais/4202008/convenio');console.log('DIAG_CONVENIO_LEGADO_HTTP: '+r.status);}if(r.status>=200&&r.status<300&&r.json){console.log('DIAG_CONVENIO_JSON: SIM');for(const [k,v] of Object.entries(resumo(r.json)))console.log('DIAG_PARAM_'+k+': '+v);}else console.log('DIAG_CONVENIO: INCONCLUSIVO');}catch{console.log('DIAG_CONVENIO: FALHA_COMUNICACAO');}
 console.log('DIAG_CNC_INDIVIDUAL: NAO_IMPLEMENTADO_ROTA_PERMISSAO_NAO_CONFIRMADAS');
 console.log('DIAG_REGIME_EXTERNO: NAO_CONFIRMADO');
}
