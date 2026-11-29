// Once reserved, only consult/recover; a failed or uncertain POST is never repeated.
export async function executarJob(j,{api,sign,validate,consultar,emitir,recuperar,processar}){
 const id=j.nota_id;let xml=j.xml_assinado;
 if(!['autorizada','assinada','reservada'].includes(j.estado))throw Error('ESTADO');
 if(j.estado!=='reservada'&&!(await api('valid',{id})).ok)return {status:'bloqueada_configuracao'};
 if(j.estado==='autorizada'){
  xml=await sign(j.xml);await validate(xml,j.dps_id);
  if(!(await api('sign',{id,xml})).ok)return {status:'bloqueada_assinatura'};
 }
 if(typeof xml!=='string')throw Error('ASSINATURA');let numero;
 return processar({id:j.dps_id,xml,permitirEnvio:j.estado!=='reservada',consultar,emitir,recuperar,
 validar:async(x,dps,nfse,chave)=>{const n=await validate(x,dps,nfse,chave);if(nfse){if(!/^\d{1,20}$/.test(n))throw Error('NUMERO_NFSE');numero=n;}},
 reservar:async()=> (await api('reserve',{id,xml})).ok===true,
 guardar:async({chave,xml})=>{if(!(await api('save',{id,chave,xml,numero})).ok)throw Error('PERSISTENCIA');}});
}
