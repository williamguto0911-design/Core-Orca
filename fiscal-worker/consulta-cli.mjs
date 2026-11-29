import {verificar} from './consulta.mjs';
try{const {SUPABASE_URL:url,CORE_ORCA_HOMOLOG_TOKEN:token}=process.env;if(!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url||'')||!/^[a-f0-9]{64}$/i.test(token||''))throw Error();
 const result=await verificar(async body=>{const r=await fetch(new URL('/functions/v1/core-orca-fiscal-homolog-save',url),{method:'POST',headers:{'x-fiscal-token':token,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(30000)});console.log('CONSULTA_HTTP: '+r.status);if(!r.ok)throw Error();return r.json()});
 console.log('NOTAS_PAGINA: '+result.quantidade);console.log('XML_ARMAZENADO: '+(result.verificado?'OK':'NAO_LOCALIZADO'));if(!result.verificado)process.exitCode=1;
}catch{console.error('CONSULTA_ARMAZENAMENTO: FALHA');process.exitCode=1;}
