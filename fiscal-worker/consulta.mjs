import {createHash} from 'node:crypto';
export async function verificar(rpc){
 const list=await rpc({action:'list',limit:20,offset:0});
 if(list.ok!==true||!Array.isArray(list.notas)||list.notas.length>20)throw Error('LISTA');
 for(const n of list.notas){if(!/^\d{50}$/.test(n.chave)||n.ambiente!==2||'xml' in n)throw Error('METADADOS');}
 if(!list.notas.length)return {quantidade:0,verificado:false};
 const chave=list.notas[0].chave;const r=await rpc({action:'get',chave});const n=r.nota;
 if(r.ok!==true||n?.chave!==chave||n.ambiente!==2||typeof n.xml!=='string'||!n.xml.includes('NFS'+chave)||!/<(?:\w+:)?tpAmb>2<\/(?:\w+:)?tpAmb>/.test(n.xml))throw Error('XML');
 return {quantidade:list.notas.length,verificado:true,bytes:Buffer.byteLength(n.xml),sha256:createHash('sha256').update(n.xml).digest('hex')};
}
