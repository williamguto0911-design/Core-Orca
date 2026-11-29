import test from 'node:test';import assert from 'node:assert/strict';import {rotaConsulta,consultar} from './producao-consulta.mjs';
test('rota fixa e identificador sem prefixo',()=>assert.equal(rotaConsulta('DPS'+'1'.repeat(42)),'https://sefin.nfse.gov.br/SefinNacional/dps/'+'1'.repeat(42)));
test('rejeita rota arbitraria',()=>assert.throws(()=>rotaConsulta('https://example.com')));
test('exige certificado',()=>assert.throws(()=>consultar('DPS'+'1'.repeat(42),{})));
