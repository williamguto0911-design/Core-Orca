import {test} from 'node:test';import assert from 'node:assert/strict';import {consultarCNC} from './cnc.mjs';import {safePath} from './transporte.mjs';
const id='DPS42020082'+'12345678901234'+'00001'+'000000000000001';const cred={key:'x',cert:'y'};const spec={paths:{'/cad':{get:{parameters:['inscricaoFederal','codMunicipio'].map(name=>({name,in:'query'}))}}}};
test('consultas restritas',async()=>{let n=0;assert.equal(await consultarCNC(cred,id,spec,async(c,p,h)=>{assert.equal(c,cred);assert.equal(h,'h1');assert.ok(safePath(p));assert.ok(p.includes(id.slice(11,25)));n++;return {status:200,json:{codMunicipio:4202008}}}),'HTTP_200_HTTP_200');assert.equal(n,2)});
test('bloqueia sem rota ou id',async()=>{assert.equal(await consultarCNC(cred,id,{}),'ROTA_NAO_CONFIRMADA');assert.equal(await consultarCNC(cred,'',spec),'NAO_CONSULTADO')});
test('bloqueia base externa',async()=>assert.equal(await consultarCNC(cred,id,{...spec,servers:[{url:'https://evil.example/cnc/consulta'}]}),'BASE_DIVERGENTE'));
test('interrompe em proibicao',async()=>{let n=0;assert.equal(await consultarCNC(cred,id,spec,async()=>{n++;return {status:403}}),'HTTP_403');assert.equal(n,1)});
