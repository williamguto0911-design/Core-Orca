import test from 'node:test';import assert from 'node:assert/strict';import {verificar} from './consulta.mjs';
const chave='1'.repeat(50),nota={chave,ambiente:2};
test('consulta sem transmissão',async()=>{const calls=[];const r=await verificar(async b=>{calls.push(b.action);return b.action==='list'?{ok:true,notas:[nota]}:{ok:true,nota:{...nota,xml:`<NFSe Id="NFS${chave}"><tpAmb>2</tpAmb></NFSe>`}}});assert.equal(r.verificado,true);assert.deepEqual(calls,['list','get']);});
test('lista vazia',async()=>assert.equal((await verificar(async()=>({ok:true,notas:[]}))).verificado,false));
test('rejeita produção',async()=>assert.rejects(verificar(async()=>({ok:true,notas:[{...nota,ambiente:1}]}))));
test('rejeita XML na listagem',async()=>assert.rejects(verificar(async()=>({ok:true,notas:[{...nota,xml:'x'}]}))));
