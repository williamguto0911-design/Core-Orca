import { montarNotasFiscais } from './notas-fiscais.mjs?v=059.12.17';
const page=document.getElementById('page-notas-fiscais'),app=document.getElementById('app'),host=document.getElementById('nfse-autorizadas'),status=document.getElementById('nfse-integracao-status');
let dispose=null,epoch=0,identity=null;
function limpar(){epoch++;dispose?.();dispose=null;identity=null;host.replaceChildren();status.textContent='';}
const context=()=>window.coreOrcaNfseContext?.();
function visible(){return !page.classList.contains('hidden')&&!app.classList.contains('hidden');}
const observer=new MutationObserver(()=>{if(!visible()||(identity&&context()?.identity!==identity))limpar();});
for(const el of [page,app])observer.observe(el,{attributes:true,attributeFilter:['class']});
document.getElementById('logout-btn').addEventListener('click',limpar,{capture:true});
document.getElementById('nfse-consultar').addEventListener('click',async()=>{
 limpar();const ticket=epoch,c=context();if(!c||!visible()){status.textContent='Consulta indisponível: sessão ou permissão de gerente não confirmada.';return;}
 identity=c.identity;const valid=()=>ticket===epoch&&visible()&&context()?.identity===c.identity;
 try{const {data,error}=await c.client.auth.getUser();if(!valid())return;if(error||!data?.user||JSON.parse(c.identity)[0]!==data.user.id)throw Error();
 const scoped={auth:c.client.auth,functions:{invoke:async(...args)=>{if(!valid())throw Error('Contexto alterado');const result=await c.client.functions.invoke(...args);if(!valid())throw Error('Contexto alterado');return result;}}};
 dispose=montarNotasFiscais(host,scoped);
 }catch{if(valid())status.textContent='Sessão indisponível. Entre novamente.';}
});
