import {probe} from './transporte.mjs';
// Only the audited issuer, restricted host, read-only GET. Never print request URL or response body.
export async function consultarCNC(credentials,id,spec,call=probe){
 if(!/^DPS42020082\d{34}$/.test(id||'')||!credentials?.key||!credentials?.cert)return 'NAO_CONSULTADO';
 const op=spec?.paths?.['/cad']?.get;
 if(!op||!['inscricaoFederal','codMunicipio'].every(n=>op.parameters?.some(p=>p.name===n&&p.in==='query')))return 'ROTA_NAO_CONFIRMADA';
 const servers=op.servers??spec.paths['/cad'].servers??spec.servers;
 if(servers?.length&&!servers.some(s=>{try{const u=new URL(s.url,'https://adn.producaorestrita.nfse.gov.br');return u.origin==='https://adn.producaorestrita.nfse.gov.br'&&u.pathname.replace(/\/$/,'')==='/cnc/consulta'&&!u.search&&!u.hash&&!u.username&&!u.password;}catch{return false;}}))return 'BASE_DIVERGENTE';
 const statuses=[];
 for(const municipal of [false,true]){
  try{const r=await call(credentials,'/cnc/consulta/cad?inscricaoFederal='+id.slice(11,25)+(municipal?'&codMunicipio=4202008':''),'h1');
   const status=Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:0;statuses.push(status);
   console.log('DIAG_CNC_'+(municipal?'MUNICIPIO':'FEDERAL')+': HTTP_'+status);
   if(status===200){const codes=new Set();let nodes=0;function walk(o,d=0){if(!o||typeof o!=='object'||d>8||++nodes>10000)return;for(const [k,v] of Object.entries(o)){if(/^(codMunicipio|codigoMunicipio|cLocEmi)$/i.test(k)&&/^\d{7}$/.test(String(v)))codes.add(String(v));else if(typeof v==='object')walk(v,d+1);}}walk(r.json);console.log('DIAG_CNC_MUNICIPIOS: '+(codes.size?[...codes].slice(0,20).join(','):'NAO_IDENTIFICADOS'));console.log('DIAG_CNC_JSON: '+(r.json?'SIM':'NAO'));}
   if([401,403,429].includes(status))break;
  }catch{statuses.push(0);console.log('DIAG_CNC: FALHA_COMUNICACAO');break;}
 }
 return statuses.map(s=>'HTTP_'+s).join('_');
}
