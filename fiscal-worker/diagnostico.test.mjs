import {test} from 'node:test';import assert from 'node:assert/strict';import {resumo,diagnosticar,consultaMunicipal} from './diagnostico.mjs';
test('allowlist',()=>assert.deepEqual(resumo({cnpj:'123',nested:{aderenteEmissorNacional:true,situacaoEmissaoPadraoContribuintesRFB:2,permiteAproveitamentoDeCreditos:'secret'}}),{aderenteEmissorNacional:true,situacaoEmissaoPadraoContribuintesRFB:2}));
test('fallback somente 404',async()=>{const paths=[];await diagnosticar({},async(_,p)=>{paths.push(p);return {status:paths.length===1?404:200,json:{}}});assert.equal(paths.length,2)});
test('sem fallback 403',async()=>{let n=0;await diagnosticar({},async()=>{n++;return {status:403}});assert.equal(n,1)});
test('rejeita rota arbitraria',async()=>assert.rejects(consultaMunicipal({},'/nfse')));
