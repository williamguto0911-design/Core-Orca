import {test} from 'node:test';import assert from 'node:assert/strict';import {consultarCNC} from './cnc.mjs';import {safePath} from './transporte.mjs';
const id='DPS42020082'+'12345678901234'+'00001'+'000000000000001';const cred={key:'x',cert:'y'};const spec={paths:{'/cad':{get:{parameters:['inscricaoFederal','codMunicipio'].map(name=>({name,in:'query'}))}}}};
test('consultas restritas',async()=>{let n=0;assert.equal(await consultarCNC(cred,id,spec,async(c,p,h)=>{assert.equal(c,cred);assert.equal(h,'h1');assert.ok(safePath(p));assert.ok(p.includes(id.slice(11,25)));n++;return {status:200,json:{codMunicipio:4202008}}}),'HTTP_200_HTTP_200');assert.equal(n,2)});
test('bloqueia sem rota ou id',async()=>{assert.equal(await consultarCNC(cred,id,{}),'ROTA_NAO_CONFIRMADA');assert.equal(await consultarCNC(cred,'',spec),'NAO_CONSULTADO')});
test('bloqueia base externa',async()=>assert.equal(await consultarCNC(cred,id,{...spec,servers:[{url:'https://evil.example/cnc/consulta'}]}),'BASE_DIVERGENTE'));
test('interrompe em proibicao',async()=>{let n=0;assert.equal(await consultarCNC(cred,id,spec,async()=>{n++;return {status:403}}),'HTTP_403');assert.equal(n,1)});
import {resolverBase,classificarRetorno} from './cnc.mjs';
test('base relativa documentada',()=>assert.equal(resolverBase([{url:'../../'}],'/cnc/consulta/swagger/v1/swagger.json'),'/cnc/consulta'));
test('base raiz declarada',async()=>{assert.equal(await consultarCNC(cred,id,{...spec,servers:[{url:'/'}]},async(c,p)=>{assert.ok(p.startsWith('/cad?'));assert.ok(safePath(p));return {status:404}}),'HTTP_404_HTTP_404')});
test('retorno sanitizado',()=>assert.deepEqual(classificarRetorno({type:'application/json',json:{codigo:'E0041',descricao:'12345678901234'},body:'secret'}),{tipo:'application/json',json:true,codigos:['E0041'],corpo:'PRESENTE',estrutura:{tipo:'object',campos:['codigo','descricao'],termos:[],chavesRaiz:2,listaVazia:false}}));
import {classificar404} from './cnc.mjs';
test('sem servers nao repete rota raiz',async()=>{const paths=[];assert.equal(await consultarCNC(cred,id,spec,async(c,p)=>{paths.push(p.split('?')[0]);return {status:p.startsWith('/cad?')?200:404}}),'HTTP_404_HTTP_404');assert.deepEqual(paths,['/cnc/consulta/cad','/cnc/consulta/cad'])});
test('sem fallback quando acesso proibido',async()=>{let n=0;await consultarCNC(cred,id,spec,async()=>{n++;return {status:403}});assert.equal(n,1)});
test('404 html nao comprova cadastro ausente',()=>assert.equal(classificar404({status:404,type:'text/html'}),'HTML_404_INCONCLUSIVO'));

test('base declarada nao repete rota raiz',async()=>{const paths=[];assert.equal(await consultarCNC(cred,id,{...spec,servers:[{url:'/cnc/consulta'}]},async(c,p)=>{paths.push(p.split('?')[0]);return {status:404}}),'HTTP_404_HTTP_404');assert.deepEqual(paths,['/cnc/consulta/cad','/cnc/consulta/cad'])});
test('estrutura nao revela valores nem chaves arbitrarias',()=>{const r=classificarRetorno({json:{message:'Cadastro não encontrado 12345678901234',secret:'abc'},body:'x'});assert.deepEqual(r.estrutura,{tipo:'object',campos:['message'],termos:['CADASTRO','NAO_LOCALIZADO'],chavesRaiz:2,listaVazia:false});assert.ok(!JSON.stringify(r).includes('123456'));});

import {contratoCNC,estruturaJSON} from './cnc.mjs';
test('contrato nao divulga exemplos nem valores',()=>{const c=contratoCNC({paths:{'/cad':{get:{parameters:[{name:'inscricaoFederal',schema:{type:'string',example:'12345678901234',maxLength:14}}],responses:{404:{content:{'application/json':{schema:{type:'object'}}}}}}}}});assert.equal(c.parametros[0].maxLength,14);assert.equal(c.respostas[0].status,'404');assert.ok(!JSON.stringify(c).includes('12345678901234'));});
test('distingue objeto vazio de chaves desconhecidas',()=>{assert.equal(estruturaJSON({}).chavesRaiz,0);assert.equal(estruturaJSON({secret:'x'}).chavesRaiz,1);});
import {descricaoContrato,esquemaContrato} from './cnc.mjs';
test('descricoes publicas e esquema de resposta',()=>{const c=contratoCNC({paths:{'/cad':{get:{parameters:[{name:'indicadorMunicipal',description:'Indicador municipal'}],responses:{404:{description:'Cadastro não encontrado',content:{'application/json':{schema:{$ref:'#/components/schemas/Erro'}}}}}}}},components:{schemas:{Erro:{type:'object',properties:{message:{type:'string'}}}}}});assert.equal(c.parametros[0].descricao,'Indicador municipal');assert.equal(c.respostas[0].descricao,'Cadastro não encontrado');assert.equal(c.respostas[0].tiposResposta[0].tipo,'object');});
test('referencias externas bloqueadas e texto limitado',()=>{assert.equal(esquemaContrato({$ref:'https://example.org/x'},{}).tipo,'REFERENCIA_NAO_RESOLVIDA');assert.equal(descricaoContrato('12345678901234'),'[OCULTO]');assert.equal(descricaoContrato('x'.repeat(600)).length,500);});
import {compararResposta} from './cnc.mjs';
test('compara campos documentados sem revelar valores ou chaves desconhecidas',()=>{const spec={paths:{'/cad':{get:{responses:{404:{content:{'application/json':{schema:{type:'object',properties:{detail:{type:'string'},status:{type:'integer'}}}}}}}}}}};const r=compararResposta({detail:'12345678901234',secret:'x'},spec,404);assert.deepEqual(r,{camposDocumentados:2,camposPresentes:['detail'],camposDesconhecidos:1,objetoVazio:false});assert.ok(!JSON.stringify(r).includes('secret'));});
test('identifica resposta vazia',()=>assert.equal(compararResposta({}, {},404).objetoVazio,true));
