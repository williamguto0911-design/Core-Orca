import {test} from 'node:test';
import assert from 'node:assert/strict';
import {consultaLiberada} from './sefin-homolog.mjs';
for(const [name,head,get,env,code,expected] of [
 ['label homologacao',404,404,'Homologação','E2404',true],['label restricted',404,404,'ProducaoRestrita','E2404',true],['label restricted spaced',404,404,'Produção Restrita','E2404',true],['label production',404,404,'Produção','E2404',false],['unknown label',404,404,'Teste','E2404',false],['object',404,404,{},'E2404',false],['numeric',404,404,2,'E2404',true],['string',404,404,'2','E2404',true],['missing',404,404,undefined,'E2404',true],['production',404,404,1,'E2404',false],['production string',404,404,'1','E2404',false],['null',404,404,null,'E2404',false],['invalid',404,404,'02','E2404',false],['existing HEAD',200,404,2,'E2404',false],['existing GET',404,200,2,'E2404',false],['wrong code',404,404,2,'E2400',false],['server error',404,500,2,'E2404',false],['bad request',400,404,2,'E2404',false]]){
 test(name,()=>assert.equal(consultaLiberada({status:head},{status:get,json:{tipoAmbiente:env,erros:[{codigo:code}]}}),expected));
}
