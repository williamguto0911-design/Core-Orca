import {test} from 'node:test';import assert from 'node:assert/strict';import {resumo,diagnosticar,consultaMunicipal,rotas,classificar} from './diagnostico.mjs';
test('allowlist',()=>assert.deepEqual(resumo({cnpj:'123',nested:{aderenteEmissorNacional:true}}),{aderenteEmissorNacional:true}));
test('404 nao confirma ausencia cadastral',()=>assert.equal(classificar(404),'ROTA_OU_RECURSO_NAO_LOCALIZADO'));
test('403 permissao',()=>assert.equal(classificar(403),'PERMISSAO'));
test('rotas somente GET relevantes',()=>assert.deepEqual(rotas({openapi:'3.0.0',paths:{'/cnpj/{id}':{get:{security:[{}]}},'/nfse':{post:{}},'/../cnpj':{get:{}}}}),[{path:'/cnpj/{id}',security:'DECLARADA'}]));
test('rejeita rota arbitraria',async()=>assert.rejects(consultaMunicipal({},'/nfse')));
test('docs sem credenciais e fallback municipal',async()=>{const paths=[];const cred={key:'secret'};await diagnosticar(cred,async(c,p)=>{paths.push(p);if(p.includes('4202008'))assert.equal(c,cred);else assert.deepEqual(c,{});return {status:404}});assert.equal(paths.filter(p=>p.includes('4202008')).length,2)});
test('sem fallback municipal 403',async()=>{let n=0;await diagnosticar({},async(_,p)=>{if(p.includes('4202008'))n++;return {status:403}});assert.equal(n,1)});
test('resumo distingue especificacao e consulta municipal',async()=>{const result=await diagnosticar({},async(_,p)=>p.includes('4202008')?{status:404}: {status:200,json:{openapi:'3.0.0',paths:{'/municipio':{get:{}}}}});assert.deepEqual(result,{docs:3,specs:3,rotas:3,municipal:404});});
