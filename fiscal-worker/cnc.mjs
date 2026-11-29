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
 const bases=[base];
 console.log('DIAG_CNC_BASES: '+JSON.stringify(bases.map(b=>b+'/cad')));
 console.log('DIAG_CNC_BASE_ORIGEM: '+(servers?.length?'DECLARADA':'AUSENTE'));
 for(const candidate of bases){
 console.log('DIAG_CNC_CAMINHO: '+candidate+'/cad');
 const start=statuses.length;
 for(const municipal of [false,true]){
  try{const r=await call(credentials,candidate+'/cad?inscricaoFederal='+id.slice(11,25)+(municipal?'&codMunicipio=4202008':''),'h1');
   const status=Number.isInteger(r.status)&&r.status>=100&&r.status<=599?r.status:0;statuses.push(status);
   console.log('DIAG_CNC_RETORNO: '+JSON.stringify(classificarRetorno(r,spec)));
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
export function classificarRetorno(r,spec){
 const j=r.json;const codes=new Set();let n=0;
 function walk(o,d=0){if(!o||typeof o!=='object'||d>5||++n>1000)return;for(const [k,v] of Object.entries(o)){if(/^(codigo|code|codigoErro)$/i.test(k)&&typeof v==='string'&&/^E[0-9]{3,6}$/.test(v))codes.add(v);else if(typeof v==='object')walk(v,d+1);}}
 walk(j);return {tipo:['application/json','application/problem+json','text/html','text/plain'].includes(r.type)?r.type:'OUTRO',json:!!j,codigos:[...codes].slice(0,10),corpo:r.body?'PRESENTE':'VAZIO',...(j?{estrutura:estruturaJSON(j),...(spec?{processamentoCNC:processamentoCNC(j)}:{}),...(spec?{contratoComparacao:compararResposta(j,spec,r.status)}:{})}:{})};
}

export function classificar404(r){if(r.status!==404)return 'HTTP_'+r.status;const m=classificarRetorno(r);return m.codigos.length?'ERRO_API_COM_CODIGO':m.json?'JSON_SEM_CODIGO':m.tipo==='text/html'?'HTML_404_INCONCLUSIVO':'404_INCONCLUSIVO';}

// Never emit arbitrary keys or values from the response.
export function estruturaJSON(j){
 const known=new Set(['status','statusCode','title','detail','type','message','mensagem','descricao','error','erro','errors','erros','codigo','code','codigoErro','data','dados','result','resultado','traceId']);
 const fields=new Set(), terms=new Set();let nodes=0;
 function walk(o,d=0){if(!o||typeof o!=='object'||d>5||++nodes>1000)return;for(const [k,v] of Object.entries(o)){if(known.has(k))fields.add(k);if(typeof v==='object')walk(v,d+1);else if(typeof v==='string'&&known.has(k)){for(const [label,re] of [['ROTA',/rota|route|endpoint/i],['CADASTRO',/cadastro|contribuinte|taxpayer/i],['NAO_LOCALIZADO',/não encontr|nao encontr|not found|não localiz/i],['PERMISSAO',/permiss|forbidden|autoriz/i],['MUNICIPIO',/munic[ií]pio/i]])if(re.test(v))terms.add(label);}}}
 walk(j);return {tipo:Array.isArray(j)?'ARRAY':typeof j,campos:[...fields].sort(),termos:[...terms].sort(),chavesRaiz:Object.keys(j).length,listaVazia:Array.isArray(j)&&j.length===0};
}

// Metadata only: no examples, defaults, descriptions or arbitrary response values.
export function contratoCNC(spec){const op=spec?.paths?.['/cad']?.get;if(!op)return null;const params=(op.parameters||[]).filter(p=>['codMunicipio','inscricaoFederal','indicadorMunicipal'].includes(p.name)).map(p=>{const s=p.schema||{};return {nome:p.name,descricao:descricaoContrato(p.description),obrigatorio:p.required===true,tipo:['string','integer','boolean'].includes(s.type)?s.type:'OUTRO',enumQuantidade:Array.isArray(s.enum)?s.enum.length:0,temDefault:Object.hasOwn(s,'default'),temPattern:typeof s.pattern==='string',minLength:Number.isInteger(s.minLength)?s.minLength:null,maxLength:Number.isInteger(s.maxLength)?s.maxLength:null};});return {parametros:params,respostas:Object.entries(op.responses||{}).filter(([k])=>/^(?:[1-5][0-9]{2}|default)$/.test(k)).map(([status,r])=>({status,descricao:descricaoContrato(r.description),tiposResposta:Object.entries(r.content||{}).filter(([k])=>['application/json','text/plain'].includes(k)).map(([media,v])=>({media,...esquemaContrato(v.schema,spec)})),conteudo:Object.keys(r.content||{}).filter(k=>['application/json','application/problem+json','text/plain'].includes(k)),referencia:typeof r.$ref==='string',esquema:Object.values(r.content||{}).some(v=>!!v.schema)}))};}

// Public contract text only; never use taxpayer response data here.
export function descricaoContrato(v){return typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').replace(/\d{11,}/g,'[OCULTO]').replace(/`/g,"'").slice(0,500):null;}
export function esquemaContrato(s,spec){let ref=false;const seen=new Set();while(s?.$ref){const r=s.$ref;if(typeof r!=='string'||!r.startsWith('#/components/schemas/')||seen.has(r)||seen.size>=8)return {tipo:'REFERENCIA_NAO_RESOLVIDA',referencia:true};seen.add(r);ref=true;s=spec?.components?.schemas?.[r.slice(21)];}return {tipo:['object','array','string','integer','number','boolean'].includes(s?.type)?s.type:'NAO_DECLARADO',referencia:ref,quantidadeCampos:Object.keys(s?.properties||{}).length,campos:Object.entries(s?.properties||{}).filter(([k])=>/^[A-Za-z_][A-Za-z_0-9]{0,63}$/.test(k)).slice(0,100).map(([nome,v])=>({nome,tipo:["object","array","string","integer","number","boolean"].includes(v?.type)?v.type:"NAO_DECLARADO",descricao:descricaoContrato(v?.description)})),descricao:descricaoContrato(s?.description),tipoItens:['object','array','string','integer','number','boolean'].includes(s?.items?.type)?s.items.type:null};}

// Compare only public schema names; never output unknown response keys or values.
export function compararResposta(j,spec,status){const schema=contratoCNC(spec)?.respostas.find(r=>r.status===String(status))?.tiposResposta.find(r=>r.media==='application/json');const keys=Object.keys(j);const known=(schema?.campos||[]).map(c=>c.nome);return {camposDocumentados:known.length,camposPresentes:known.filter(k=>keys.some(x=>x.toLowerCase()===k.toLowerCase())),camposDesconhecidos:keys.filter(k=>!known.some(x=>x.toLowerCase()===k.toLowerCase())).length,objetoVazio:!Array.isArray(j)&&typeof j==='object'&&keys.length===0};}

// Only fixed field names, counts and bounded numeric metadata; no cadastral values.
export function processamentoCNC(j){
 const keys=Object.keys(j);const get=n=>{const matches=keys.filter(k=>k.toLowerCase()===n.toLowerCase());return matches.length===1?j[matches[0]]:undefined;};
 const names=['TipoAmbiente','VersaoAplicativo','DataHoraProcessamento','StatusProcessamento','Alertas','Erros','LoteConsultaCNC'];
 const numeric=v=>{if(typeof v==='string'&&/^\d{1,3}$/.test(v))v=Number(v);return Number.isInteger(v)&&v>=0&&v<=999?v:null;};
 const shape=v=>v===undefined?'AUSENTE':v===null?'NULO':typeof v==='string'?(v.trim()===''?'STRING_VAZIA':/^\d{1,3}$/.test(v)?'STRING_NUMERICA':'STRING_NAO_NUMERICA'):Array.isArray(v)?'ARRAY':typeof v==='number'?'NUMBER':typeof v==='boolean'?'BOOLEAN':'OBJECT';
 const count=v=>Array.isArray(v)?v.length:null;
 return {camposPresentes:names.filter(n=>get(n)!==undefined),tipoAmbiente:numeric(get('TipoAmbiente')),statusProcessamento:numeric(get('StatusProcessamento')),tiposMetadados:Object.fromEntries(names.slice(0,4).map(n=>[n,shape(get(n))])),alertas:count(get('Alertas')),erros:count(get('Erros')),registros:count(get('LoteConsultaCNC')),objetoVazio:!Array.isArray(j)&&keys.length===0};
}
