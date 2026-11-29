// The durable reservation must precede any transmission. Never retry a POST
// automatically: a timeout may represent an already authorized NFS-e.
export async function processar({id,xml,permitirEnvio=false,consultar,emitir,recuperar,validar,guardar,reservar}) {
 if(!/^DPS\d{42}$/.test(id)||typeof xml!=='string')throw Error('DPS_INVALIDA');
 await validar(xml,id);
 let r=await consultar(id);
 if(r.status==='nao_localizada'&&permitirEnvio){
  if(await reservar(id)!==true)return {status:'bloqueada_reserva'};
  try{r=await emitir(xml);}catch{return {status:'indeterminada',consultarNovamente:true};}
 }
 if(r.status!=='localizada')return {status:r.status};
 if(!/^\d{50}$/.test(r.chave))throw Error('CHAVE_INVALIDA');
 const nfse=await recuperar(r.chave);
 await validar(xml,id,nfse,r.chave);
 await guardar({id,chave:r.chave,xml:nfse});
 return {status:'autorizada',chave:r.chave};
}
