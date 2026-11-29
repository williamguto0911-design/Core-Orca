import {test} from 'node:test';
import assert from 'node:assert/strict';
import {consultaLiberada,autorizacaoRecebida,descricaoSegura,municipioHomologValido} from './sefin-homolog.mjs';
for(const [name,head,get,env,code,expected] of [
 ['label homologacao',404,404,'Homologação','E2404',true],['label restricted',404,404,'ProducaoRestrita','E2404',true],['label restricted spaced',404,404,'Produção Restrita','E2404',true],['label production',404,404,'Produção','E2404',false],['unknown label',404,404,'Teste','E2404',false],['object',404,404,{},'E2404',false],['numeric',404,404,2,'E2404',true],['string',404,404,'2','E2404',true],['missing',404,404,undefined,'E2404',true],['production',404,404,1,'E2404',false],['production string',404,404,'1','E2404',false],['null',404,404,null,'E2404',false],['invalid',404,404,'02','E2404',false],['existing HEAD',200,404,2,'E2404',false],['existing GET',404,200,2,'E2404',false],['wrong code',404,404,2,'E2400',false],['server error',404,500,2,'E2404',false],['bad request',400,404,2,'E2404',false]]){
 test(name,()=>assert.equal(consultaLiberada({status:head},{status:get,json:{tipoAmbiente:env,erros:[{codigo:code}]}}),expected));
}

for(const [name,h,g,json,expected] of [
 ['retorno real',404,404,{tipoAmbiente:0,erros:[{codigo:'E2404'}]},true],
 ['zero erro singular',404,404,{tipoAmbiente:0,erro:{Codigo:'E2404'}},true],
 ['zero texto',404,404,{tipoAmbiente:'0',erro:{Codigo:'E2404'}},false],
 ['zero codigo errado',404,404,{tipoAmbiente:0,erro:{Codigo:'E2400'}},false],
 ['zero alerta apenas',404,404,{tipoAmbiente:0,alertas:[{codigo:'E2404'}]},false],
 ['zero erros mistos',404,404,{tipoAmbiente:0,erros:[{codigo:'E2404'},{codigo:'E2400'}]},false],
 ['zero HEAD existente',200,404,{tipoAmbiente:0,erro:{Codigo:'E2404'}},false],
 ['zero GET existente',404,200,{tipoAmbiente:0,erro:{Codigo:'E2404'}},false],
 ['zero servidor',404,500,{tipoAmbiente:0,erro:{Codigo:'E2404'}},false],
 ['zero sem codigo',404,404,{tipoAmbiente:0},false]]){
 test(name,()=>assert.equal(consultaLiberada({status:h},{status:g,json}),expected));
}
for(const [env,expected] of [[0,false],[2,true],[1,false],[undefined,false],['2',true]]){
 test('autorizacao ambiente '+env,()=>assert.equal(autorizacaoRecebida({status:201,json:{tipoAmbiente:env,chaveAcesso:'1'.repeat(50),nfseXmlGZipB64:'teste'}}),expected));
}

test('descricao E0041 preserva regra e omite identificadores',()=>{const r=descricaoSegura('O CNPJ 12345678901234 do emitente MEI não consta no cadastro do município. Empresa Fulano');assert.match(r,/cnpj \[omitido\] do emitente mei nao consta no cadastro do municipio/);assert.doesNotMatch(r,/123456|fulano|empresa/);});
test('descricao ausente',()=>assert.equal(descricaoSegura(null),'AUSENTE'));

for(const [idMun,xmlMun,ok] of [["4208302","4208302",true],["4202008","4208302",false],["4208302","4202008",false],["4202008","4202008",false]]) test(`municipio ${idMun}/${xmlMun}`,()=>assert.equal(municipioHomologValido("DPS"+idMun+"2"+"0".repeat(34),`<cLocEmi>${xmlMun}</cLocEmi>`),ok));

import {extrairNota} from './sefin-homolog.mjs';
import {gzipSync} from 'node:zlib';
test('extrai nota autorizada',()=>{const chave='1'.repeat(50),xml=`<NFSe><infNFSe Id="NFS${chave}"/></NFSe>`;assert.deepEqual(extrairNota({status:201,json:{tipoAmbiente:2,chaveAcesso:chave,nfseXmlGZipB64:gzipSync(xml).toString('base64')}}),{chave,xml});});
test('rejeita chave divergente',()=>assert.throws(()=>extrairNota({status:200,json:{tipoAmbiente:2,chaveAcesso:'1'.repeat(50),nfseXmlGZipB64:'x'}},'2'.repeat(50))));
