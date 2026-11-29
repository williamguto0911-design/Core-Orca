import {test} from 'node:test';import assert from 'node:assert/strict';import {consultarCNC} from './cnc.mjs';import {safePath} from './transporte.mjs';
const id='DPS42020082'+'12345678901234'+'00001'+'000000000000001';const cred={key:'x',cert:'y'};const spec={paths:{'/cad':{get:{parameters:['inscricaoFederal','codMunicipio'].map(name=>({name,in:'query'}))}}}};
test('consultas restritas',async()=>{let n=0;assert.equal(await consultarCNC(cred,id,spec,async(c,p,h)=>{assert.equal(c,cred);assert.equal(h,'h1');assert.ok(safePath(p));assert.ok(p.includes(id.slice(11,25)));n++;return {status:200,json:{codMunicipio:4202008}}}),'HTTP_200_HTTP_200');assert.equal(n,2)});
test('bloqueia sem rota ou id',async()=>{assert.equal(await consultarCNC(cred,id,{}),'ROTA_NAO_CONFIRMADA');assert.equal(await consultarCNC(cred,'',spec),'NAO_CONSULTADO')});
test('bloqueia base externa',async()=>assert.equal(await consultarCNC(cred,id,{...spec,servers:[{url:'https://evil.example/cnc/consulta'}]}),'BASE_DIVERGENTE'));
test('interrompe em proibicao',async()=>{let n=0;assert.equal(await consultarCNC(cred,id,spec,async()=>{n++;return {status:403}}),'HTTP_403');assert.equal(n,1)});
import {resolverBase,classificarRetorno} from './cnc.mjs';
test('base relativa documentada',()=>assert.equal(resolverBase([{url:'../../'}],'/cnc/consulta/swagger/v1/swagger.json'),'/cnc/consulta'));
test('base raiz declarada',async()=>{assert.equal(await consultarCNC(cred,id,{...spec,servers:[{url:'/'}]},async(c,p)=>{assert.ok(p.startsWith('/cad?'));assert.ok(safePath(p));return {status:404}}),'HTTP_404_HTTP_404')});
test('retorno sanitizado',()=>assert.deepEqual(classificarRetorno({type:'application/json',json:{codigo:'E0041',descricao:'12345678901234'},body:'secret'}),{tipo:'application/json',json:true,codigos:['E0041'],corpo:'PRESENTE',estrutura:{tipo:'object',campos:['codigo','descricao'],termos:[]}}));
import {classificar404} from './cnc.mjs';
test('sem servers testa raiz apenas depois de dois 404',async()=>{const paths=[];assert.equal(await consultarCNC(cred,id,spec,async(c,p)=>{paths.push(p.split('?')[0]);return {status:p.startsWith('/cad?')?200:404}}),'HTTP_404_HTTP_404_HTTP_200_HTTP_200');assert.deepEqual(paths,['/cnc/consulta/cad','/cnc/consulta/cad','/cad','/cad'])});
test('sem fallback quando acesso proibido',async()=>{let n=0;await consultarCNC(cred,id,spec,async()=>{n++;return {status:403}});assert.equal(n,1)});
test('404 html nao comprova cadastro ausente',()=>assert.equal(classificar404({status:404,type:'text/html'}),'HTML_404_INCONCLUSIVO'));

test('base declarada tambem permite raiz apos dois 404',async()=>{const paths=[];assert.equal(await consultarCNC(cred,id,{...spec,servers:[{url:'/cnc/consulta'}]},async(c,p)=>{paths.push(p.split('?')[0]);return {status:404}}),'HTTP_404_HTTP_404_HTTP_404_HTTP_404');assert.deepEqual(paths,['/cnc/consulta/cad','/cnc/consulta/cad','/cad','/cad'])});
test('estrutura nao revela valores nem chaves arbitrarias',()=>{const r=classificarRetorno({json:{message:'Cadastro não encontrado 12345678901234',secret:'abc'},body:'x'});assert.deepEqual(r.estrutura,{tipo:'object',campos:['message'],termos:['CADASTRO','NAO_LOCALIZADO']});assert.ok(!JSON.stringify(r).includes('123456'));});
