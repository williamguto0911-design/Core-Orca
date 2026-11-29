import {createPrivateKey,X509Certificate,randomBytes,sign,verify} from 'node:crypto';
import {createSecureContext} from 'node:tls';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request} from 'node:https';
import {pathToFileURL} from 'node:url';
function credentials(data){const pfx=Buffer.from(data.pfx,'base64');try{for(const legacy of [false,true]){const r=spawnSync('openssl',['pkcs12',...(legacy?['-legacy']:[]),'-nodes','-passin','env:PFX_PASSWORD'],{input:pfx,maxBuffer:4*1024*1024,timeout:10000,env:{PATH:process.env.PATH,PFX_PASSWORD:data.senha}});try{if(r.status!==0)continue;const pem=r.stdout.toString();const keys=pem.match(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC )?PRIVATE KEY-----/g)||[];const certs=pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)||[];if(keys.length!==1)continue;const leaf=certs.find(c=>new X509Certificate(c).checkPrivateKey(createPrivateKey(keys[0])));if(!leaf)continue;const creds={key:keys[0],cert:[leaf,...certs.filter(c=>c!==leaf)].join('\n')};createSecureContext(creds);return {creds,leaf};}finally{r.stdout?.fill(0);r.stderr?.fill(0)}}}finally{pfx.fill(0)}throw Error('CERTIFICADO');}

export function route(municipio,cnpj,number){
 if(!/^\d{7}$/.test(municipio)||!/^\d{14}$/.test(cnpj)||!/^\d{15}$/.test(number))throw Error('ID');
 return 'https://sefin.nfse.gov.br/SefinNacional/dps/'+municipio+'2'+cnpj+'89999'+number;
}
export function classify(h,g){
 if(!h.tls||!g.tls||h.version!=='1.1'||g.version!=='1.1')return 'TLS_NAO_CONFIRMADO';
 const env=g.json?.tipoAmbiente;
 const prod=env===1||typeof env==='string'&&['1','producao','produção'].includes(env.trim().toLowerCase());
 const errors=[g.json?.erro,g.json?.Erro,...(Array.isArray(g.json?.erros)?g.json.erros:[])].filter(Boolean);
 if(h.status===404&&g.status===404&&prod&&errors.length&&errors.every(x=>(x.Codigo??x.codigo)==='E2404'))return 'NEGATIVA_PRODUCAO';
 if(h.status===200&&g.status===200&&prod&&/^\d{50}$/.test(g.json?.chaveAcesso||''))return 'LOCALIZADA_PRODUCAO';
 return 'INDETERMINADA';
}
function readOnly(method,url,creds){return new Promise((resolve,reject)=>{
 if(!['HEAD','GET'].includes(method)||!/^https:\/\/sefin\.nfse\.gov\.br\/SefinNacional\/dps\/\d{42}$/.test(url))return reject(Error('ROTA'));
 const req=request(url,{method,...creds,rejectUnauthorized:true,minVersion:'TLSv1.2',ALPNProtocols:['http/1.1'],agent:false,headers:{accept:'application/json'}},res=>{
 const tls=res.socket.authorized===true,version=res.httpVersion;let size=0;const parts=[];
 res.on('data',b=>{size+=b.length;if(size>1048576)res.destroy(Error('LIMITE'));else parts.push(b)});res.on('error',reject);res.on('end',()=>{let json;try{json=JSON.parse(Buffer.concat(parts))}catch{}resolve({tls,version,status:res.statusCode,json});});
 });const timer=setTimeout(()=>req.destroy(Error('TIMEOUT')),30000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
});}
async function main(){
 const {SUPABASE_URL:url,CORE_ORCA_PRODUCAO_TOKEN:token}=process.env;
 if(!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url||'')||!/^[a-f0-9]{64}$/i.test(token||''))throw Error('CONFIG');
 const endpoint=new URL('/functions/v1/core-orca-fiscal-producao',url);
 const api=(action,t)=>fetch(endpoint,{method:'POST',headers:{'x-fiscal-token':t,'content-type':'application/json'},body:JSON.stringify({action}),redirect:'error',signal:AbortSignal.timeout(30000)});
 const denied=await api('diagnostic-credentials',randomBytes(32).toString('hex'));console.log('AUTH_INVALIDA_HTTP: '+denied.status);if(denied.status!==401)throw Error('AUTH_INVALIDA');await denied.body?.cancel();
 const blocked=await api('jobs',token);console.log('FILA_BLOQUEADA_HTTP: '+blocked.status);if(blocked.status!==503)throw Error('BLOQUEIO');await blocked.body?.cancel();
 const res=await api('diagnostic-credentials',token);console.log('DIAGNOSTICO_HTTP: '+res.status);if(!res.ok)throw Error('API');
 const data=await res.json();const {creds,leaf}=credentials(data);delete data.pfx;delete data.senha;
 const cert=new X509Certificate(leaf);if(!(Date.parse(cert.validFrom)<=Date.now()&&Date.parse(cert.validTo)>Date.now()))throw Error('VALIDADE');
 console.log('CERT_DECRYPT_E_CHAVE: OK');const challenge=randomBytes(32);if(!verify('sha256',challenge,cert.publicKey,sign('sha256',challenge,creds.key)))throw Error('ASSINATURA');console.log('ASSINATURA_CERTIFICADO_LOCAL: OK');
 const py=process.env.FISCAL_PYTHON||'.fiscal-venv/bin/python';const run=spawnSync(py,['fiscal-worker/diagnostico-xml-v1218.py'],{encoding:'utf8',timeout:240000,env:{PATH:process.env.PATH}});if(run.status!==0)throw Error('XML_LOCAL');console.log('XSD_ASSINATURA_XML_SINTETICO: OK');
 const num=String(BigInt('0x'+randomBytes(6).toString('hex'))).padStart(15,'0');const target=route(data.municipio,data.cnpj,num);
 const h=await readOnly('HEAD',target,creds);const g=await readOnly('GET',target,creds);
 console.log('TLS_SERVIDOR: '+(h.tls&&g.tls?'OK':'FALHA'));console.log('HTTP_1_1: '+(h.version==='1.1'&&g.version==='1.1'?'OK':'FALHA'));console.log('SEFIN_HEAD_HTTP: '+h.status);console.log('SEFIN_GET_HTTP: '+g.status);
 const result=classify(h,g);console.log('CONSULTA_PRODUCAO: '+result);if(!['NEGATIVA_PRODUCAO','LOCALIZADA_PRODUCAO'].includes(result))throw Error('CONSULTA');console.log('DIAGNOSTICO_CONCLUIDO: SEM TRANSMISSAO');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('DIAGNOSTICO_INCOMPLETO: SEM TRANSMISSAO');process.exitCode=1;});
