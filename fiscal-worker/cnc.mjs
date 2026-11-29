import {probe} from './transporte.mjs';
// Only the audited issuer, restricted host, read-only GET. Never print request URL or response body.
export async function consultarCNC(credentials,id,spec,call=probe,specPath="/cnc/consulta/swagger/v1/swagger.json"){
 if(!/^DPS42020082\d{34}$/.test(id||'')||!credentials?.key||!credentials?.cert)return 'NAO_CONSULTADO';
 const op=spec?.paths?.['/cad']?.get;
 if(!op||!['inscricaoFederal','codMunicipio'].every(n=>op.parameters?.some(p=>p.name===n&&p.in==='query')))return 'ROTA_NAO_CONFIRMADA';
 const servers=op.servers??spec.paths['/cad'].servers??spec.servers;
 const base=resolverBase(servers,specPath);
 console.log('DIAG_CNC_BASE: '+(base??'DIVERGENTE'));
 if(base===null)return 'BASE_DIVERGENTE';
 const statuses=[];
 const bases=servers?.length?[base]:[base,''].filter((v,i,a)=>a.indexOf(v)===i);
 console.log('DIAG_CNC_BASE_ORIGEM: '+(servers?.length?'DECLARADA':'AUSENTE'));
 for(const candidate of bases){
 console.log('DIAG_CNC_CAMINHO: '+candidate+'/cad');
 const start=statuses.length;
 for(const municipal of [false,true]){
  try{const r=await call(credentials,candidate+'/cad?inscricaoFederal='+id.slice(11,25)+(municipal?'&codMunicipio=4202008':''),'h1');
   const status=Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:0;statuses.push(status);
   console.log('DIAG_CNC_RETORNO: '+JSON.stringify(classificarRetorno(r)));
   console.log('DIAG_CNC_CLASSIFICACAO: '+classificar404(r));
   console.log('DIAG_CNC_'+(municipal?'MUNICIPIO':'FEDERAL')+': HTTP_'+status);
   if(status===200){const codes=new Set();let nodes=0;function walk(o,d=0){if(!o||typeof o!=='object'||d>8||++nodes>10000)return;for(const [k,v] of Object.entries(o)){if(/^(codMunicipio|codigoMunicipio|cLocEmi)$/i.test(k)&&/^\d{7}$/.test(String(v)))codes.add(String(v));else if(typeof v==='object')walk(v,d+1);}}walk(r.json);console.log('DIAG_CNC_MUNICIPIOS: '+(codes.size?[...codes].slice(0,20).join(','):'NAO_IDENTIFICADOS'));console.log('DIAG_CNC_JSON: '+(r.json?'SIM':'NAO'));}
   if([401,403,429].includes(status))break;
  }catch{statuses.push(0);console.log('DIAG_CNC: FALHA_COMUNICACAO');break;}
 }
 if(statuses.slice(start).length!==2||!statuses.slice(start).every(s=>s===404))break;
 }
 return statuses.map(s=>'HTTP_'+s).join('_');
}

// OpenAPI relative server URLs resolve against the document URL. No external hosts.
export function resolverBase(servers,specPath){
 const origin='https://adn.producaorestrita.nfse.gov.br';
 if(!servers?.length)return '/cnc/consulta'; // observed deployment prefix; explicitly a hypothesis
 for(const s of servers){try{const u=new URL(s.url,origin+specPath);const p=u.pathname.replace(/\/$/,'');if(u.origin===origin&&!u.username&&!u.password&&!u.search&&!u.hash&&['','/cnc','/cnc/consulta'].includes(p))return p;}catch{}}
 return null;
}
export function classificarRetorno(r){
 const j=r.json;const codes=new Set();let n=0;
 function walk(o,d=0){if(!o||typeof o!=='object'||d>5||++n>1000)return;for(const [k,v] of Object.entries(o)){if(/^(codigo|code|codigoErro)$/i.test(k)&&typeof v==='string'&&/^E[0-9]{3,6}$/.test(v))codes.add(v);else if(typeof v==='object')walk(v,d+1);}}
 walk(j);return {tipo:['application/json','application/problem+json','text/html','text/plain'].includes(r.type)?r.type:'OUTRO',json:!!j,codigos:[...codes].slice(0,10),corpo:r.body?'PRESENTE':'VAZIO'};
}

export function classificar404(r){if(r.status!==404)return 'HTTP_'+r.status;const m=classificarRetorno(r);return m.codigos.length?'ERRO_API_COM_CODIGO':m.json?'JSON_SEM_CODIGO':m.tipo==='text/html'?'HTML_404_INCONCLUSIVO':'404_INCONCLUSIVO';}
