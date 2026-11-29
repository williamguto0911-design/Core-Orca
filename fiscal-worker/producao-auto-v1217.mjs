import {createPrivateKey,X509Certificate} from 'node:crypto';
import {createSecureContext} from 'node:tls';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {consultar,emitirProducao,recuperar} from './producao-sefin-v1216.mjs';
import {processar} from './producao-fluxo-v1216.mjs';
import {executarJob} from './producao-job-v1217.mjs';
const {SUPABASE_URL:url,CORE_ORCA_PRODUCAO_TOKEN:token}=process.env;
const py=process.env.FISCAL_PYTHON||'.fiscal-venv/bin/python';
async function api(action,body={}){const r=await fetch(new URL('/functions/v1/core-orca-fiscal-producao',url),{method:'POST',headers:{'x-fiscal-token':token,'content-type':'application/json'},body:JSON.stringify({action,...body}),redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('API_'+r.status);return r.json();}
function run(script,args){const r=spawnSync(py,[`fiscal-worker/${script}`,...args],{encoding:'utf8',timeout:240000,env:{PATH:process.env.PATH}});if(r.status!==0)throw Error('VALIDACAO_'+script);return r.stdout.trim();}
function credentials(data){const pfx=Buffer.from(data.pfx,'base64');try{for(const legacy of [false,true]){const r=spawnSync('openssl',['pkcs12',...(legacy?['-legacy']:[]),'-nodes','-passin','env:PFX_PASSWORD'],{input:pfx,maxBuffer:4*1024*1024,timeout:10000,env:{PATH:process.env.PATH,PFX_PASSWORD:data.senha}});try{if(r.status!==0)continue;const pem=r.stdout.toString();const keys=pem.match(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC )?PRIVATE KEY-----/g)||[];const certs=pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)||[];if(keys.length!==1)continue;const leaf=certs.find(c=>new X509Certificate(c).checkPrivateKey(createPrivateKey(keys[0])));if(!leaf)continue;const creds={key:keys[0],cert:[leaf,...certs.filter(c=>c!==leaf)].join('\n')};createSecureContext(creds);return {creds,leaf};}finally{r.stdout?.fill(0);r.stderr?.fill(0)}}}finally{pfx.fill(0)}throw Error('CERTIFICADO');}
async function main(){if(process.env.FISCAL_PRODUCAO!=='SIM')throw Error('PRODUCAO_DESABILITADA');if(!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url||'')||!/^[a-f0-9]{64}$/i.test(token||''))throw Error('CONFIG');const {jobs}=await api('jobs');if(!Array.isArray(jobs))throw Error('JOBS');console.log('FILA_PRODUCAO: '+jobs.length);if(!jobs.length)return;const {creds,leaf}=credentials(await api('credentials'));
 for(const j of jobs){const dir=mkdtempSync(join(tmpdir(),'core-orca-prod-'));try{const write=(name,value)=>writeFileSync(join(dir,name),value,{mode:0o600});write('key.pem',creds.key);write('cert.pem',leaf);write('municipio.txt',j.config.municipio);const result=await executarJob(j,{api,sign:async xml=>{write('dps.xml',xml);run('assinar-producao-v1217.py',[dir,'fiscal-worker/xsd/DPS_v1.01.xsd']);return readFileSync(join(dir,'signed.xml'),'utf8');},validate:async(xml,id,nfse,chave)=>{write('signed.xml',xml);if(run('verificar-consulta-producao.py',[dir])!==id)throw Error('ID');run('auditoria.py',[dir]);if(nfse){write('nfse.xml',nfse);return run('validar-retorno-v1217.py',[dir,id,chave]);}},consultar:id=>consultar(id,creds),emitir:xml=>emitirProducao(xml,creds),recuperar:chave=>recuperar(chave,creds),processar});console.log('RESULTADO: '+result.status);}catch{console.error('JOB: BLOQUEADO_OU_INDETERMINADO');process.exitCode=1;}finally{rmSync(dir,{recursive:true,force:true});}}
}
main().catch(()=>{console.error('FALHA_PRODUCAO');process.exitCode=1;});
