import { montarNotasFiscais } from './notas-fiscais.mjs';
const page=document.getElementById('page-notas-fiscais');
const app=document.getElementById('app');
const host=document.getElementById('nfse-autorizadas');
const status=document.getElementById('nfse-integracao-status');
let client=null,dispose=null,epoch=0;
function limpar(){epoch++;dispose?.();dispose=null;host.replaceChildren();status.textContent='';}
// Called by the existing application with its authenticated client, never a new client.
window.coreOrcaNfseConectar=function(c){limpar();client=null;if(!c?.auth?.getUser||!c?.functions?.invoke)throw Error('Cliente Supabase inválido');client=c;};
window.coreOrcaNfseLimpar=limpar;
function visible(){return !page.classList.contains('hidden')&&!app.classList.contains('hidden');}
const observer=new MutationObserver(()=>{if(!visible())limpar();});
for(const el of [page,app])observer.observe(el,{attributes:true,attributeFilter:['class']});
document.getElementById('logout-btn').addEventListener('click',()=>{limpar();client=null;},{capture:true});
document.getElementById('nfse-consultar').addEventListener('click',async()=>{limpar();const ticket=epoch;if(!client){status.textContent='Integração pendente: conectar o cliente Supabase existente no app.js.';return;}try{const {data,error}=await client.auth.getUser();if(ticket!==epoch||!visible())return;if(error||!data?.user)throw Error();dispose=montarNotasFiscais(host,client);}catch{if(ticket===epoch)status.textContent='Sessão indisponível. Entre novamente.';}});
