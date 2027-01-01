/* Core Orça V070 — chamados internos, cargos e RLS de fotos */
let catalogoBase=[];
let materiaisEmpresasAdmin=[];
const SUPABASE_URL = "https://vihhktumvtfdcnthekic.supabase.co";
const PLATFORM_ADMIN_EMAIL = "admin@coreorca.com.br"; // Conta principal autorizada da plataforma.
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZpaGhrdHVtdnRmZGNudGhla2ljIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1NjY5NTksImV4cCI6MjEwNTE0Mjk1OX0.F6dsoPwigniSvr6CwA8S91tr7KAH-utME0uAwr4etpo";
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let lmEditingIndex=-1, editorEditingIndex=-1;
let clientes=[], materiais=[], servicos=[], orcamentos=[], ordens=[], agenda=[], financeiro=[], tecnicos=[], fornecedores=[], compras=[], usuarios=[], recibos=[], listasMateriais=[], cargos=[], empresasSaas=[], empresa=null, currentUserProfile=null, currentSession=null, currentPage="dashboard", cobrancas=[];
let chamadosInternos=[], chamadosInternosUsuarios=[], chamadosInternosConfig={campos_obrigatorios:[]}, chamadosInternosAtivo=null, chamadosInternosNaoLidos=new Set(), chamadosUnifilares=[], chamadosLevantamentos=[];
let editorItens=[];
let listaMaterialItens=[];
let singleSessionClaimed=false;
let maintenanceActive=false, maintenancePollBusy=false, maintenanceNotices=[], maintenanceNoticeEditingId=null;
let companyModules={};
let unifilarDoc={id:null,nome:"Novo esquema",vinculo_tipo:"",vinculo_id:null,elementos:[],conexoes:[],materiais:[]};
let unifilarSelected=null,unifilarConnectFrom=null;
let unifilarInsertTool=null;

function singleSessionStorageKey(userId){return `core_orca_single_session_${userId}`}
function getOrCreateDeviceSessionToken(userId){
 let token=localStorage.getItem(singleSessionStorageKey(userId));
 if(!token){
   token=(crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);
   localStorage.setItem(singleSessionStorageKey(userId),token);
 }
 return token;
}
async function claimSingleSession(user){
 if(!user?.id)return {ok:false};
 const token=getOrCreateDeviceSessionToken(user.id);
 const {data,error}=await sb.rpc("core_orca_claim_single_session_v039",{p_session_token:token});
 if(error){console.error("Sessão única:",error);return {ok:false,error}}
 const result=data||{};
 if(result.ok===false || result.bloqueada===true)return {ok:false,blocked:true};
 singleSessionClaimed=true;
 return {ok:true};
}
async function releaseSingleSession(){
 try{
   const userId=currentSession?.user?.id;
   if(!userId)return;
   const token=localStorage.getItem(singleSessionStorageKey(userId));
   if(token)await sb.rpc("core_orca_release_single_session_v039",{p_session_token:token});
   localStorage.removeItem(singleSessionStorageKey(userId));
 }catch(error){console.error("Liberação da sessão única:",error)}
 singleSessionClaimed=false;
}
async function blockDuplicateLogin(){
 // Mantém a autenticação local para que o usuário possa autorizar a transferência
 // da própria sessão. O servidor só troca o token após uma ação explícita.
 singleSessionClaimed=false;
 showLogin();
 const box=$("login-error");
 if(box)box.textContent="Esta conta já está conectada em outro local. Se deseja usar este dispositivo, confirme a transferência da sessão.";
 const takeover=$("takeover-session-btn");
 if(takeover)takeover.classList.remove("hidden");
}
async function takeoverSingleSession(){
 const user=currentSession?.user;
 if(!user?.id)return $("login-error").textContent="Entre com seu e-mail e senha antes de transferir a sessão.";
 const btn=$("takeover-session-btn");
 if(btn){btn.disabled=true;btn.textContent="Conectando neste dispositivo...";}
 try{
   const token=getOrCreateDeviceSessionToken(user.id);
   const {data,error}=await sb.rpc("core_orca_takeover_single_session_v040",{p_session_token:token});
   if(error)throw error;
   if(data?.ok!==true)throw new Error(data?.message||"Não foi possível transferir a sessão.");
   singleSessionClaimed=true;
   if(btn)btn.classList.add("hidden");
   await showApp(currentSession);
 }catch(error){
   console.error("Transferência de sessão:",error);
   const box=$("login-error");if(box)box.textContent=error.message||"Falha ao desconectar o outro dispositivo.";
   if(btn){btn.disabled=false;btn.textContent="Desconectar outro local e entrar aqui";}
 }
}
let singleSessionMonitorBusy=false;
async function monitorSingleSession(){
 if(!currentSession?.user?.id||!singleSessionClaimed||document.visibilityState!=="visible"||singleSessionMonitorBusy)return;
 singleSessionMonitorBusy=true;
 try{
   const token=getOrCreateDeviceSessionToken(currentSession.user.id);
   const {data,error}=await sb.rpc("core_orca_claim_single_session_v039",{p_session_token:token});
   if(!error&&(data?.ok===false||data?.bloqueada===true)){
     singleSessionClaimed=false;
     await sb.auth.signOut({scope:"local"});
     currentSession=null;showLogin();
     const box=$("login-error");if(box)box.textContent="Sua sessão foi transferida para outro dispositivo.";
   }
 }catch(error){console.warn("Verificação da sessão única:",error)}
 finally{singleSessionMonitorBusy=false}
}


const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
const money=n=>(Number(n)||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const toast=msg=>{const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),3000)};
const today=()=>new Date().toISOString().slice(0,10);
const statusLabel=s=>String(s||"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());

function applyCoreTheme(theme){const chosen=theme==="dark"?"dark":"light";document.documentElement.dataset.theme=chosen;const modal=$("modal");if(modal)modal.dataset.theme=chosen;const btn=$("theme-toggle");if(btn){btn.textContent=chosen==="dark"?"☀️ Tema claro":"🌙 Tema escuro";btn.setAttribute("aria-pressed",String(chosen==="dark"));}try{localStorage.setItem("core-orca-theme",chosen)}catch(_){}}
function initCoreTheme(){let saved="light";try{saved=localStorage.getItem("core-orca-theme")||"light"}catch(_){}applyCoreTheme(saved);const btn=$("theme-toggle");if(btn&&!btn.dataset.bound){btn.dataset.bound="1";btn.addEventListener("click",()=>applyCoreTheme(document.documentElement.dataset.theme==="dark"?"light":"dark"));}}
async function init(){
  initCoreTheme();
  const {data:{session}}=await sb.auth.getSession();
  if(session) await showApp(session); else showLogin();
  sb.auth.onAuthStateChange(async(event,session)=>{if(event==="PASSWORD_RECOVERY"&&session){currentSession=session;showRecoveryPasswordForm();return}if(session)await showApp(session);else showLogin()});
}
function showLogin(){$("login-screen").classList.remove("hidden");$("app").classList.add("hidden");$("maintenance-screen")?.classList.add("hidden")}
function showMaintenanceScreen(status){
 maintenanceActive=true;
 $("login-screen")?.classList.add("hidden");$("app")?.classList.add("hidden");
 const screen=$("maintenance-screen");if(!screen)return;
 $("maintenance-screen-message").textContent=status?.message||"Estamos realizando uma manutenção no sistema. Tente novamente em alguns instantes.";
 $("maintenance-screen-updated").textContent=status?.updated_at?`Última atualização: ${new Date(status.updated_at).toLocaleString("pt-BR")}`:"";
 screen.classList.remove("hidden");
}
async function fetchMaintenanceStatus(){
 const {data,error}=await sb.rpc("core_orca_maintenance_status");
 if(error)throw error;
 return data||{active:false};
}
async function enforceMaintenanceGate(){
 if(!currentSession?.user?.id)return true;
 await loadCurrentProfile(currentSession.user);
 if(currentUserProfile?.is_platform_admin){maintenanceActive=false;$("maintenance-screen")?.classList.add("hidden");return true}
 const status=await fetchMaintenanceStatus();
 if(status.active){showMaintenanceScreen(status);return false}
 maintenanceActive=false;$("maintenance-screen")?.classList.add("hidden");return true;
}
async function maintenancePoll(){
 if(maintenancePollBusy||!currentSession?.user?.id||document.visibilityState!=="visible")return;
 maintenancePollBusy=true;
 try{
   if(currentUserProfile?.is_platform_admin)return;
   const status=await fetchMaintenanceStatus();
   if(status.active){showMaintenanceScreen(status);return}
   if(maintenanceActive){maintenanceActive=false;$("maintenance-screen")?.classList.add("hidden");await showApp(currentSession)}
   
 }catch(error){console.warn("Verificação de manutenção:",error)}
 finally{maintenancePollBusy=false}
}
async function renderMaintenanceNotices(status=null){
 if(currentUserProfile?.is_platform_admin)return;
 try{
  const {data,error}=await sb.rpc("core_orca_list_maintenance_notices");if(error)throw error;
  const now=Date.now(),notices=(data||[]).filter(n=>{const start=new Date(n.starts_at).getTime(),end=n.ends_at?new Date(n.ends_at).getTime():Infinity;return now>=start-Number(n.lead_hours||0)*3600000&&now<=end});
  document.getElementById("maintenance-user-notices")?.remove();if(!notices.length)return;
  const el=document.createElement("div");el.id="maintenance-user-notices";el.className="maintenance-user-notices";
  el.innerHTML=notices.map(n=>`<article><b>${esc(n.title)}</b><span>${esc(n.message||"Manutenção programada.")}</span><small>Início previsto: ${new Date(n.starts_at).toLocaleString("pt-BR")}${n.ends_at?" · Término: "+new Date(n.ends_at).toLocaleString("pt-BR"):""}</small></article>`).join("");
  document.body.appendChild(el);window.setTimeout(()=>{el.classList.add("maintenance-notice-dismiss");window.setTimeout(()=>el.remove(),350)},10000);
 }catch(error){console.warn("Avisos de manutenção:",error)}
}
async function showApp(session){
 currentSession=session;
 if(!singleSessionClaimed){
   const claim=await claimSingleSession(session.user);
   if(!claim.ok){
     if(claim.blocked)await blockDuplicateLogin();
     else {
       await sb.auth.signOut({scope:"local"});
       showLogin();
       const box=$("login-error");
       if(box)box.textContent="Não foi possível validar a sessão única. Tente novamente.";
     }
     return;
   }
 }
 // V037: valida a licença da empresa antes de liberar a aplicação.
 // O administrador da plataforma não é bloqueado por licença de empresa.
 $("app").classList.add("hidden");
 $("login-screen").classList.add("hidden");
 $("user-email").textContent=session.user.email||"";
 await loadCurrentProfile(session.user);
 if(!currentUserProfile?.is_platform_admin){
   try{const maintenance=await fetchMaintenanceStatus();if(maintenance.active){showMaintenanceScreen(maintenance);return}}catch(error){console.error("Estado da manutenção não pôde ser consultado:",error);showLogin();const box=$("login-error");if(box)box.textContent="Não foi possível verificar a disponibilidade do sistema. Tente novamente.";return}
   const licenseOk=await validateCompanyLicense();
   if(!licenseOk)return;
 }
 $("app").classList.remove("hidden");
 if(currentUserProfile?.deve_trocar_senha){forcePasswordChange();return}
 v054PresencePulse();
 await refreshAll();
 await showLicenseExpiryNotice();
  if(!currentUserProfile?.deve_trocar_senha)await renderMaintenanceNotices();
}

async function getCompanyLicenseStatus(){
 try{
   const {data,error}=await sb.rpc("minha_empresa_licenca_v037");
   if(error){console.error("Licença da empresa:",error);return null}
   return data||null;
 }catch(error){console.error("Licença da empresa:",error);return null}
}

function formatLicenseDate(value){
 if(!value)return "";
 return new Date(String(value).slice(0,10)+"T12:00:00").toLocaleDateString("pt-BR");
}

async function validateCompanyLicense(){
 const lic=await getCompanyLicenseStatus();
 // Falha de consulta não bloqueia o sistema para evitar indisponibilidade por erro de rede/migração.
 if(!lic)return true;
 if(lic.expirada || lic.ativa===false){
   const motivo=lic.expirada
     ? `A licença desta empresa expirou em ${formatLicenseDate(lic.licenca_validade)}.`
     : "A licença desta empresa está bloqueada.";
   await releaseSingleSession();
   await sb.auth.signOut();
   showLogin();
   const box=$("login-error");
   if(box)box.textContent=`${motivo} Entre em contato com o administrador do sistema.`;
   return false;
 }
 return true;
}

async function showLicenseExpiryNotice(){
 if(currentUserProfile?.is_platform_admin)return;
 document.getElementById("license-expiry-notice")?.remove();
 const lic=await getCompanyLicenseStatus();
 if(!lic || !lic.licenca_validade || lic.expirada || lic.ativa===false)return;
 const dias=Number(lic.dias_restantes);
 if(!Number.isFinite(dias) || dias<0 || dias>10)return;
 const el=document.createElement("div");
 el.id="license-expiry-notice";
 el.className="license-expiry-notice";
 el.innerHTML=`<button type="button" class="license-notice-close" aria-label="Fechar">×</button><b>Licença próxima do vencimento</b><span>Sua licença irá expirar em <strong>${formatLicenseDate(lic.licenca_validade)}</strong>.</span>`;
 document.body.appendChild(el);
 el.querySelector("button").onclick=()=>el.remove();
}

async function refreshAll(){
  if(!currentSession)return;
  await loadCurrentProfile(currentSession.user);
  if(currentUserProfile?.is_platform_admin){
    await loadSaasAdmin();
    applyPermissions();
    navigate("admin-manutencao");
    return;
  }
  await Promise.all([loadCompanyModules(),loadClientes(),loadMateriais(),loadServicos(),loadOrcamentos(),loadOrdens(),loadAgenda(),loadFinanceiro(),loadTecnicos(),loadFornecedores(),loadCompras(),loadUsuarios(),loadEmpresa(),loadRecibos(),loadListasMateriais(),loadCargos(),loadCobrancas()]);
  await loadDashboardNotificationSettings();
  applyPermissions();renderDashboard();renderCurrent();
  
}
function renderCurrent(){
  if(currentPage==="clientes")renderClientes();
  if(currentPage==="materiais")renderMateriais();
  if(currentPage==="lista-materiais")renderListasMateriais();
  if(currentPage==="servicos")renderServicos();
  if(currentPage==="estoque")renderEstoque();
  if(currentPage==="reposicao-estoque")renderReposicaoEstoque();
  if(currentPage==="orcamentos")renderOrcamentos();
  if(currentPage==="os")renderOS();
  if(currentPage==="agenda")renderAgenda();
  if(currentPage==="financeiro")renderFinanceiro();
  if(currentPage==="tecnicos")renderTecnicos();
  if(currentPage==="configuracoes"){renderEmpresa();renderChamadosConfig();}
  if(currentPage==="fornecedores")renderFornecedores();
  if(currentPage==="compras")renderCompras();
  if(currentPage==="usuarios")renderUsuarios();
  if(currentPage==="relatorios")renderRelatorios();
  if(currentPage==="recibos")renderRecibos();
  if(currentPage==="cobrancas")renderCobrancas();
 if(currentPage==="notas-fiscais")fiscalLoad();
  if(currentPage==="cargos")renderCargos();
  if(["admin-empresas"].includes(currentPage) && isAuthorizedPlatformAdmin()){renderSaasAdmin();refreshV054AdminStats()}
  if(["admin-manutencao","admin-avisos"].includes(currentPage) && isAuthorizedPlatformAdmin())maintenanceAdminRefresh();
  if(currentPage==="admin-chamados" && isAuthorizedPlatformAdmin())supportLoadAdminTickets();
  if(currentPage==="suporte")supportLoadUserTickets();
  if(currentPage==="chamados-internos")chamadosInternosLoad();
  if(currentPage==="catalogo-base"){renderCatalogoBase()}
  if(currentPage==="unifilar")renderUnifilar();
  if(currentPage==="levantamento")levInit();
}
async function loadCompanyModules(){ if(currentUserProfile?.is_platform_admin){companyModules={};return} const {data,error}=await sb.rpc("minha_empresa_modulos_v040"); if(error){console.warn("Módulos comerciais:",error.message);companyModules={importar_catalogo:false};return} companyModules=data||{}; }
function commercialModuleEnabled(m){return companyModules?.[m]!==false}

async function loadClientes(){
 const empresaId=currentUserProfile?.empresa_id;
 if(!empresaId){clientes=[];return}
 const {data,error}=await sb.from("clientes").select("*")
   .eq("empresa_id",empresaId).eq("ativo",true).order("nome");
 if(error)return toast("Clientes: "+error.message);
 clientes=data||[];
}
async function loadMateriais(){
 try{
   let all=[],from=0,pageSize=1000;
   while(true){
     const {data,error}=await sb.from("materiais").select("*").eq("ativo",true).order("nome").range(from,from+pageSize-1);
     if(error)throw error;
     const rows=data||[];
     all.push(...rows);
     if(rows.length<pageSize)break;
     from+=pageSize;
   }
   materiais=all;
 }catch(error){
   console.error("Materiais:",error);
   toast("Materiais: "+error.message);
 }
}
async function loadServicos(){const {data,error}=await sb.from("servicos").select("*").eq("ativo",true).order("nome");if(error)return toast("Serviços: execute o SQL da V2 no Supabase. "+error.message);servicos=data||[]}
async function loadOrcamentos(){const {data,error}=await sb.from("orcamentos").select("*,clientes(nome)").order("created_at",{ascending:false});if(error){orcamentos=[];return}orcamentos=data||[]}
async function loadOrdens(){const {data,error}=await sb.from("ordens_servico").select("*,clientes(nome)").order("created_at",{ascending:false});if(error){ordens=[];return}ordens=data||[]}

async function loadAgenda(){const {data,error}=await sb.from("agenda").select("*,clientes(nome),ordens_servico(numero)").order("inicio",{ascending:true});if(error){agenda=[];return}agenda=data||[]}
async function loadFinanceiro(){const {data,error}=await sb.from("financeiro").select("*,clientes(nome),ordens_servico(numero)").order("vencimento",{ascending:true});if(error){financeiro=[];return}financeiro=data||[]}
async function loadTecnicos(){const {data,error}=await sb.from("tecnicos").select("*").order("nome");if(error){tecnicos=[];return}tecnicos=data||[]}
async function loadEmpresa(){const {data,error}=await sb.from("empresa_config").select("*").limit(1).maybeSingle();if(error){empresa=null;return}empresa=data||null}

async function loadCurrentProfile(user){
 // V034: usa a estrutura real de empresa_usuarios (auth_user_id / tipo).
 // Mantém o RPC para o Administrador da Plataforma e usa consulta direta como
 // fallback para usuários de empresa, evitando a dependência da antiga V9.
 let rpcData=null,rpcError=null;
 try{
   const r=await sb.rpc("core_orca_context");
   rpcData=r.data;rpcError=r.error;
 }catch(e){rpcError=e}
 if(rpcData?.is_platform_admin && String(user?.email||"").trim().toLowerCase()===PLATFORM_ADMIN_EMAIL){
   currentUserProfile={...rpcData,is_platform_admin:true};return;
 }
 try{
   const {data:vinculo,error}=await sb.from("empresa_usuarios")
     .select("id,empresa_id,nome,email,tipo,cargo_id,ativo,deve_trocar_senha")
     .eq("auth_user_id",user.id).eq("ativo",true).order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(error)throw error;
   if(vinculo){
     let cargoPermissions=rpcData?.permissions||{};
     if(vinculo.tipo!=="gerente" && vinculo.cargo_id){
       try{
         const {data:perms,error:pe}=await sb.rpc("meu_cargo_permissoes_v035");
         if(pe)console.warn("Permissões do cargo:",pe.message);
         else if(perms && typeof perms==="object")cargoPermissions=perms;
       }catch(e){console.warn("Permissões do cargo:",e)}
     }
     currentUserProfile={
       ...(rpcData||{}),email:user.email,nome:vinculo.nome,empresa_id:vinculo.empresa_id,
       usuario_empresa_id:vinculo.id,tipo:vinculo.tipo||"colaborador",cargo_id:vinculo.cargo_id||null,
       permissions:cargoPermissions||{},
       deve_trocar_senha:!!vinculo.deve_trocar_senha,is_platform_admin:false
     };
     return;
   }
 }catch(error){console.error("Erro ao carregar vínculo direto do usuário:",error)}
 console.error("Contexto/vínculo não encontrado:",rpcError||rpcData);
 currentUserProfile={email:user.email,is_platform_admin:false,tipo:"sem_acesso",permissions:{},context_error:rpcError?.message||"Vínculo ativo não encontrado"};
}
async function loadFornecedores(){const {data,error}=await sb.from("fornecedores").select("*").eq("ativo",true).order("nome");if(error){fornecedores=[];return}fornecedores=data||[]}
async function loadCompras(){const {data,error}=await sb.from("compras").select("*,fornecedores(nome)").order("created_at",{ascending:false});if(error){compras=[];return}compras=data||[]}
async function loadUsuarios(){const {data,error}=await sb.from("empresa_usuarios").select("*,cargos(nome)").order("nome");if(error){usuarios=[];return}usuarios=data||[]}
async function loadRecibos(){const {data,error}=await sb.from("recibos").select("*,clientes(nome)").order("created_at",{ascending:false});if(error){recibos=[];return}recibos=data||[]}
async function loadListasMateriais(){const {data,error}=await sb.from("listas_materiais").select("*,clientes(nome),orcamentos(numero),recibos!listas_materiais_recibo_id_fkey(numero),ordens_servico(numero),lista_materiais_itens(id)").order("created_at",{ascending:false});if(error){listasMateriais=[];console.warn("Listas de materiais:",error.message);return}listasMateriais=data||[]}
async function loadCargos(){const {data,error}=await sb.from("cargos").select("*").order("nome");if(error){cargos=[];return}cargos=data||[]}
async function loadSaasAdmin(){
 if(!isAuthorizedPlatformAdmin()){empresasSaas=[];return}
 const [{data,error},{data:mods,error:me}]=await Promise.all([sb.rpc("admin_list_empresas"),sb.rpc("admin_get_empresa_modulos_v040")]);
 if(error){empresasSaas=[];return}
 const mm=Object.fromEntries((mods||[]).map(x=>[x.empresa_id,x.modulos||{}]));empresasSaas=(data||[]).map(x=>({...x,modulos_ativos:mm[x.id]||{}}));if(me)console.warn("Módulos:",me.message)
}
const NOTIFICATION_TYPES=[
 {key:"estoque_baixo",label:"Estoque baixo"},
 {key:"financeiro_vencido",label:"Financeiro vencido"},
 {key:"financeiro_vencimento",label:"Vencimentos financeiros próximos"},
 {key:"agenda_dia",label:"Compromissos da agenda"},
 {key:"licenca_vencimento",label:"Licença próxima do vencimento"},
 {key:"orcamento",label:"Orçamentos"},
 {key:"ordem_servico",label:"Ordens de Serviço"},
 {key:"compras",label:"Compras"}
];
let notificationSettings=[];
let dashboardNotificationSettings=[];
let dashboardNotificationUserId=null;
async function loadDashboardNotificationSettings(){
 const id=currentUserProfile?.usuario_empresa_id;
 dashboardNotificationUserId=id||null;
 dashboardNotificationSettings=[];
 if(!id||currentUserProfile?.is_platform_admin)return;
 const {data,error}=await sb.from("usuario_notificacoes_config").select("tipo,no_sistema").eq("usuario_empresa_id",id);
 if(error){console.warn("Preferências de alertas:",error.message);return}
 if(dashboardNotificationUserId===id)dashboardNotificationSettings=data||[];
}
function dashboardAlertEnabled(tipo){
 const pref=dashboardNotificationSettings.find(x=>x.tipo===tipo);
 return pref?.no_sistema!==false;
}

async function loadNotificationSettings(userId){
 if(!userId){notificationSettings=[];return}
 const {data,error}=await sb.from("usuario_notificacoes_config").select("*").eq("usuario_empresa_id",userId);
 if(error){console.warn("Notificações:",error.message);notificationSettings=[];return}
 notificationSettings=data||[];
}
function renderNotificationSettings(){
 const sel=$("notif-user"),body=$("notif-settings-body");if(!sel||!body)return;
 const activeUsers=(usuarios||[]).filter(u=>u.ativo!==false);
 const current=sel.value||currentUserProfile?.usuario_empresa_id||activeUsers[0]?.id||"";
 sel.innerHTML=activeUsers.map(u=>`<option value="${u.id}" ${u.id===current?"selected":""}>${esc(u.nome||u.email)} — ${esc(u.email||"")}</option>`).join("");
 const map=Object.fromEntries((notificationSettings||[]).map(x=>[x.tipo,x]));
 body.innerHTML=NOTIFICATION_TYPES.map(n=>{const x=map[n.key]||{};return `<tr><td><b>${esc(n.label)}</b></td><td><input type="checkbox" data-notif-app="${n.key}" ${x.no_sistema!==false?"checked":""}></td><td><input type="checkbox" data-notif-email="${n.key}" ${x.por_email?"checked":""}></td></tr>`}).join("");
}
async function openNotificationSettings(userId){
 const id=userId||$("notif-user")?.value||currentUserProfile?.usuario_empresa_id||usuarios?.[0]?.id;if(!id)return;
 await loadNotificationSettings(id);renderNotificationSettings();
}
async function saveNotificationSettings(){
 const userId=$("notif-user")?.value;if(!userId)return toast("Selecione um usuário");
 const rows=NOTIFICATION_TYPES.map(n=>({usuario_empresa_id:userId,tipo:n.key,no_sistema:!!document.querySelector(`[data-notif-app="${n.key}"]`)?.checked,por_email:!!document.querySelector(`[data-notif-email="${n.key}"]`)?.checked}));
 const {error}=await sb.from("usuario_notificacoes_config").upsert(rows,{onConflict:"usuario_empresa_id,tipo"});if(error)return toast(error.message);
 await loadNotificationSettings(userId);
 if(userId===currentUserProfile?.usuario_empresa_id){await loadDashboardNotificationSettings();renderDashboard()}
 toast("Notificações salvas");
}
function refreshNavGroups(){
 document.querySelectorAll(".nav-group").forEach(g=>{
   const visible=[...g.querySelectorAll(".nav-subitem")].some(x=>!x.classList.contains("hidden"));
   g.classList.toggle("group-hidden",!visible);
   const active=[...g.querySelectorAll(".nav-subitem")].some(x=>x.classList.contains("active"));
   g.classList.toggle("has-active",active);if(active)g.classList.add("open");
 });
}
function initHierarchicalNav(){
 document.querySelectorAll(".nav-group-toggle").forEach(btn=>btn.onclick=()=>{const group=btn.closest(".nav-group"),opening=!group.classList.contains("open");document.querySelectorAll(".nav-group").forEach(g=>g.classList.remove("open"));if(opening)group.classList.add("open")});
 refreshNavGroups();
}

function can(module,action="read"){
 if(currentUserProfile?.is_platform_admin)return false;
 if(currentUserProfile?.tipo==="gerente")return true;
 const p=currentUserProfile?.permissions||{};
 return p[module]===true || p[module]?.[action]===true || p[module]?.all===true;
}
function isAuthorizedPlatformAdmin(){
 // Exige os dois fatores já previstos no contexto da aplicação:
 // identidade principal da plataforma + flag administrativa retornada pelo RPC.
 const email=String(currentSession?.user?.email||"").trim().toLowerCase();
 return email===PLATFORM_ADMIN_EMAIL &&
        currentUserProfile?.is_platform_admin===true;
}

function applyPermissions(){
 const platform=isAuthorizedPlatformAdmin();
 if(!platform){
   document.querySelectorAll(".platform-only").forEach(el=>el.classList.add("hidden"));
   if(["admin-plataforma","admin-manutencao","admin-avisos","admin-chamados","admin-empresas","catalogo-base"].includes(currentPage)){
     currentPage="dashboard";
     document.querySelectorAll(".page").forEach(el=>el.classList.add("hidden"));
     $("page-dashboard")?.classList.remove("hidden");
     if($("page-title"))$("page-title").textContent="Dashboard";
   }
 }
 const manager=currentUserProfile?.tipo==="gerente";
 const noAccess=!platform && (!currentUserProfile?.empresa_id || currentUserProfile?.tipo==="sem_acesso");
 // Configurações da empresa são administrativas: gerente apenas. As abas
 // fiscal e cobrança também dependem da liberação comercial correspondente.
 const configTabRules={dados:manager,cobranca:manager&&companyModules?.cobrancas===true,certificado:manager&&companyModules?.notas_fiscais===true,chamados:manager};
 document.querySelector('[data-page="configuracoes"]')?.classList.toggle("hidden",!manager);
 document.querySelector('[data-page="chamados-internos"]')?.classList.toggle("hidden",platform||noAccess);
 document.querySelectorAll("[data-config-tab]").forEach(btn=>btn.classList.toggle("hidden",!configTabRules[btn.dataset.configTab]));
 document.querySelectorAll("[data-config-panel]").forEach(panel=>panel.classList.toggle("hidden",!configTabRules[panel.dataset.configPanel]));
 if(!configTabRules[document.querySelector("[data-config-tab].active")?.dataset.configTab]){
   const first=Object.keys(configTabRules).find(k=>configTabRules[k]);
   document.querySelectorAll("[data-config-panel]").forEach(panel=>panel.classList.toggle("hidden",panel.dataset.configPanel!==first));
 }

 // Elementos exclusivos da plataforma: menu, páginas e painéis internos.
 // A classe também é aplicada diretamente ao painel Empresas e Licenças no HTML,
 // evitando que ele fique visível caso a estrutura da página seja reorganizada.
 document.querySelectorAll(".platform-only").forEach(el=>el.classList.toggle("hidden",!platform));
 if(!platform){
   document.querySelectorAll('[data-page^="admin-"], [data-page="catalogo-base"]').forEach(el=>el.classList.add("hidden"));
   ["admin-manutencao","admin-avisos","admin-chamados","admin-empresas"].forEach(k=>$(`page-${k}`)?.classList.add("hidden"));
   $("page-catalogo-base")?.classList.add("hidden");
 }
 // V036.1: permissões de gerente devem controlar apenas elementos de acesso/ação.
 // Nunca remova a classe hidden de uma seção .page aqui, pois a navegação é
 // responsável por manter somente a página atual visível.
 document.querySelectorAll(".manager-only:not(.page)").forEach(el=>el.classList.toggle("hidden",platform||!manager));
 document.querySelectorAll(".page.manager-only").forEach(el=>{
   if(platform||!manager||el.id!=="page-"+currentPage)el.classList.add("hidden");
 });

 document.querySelectorAll("[data-module]").forEach(el=>{
   const allowed=(el.dataset.module!=="notas_fiscais" || manager) && !platform && !noAccess && commercialModuleEnabled(el.dataset.module) && (manager || can(el.dataset.module,"read"));
   el.classList.toggle("hidden",!allowed);
 });

 if(platform){
   document.querySelectorAll(".nav-item:not(.platform-only)").forEach(el=>el.classList.add("hidden"));
 }else{
   document.querySelectorAll(".nav-item:not(.platform-only)").forEach(el=>{
     if(!el.dataset.module&&!el.classList.contains("manager-only"))el.classList.remove("hidden");
   });
 }

 if(!platform){document.querySelectorAll(".nav-item[data-page]:not(.platform-only)").forEach(el=>{if(!commercialModuleEnabled(commercialPageKey(el.dataset.page)))el.classList.add("hidden")});const b=$("abrir-catalogo-empresa");if(b)b.style.display=commercialModuleEnabled("importar_catalogo")?"":"none";}
 if(noAccess){
   console.warn("Usuário autenticado sem vínculo ativo com empresa:",currentUserProfile);
   setTimeout(()=>toast("Seu login não possui vínculo ativo com uma empresa. Verifique o cadastro do usuário em Gerenciar Usuários."),250);
 }
 refreshNavGroups();
}




async function calcularResultadoDashboard(){
 const osAtivas=ordens.filter(o=>o.status!=="cancelada");
 const ids=osAtivas.map(o=>o.id);
 let resultadoBruto=0,custoMateriaisOS=0;
 if(ids.length){
  const {data,error}=await sb.from("ordem_servico_itens").select("*").in("ordem_servico_id",ids);
  if(error){
   console.warn("Resultado da Dashboard:",error.message);
   $("dash-resultado").textContent=money(0);
   $("dash-custo-materiais-os").textContent=money(0);
  }else{
   const porOS=new Map();
   (data||[]).forEach(i=>{if(!porOS.has(i.ordem_servico_id))porOS.set(i.ordem_servico_id,[]);porOS.get(i.ordem_servico_id).push(i)});
   for(const o of osAtivas){
    const itens=porOS.get(o.id)||[],r=resumoFinanceiroItens(itens,o.desconto);
    const materiaisOS=itens.filter(i=>i.tipo==="material").reduce((s,i)=>{
     const m=materiais.find(x=>String(x.id)===String(i.material_id));
     const custo=Number(m?.custo||0)*Number(i.quantidade||0);
     return s+custo;
    },0);
    custoMateriaisOS+=materiaisOS;
    const lucroMateriais=itens.filter(i=>i.tipo==="material").reduce((s,i)=>{
     const m=materiais.find(x=>String(x.id)===String(i.material_id));
     return s+Number(i.quantidade||0)*(Number(i.valor_unitario||0)-Number(m?.custo||0));
    },0);
    resultadoBruto+=Math.max(0,r.servicos-r.desconto)+lucroMateriais;
   }
   $("dash-custo-materiais-os").textContent=money(custoMateriaisOS);
   const despesasPagas=financeiro.filter(f=>f.tipo==="despesa"&&f.status==="pago").reduce((s,f)=>s+Number(f.valor||0),0);
   $("dash-resultado").textContent=money(resultadoBruto-despesasPagas);
  }
 }else{
  $("dash-custo-materiais-os").textContent=money(0);
  const despesasPagas=financeiro.filter(f=>f.tipo==="despesa"&&f.status==="pago").reduce((s,f)=>s+Number(f.valor||0),0);
  $("dash-resultado").textContent=money(-despesasPagas);
 }
 const comprasConfirmadas=compras.filter(c=>c.status!=="rascunho").reduce((s,c)=>s+Number(c.total||0),0);
 $("dash-compras-materiais").textContent=money(comprasConfirmadas);
}
function renderDashboard(){
 if(currentUserProfile?.tipo==="sem_acesso"){
   const alertBox=$("dashboard-alerts");
   if(alertBox)alertBox.innerHTML='<div class="alert-item danger"><strong>Acesso da empresa não configurado</strong><span>Seu usuário está autenticado, mas não foi encontrado um vínculo ativo com uma empresa.</span></div>';
 }
  $("stat-clientes").textContent=clientes.length;
  $("stat-materiais").textContent=materiais.length;
  $("stat-baixo").textContent=materiais.filter(m=>Number(m.estoque_atual)<=Number(m.estoque_minimo)).length;
  $("stat-valor").textContent=money(materiais.reduce((s,m)=>s+Number(m.estoque_atual)*Number(m.custo),0));
  $("stat-orcamentos").textContent=orcamentos.filter(o=>!["aprovado","reprovado","cancelado"].includes(o.status)).length;
  $("stat-os").textContent=ordens.filter(o=>!["concluida","cancelada"].includes(o.status)).length;
  const recebido=financeiro.filter(f=>f.tipo!=="despesa"&&f.status==="pago").reduce((s,f)=>s+Number(f.valor),0);
  const receber=financeiro.filter(f=>f.tipo!=="despesa"&&f.status==="pendente").reduce((s,f)=>s+Number(f.valor),0);
  const despesas=financeiro.filter(f=>f.tipo==="despesa"&&f.status==="pago").reduce((s,f)=>s+Number(f.valor),0);
  $("dash-recebido").textContent=money(recebido);$("dash-receber").textContent=money(receber);$("dash-despesas").textContent=money(despesas);$("dash-resultado").textContent="Calculando...";calcularResultadoDashboard();
  $("dash-os-recentes").innerHTML=ordens.slice(0,6).map(o=>`<div class="compact-item"><span><b>${esc(o.numero)}</b><br><small>${esc(o.clientes?.nome||"-")}</small></span><span class="badge ${esc(o.status)}">${statusLabel(o.status)}</span></div>`).join("")||'<span class="muted">Nenhuma OS.</span>';
  renderAlerts();
}
function navigate(page){
 if((page.startsWith("admin-")||page==="catalogo-base") && !isAuthorizedPlatformAdmin())return toast("Acesso exclusivo ao Administrador da Plataforma.");
 if(page==="configuracoes"&&currentUserProfile?.tipo!=="gerente")return toast("Somente o gerente da empresa pode acessar as configurações da empresa.");
 if(page==="chamados-internos"&&(!currentUserProfile?.empresa_id||currentUserProfile?.is_platform_admin))return toast("Chamados internos disponíveis somente para usuários vinculados a uma empresa.");
 
 if(page==="notas-fiscais" && currentUserProfile?.tipo!=="gerente")return toast("Sem permissão.");
  if(!currentUserProfile?.is_platform_admin && (!commercialModuleEnabled(commercialPageKey(page)) || !commercialModuleEnabled(({cobrancas:"financeiro","reposicao-estoque":"estoque",levantamento:"unifilar"})[page]||commercialPageKey(page))))return toast("Módulo não contratado.");
  currentPage=page;document.querySelectorAll(".page").forEach(p=>p.classList.add("hidden"));$("page-"+page).classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  refreshNavGroups();
  if(page==="notificacoes")setTimeout(()=>openNotificationSettings(),0);
  if(page==="cobrancas")loadCobrancas().then(renderCobrancas);
  $("page-title").textContent={dashboard:"Dashboard",clientes:"Clientes",materiais:"Materiais","lista-materiais":"Lista de Materiais",servicos:"Serviços",estoque:"Estoque","reposicao-estoque":"Reposição de Estoque",orcamentos:"Orçamentos",os:"Ordens de Serviço",agenda:"Agenda",financeiro:"Financeiro",tecnicos:"Técnicos",fornecedores:"Fornecedores",compras:"Compras",relatorios:"Relatórios",recibos:"Recibos",cobrancas:"Cobranças","notas-fiscais":"Notas Fiscais",cargos:"Cargos e Permissões","admin-plataforma":"Administração da Plataforma","admin-manutencao":"Manutenção geral","admin-avisos":"Avisos de manutenção","admin-chamados":"Chamados de suporte","admin-empresas":"Empresas e Licenças","catalogo-base":"Banco de Dados Padrão","suporte":"Suporte","chamados-internos":"Chamados Internos",unifilar:"Esquema Vertical",levantamento:"Levantamento em Obra",usuarios:"Usuários",configuracoes:"Configurações"}[page];
  renderCurrent();$("sidebar").classList.remove("open");
}

/* V15.6 — busca inteligente global: texto + números */
function searchNormalize(v){
 return String(v??"")
  .normalize("NFD").replace(/[\u0300-\u036f]/g,"")
  .toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function searchDigits(v){
 return String(v??"").replace(/\D/g,"");
}
function searchFlatten(v,out=[]){
 if(v==null)return out;
 if(Array.isArray(v)){v.forEach(x=>searchFlatten(x,out));return out}
 if(typeof v==="object"){Object.values(v).forEach(x=>searchFlatten(x,out));return out}
 out.push(String(v));return out;
}
function smartSearch(record,query,extra=[]){
 const rawQuery=String(query??"").trim();
 if(!rawQuery)return true;

 const values=[...searchFlatten(record),...extra.map(x=>String(x??""))];
 const normalizedText=searchNormalize(values.join(" "));
 const words=normalizedText.split(/\s+/).filter(Boolean);

 // Uma versão somente numérica de cada campo e também do registro completo.
 // Isso permite procurar CPF/CNPJ/CEP/telefone/códigos com ou sem máscara.
 const numericFields=values.map(searchDigits).filter(Boolean);
 const allDigits=numericFields.join(" ");

 const queryTokens=searchNormalize(rawQuery).split(/\s+/).filter(Boolean);

 return queryTokens.every(term=>{
   const termDigits=searchDigits(term);
   const isNumeric=/^\d+$/.test(term);

   if(isNumeric){
     return numericFields.some(v=>v.includes(termDigits)) || allDigits.includes(termDigits);
   }

   // Termos alfanuméricos como LM0928 também podem localizar LM-0928.
   const compactTerm=term.replace(/[^a-z0-9]/g,"");
   const compactText=normalizedText.replace(/\s+/g,"");
   return words.some(w=>w.startsWith(term)||w.includes(term))
       || compactText.includes(compactTerm);
 });
}

function renderClientes(){
 const q=$("cliente-search").value;const rows=clientes.filter(c=>smartSearch(c,q));
 $("clientes-table").innerHTML=rows.map(c=>`<tr><td><b>${esc(c.nome)}</b><br><span class="muted">${esc(c.email||"")}</span></td><td>${esc(c.tipo_pessoa)}</td><td>${esc(c.documento||"-")}</td><td>${esc(c.celular||c.telefone||"-")}</td><td>${esc([c.cidade,c.estado].filter(Boolean).join("/ ")||"-")}</td><td><div class="actions"><button class="action-btn" onclick="editCliente('${c.id}')">Editar</button><button class="action-btn" onclick="deleteCliente('${c.id}')">Excluir</button></div></td></tr>`).join("")||`<tr><td colspan="6">Nenhum cliente encontrado.</td></tr>`;
}
function atualizarFiltroCategorias(id){
 const sel=$(id);if(!sel)return;
 const atual=sel.value;
 const categorias=[...new Set(materiais.map(m=>String(m.categoria||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR",{sensitivity:"base"}));
 sel.innerHTML='<option value="">Todas as categorias</option>'+categorias.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");
 if(categorias.includes(atual))sel.value=atual;
}
function renderMateriais(){
 atualizarFiltroCategorias("material-categoria-filter");const q=$("material-search").value;const categoria=$("material-categoria-filter")?.value||"";const rows=materiais.filter(m=>smartSearch(m,q)&&(!categoria||String(m.categoria||"").trim()===categoria));
 $("materiais-table").innerHTML=rows.map(m=>`<tr><td>${esc(m.codigo||"-")}</td><td><b>${esc(m.nome)}</b><br><span class="muted">${esc(m.fabricante||"")}</span></td><td>${esc(m.categoria||"-")}</td><td>${esc(m.unidade)}</td><td class="${Number(m.estoque_atual)<=Number(m.estoque_minimo)?"low":"ok"}">${Number(m.estoque_atual).toLocaleString("pt-BR")}</td><td>${money(m.custo)}</td><td>${money(m.preco_venda)}</td><td>${money(m.lucro_valor??(Number(m.preco_venda)-Number(m.custo)))}</td><td>${Number(m.lucro_percentual??(Number(m.custo)>0?((Number(m.preco_venda)-Number(m.custo))/Number(m.custo)*100):0)).toLocaleString("pt-BR",{maximumFractionDigits:2})}%</td><td><div class="actions"><button class="action-btn" onclick="editMaterial('${m.id}')">Editar</button><button class="action-btn" onclick="materialPhotos('${m.id}')">Fotos</button><button class="action-btn" onclick="deleteMaterial('${m.id}')">Excluir</button></div></td></tr>`).join("")||`<tr><td colspan="10">Nenhum material encontrado.</td></tr>`;
}
function renderServicos(){
 const q=$("servico-search").value;const rows=servicos.filter(s=>smartSearch(s,q));
 $("servicos-table").innerHTML=rows.map(s=>`<tr><td>${esc(s.codigo||"-")}</td><td><b>${esc(s.nome)}</b><br><span class="muted">${esc(s.descricao||"")}</span></td><td>${esc(s.categoria||"-")}</td><td>${esc(s.unidade||"SV")}</td><td>${money(s.valor)}</td><td><div class="actions"><button class="action-btn" onclick="editServico('${s.id}')">Editar</button><button class="action-btn" onclick="deleteServico('${s.id}')">Excluir</button></div></td></tr>`).join("")||`<tr><td colspan="6">Nenhum serviço encontrado.</td></tr>`;
}

function renderListasMateriais(){
 const q=$("lista-material-search")?.value||"";
 const rows=listasMateriais.filter(l=>smartSearch(l,q));
 const tb=$("listas-materiais-table");if(!tb)return;
 tb.innerHTML=rows.map(l=>{const vinc=l.tipo_vinculo==="orcamento"?`Orçamento ${esc(l.orcamentos?.numero||"")}`:l.tipo_vinculo==="recibo"?`Recibo ${esc(l.recibos?.numero||"")}`:l.tipo_vinculo==="ordem_servico"?`OS ${esc(l.ordens_servico?.numero||"")}`:"Sem vínculo";return `<tr><td><b>${esc(l.nome)}</b></td><td>${new Date(l.data_lista+"T12:00:00").toLocaleDateString("pt-BR")}</td><td>${esc(l.clientes?.nome||"-")}</td><td>${esc(l.responsavel_emissao||"-")}</td><td>${vinc}</td><td>${l.lista_materiais_itens?.length||0}</td><td><div class="actions"><button class="action-btn" onclick="viewListaMaterial('${l.id}')">Abrir</button><button class="action-btn" onclick="editListaMaterial('${l.id}')">Editar</button><button class="action-btn" onclick="printListaMaterial('${l.id}')">PDF / Imprimir</button><button class="action-btn danger" onclick="deleteListaMaterial('${l.id}')">Excluir</button></div></td></tr>`}).join("")||`<tr><td colspan="7">Nenhuma lista de materiais encontrada.</td></tr>`;
}

function renderEstoque(){
 atualizarFiltroCategorias("estoque-categoria-filter");const q=$("estoque-search").value;const categoria=$("estoque-categoria-filter")?.value||"";const situacao=$("estoque-situacao-filter")?.value||"";const rows=materiais.filter(m=>{const baixo=Number(m.estoque_atual)<=Number(m.estoque_minimo);return smartSearch(m,q)&&(!categoria||String(m.categoria||"").trim()===categoria)&&(!situacao||(situacao==="baixo"?baixo:!baixo));});
 $("estoque-table").innerHTML=rows.map(m=>{const low=Number(m.estoque_atual)<=Number(m.estoque_minimo);return `<tr><td><b>${esc(m.nome)}</b><br><span class="muted">${esc(m.codigo||"")}</span></td><td>${Number(m.estoque_atual).toLocaleString("pt-BR")} ${esc(m.unidade)}</td><td>${Number(m.estoque_minimo).toLocaleString("pt-BR")}</td><td class="${low?"low":"ok"}">${low?"ESTOQUE BAIXO":"OK"}</td><td>${new Date(m.updated_at).toLocaleString("pt-BR")}</td></tr>`}).join("")||`<tr><td colspan="5">Nenhum material encontrado.</td></tr>`;
}
function materiaisEstoqueBaixo(){
 return materiais.filter(m=>Number(m.estoque_atual||0)<=Number(m.estoque_minimo||0));
}
const reposicaoEstado={};
function salvarEstadoReposicaoVisivel(){
 const tb=$("reposicao-estoque-table");if(!tb)return;
 tb.querySelectorAll("tr[data-material-id]").forEach(tr=>{reposicaoEstado[tr.dataset.materialId]={selecionado:!!tr.querySelector(".reposicao-check")?.checked,quantidade:tr.querySelector(".reposicao-qtd")?.value||"",observacoes:tr.querySelector(".reposicao-obs")?.value||""}});
}
function renderReposicaoEstoque(){
 const tb=$("reposicao-estoque-table");if(!tb)return;
 salvarEstadoReposicaoVisivel();
 const todos=materiaisEstoqueBaixo();
 const categoriaSel=$("reposicao-categoria-filter");
 if(categoriaSel){
   const atual=categoriaSel.value;
   const categorias=[...new Set(todos.map(m=>String(m.categoria||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR",{sensitivity:"base"}));
   categoriaSel.innerHTML='<option value="">Todas as categorias</option>'+categorias.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");
   if(categorias.includes(atual))categoriaSel.value=atual;
 }
 const q=$("reposicao-search")?.value||"";
 const categoria=$("reposicao-categoria-filter")?.value||"";
 const rows=todos.filter(m=>smartSearch(m,q)&&(!categoria||String(m.categoria||"")===categoria));
 tb.innerHTML=rows.map(m=>{
   const prev=reposicaoEstado[m.id];
   const atual=Number(m.estoque_atual||0),min=Number(m.estoque_minimo||0);
   const sugerida=Math.max(1,min-atual);
   return `<tr data-material-id="${esc(m.id)}"><td style="text-align:center"><input type="checkbox" class="reposicao-check" ${prev?.selecionado?"checked":""}></td><td>${esc(m.codigo||"-")}</td><td><b>${esc(m.nome)}</b><br><span class="muted">${esc(m.fabricante||"")}</span></td><td class="low">${atual.toLocaleString("pt-BR")} ${esc(m.unidade||"")}</td><td>${min.toLocaleString("pt-BR")} ${esc(m.unidade||"")}</td><td><input class="reposicao-qtd" type="number" min="0" step="any" value="${esc(prev?.quantidade||sugerida)}" style="min-width:95px;width:100%"></td><td><input class="reposicao-obs" type="text" value="${esc(prev?.observacoes||"")}" placeholder="Observações..." style="min-width:220px;width:100%"></td></tr>`;
 }).join("")||`<tr><td colspan="7">Nenhum material com estoque baixo.</td></tr>`;
 atualizarBotaoSelecionarTodosReposicao();
}
function atualizarBotaoSelecionarTodosReposicao(){
 const btn=$("reposicao-selecionar-todos");if(!btn)return;
 const checks=[...document.querySelectorAll("#reposicao-estoque-table .reposicao-check")];
 btn.textContent=checks.length&&checks.every(c=>c.checked)?"Desmarcar todos":"Selecionar todos";
}
function toggleTodosReposicao(){
 const checks=[...document.querySelectorAll("#reposicao-estoque-table .reposicao-check")];
 if(!checks.length)return;
 const marcar=!checks.every(c=>c.checked);checks.forEach(c=>c.checked=marcar);atualizarBotaoSelecionarTodosReposicao();
}
function dadosEmpresaComoClienteHTML(){
 const e=empresa||{};
 const nome=e.razao_social||e.nome_fantasia||"Empresa não cadastrada";
 const endereco=[e.endereco,e.cidade,e.uf].filter(Boolean).join(" - ");
 return `<div class="section"><div class="section-title">Cliente</div><div class="client-data-grid"><p><b>${esc(nome)}</b></p>${e.nome_fantasia&&e.razao_social?`<p><b>Nome fantasia:</b> ${esc(e.nome_fantasia)}</p>`:""}${e.cnpj?`<p><b>CNPJ:</b> ${esc(e.cnpj)}</p>`:""}${endereco?`<p><b>Endereço:</b> ${esc(endereco)}</p>`:""}${e.telefone?`<p><b>Telefone:</b> ${esc(e.telefone)}</p>`:""}${e.email?`<p><b>E-mail:</b> ${esc(e.email)}</p>`:""}</div></div>`;
}
function gerarPDFReposicaoEstoque(){
 const selecionados=[...document.querySelectorAll("#reposicao-estoque-table tr[data-material-id]")].filter(tr=>tr.querySelector(".reposicao-check")?.checked);
 if(!selecionados.length)return toast("Selecione ao menos um material para gerar o PDF.");
 const itens=selecionados.map(tr=>{
   const m=materiais.find(x=>String(x.id)===String(tr.dataset.materialId));
   const qtd=Number(tr.querySelector(".reposicao-qtd")?.value||0);
   const obs=tr.querySelector(".reposicao-obs")?.value?.trim()||"";
   return {tipo:"material",descricao:`${m?.codigo?m.codigo+" — ":""}${m?.nome||"Material"}${obs?" — Obs.: "+obs:""}`,quantidade:qtd,valor_unitario:0};
 });
 const header=`${dadosEmpresaComoClienteHTML()}<p><b>Data:</b> ${new Date().toLocaleDateString("pt-BR")}</p><p><b>Finalidade:</b> Reposição de estoque</p>`;
 const notes=`<div class="section"><div class="section-title">Controle de estoque</div><p>Lista gerada a partir dos materiais com estoque atual igual ou abaixo do estoque mínimo cadastrado.</p></div>`;
 printDocument("Reposição de Estoque",header,itens,notes);
}

function renderOrcamentos(){
 const q=$("orcamento-search").value;const rows=orcamentos.filter(o=>smartSearch(o,q));
 $("orcamentos-table").innerHTML=rows.map(o=>`<tr><td><b>${esc(o.numero)}</b></td><td>${esc(o.clientes?.nome||"-")}</td><td>${new Date(o.data_orcamento+"T12:00:00").toLocaleDateString("pt-BR")}</td><td><span class="badge ${esc(o.status)}">${statusLabel(o.status)}</span></td><td><div class="actions"><button class="action-btn" onclick="viewOrcamento('${o.id}')">Abrir</button><button class="action-btn" onclick="editOrcamento('${o.id}')">Editar</button><button class="action-btn" onclick="duplicateOrcamento('${o.id}')">Duplicar</button><button class="action-btn" onclick="convertOrcamento('${o.id}')">Gerar OS</button><button class="action-btn danger" onclick="deleteOrcamento('${o.id}')">Excluir</button></div></td></tr>`).join("")||`<tr><td colspan="6">Nenhum orçamento encontrado.</td></tr>`;
}
async function deleteOrcamento(id){const o=orcamentos.find(x=>x.id===id);if(!o||!confirm(`Excluir o orçamento ${o.numero}?`))return;const {error}=await sb.from("orcamentos").delete().eq("id",id);if(error)return toast(error.message);await loadOrcamentos();renderOrcamentos();renderDashboard();toast("Orçamento excluído")}
function renderOS(){
 const q=$("os-search").value, sf=$("os-status-filter").value;const rows=ordens.filter(o=>(!sf||o.status===sf)&&smartSearch(o,q));
 $("os-table").innerHTML=rows.map(o=>{const podeEditar=o.status==="concluida"?currentUserProfile?.tipo==="gerente":(o.status!=="cancelada"&&can("os","write"));return `<tr><td><b>${esc(o.numero)}</b></td><td>${esc(o.clientes?.nome||"-")}</td><td>${new Date(o.data_abertura+"T12:00:00").toLocaleDateString("pt-BR")}</td><td>${esc(o.responsavel||"-")}</td><td><span class="badge ${esc(o.status)}">${statusLabel(o.status)}</span></td><td><div class="actions"><button class="action-btn" onclick="viewOS('${o.id}')">Abrir</button>${podeEditar?`<button class="action-btn" onclick="editOS('${o.id}')">Editar</button>`:""}<button class="action-btn danger" onclick="deleteOS('${o.id}')">Excluir</button>${o.status!=="concluida"&&o.status!=="cancelada"?`<button class="action-btn" onclick="concluirOS('${o.id}')">Concluir</button>`:""}</div></td></tr>`}).join("")||`<tr><td colspan="6">Nenhuma OS encontrada.</td></tr>`;
}


async function deleteOS(id){const o=ordens.find(x=>x.id===id);if(!o||!confirm(`Excluir a OS ${o.numero}?`))return;const {error}=await sb.from("ordens_servico").delete().eq("id",id);if(error)return toast(error.message);await Promise.all([loadOrdens(),loadRecibos()]);renderOS();renderDashboard();toast("OS excluída")}
function renderAgenda(){
 const q=$("agenda-search").value.toLowerCase();
 const rows=agenda.filter(a=>[a.titulo,a.responsavel,a.status,a.clientes?.nome,a.ordens_servico?.numero].some(v=>String(v||"").toLowerCase().includes(q)));
 const podeEditar=can("agenda","write");
 $("agenda-table").innerHTML=rows.map(a=>`<tr><td>${new Date(a.inicio).toLocaleString("pt-BR")}</td><td><b>${esc(a.titulo)}</b><br><span class="muted">${esc(a.ordens_servico?.numero||"")}</span></td><td>${esc(a.clientes?.nome||"-")}</td><td>${esc(a.responsavel||"-")}</td><td><span class="badge ${esc(a.status)}">${statusLabel(a.status)}</span></td><td><div class="actions">${podeEditar?`<button class="action-btn" onclick="editAgenda('${a.id}')">Editar</button>`:""}<button class="action-btn danger" onclick="deleteAgenda('${a.id}')">Excluir</button></div></td></tr>`).join("")||`<tr><td colspan="6">Nenhum agendamento.</td></tr>`;
}

function renderFinanceiro(){
 const q=$("financeiro-search").value.toLowerCase(), now=new Date().toISOString().slice(0,10);
 const rows=financeiro.filter(f=>[f.tipo,f.descricao,f.status,f.forma_pagamento,f.clientes?.nome,f.ordens_servico?.numero].some(v=>String(v||"").toLowerCase().includes(q)));
 $("financeiro-table").innerHTML=rows.map(f=>`<tr><td class="${f.tipo==="despesa"?"type-despesa":"type-receita"}">${statusLabel(f.tipo||"receita")}</td><td><b>${esc(f.descricao)}</b><br><span class="muted">${esc(f.ordens_servico?.numero||"")}</span></td><td>${esc(f.clientes?.nome||"-")}</td><td>${f.vencimento?new Date(f.vencimento+"T12:00:00").toLocaleDateString("pt-BR"):"-"}</td><td>${money(f.valor)}</td><td>${esc(statusLabel(f.forma_pagamento||"-"))}</td><td><span class="badge ${esc(f.status)}">${statusLabel(f.status)}</span></td><td><div class="actions">${f.status!=="pago"?`<button class="action-btn" onclick="markPaid('${f.id}')">Baixar</button>`:""}<button class="action-btn" onclick="deleteFinance('${f.id}')">Excluir</button></div></td></tr>`).join("")||`<tr><td colspan="8">Nenhum lançamento.</td></tr>`;
 const receber=financeiro.filter(f=>f.tipo!=="despesa"&&f.status!=="pago"&&f.status!=="cancelado").reduce((s,f)=>s+Number(f.valor),0);
 const recebido=financeiro.filter(f=>f.tipo!=="despesa"&&f.status==="pago").reduce((s,f)=>s+Number(f.valor),0);
 const vencido=financeiro.filter(f=>f.tipo!=="despesa"&&f.status!=="pago"&&f.status!=="cancelado"&&f.vencimento&&f.vencimento<now).reduce((s,f)=>s+Number(f.valor),0);
 $("fin-receber").textContent=money(receber);$("fin-recebido").textContent=money(recebido);$("fin-vencido").textContent=money(vencido);
}
function agendaDateTimeLocal(value){
 if(!value)return "";
 const d=new Date(value);
 if(Number.isNaN(d.getTime()))return "";
 return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function agendaForm(a=null){
 const editando=!!a?.id;
 if(editando&&!can("agenda","write"))return toast("Você não tem permissão para editar agendamentos.");
 openModal(editando?"Editar agendamento":"Novo agendamento",`<form id="entity-form"><div class="form-grid"><label>Título*<input id="f-titulo" required maxlength="180" value="${esc(a?.titulo||"")}"></label><label>Cliente<select id="f-cliente"><option value="">Sem cliente</option>${clientes.map(c=>`<option value="${c.id}" ${c.id===a?.cliente_id?"selected":""}>${esc(c.nome)}</option>`).join("")}</select></label><label>OS<select id="f-os"><option value="">Sem OS</option>${ordens.map(o=>`<option value="${o.id}" ${o.id===a?.ordem_servico_id?"selected":""}>${esc(o.numero)} — ${esc(o.clientes?.nome||"")}</option>`).join("")}</select></label><label>Responsável<select id="f-responsavel"><option value="">Selecione...</option>${tecnicos.filter(t=>t.ativo).map(t=>`<option value="${esc(t.nome)}" ${t.nome===a?.responsavel?"selected":""}>${esc(t.nome)}</option>`).join("")}</select></label><label>Início*<input id="f-inicio" type="datetime-local" required value="${agendaDateTimeLocal(a?.inicio)}"></label><label>Fim<input id="f-fim" type="datetime-local" value="${agendaDateTimeLocal(a?.fim)}"></label><label>Status<select id="f-status"><option value="agendado" ${(a?.status||"agendado")==="agendado"?"selected":""}>Agendado</option><option value="confirmado" ${a?.status==="confirmado"?"selected":""}>Confirmado</option><option value="concluido" ${a?.status==="concluido"?"selected":""}>Concluído</option><option value="cancelado" ${a?.status==="cancelado"?"selected":""}>Cancelado</option></select></label><label class="span-2">Observações<textarea id="f-obs">${esc(a?.observacoes||"")}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">${editando?"Salvar alterações":"Salvar agendamento"}</button></div></form>`);
 $("entity-form").onsubmit=async e=>{
  e.preventDefault();
  const inicio=$("f-inicio").value, fim=$("f-fim").value;
  if(!inicio)return toast("Informe a data e hora de início.");
  if(fim&&new Date(fim)<new Date(inicio))return toast("O término não pode ser anterior ao início.");
  const obj={titulo:$("f-titulo").value.trim(),cliente_id:$("f-cliente").value||null,ordem_servico_id:$("f-os").value||null,responsavel:$("f-responsavel").value.trim(),inicio:new Date(inicio).toISOString(),fim:fim?new Date(fim).toISOString():null,status:$("f-status").value,observacoes:$("f-obs").value.trim()};
  const {error}=editando?await sb.from("agenda").update(obj).eq("id",a.id):await sb.from("agenda").insert(obj);
  if(error)return toast("Não foi possível salvar o agendamento: "+error.message);
  closeModal();await loadAgenda();renderAgenda();renderDashboard();
  toast(editando?"Agendamento atualizado.":"Agendamento criado.");
 };
 enhanceAllSelects($("modal-body"));
}
function editAgenda(id){
 const a=agenda.find(x=>x.id===id);
 if(!a)return toast("Agendamento não encontrado.");
 agendaForm(a);
}

async function deleteAgenda(id){if(!confirm("Excluir agendamento?"))return;const {error}=await sb.from("agenda").delete().eq("id",id);if(error)return toast(error.message);await loadAgenda();renderAgenda()}
function financeiroForm(){
 openModal("Novo lançamento",`<form id="entity-form"><div class="form-grid"><label>Tipo<select id="f-tipo"><option value="receita">Receita</option><option value="despesa">Despesa</option></select></label><label>Descrição*<input id="f-descricao" required></label><label>Cliente<select id="f-cliente"><option value="">Sem cliente</option>${clientes.map(c=>`<option value="${c.id}">${esc(c.nome)}</option>`).join("")}</select></label><label>OS<select id="f-os"><option value="">Sem OS</option>${ordens.map(o=>`<option value="${o.id}">${esc(o.numero)}</option>`).join("")}</select></label><label>Valor*<input id="f-valor" type="number" min="0" step="0.01" required></label><label>Vencimento<input id="f-vencimento" type="date"></label><label>Forma de pagamento<select id="f-pagamento"><option value="">Não definida</option><option value="pix">PIX</option><option value="dinheiro">Dinheiro</option><option value="cartao_credito">Cartão de crédito</option><option value="cartao_debito">Cartão de débito</option><option value="boleto">Boleto</option><option value="transferencia">Transferência</option></select></label><label>Status<select id="f-status"><option value="pendente">Pendente</option><option value="pago">Pago</option><option value="cancelado">Cancelado</option></select></label><label class="span-2">Observações<textarea id="f-obs"></textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 $("entity-form").onsubmit=async e=>{e.preventDefault();const status=$("f-status").value,obj={tipo:$("f-tipo").value,descricao:$("f-descricao").value.trim(),cliente_id:$("f-cliente").value||null,ordem_servico_id:$("f-os").value||null,valor:Number($("f-valor").value),vencimento:$("f-vencimento").value||null,forma_pagamento:$("f-pagamento").value||null,status,data_pagamento:status==="pago"?new Date().toISOString():null,observacoes:$("f-obs").value.trim()};const {error}=await sb.from("financeiro").insert(obj);if(error)return toast(error.message);closeModal();await loadFinanceiro();renderFinanceiro();renderDashboard();toast("Lançamento criado")};
}
async function markPaid(id){const {error}=await sb.from("financeiro").update({status:"pago",data_pagamento:new Date().toISOString()}).eq("id",id);if(error)return toast(error.message);await loadFinanceiro();renderFinanceiro()}
async function deleteFinance(id){if(!confirm("Excluir lançamento?"))return;const {error}=await sb.from("financeiro").delete().eq("id",id);if(error)return toast(error.message);await loadFinanceiro();renderFinanceiro()}




function renderAlerts(){
 const box=$("dashboard-alerts");if(!box)return;
 const todayStr=today(), in7=new Date();in7.setDate(in7.getDate()+7);const in7s=in7.toISOString().slice(0,10);
 const alerts=[];
 const low=materiais.filter(m=>Number(m.estoque_atual)<=Number(m.estoque_minimo));
 if(low.length&&dashboardAlertEnabled("estoque_baixo"))alerts.push({type:"warning",title:`${low.length} material(is) com estoque baixo`,text:low.slice(0,4).map(m=>`${m.codigo?m.codigo+" - ":""}${m.nome}`).join(", ")+(low.length>4?"...":"")});
 const overdue=financeiro.filter(f=>f.status==="pendente"&&f.vencimento&&f.vencimento<todayStr);
 if(overdue.length&&dashboardAlertEnabled("financeiro_vencido"))alerts.push({type:"danger",title:`${overdue.length} lançamento(s) financeiro(s) vencido(s)`,text:`Total vencido: ${money(overdue.reduce((s,f)=>s+Number(f.valor),0))}`});
 const soon=financeiro.filter(f=>f.status==="pendente"&&f.vencimento&&f.vencimento>=todayStr&&f.vencimento<=in7s);
 if(soon.length&&dashboardAlertEnabled("financeiro_vencimento"))alerts.push({type:"info",title:`${soon.length} vencimento(s) nos próximos 7 dias`,text:`Total: ${money(soon.reduce((s,f)=>s+Number(f.valor),0))}`});
 const ag=agenda.filter(a=>a.status!=="cancelado"&&a.status!=="concluido"&&String(a.inicio).slice(0,10)===todayStr);
 if(ag.length&&dashboardAlertEnabled("agenda_dia"))alerts.push({type:"info",title:`${ag.length} compromisso(s) hoje`,text:ag.slice(0,4).map(a=>a.titulo).join(", ")});
 box.innerHTML=alerts.map(a=>`<div class="alert-item ${a.type}"><strong>${esc(a.title)}</strong><span>${esc(a.text)}</span></div>`).join("")||'<div class="alert-item"><strong>Nenhum alerta crítico</strong><span>Estoque, agenda e financeiro sem alertas para exibir.</span></div>';
}
function reportRange(){
 let ini=$("rel-inicio")?.value, fim=$("rel-fim")?.value;
 if(!ini||!fim){const d=new Date(), first=new Date(d.getFullYear(),d.getMonth(),1);ini=first.toISOString().slice(0,10);fim=today();if($("rel-inicio"))$("rel-inicio").value=ini;if($("rel-fim"))$("rel-fim").value=fim}
 return {ini,fim};
}
function renderRelatorios(){
 const {ini,fim}=reportRange();
 const fin=financeiro.filter(f=>{const d=String(f.data_pagamento||f.vencimento||f.created_at||"").slice(0,10);return d>=ini&&d<=fim});
 const receitas=fin.filter(f=>f.tipo!=="despesa"&&f.status==="pago").reduce((s,f)=>s+Number(f.valor),0);
 const despesas=fin.filter(f=>f.tipo==="despesa"&&f.status==="pago").reduce((s,f)=>s+Number(f.valor),0);
 const os=ordens.filter(o=>o.status==="concluida"&&String(o.data_conclusao||"").slice(0,10)>=ini&&String(o.data_conclusao||"").slice(0,10)<=fim);
 $("rel-receitas").textContent=money(receitas);$("rel-despesas").textContent=money(despesas);$("rel-resultado").textContent=money(receitas-despesas);$("rel-os").textContent=os.length;
 const groups=["pendente","pago","cancelado"].map(st=>({st,total:fin.filter(f=>f.status===st).reduce((s,f)=>s+Number(f.valor),0),n:fin.filter(f=>f.status===st).length}));
 $("rel-fin-status").innerHTML=groups.map(g=>`<div class="compact-item"><span>${statusLabel(g.st)} (${g.n})</span><b>${money(g.total)}</b></div>`).join("");
 const low=materiais.filter(m=>Number(m.estoque_atual)<=Number(m.estoque_minimo)).sort((a,b)=>Number(a.estoque_atual)-Number(b.estoque_atual));
 $("rel-low-stock").innerHTML=low.slice(0,20).map(m=>`<div class="compact-item"><span>${esc(m.codigo||"")} ${esc(m.nome)}</span><b>${m.estoque_atual} ${esc(m.unidade||"")}</b></div>`).join("")||'<span class="muted">Nenhum material abaixo do mínimo.</span>';
}
function csvCell(v){const s=String(v??"");return `"${s.replaceAll('"','""')}"`}
function downloadCSV(filename,headers,rows){
 const content="\ufeff"+[headers.map(csvCell).join(";"),...rows.map(r=>r.map(csvCell).join(";"))].join("\r\n");
 const blob=new Blob([content],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),500);
}
function exportFinanceiro(){
 const {ini,fim}=reportRange(), rows=financeiro.filter(f=>{const d=String(f.data_pagamento||f.vencimento||f.created_at||"").slice(0,10);return d>=ini&&d<=fim});
 downloadCSV(`financeiro_${ini}_${fim}.csv`,["Tipo","Descrição","Cliente","OS","Vencimento","Valor","Forma de pagamento","Status","Data pagamento"],rows.map(f=>[statusLabel(f.tipo||"receita"),f.descricao,f.clientes?.nome||"",f.ordens_servico?.numero||"",f.vencimento||"",Number(f.valor).toFixed(2),statusLabel(f.forma_pagamento||""),statusLabel(f.status),f.data_pagamento?new Date(f.data_pagamento).toLocaleString("pt-BR"):""]));
}
function exportOS(){
 const {ini,fim}=reportRange(),rows=ordens.filter(o=>{const d=String(o.data_conclusao||o.created_at||"").slice(0,10);return d>=ini&&d<=fim});
 downloadCSV(`ordens_servico_${ini}_${fim}.csv`,["Número","Cliente","Status","Responsável","Local","Total","Conclusão"],rows.map(o=>[o.numero,o.clientes?.nome||"",statusLabel(o.status),o.responsavel||"",o.local_servico||"",Number(o.total).toFixed(2),o.data_conclusao?new Date(o.data_conclusao).toLocaleString("pt-BR"):""]));
}
function exportMateriais(){
 downloadCSV(`materiais_${today()}.csv`,["Código","Nome","Categoria","Unidade","Estoque atual","Estoque mínimo","Custo","Preço venda"],materiais.map(m=>[m.codigo||"",m.nome,m.categoria||"",m.unidade||"",m.estoque_atual,m.estoque_minimo,Number(m.custo).toFixed(2),Number(m.preco_venda).toFixed(2)]));
}


/* V056 — Central de cobranças vinculadas a recibos; envio manual confirmado no WhatsApp convencional. */
async function loadCobrancas(){const {data,error}=await sb.from("cobrancas_whatsapp").select("*,clientes(nome,celular,telefone),recibos(numero),recibo_pagamentos(parcela,valor,vencimento,status)").order("data_programada",{ascending:true});if(error){cobrancas=[];if(!String(error.message||"").includes("does not exist"))console.warn("Cobranças:",error.message);return}cobrancas=data||[]}
function dataBR(v){return v?new Date(v+"T12:00:00").toLocaleDateString("pt-BR"):"-"}
function renderCobrancas(){const q=( $("cobranca-search")?.value||"").toLowerCase(),rows=cobrancas.filter(c=>[c.clientes?.nome,c.recibos?.numero,c.mensagem,c.status].some(v=>String(v||"").toLowerCase().includes(q)));const todayStr=today();$("cobrancas-table").innerHTML=rows.map(c=>`<tr><td>${dataBR(c.data_programada)}</td><td>${esc(c.clientes?.nome||"-")}</td><td>${esc(c.recibos?.numero||"-")} / ${c.parcela?`Parcela ${c.parcela}`:"-"}</td><td>${money(c.valor||0)}</td><td><span class="badge ${c.status}">${c.status==="enviada"?"Enviada":c.status==="cancelada"?"Cancelada":c.data_programada<=todayStr?"Pronta para envio":"Programada"}</span></td><td><div class="actions"><button class="action-btn" onclick="abrirCobrancaWhatsApp('${c.id}')">Abrir WhatsApp</button>${c.boleto_path?`<button class="action-btn" onclick="baixarBoletoCobranca('${c.id}')">Baixar boleto</button>`:""}${c.status!=="enviada"?`<button class="action-btn" onclick="marcarCobrancaEnviada('${c.id}')">Marcar enviada</button>`:""}<button class="action-btn" onclick="editarCobranca('${c.id}')">Editar</button><button class="action-btn danger" onclick="excluirCobranca('${c.id}')">Excluir</button></div></td></tr>`).join("")||'<tr><td colspan="6">Nenhuma cobrança programada.</td></tr>';$("cob-programadas").textContent=cobrancas.filter(c=>c.status==="programada").length;$("cob-prontas").textContent=cobrancas.filter(c=>c.status==="programada"&&c.data_programada<=todayStr).length;$("cob-enviadas").textContent=cobrancas.filter(c=>c.status==="enviada").length}
function sugestoesDatas(venc){const d=new Date(venc+"T12:00:00");return [-3,0,3].map((n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)})}
async function novaCobranca(reciboId=null){const options=recibos.map(r=>`<option value="${r.id}" ${r.id===reciboId?"selected":""}>${esc(r.numero)} — ${esc(r.clientes?.nome||"")} — ${money(r.total)}</option>`).join("");openModal("Nova cobrança",`<form id="cobranca-form"><div class="form-grid"><label class="span-2">Vincular ao recibo<select id="cb-recibo"><option value="">Selecione um recibo...</option>${options}</select></label><label>Cliente<input id="cb-cliente" disabled></label><label>Telefone<input id="cb-telefone" placeholder="DDD + número"></label><label>Parcela<select id="cb-parcela"><option value="">Selecione o recibo primeiro</option></select></label><label>Valor<input id="cb-valor" type="number" min="0" step="0.01"></label><label>Data programada<input id="cb-data" type="date" value="${today()}"></label><label class="span-2">Chave / código PIX<textarea id="cb-pix" placeholder="Cole a chave ou código PIX (opcional)"></textarea></label><label class="span-2">Anexar boleto (PDF)<input id="cb-boleto" type="file" accept="application/pdf"></label><label class="span-2">Mensagem<textarea id="cb-mensagem" rows="6"></textarea></label></div><div id="cb-sugestoes" class="item-builder"><b>Sugestões de programação</b><p class="muted">Selecione um recibo para gerar sugestões a partir dos vencimentos das parcelas.</p></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button type="button" id="cb-programar-todas" class="btn secondary">Programar sugestões</button><button class="btn primary">Salvar cobrança</button></div></form>`);
 const loadRec=async()=>{const id=$("cb-recibo").value,r=recibos.find(x=>x.id===id);if(!r){$("cb-cliente").value="";$("cb-parcela").innerHTML="";return}const cli=clientes.find(x=>x.id===r.cliente_id);$("cb-cliente").value=cli?.nome||r.clientes?.nome||"";$("cb-telefone").value=cli?.celular||cli?.telefone||"";const {data,error}=await sb.from("recibo_pagamentos").select("*").eq("recibo_id",id).order("parcela");if(error)return toast(error.message);const pending=(data||[]).filter(p=>p.status!=="pago");$("cb-parcela").innerHTML=pending.map(p=>`<option value="${p.id}" data-valor="${p.valor}" data-venc="${p.vencimento}" data-num="${p.parcela}">Parcela ${p.parcela} — ${money(p.valor)} — ${dataBR(p.vencimento)}</option>`).join("")||'<option value="">Sem parcelas pendentes</option>';const drawSuggestions=()=>{const p=pending.find(x=>x.id===$("cb-parcela").value);if(!p)return;$("cb-valor").value=Number(p.valor).toFixed(2);$("cb-mensagem").value=collectionMessage(r,p,cli);const sug=sugestoesDatas(p.vencimento);$("cb-sugestoes").innerHTML=`<b>Sugestões para parcela ${p.parcela}</b><div class="form-grid">${sug.map((d,i)=>`<label><input type="checkbox" class="cb-sug" value="${d}" ${i===0||i===1?"checked":""}> ${i===0?"3 dias antes":i===1?"No vencimento":"3 dias depois"} — ${dataBR(d)}</label>`).join("")}</div><small class="muted">As sugestões são lembretes para abrir e confirmar o envio; não enviam mensagens em segundo plano.</small>`;};$("cb-parcela").onchange=drawSuggestions;drawSuggestions();$("cb-mensagem").value=collectionMessage(r,pending[0],cli)};$("cb-recibo").onchange=loadRec;$("cb-parcela").onchange=()=>{};$("cb-programar-todas").onclick=async()=>{const id=$("cb-recibo").value;if(!id)return toast("Selecione um recibo.");const {data:ps,error}=await sb.from("recibo_pagamentos").select("*").eq("recibo_id",id).neq("status","pago").order("parcela");if(error)return toast(error.message);const rows=[];(ps||[]).forEach(p=>sugestoesDatas(p.vencimento).forEach((d,i)=>{rows.push({recibo_id:id,recibo_pagamento_id:p.id,cliente_id:recibos.find(r=>r.id===id)?.cliente_id,empresa_id:currentUserProfile?.empresa_id,parcela:p.parcela,valor:p.valor,data_programada:d,status:"programada",mensagem:collectionMessage(recibos.find(r=>r.id===id),p,clientes.find(c=>c.id===recibos.find(r=>r.id===id)?.cliente_id)),telefone:$("cb-telefone").value})}));if(!rows.length)return toast("Não há parcelas pendentes com vencimento.");const {error:insErr}=await sb.from("cobrancas_whatsapp").insert(rows);if(insErr)return toast(insErr.message);await loadCobrancas();renderCobrancas();toast(`${rows.length} sugestões programadas.`)};
 $("entity-form");$("cobranca-form").onsubmit=async e=>{e.preventDefault();const rid=$("cb-recibo").value,pid=$("cb-parcela").value;if(!rid||!pid)return toast("Vincule um recibo e selecione uma parcela.");const r=recibos.find(x=>x.id===rid),f=$("cb-boleto").files?.[0];let path=null;if(f){const ext="pdf",name=`${currentUserProfile?.empresa_id}/${rid}/${crypto.randomUUID()}.${ext}`;const up=await sb.storage.from("cobrancas-boletos").upload(name,f,{contentType:"application/pdf"});if(up.error)return toast(up.error.message);path=name}const {data:pay}=await sb.from("recibo_pagamentos").select("parcela").eq("id",pid).single();const obj={empresa_id:currentUserProfile?.empresa_id,recibo_id:rid,recibo_pagamento_id:pid,cliente_id:r?.cliente_id,parcela:pay?.parcela||null,valor:Number($("cb-valor").value)||0,data_programada:$("cb-data").value,telefone:$("cb-telefone").value.trim(),pix:$("cb-pix").value.trim()||null,boleto_path:path,mensagem:$("cb-mensagem").value.trim(),status:"programada"};const {error}=await sb.from("cobrancas_whatsapp").insert(obj);if(error)return toast(error.message);closeModal();await loadCobrancas();renderCobrancas();toast("Cobrança programada.")};if(reciboId)await loadRec();}
async function editarCobranca(id){const c=cobrancas.find(x=>x.id===id);if(!c)return;openModal("Editar cobrança",`<form id="edit-cob-form"><div class="form-grid"><label>Telefone<input id="ec-tel" value="${esc(c.telefone||"")}"></label><label>Data programada<input id="ec-data" type="date" value="${c.data_programada}"></label><label class="span-2">PIX<textarea id="ec-pix">${esc(c.pix||"")}</textarea></label><label class="span-2">Mensagem<textarea id="ec-msg" rows="6">${esc(c.mensagem||"")}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);$("edit-cob-form").onsubmit=async e=>{e.preventDefault();const {error}=await sb.from("cobrancas_whatsapp").update({telefone:$("ec-tel").value,data_programada:$("ec-data").value,pix:$("ec-pix").value,mensagem:$("ec-msg").value}).eq("id",id);if(error)return toast(error.message);closeModal();await loadCobrancas();renderCobrancas()}}
async function abrirCobrancaWhatsApp(id){const c=cobrancas.find(x=>x.id===id);if(!c)return;let msg=c.mensagem||"";if(c.pix)msg+=`\n\nPIX: ${c.pix}`;if(c.boleto_path)msg+="\n\nO boleto está anexado no cadastro da cobrança. Baixe-o e anexe manualmente na conversa do WhatsApp.";const phone=String(c.telefone||"").replace(/\D/g,"");if(!phone)return toast("Cadastre o telefone do cliente com DDD.");window.open(`https://wa.me/55${phone.replace(/^55/,"")}?text=${encodeURIComponent(msg)}`,"_blank","noopener");const {error}=await sb.from("cobrancas_whatsapp").update({status:"aberta_whatsapp",aberta_em:new Date().toISOString()}).eq("id",id);if(error)console.warn(error.message);await loadCobrancas();renderCobrancas()}
async function baixarBoletoCobranca(id){const c=cobrancas.find(x=>x.id===id);if(!c?.boleto_path)return;const {data,error}=await sb.storage.from("cobrancas-boletos").createSignedUrl(c.boleto_path,300);if(error)return toast(error.message);window.open(data.signedUrl,"_blank","noopener")}
async function marcarCobrancaEnviada(id){if(!confirm("Confirma que a mensagem foi enviada manualmente pelo WhatsApp?"))return;const {error}=await sb.from("cobrancas_whatsapp").update({status:"enviada",enviada_em:new Date().toISOString()}).eq("id",id);if(error)return toast(error.message);await loadCobrancas();renderCobrancas();toast("Envio registrado no histórico.")}
async function cancelarCobranca(id){if(!confirm("Cancelar esta programação de cobrança?"))return;const {error}=await sb.from("cobrancas_whatsapp").update({status:"cancelada"}).eq("id",id);if(error)return toast(error.message);await loadCobrancas();renderCobrancas()}
async function excluirCobranca(id){
 const c=cobrancas.find(x=>x.id===id);if(!c)return;
 if(!confirm(`Excluir definitivamente a cobrança do recibo ${c.recibos?.numero||""}, parcela ${c.parcela||""}? Esta ação não poderá ser desfeita.`))return;
 if(c.boleto_path){const {error:storageError}=await sb.storage.from("cobrancas-boletos").remove([c.boleto_path]);if(storageError)console.warn("Não foi possível remover o boleto:",storageError.message);}
 const {error}=await sb.from("cobrancas_whatsapp").delete().eq("id",id).eq("empresa_id",currentUserProfile?.empresa_id);
 if(error)return toast("Erro ao excluir cobrança: "+error.message);
 await loadCobrancas();renderCobrancas();toast("Cobrança excluída.");
}

function renderRecibos(){
 const q=$("recibo-search").value,rows=recibos.filter(r=>smartSearch(r,q));
 $("recibos-table").innerHTML=rows.map(r=>`<tr><td><b>${esc(r.numero)}</b></td><td>${esc(r.clientes?.nome||"-")}</td><td>${new Date(r.data_emissao+"T12:00:00").toLocaleDateString("pt-BR")}</td><td>${money(r.total)}</td><td>${money(r.valor_pago||0)}</td><td><span class="badge">${statusLabel(r.status)}</span></td><td><div class="actions"><button class="action-btn" onclick="viewRecibo('${r.id}')">Abrir</button><button class="action-btn" onclick="novaCobranca('${r.id}')">Cobrar</button><button class="action-btn" onclick="editRecibo('${r.id}')">Editar</button><button class="action-btn" onclick="printRecibo('${r.id}')">PDF / Imprimir</button><button class="action-btn danger" onclick="deleteRecibo('${r.id}')">Excluir</button></div></td></tr>`).join("")||'<tr><td colspan="7">Nenhum recibo.</td></tr>';
}
function reciboVinculoOptions(tipo,selected=""){
 const src=tipo==="orcamento"?orcamentos:tipo==="lista_materiais"?listasMateriais:tipo==="ordem_servico"?ordens:[];
 return '<option value="">Selecione...</option>'+src.map(x=>{const label=tipo==="lista_materiais"?(x.nome||"Lista de materiais"):(x.numero||x.nome||"");const cli=x.clientes?.nome||clientes.find(c=>c.id===x.cliente_id)?.nome||"";return `<option value="${x.id}" ${x.id===selected?"selected":""}>${esc(label)}${cli?` — ${esc(cli)}`:""}</option>`}).join("");
}
function reciboVinculoCliente(tipo,id){
 const src=tipo==="orcamento"?orcamentos:tipo==="lista_materiais"?listasMateriais:tipo==="ordem_servico"?ordens:[];
 return src.find(x=>String(x.id)===String(id))?.cliente_id||null;
}
function reciboValorLiquidoVinculo(tipo,id){
 const src=tipo==="orcamento"?orcamentos:tipo==="ordem_servico"?ordens:[];
 const doc=src.find(x=>String(x.id)===String(id));
 if(!doc)return null;
 const subtotal=Number(doc.subtotal)||0,desconto=Number(doc.desconto)||0;
 return {subtotal,desconto,total:Number.isFinite(Number(doc.total))?Number(doc.total):Math.max(0,subtotal-desconto)};
}
function aplicarDescontoSomenteServicos(itens,desconto){
 const rows=(itens||[]).map(i=>({...i}));
 const servicos=rows.filter(i=>i.tipo==="servico");
 const subtotal=servicos.reduce((s,i)=>s+Number(i.quantidade||0)*Number(i.valor_unitario||0),0);
 let restante=Math.min(Math.max(0,Number(desconto)||0),subtotal);
 if(subtotal<=0||restante<=0)return rows;
 servicos.forEach((i,n)=>{
  const qtd=Number(i.quantidade)||1,bruto=Number(i.quantidade||0)*Number(i.valor_unitario||0);
  const abat=n===servicos.length-1?restante:Math.min(restante,Math.round((Number(desconto)*bruto/subtotal)*100)/100);
  restante=Math.max(0,Math.round((restante-abat)*100)/100);
  i.valor_unitario=Number(Math.max(0,Number(i.valor_unitario)-abat/qtd).toFixed(6));
 });
 return rows;
}
function resumoFinanceiroItens(itens,desconto=0){
 const materiais=(itens||[]).filter(i=>i.tipo==="material").reduce((s,i)=>s+Number(i.quantidade||0)*Number(i.valor_unitario||0),0);
 const servicos=(itens||[]).filter(i=>i.tipo==="servico").reduce((s,i)=>s+Number(i.quantidade||0)*Number(i.valor_unitario||0),0);
 const abatimento=Math.min(Math.max(0,Number(desconto)||0),servicos);
 return {materiais,servicos,desconto:abatimento,total:materiais+servicos-abatimento};
}
async function carregarItensVinculoRecibo(tipo,id){
 if(!tipo||tipo==="sem_vinculo"||!id){editorItens=[];renderEditorItens();return 0}
 let table,fk;
 if(tipo==="orcamento"){table="orcamento_itens";fk="orcamento_id"}
 else if(tipo==="lista_materiais"){table="lista_materiais_itens";fk="lista_id"}
 else if(tipo==="ordem_servico"){table="ordem_servico_itens";fk="ordem_servico_id"}
 else return 0;
 const {data,error}=await sb.from(table).select("*").eq(fk,id).order("ordem");
 if(error){toast("Erro ao carregar itens do vínculo: "+error.message);return -1}
 editorItens=(data||[]).map(i=>{
   if(tipo==="lista_materiais") return {tipo:"material",referencia_id:i.material_id||null,descricao:i.descricao||"Material",quantidade:Number(i.quantidade)||1,valor_unitario:Number(i.valor_unitario)||0};
   return {tipo:i.tipo|| (i.material_id?"material":"servico"),referencia_id:i.material_id||i.servico_id||null,descricao:i.descricao||"Item",quantidade:Number(i.quantidade)||1,valor_unitario:Number(i.valor_unitario)||0};
 });
 const financeiroVinculo=reciboValorLiquidoVinculo(tipo,id);
 if(financeiroVinculo)editorItens=aplicarDescontoSomenteServicos(editorItens,financeiroVinculo.desconto);
 renderEditorItens();
 return editorItens.length;
}
function reciboForm(){
 editorItens=[];let pagamentos=[];
 openModal("Novo recibo",`<form id="entity-form"><div class="form-grid"><label>Cliente*<select id="f-cliente" required><option value="">Selecione...</option>${clientes.map(c=>`<option value="${c.id}">${esc(c.nome)}</option>`).join("")}</select></label><label>Emissão<input id="f-data" type="date" value="${today()}"></label><label>Tipo de vínculo<select id="f-vinc-tipo"><option value="sem_vinculo">Sem vínculo</option><option value="orcamento">Orçamento</option><option value="lista_materiais">Lista de Materiais</option><option value="ordem_servico">Ordem de Serviço (OS)</option></select></label><label>Documento vinculado<select id="f-vinc-id" disabled><option value="">Selecione o tipo de vínculo...</option></select></label><label class="span-2">Referente a / observações<textarea id="f-obs"></textarea></label></div>${itemEditorHTML()}
 <div class="item-builder"><div class="panel-head"><b>Resumo financeiro</b></div><div class="summary-grid"><div class="summary-card"><span>Total do recibo</span><b id="new-r-total">${money(0)}</b></div><div class="summary-card"><span>Pagamentos lançados</span><b id="new-r-paid">${money(0)}</b></div><div class="summary-card"><span>Saldo a parcelar</span><b id="new-r-balance">${money(0)}</b></div></div></div>
 <div class="item-builder"><div class="panel-head"><b>Lançar pagamento</b></div><div class="form-grid"><label>Data do pagamento<input id="new-pay-date" type="date" value="${today()}"></label><label>Valor<input id="new-pay-value" type="number" min="0.01" step="0.01"></label><label>Forma de pagamento<select id="new-pay-method"><option value="">Selecione...</option><option>PIX</option><option>Dinheiro</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Boleto</option><option>Transferência</option><option>Cheque</option><option>Outro</option></select></label><label>Observação<input id="new-pay-note" placeholder="Observação do pagamento"></label></div><button type="button" id="new-pay-add" class="btn primary">Lançar pagamento</button></div>
 <div class="item-builder"><div class="panel-head"><b>Parcelar saldo restante</b></div><div class="form-grid"><label>Nº de parcelas<input id="auto-n" type="number" min="1" value="1"></label><label>Data da primeira parcela<input id="auto-first" type="date" value="${today()}"></label><label>Intervalo<select id="auto-int"><option value="30">Mensal (30 dias)</option><option value="15">15 dias</option><option value="7">Semanal</option></select></label><label>Forma de pagamento<select id="auto-method"><option value="">Selecione...</option><option>PIX</option><option>Dinheiro</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Boleto</option><option>Transferência</option><option>Cheque</option><option>Outro</option></select></label></div><button type="button" id="auto-split" class="btn secondary">Gerar parcelamento do saldo restante</button></div>
 <div class="item-builder"><div class="panel-head"><b>Pagamentos e parcelas</b></div><div id="payments-box"></div></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar recibo</button></div></form>`);
 setupItemEditor();
 const totalRecibo=()=>Math.round(editorItens.reduce((s,i)=>s+Number(i.quantidade||0)*Number(i.valor_unitario||0),0)*100)/100;
 const totalPago=()=>Math.round(pagamentos.filter(p=>p.status==="pago").reduce((s,p)=>s+Number(p.valor||0),0)*100)/100;
 const saldoRestante=()=>Math.max(0,Math.round((totalRecibo()-totalPago())*100)/100);
 const updateSummary=()=>{if($("new-r-total"))$("new-r-total").textContent=money(totalRecibo());if($("new-r-paid"))$("new-r-paid").textContent=money(totalPago());if($("new-r-balance"))$("new-r-balance").textContent=money(saldoRestante());};
 const draw=()=>{const b=$("payments-box");b.innerHTML=pagamentos.length?pagamentos.map((p,n)=>`<div class="payment-row"><label>${p.status==="pago"?"Pagamento":"Vencimento"}<input data-pn="${n}" data-pk="data" type="date" value="${p.data||""}"></label><label>Valor<input data-pn="${n}" data-pk="valor" type="number" min="0" step="0.01" value="${p.valor||0}"></label><label>Forma<input data-pn="${n}" data-pk="metodo" value="${esc(p.metodo||"")}"></label><label>Status<input value="${p.status==="pago"?"Pago":"Pendente"}" disabled></label><button type="button" class="action-btn danger" data-prm="${n}">Excluir</button></div>`).join(""):`<p class="muted">Nenhum pagamento ou parcela lançado.</p>`;b.querySelectorAll("[data-pn]").forEach(i=>i.onchange=()=>{pagamentos[Number(i.dataset.pn)][i.dataset.pk]=i.dataset.pk==="valor"?Number(i.value):i.value;updateSummary()});b.querySelectorAll("[data-prm]").forEach(x=>x.onclick=()=>{pagamentos.splice(Number(x.dataset.prm),1);draw();updateSummary()});updateSummary()};
 const oldRender=renderEditorItens; // mantém o editor visual atual
 $("f-vinc-tipo").onchange=async()=>{const tipo=$("f-vinc-tipo").value,sel=$("f-vinc-id");editorItens=[];renderEditorItens();pagamentos=pagamentos.filter(p=>p.status==="pago");if(tipo==="sem_vinculo"){sel.innerHTML='<option value="">Sem vínculo</option>';sel.disabled=true;draw();return}sel.disabled=false;sel.innerHTML=reciboVinculoOptions(tipo);enhanceAllSelects($("modal-body"));draw()};
 $("f-vinc-id").onchange=async()=>{const tipo=$("f-vinc-tipo").value,id=$("f-vinc-id").value;if(!id)return;const cli=reciboVinculoCliente(tipo,id);if(cli)$("f-cliente").value=cli;const n=await carregarItensVinculoRecibo(tipo,id);if(n>=0){pagamentos=pagamentos.filter(p=>p.status==="pago");draw();toast(`${n} item(ns) carregado(s) automaticamente.`)}};
 $("new-pay-add").onclick=()=>{const valor=Number($("new-pay-value").value||0),data=$("new-pay-date").value,metodo=$("new-pay-method").value,obs=$("new-pay-note").value.trim(),saldo=saldoRestante();if(!data||!metodo||valor<=0)return toast("Informe data, valor e forma de pagamento.");if(valor>saldo+0.01)return toast("O pagamento não pode ser maior que o saldo restante.");pagamentos.push({data,valor,status:"pago",metodo,observacao:obs});$("new-pay-value").value="";$("new-pay-note").value="";draw();toast("Pagamento lançado. O saldo restante foi atualizado.")};
 $("auto-split").onclick=()=>{const total=totalRecibo(),pago=totalPago(),saldo=Math.max(0,Math.round((total-pago)*100)/100);if(total<=0)return toast("Adicione os itens do recibo antes de parcelar.");if(saldo<=0)return toast("Não existe saldo restante para parcelar.");const n=Math.max(1,Number($("auto-n").value)||1),days=Number($("auto-int").value)||30,first=$("auto-first").value,method=$("auto-method").value;if(!first||!method)return toast("Informe a primeira data e a forma de pagamento.");pagamentos=pagamentos.filter(p=>p.status==="pago");const cents=Math.round(saldo*100),baseCents=Math.floor(cents/n),rest=cents-baseCents*n;for(let i=0;i<n;i++){const d=new Date(first+"T12:00:00");d.setDate(d.getDate()+days*i);pagamentos.push({data:d.toISOString().slice(0,10),valor:(baseCents+(i===n-1?rest:0))/100,status:"pendente",metodo:method,observacao:`Parcela ${i+1}/${n}`})}draw();toast(`Parcelamento gerado somente sobre o saldo restante de ${money(saldo)}.`)};
 // Atualiza resumo ao alterar itens no editor, sem mexer na estética existente.
 $("modal-body").addEventListener("change",()=>setTimeout(updateSummary,0));
 draw();
 $("entity-form").onsubmit=async e=>{e.preventDefault();if(!editorItens.length)return toast("Adicione ao menos um item.");const total=totalRecibo(),soma=pagamentos.reduce((s,p)=>s+Number(p.valor||0),0);if(!pagamentos.length)return toast("Lance um pagamento ou gere o parcelamento do saldo restante.");if(Math.abs(soma-total)>0.02)return toast("Os pagamentos e parcelas devem completar o total do recibo. Saldo não distribuído: "+money(total-soma));const tipo=$("f-vinc-tipo").value,id=$("f-vinc-id").value||null;const header={cliente_id:$("f-cliente").value,ordem_servico_id:tipo==="ordem_servico"?id:null,orcamento_id:tipo==="orcamento"?id:null,lista_materiais_id:tipo==="lista_materiais"?id:null,tipo_vinculo:tipo,data_emissao:$("f-data").value,observacoes:$("f-obs").value.trim(),total,status:pagamentos.every(p=>p.status==="pago")?"pago":(pagamentos.some(p=>p.status==="pago")?"parcial":"aberto")};const {data,error}=await sb.from("recibos").insert(header).select().single();if(error)return toast(error.message);let r=await sb.from("recibo_itens").insert(editorItens.map((i,n)=>({recibo_id:data.id,tipo:i.tipo,material_id:i.tipo==="material"?i.referencia_id:null,servico_id:i.tipo==="servico"?i.referencia_id:null,descricao:i.descricao,quantidade:i.quantidade,valor_unitario:i.valor_unitario,ordem:n})));if(r.error)return toast(r.error.message);r=await sb.from("recibo_pagamentos").insert(pagamentos.map((p,n)=>({recibo_id:data.id,parcela:n+1,vencimento:p.data,data_pagamento:p.status==="pago"?p.data:null,valor:p.valor,status:p.status,metodo_pagamento:p.metodo||null,observacao:p.observacao||null})));if(r.error)return toast(r.error.message);closeModal();await Promise.all([loadRecibos(),loadFinanceiro()]);renderRecibos();if(currentPage==="financeiro")renderFinanceiro();renderDashboard();toast("Recibo criado e lançamentos financeiros gerados: "+data.numero)};
 enhanceAllSelects($("modal-body"));
}

async function editRecibo(id){
 const r=recibos.find(x=>x.id===id);if(!r)return;
 const {data:itens,error:itErr}=await sb.from("recibo_itens").select("*").eq("recibo_id",id).order("ordem");if(itErr)return toast(itErr.message);
 editorItens=(itens||[]).map(i=>({tipo:i.tipo,referencia_id:i.material_id||i.servico_id||null,descricao:i.descricao,quantidade:Number(i.quantidade),valor_unitario:Number(i.valor_unitario)}));
 const tipoAtual=r.tipo_vinculo|| (r.ordem_servico_id?"ordem_servico":r.orcamento_id?"orcamento":r.lista_materiais_id?"lista_materiais":"sem_vinculo");
 const idAtual=tipoAtual==="ordem_servico"?r.ordem_servico_id:tipoAtual==="orcamento"?r.orcamento_id:tipoAtual==="lista_materiais"?r.lista_materiais_id:"";
 openModal("Editar "+r.numero,`<form id="edit-receipt-form"><div class="form-grid"><label>Cliente<select id="er-client">${clientes.map(c=>`<option value="${c.id}">${esc(c.nome)}</option>`).join("")}</select></label><label>Emissão<input id="er-date" type="date" value="${r.data_emissao||today()}"></label><label>Tipo de vínculo<select id="er-vinc-tipo"><option value="sem_vinculo">Sem vínculo</option><option value="orcamento">Orçamento</option><option value="lista_materiais">Lista de Materiais</option><option value="ordem_servico">Ordem de Serviço (OS)</option></select></label><label>Documento vinculado<select id="er-vinc-id"></select></label><label class="span-2">Observações<textarea id="er-obs">${esc(r.observacoes||"")}</textarea></label></div>${itemEditorHTML()}<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 $("er-client").value=r.cliente_id;$("er-vinc-tipo").value=tipoAtual;$("er-vinc-id").innerHTML=tipoAtual==="sem_vinculo"?'<option value="">Sem vínculo</option>':reciboVinculoOptions(tipoAtual,idAtual);$("er-vinc-id").value=idAtual||"";$("er-vinc-id").disabled=tipoAtual==="sem_vinculo";setupItemEditor();
 $("er-vinc-tipo").onchange=()=>{const tipo=$("er-vinc-tipo").value,sel=$("er-vinc-id");if(tipo==="sem_vinculo"){sel.innerHTML='<option value="">Sem vínculo</option>';sel.disabled=true;editorItens=[];renderEditorItens()}else{sel.disabled=false;sel.innerHTML=reciboVinculoOptions(tipo);editorItens=[];renderEditorItens()}enhanceAllSelects($("modal-body"))};
 $("er-vinc-id").onchange=async()=>{const tipo=$("er-vinc-tipo").value,vid=$("er-vinc-id").value;if(!vid)return;const cli=reciboVinculoCliente(tipo,vid);if(cli)$("er-client").value=cli;const n=await carregarItensVinculoRecibo(tipo,vid);if(n>=0)toast(`${n} item(ns) carregado(s) automaticamente.`)};
 $("edit-receipt-form").onsubmit=async e=>{e.preventDefault();if(!editorItens.length)return toast("Adicione ao menos um item.");const total=editorItens.reduce((s,i)=>s+i.quantidade*i.valor_unitario,0),tipo=$("er-vinc-tipo").value,vid=$("er-vinc-id").value||null;const {error}=await sb.from("recibos").update({cliente_id:$("er-client").value,data_emissao:$("er-date").value,ordem_servico_id:tipo==="ordem_servico"?vid:null,orcamento_id:tipo==="orcamento"?vid:null,lista_materiais_id:tipo==="lista_materiais"?vid:null,tipo_vinculo:tipo,observacoes:$("er-obs").value.trim(),total}).eq("id",id);if(error)return toast(error.message);let q=await sb.from("recibo_itens").delete().eq("recibo_id",id);if(q.error)return toast(q.error.message);q=await sb.from("recibo_itens").insert(editorItens.map((i,n)=>({recibo_id:id,tipo:i.tipo,material_id:i.tipo==="material"?i.referencia_id:null,servico_id:i.tipo==="servico"?i.referencia_id:null,descricao:i.descricao,quantidade:i.quantidade,valor_unitario:i.valor_unitario,ordem:n})));if(q.error)return toast(q.error.message);closeModal();await loadRecibos();renderRecibos();toast("Recibo atualizado")};
 enhanceAllSelects($("modal-body"));
}
async function deleteRecibo(id){const r=recibos.find(x=>x.id===id);if(!r||!confirm(`Excluir o recibo ${r.numero}?`))return;const {error}=await sb.from("recibos").delete().eq("id",id);if(error)return toast(error.message);await loadRecibos();renderRecibos();toast("Recibo excluído")}

async function loadReciboPagamentos(reciboId){
 const {data,error}=await sb.from("recibo_pagamentos").select("*").eq("recibo_id",reciboId).order("parcela");
 if(error){toast(error.message);return null} return data||[];
}
function reciboFinanceiro(r,pags){
 const total=Number(r?.total||0),pago=(pags||[]).filter(p=>p.status==="pago").reduce((a,p)=>a+Number(p.valor||0),0);
 return {total,pago,saldo:Math.max(0,Math.round((total-pago)*100)/100),status:total>0&&pago>=total-0.01?"Pago":pago>0?"Parcial":"Pendente"};
}
async function atualizarStatusReciboFinanceiro(reciboId){
 const r=recibos.find(x=>x.id===reciboId); if(!r)return;
 const pags=await loadReciboPagamentos(reciboId); if(!pags)return;
 const f=reciboFinanceiro(r,pags),status=f.status==="Pago"?"pago":(f.pago>0?"parcial":"aberto");
 const {error}=await sb.from("recibos").update({status}).eq("id",reciboId);
 if(error)console.warn("Status do recibo:",error.message);
 await Promise.all([loadRecibos(),loadFinanceiro()]);
 if(currentPage==="financeiro")renderFinanceiro();
 renderDashboard();
}
async function gerenciarPagamentosRecibo(reciboId){
 const r=recibos.find(x=>x.id===reciboId); if(!r)return;
 const pags=await loadReciboPagamentos(reciboId); if(!pags)return;
 const f=reciboFinanceiro(r,pags);
 openModal("Pagamentos / parcelamento — "+r.numero,`
 <div class="summary-grid"><div class="summary-card"><span>Total do recibo</span><b>${money(f.total)}</b></div><div class="summary-card"><span>Total pago</span><b>${money(f.pago)}</b></div><div class="summary-card"><span>Saldo restante</span><b>${money(f.saldo)}</b></div><div class="summary-card"><span>Status</span><b>${f.status}</b></div></div>
 <div class="item-builder"><div class="panel-head"><b>Lançar pagamento</b></div><div class="form-grid"><label>Data do pagamento<input id="rp-data" type="date" value="${today()}"></label><label>Valor<input id="rp-valor" type="number" min="0.01" step="0.01" max="${f.saldo}" value="${f.saldo>0?f.saldo:""}"></label><label>Forma de pagamento<select id="rp-forma"><option value="">Selecione...</option><option>PIX</option><option>Dinheiro</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Boleto</option><option>Transferência</option><option>Cheque</option><option>Outro</option></select></label><label>Observação<input id="rp-obs" placeholder="Observação do pagamento"></label><label class="span-2">Comprovante<input id="rp-proof" type="file" accept="image/*,.pdf"></label></div><button type="button" class="btn primary" id="rp-add">Lançar pagamento</button></div>
 <div class="item-builder"><div class="panel-head"><b>Configurar parcelas do saldo restante</b></div><div class="form-grid"><label>Quantidade de parcelas<input id="rp-n" type="number" min="1" value="1"></label><label>Data da primeira parcela<input id="rp-first" type="date" value="${today()}"></label><label>Intervalo entre parcelas (dias)<input id="rp-int" type="number" min="1" value="30"></label><label>Forma de pagamento<select id="rp-method"><option value="">Selecione...</option><option>PIX</option><option>Dinheiro</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Boleto</option><option>Transferência</option><option>Cheque</option><option>Outro</option></select></label><label class="span-2">Observação padrão<input id="rp-note" placeholder="Ex.: Parcela"></label></div><button type="button" class="btn secondary" id="rp-split">Gerar parcelas</button></div>
 <div class="table-wrap"><table><thead><tr><th>Parcela</th><th>Vencimento</th><th>Pagamento</th><th>Valor</th><th>Forma</th><th>Status</th><th>Observação</th><th>Ações</th></tr></thead><tbody>${pags.length?pags.map(p=>`<tr><td>${p.parcela||"-"}</td><td>${p.vencimento?new Date(p.vencimento+"T12:00:00").toLocaleDateString("pt-BR"):"-"}</td><td>${p.data_pagamento?new Date(p.data_pagamento+"T12:00:00").toLocaleDateString("pt-BR"):"-"}</td><td>${money(p.valor)}</td><td>${esc(p.metodo_pagamento||"-")}</td><td>${p.status==="pago"?"Pago":"Pendente"}</td><td>${esc(p.observacao||"")}</td><td><button class="action-btn" onclick="paymentPopup('${p.id}','${reciboId}',${p.status!=="pago"})">${p.status==="pago"?"Marcar pendente":"Marcar paga"}</button> <button class="action-btn danger" onclick="removeReciboPagamento('${p.id}','${reciboId}')">Excluir</button>${p.comprovante_path?` <button class="action-btn" onclick="openProof('${p.comprovante_path}')">Comprovante</button>`:""}</td></tr>`).join(""):`<tr><td colspan="8">Nenhum pagamento registrado.</td></tr>`}</tbody></table></div>
 <div class="modal-actions"><button class="btn secondary" onclick="viewRecibo('${reciboId}')">Voltar ao recibo</button></div>`);
 $("rp-add").onclick=async()=>{
   const valor=Number($("rp-valor").value||0),forma=$("rp-forma").value,data=$("rp-data").value,obs=$("rp-obs").value.trim();
   if(!valor||valor<=0||!forma||!data)return toast("Informe data, valor e forma de pagamento.");
   if(valor>f.saldo+0.01)return toast("O pagamento não pode ser maior que o saldo restante.");
   let path=null,file=$("rp-proof").files?.[0]; if(file){const ext=file.name.split(".").pop()||"bin",np=`${currentUserProfile?.empresa_id}/${reciboId}/${crypto.randomUUID()}.${ext}`;const up=await sb.storage.from("comprovantes").upload(np,file,{contentType:file.type||"application/octet-stream"});if(up.error)return toast(up.error.message);path=np}
   const prox=(pags.reduce((m,p)=>Math.max(m,Number(p.parcela)||0),0)||0)+1;
   const {error}=await sb.from("recibo_pagamentos").insert({recibo_id:reciboId,parcela:prox,vencimento:data,data_pagamento:data,valor,status:"pago",metodo_pagamento:forma,comprovante_path:path,observacao:obs||null});if(error)return toast(error.message);
   await atualizarStatusReciboFinanceiro(reciboId); await gerenciarPagamentosRecibo(reciboId); toast("Pagamento lançado com sucesso.");
 };
 $("rp-split").onclick=async()=>{
   if(f.saldo<=0)return toast("Não existe saldo restante para parcelar.");
   const n=Math.max(1,Number($("rp-n").value)||0),first=$("rp-first").value,days=Math.max(1,Number($("rp-int").value)||30),method=$("rp-method").value,note=$("rp-note").value.trim();
   if(!n||!first||!method)return toast("Preencha quantidade, primeira data e forma de pagamento.");
   const cents=Math.round(f.saldo*100),base=Math.floor(cents/n),rest=cents-base*n,start=(pags.reduce((m,p)=>Math.max(m,Number(p.parcela)||0),0)||0),rows=[];
   for(let i=1;i<=n;i++){const d=new Date(first+"T12:00:00");d.setDate(d.getDate()+(i-1)*days);rows.push({recibo_id:reciboId,parcela:start+i,vencimento:d.toISOString().slice(0,10),data_pagamento:null,valor:(base+(i===n?rest:0))/100,status:"pendente",metodo_pagamento:method,observacao:note?`${note} ${i}/${n}`:`Parcela ${i}/${n}`})}
   const {error}=await sb.from("recibo_pagamentos").insert(rows);if(error)return toast(error.message);await gerenciarPagamentosRecibo(reciboId);toast("Parcelas geradas e salvas com sucesso.");
 };
 enhanceAllSelects($("modal-body"));
}
async function removeReciboPagamento(paymentId,reciboId){
 if(!confirm("Deseja remover este pagamento/parcela?"))return;
 const {error}=await sb.from("recibo_pagamentos").delete().eq("id",paymentId);if(error)return toast(error.message);
 await atualizarStatusReciboFinanceiro(reciboId);await gerenciarPagamentosRecibo(reciboId);toast("Pagamento/parcela removido.");
}
async function paymentPopup(paymentId,reciboId,paid){
 const {data:p,error}=await sb.from("recibo_pagamentos").select("*").eq("id",paymentId).single();if(error)return toast(error.message);
 openModal(paid?"Marcar parcela como paga":"Marcar parcela como pendente",`<form id="pay-form"><div class="form-grid"><label>Data do pagamento<input id="pay-date" type="date" value="${paid?(p.data_pagamento||today()):""}" ${paid?"required":"disabled"}></label><label>Método<select id="pay-method" ${paid?"required":"disabled"}><option value="">Selecione...</option><option>PIX</option><option>Dinheiro</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Boleto</option><option>Transferência</option><option>Cheque</option><option>Outro</option></select></label><label class="span-2">Comprovante<input id="pay-proof" type="file" accept="image/*,.pdf" ${paid?"":"disabled"}></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="viewRecibo('${reciboId}')">Cancelar</button><button class="btn primary">Confirmar</button></div></form>`);
 if(p.metodo_pagamento)$("pay-method").value=p.metodo_pagamento;
 $("pay-form").onsubmit=async e=>{e.preventDefault();let path=p.comprovante_path||null;if(paid&&$("pay-proof").files?.[0]){const f=$("pay-proof").files[0],ext=(f.name.split(".").pop()||"bin"),newPath=`${currentUserProfile?.empresa_id}/${reciboId}/${crypto.randomUUID()}.${ext}`;const up=await sb.storage.from("comprovantes").upload(newPath,f,{contentType:f.type||"application/octet-stream"});if(up.error)return toast(up.error.message);path=newPath}const obj=paid?{status:"pago",data_pagamento:$("pay-date").value,metodo_pagamento:$("pay-method").value,comprovante_path:path}:{status:"pendente",data_pagamento:null,metodo_pagamento:null};const {error}=await sb.from("recibo_pagamentos").update(obj).eq("id",paymentId);if(error)return toast(error.message);await atualizarStatusReciboFinanceiro(reciboId);await gerenciarPagamentosRecibo(reciboId)};
}
async function openProof(path){const {data,error}=await sb.storage.from("comprovantes").createSignedUrl(path,300);if(error)return toast(error.message);window.open(data.signedUrl,"_blank")}

async function viewRecibo(id){
 const r=recibos.find(x=>x.id===id);if(!r)return;
 const [{data:itens},{data:pags}]=await Promise.all([sb.from("recibo_itens").select("*").eq("recibo_id",id).order("ordem"),sb.from("recibo_pagamentos").select("*").eq("recibo_id",id).order("parcela")]);
 const sig=(tipo,nome,data,em)=>data?'<div class="signature-preview"><b>'+esc(nome||"Assinado")+'</b><br><img src="'+data+'" alt="Assinatura" style="max-width:320px;max-height:110px;object-fit:contain"><small>'+ (em?new Date(em).toLocaleString("pt-BR"):"")+'</small></div>':'<span class="muted">Ainda não assinou.</span>';
 openModal("Recibo "+r.numero,`<p><b>Cliente:</b> ${esc(r.clientes?.nome||"-")}</p><p><b>Subtotal antes do desconto:</b> ${money(Number(r.total||0)+Number((reciboValorLiquidoVinculo(r.orcamento_id?"orcamento":"ordem_servico",r.orcamento_id||r.ordem_servico_id)||{}).desconto||0))}</p><p><b>Desconto nos serviços:</b> ${money((reciboValorLiquidoVinculo(r.orcamento_id?"orcamento":"ordem_servico",r.orcamento_id||r.ordem_servico_id)||{}).desconto||0)}</p><p><b>Total:</b> ${money(r.total)}</p><div class="table-wrap"><table><thead><tr><th>Item</th><th>Qtd.</th><th>Valor</th></tr></thead><tbody>${(itens||[]).map(i=>`<tr><td>${esc(i.descricao)}</td><td>${i.quantidade}</td><td>${money(i.quantidade*i.valor_unitario)}</td></tr>`).join("")}</tbody></table></div><h4>Pagamentos</h4><div class="table-wrap"><table><thead><tr><th>Parcela</th><th>Vencimento</th><th>Pagamento</th><th>Valor</th><th>Método</th><th>Status</th><th>Ações</th></tr></thead><tbody>${(pags||[]).map(p=>`<tr><td>${p.parcela}</td><td>${p.vencimento?new Date(p.vencimento+"T12:00:00").toLocaleDateString("pt-BR"):"-"}</td><td>${p.data_pagamento?new Date(p.data_pagamento+"T12:00:00").toLocaleDateString("pt-BR"):"-"}</td><td>${money(p.valor)}</td><td>${esc(p.metodo_pagamento||"-")}</td><td>${p.status==="pago"?"Pago":"Pendente"}</td><td><button class="action-btn" onclick="paymentPopup('${p.id}','${id}',${p.status!=="pago"})">${p.status==="pago"?"Marcar pendente":"Marcar pago"}</button>${p.comprovante_path?` <button class="action-btn" onclick="openProof('${p.comprovante_path}')">Comprovante</button>`:""}</td></tr>`).join("")}</tbody></table></div><h4>Assinaturas</h4><div class="form-grid"><div><b>Cliente</b><p>${sig("cliente",r.assinatura_cliente_nome,r.assinatura_cliente_data_url,r.assinatura_cliente_em)}</p>${r.assinatura_cliente_em?'<span class="badge success">Assinatura registrada</span>':`<button class="btn secondary" onclick="openSignatureRecibo('${id}','cliente')">Assinar no local</button> <button class="btn secondary" onclick="solicitarAssinaturaRecibo('${id}')">Enviar link ao cliente</button>`}</div><div><b>Responsável</b><p>${sig("responsavel",r.assinatura_responsavel_nome,r.assinatura_responsavel_data_url,r.assinatura_responsavel_em)}</p>${r.assinatura_responsavel_em?'<span class="badge success">Assinatura registrada</span>':`<button class="btn secondary" onclick="openSignatureRecibo('${id}','responsavel')">Assinar como responsável (no local)</button>`}</div></div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button><button class="btn secondary" onclick="gerenciarPagamentosRecibo('${id}')">Pagamentos / Parcelamento</button><button class="btn primary" onclick="printRecibo('${id}')">PDF / Imprimir</button></div>`);
}
async function solicitarAssinaturaRecibo(id){
 const r=recibos.find(x=>x.id===id);if(!r)return toast("Recibo não encontrado.");
 if(r.assinatura_cliente_em)return toast("Este recibo já possui assinatura do cliente.");
 const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);
 const token=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 const expiraEm=new Date(Date.now()+7*24*60*60*1000).toISOString();
 const {error}=await sb.rpc("recibo_assinatura_criar_link",{p_recibo_id:id,p_token:token,p_expira_em:expiraEm});
 if(error)return toast("Não foi possível gerar o link: "+error.message);
 const url=new URL("assinar-recibo.html",location.href);url.searchParams.set("token",token);
 try{await navigator.clipboard.writeText(url.toString());toast("Link de assinatura copiado. Válido por 7 dias.")}
 catch(e){prompt("Copie o link para enviar ao cliente:",url.toString())}
 await viewRecibo(id);
}
async function openSignatureRecibo(id,tipo){
 const r=recibos.find(x=>x.id===id);if(!r)return;
 const cliente=tipo==="cliente",nomeAtual=cliente?(r.assinatura_cliente_nome||r.clientes?.nome||""):(r.assinatura_responsavel_nome||currentUserProfile?.nome||"");
 openModal(cliente?"Assinatura do cliente":"Assinatura do responsável",`<label>Nome<input id="sig-recibo-name" maxlength="160" value="${esc(nomeAtual)}"></label><div class="signature-wrap"><canvas id="signature-canvas" width="850" height="190"></canvas></div><div class="modal-actions"><button type="button" id="sig-clear" class="btn secondary">Limpar</button><button type="button" class="btn secondary" onclick="viewRecibo('${id}')">Cancelar</button><button type="button" id="sig-save" class="btn primary">Salvar assinatura</button></div>`);
 const canvas=$("signature-canvas"),rect=canvas.getBoundingClientRect(),ratio=Math.max(window.devicePixelRatio||1,1);canvas.width=Math.round(rect.width*ratio);canvas.height=Math.round(rect.height*ratio);canvas.getContext("2d").setTransform(ratio,0,0,ratio,0,0);const pad=new SignaturePad(canvas,{minWidth:1,maxWidth:2.5});
 $("sig-clear").onclick=()=>pad.clear();
 $("sig-save").onclick=async()=>{const nome=$("sig-recibo-name").value.trim();if(nome.length<3)return toast("Informe o nome completo.");if(pad.isEmpty())return toast("Faça a assinatura antes de salvar.");const prefix=cliente?"assinatura_cliente":"assinatura_responsavel";const payload={};payload[prefix+"_nome"]=nome;payload[prefix+"_data_url"]=pad.toDataURL("image/png");payload[prefix+"_em"]=new Date().toISOString();const {error}=await sb.from("recibos").update(payload).eq("id",id);if(error)return toast("Não foi possível salvar: "+error.message);await loadRecibos();toast("Assinatura registrada.");await viewRecibo(id)};
}
async function printRecibo(id){const r=recibos.find(x=>x.id===id);if(!r)return;const [{data:itens},{data:pags}]=await Promise.all([sb.from("recibo_itens").select("*").eq("recibo_id",id).order("ordem"),sb.from("recibo_pagamentos").select("*").eq("recibo_id",id).order("parcela")]);const fmt=d=>d?new Date(d+"T12:00:00").toLocaleDateString("pt-BR"):"—";const pay=`<h3>Previsão de pagamentos e pagamentos realizados</h3><table><thead><tr><th>Parcela</th><th>Previsão de pagamento</th><th>Data em que foi pago</th><th>Valor</th><th>Status</th></tr></thead><tbody>${(pags||[]).map(p=>`<tr><td>${p.parcela||"—"}</td><td>${fmt(p.vencimento)}</td><td>${fmt(p.data_pagamento)}</td><td>${money(p.valor)}</td><td>${statusLabel(p.status)}</td></tr>`).join("")||'<tr><td colspan="5">Nenhuma previsão ou pagamento cadastrado.</td></tr>'}</tbody></table>`;printDocument(`Recibo ${r.numero}`,`${clientePDFHTML(clienteDoDocumento(r),"Dados cadastrais do pagador / cliente")}<p><b>Emissão:</b> ${fmt(r.data_emissao)}</p>`,itens||[],`<p>Subtotal antes do desconto: ${money(Number(r.total||0)+Number((reciboValorLiquidoVinculo(r.orcamento_id?"orcamento":"ordem_servico",r.orcamento_id||r.ordem_servico_id)||{}).desconto||0))}</p><p>Desconto nos serviços: ${money((reciboValorLiquidoVinculo(r.orcamento_id?"orcamento":"ordem_servico",r.orcamento_id||r.ordem_servico_id)||{}).desconto||0)}</p><p class="total">Total: ${money(r.total)}</p>${pay}<p>${richDisplay(r.observacoes||"")}</p><div class="receipt-signatures"><h3>Assinaturas</h3><div class="signature-print-grid"><div><b>Cliente: ${esc(r.assinatura_cliente_nome||"")}</b>${r.assinatura_cliente_data_url?`<br><img src="${r.assinatura_cliente_data_url}" style="max-width:280px;max-height:100px;object-fit:contain">`:"<p>Não assinado</p>"}</div><div><b>Responsável: ${esc(r.assinatura_responsavel_nome||"")}</b>${r.assinatura_responsavel_data_url?`<br><img src="${r.assinatura_responsavel_data_url}" style="max-width:280px;max-height:100px;object-fit:contain">`:"<p>Não assinado</p>"}</div></div></div>`)}

const permissionModules=["notas_fiscais","clientes","materiais","lista_materiais","servicos","estoque","orcamentos","os","agenda","financeiro","recibos","tecnicos","fornecedores","compras","relatorios","configuracoes","unifilar","levantamento","usuarios","cargos","notificacoes","admin_plataforma"];
// Inclui todos os menus funcionais; a administração da plataforma permanece restrita.
const commercialModules=["dashboard",...permissionModules.filter(x=>x!=="admin_plataforma"),"reposicao_estoque","cobrancas","importar_catalogo"];
const moduleLabels={notas_fiscais:"Notas Fiscais",dashboard:"Dashboard",reposicao_estoque:"Reposição de Estoque",cobrancas:"Cobranças",importar_catalogo:"Permitir importar banco de dados padrão",unifilar:"Esquema Vertical",levantamento:"Levantamento em Obra",os:"Ordens de Serviço",cargos:"Cargos e Permissões"};
const commercialPageKey=p=>({"notas-fiscais":"notas_fiscais","lista-materiais":"lista_materiais","reposicao-estoque":"reposicao_estoque"}[p]||p);
let v054AdminStats={};
async function maintenanceAdminRefresh(){
 if(!currentUserProfile?.is_platform_admin)return;
 try{const [statusResult,noticeResult]=await Promise.all([sb.rpc("core_orca_maintenance_status"),sb.rpc("core_orca_list_maintenance_notices")]);
   if(statusResult.error)throw statusResult.error;if(noticeResult.error)throw noticeResult.error;
   const st=statusResult.data||{active:false};maintenanceNotices=noticeResult.data||[];
   $("maintenance-status-badge").textContent=st.active?"MANUTENÇÃO ATIVA":"SISTEMA DISPONÍVEL";$("maintenance-status-badge").classList.toggle("active",!!st.active);
   $("maintenance-admin-status").textContent=st.active?`Bloqueio geral ativo desde ${st.updated_at?new Date(st.updated_at).toLocaleString("pt-BR"):"data não informada"}. ${st.message||""}`:"O sistema está liberado para todas as empresas.";
   $("maintenance-enable").disabled=!!st.active;$("maintenance-disable").disabled=!st.active;
   renderMaintenanceNoticesAdmin();
 }catch(error){$("maintenance-admin-status").textContent="Não foi possível consultar a manutenção. Verifique se o SQL de manutenção foi aplicado.";console.error("Admin manutenção:",error)}
}
async function maintenanceSetActive(active){
 if(!currentUserProfile?.is_platform_admin)return toast("Acesso exclusivo ao Administrador da Plataforma.");
 const confirmation=active?"Ativar a manutenção geral? Todos os usuários das empresas serão bloqueados, inclusive sessões abertas.":"Desativar a manutenção geral e liberar o acesso de todas as empresas?";
 if(!confirm(confirmation))return;
 const message=active?(window.prompt("Mensagem exibida aos usuários durante a manutenção:","Estamos realizando uma manutenção programada. Tente novamente em alguns instantes.")||"Sistema temporariamente em manutenção."):null;
 const {data,error}=await sb.rpc("core_orca_set_maintenance",{p_active:active,p_message:message});
 if(error)return toast("Falha ao alterar manutenção: "+error.message);
 await maintenanceAdminRefresh();toast(active?"Manutenção geral ativada.":"Manutenção geral desativada.");
}
function renderMaintenanceNoticesAdmin(){
 const tbody=$("maintenance-notices-table");if(!tbody)return;
 tbody.innerHTML=maintenanceNotices.map(n=>`<tr><td><b>${esc(n.title)}</b><br><small>${esc(n.message||"")}</small></td><td>${new Date(n.starts_at).toLocaleString("pt-BR")}</td><td>${n.ends_at?new Date(n.ends_at).toLocaleString("pt-BR"):"—"}</td><td>${Number(n.lead_hours||0)} h</td><td>${new Date(n.starts_at)>new Date()?"Programado":(n.ends_at&&new Date(n.ends_at)<new Date()?"Encerrado":"Em andamento")}</td><td><button class="action-btn" onclick="maintenanceNoticeEdit('${n.id}')">Editar</button> <button class="action-btn danger-text" onclick="maintenanceNoticeDelete('${n.id}')">Excluir</button></td></tr>`).join("")||'<tr><td colspan="6">Nenhum aviso cadastrado.</td></tr>'
}
function maintenanceDateTimeLocal(value){const d=new Date(value);if(!Number.isFinite(d.getTime()))return "";const local=new Date(d.getTime()-d.getTimezoneOffset()*60000);return local.toISOString().slice(0,16)}
function maintenanceNoticeEdit(id){
 const n=maintenanceNotices.find(x=>x.id===id);if(!n)return;maintenanceNoticeEditingId=id;
 $("maintenance-notice-title").value=n.title;$("maintenance-notice-start").value=maintenanceDateTimeLocal(n.starts_at);$("maintenance-notice-end").value=n.ends_at?maintenanceDateTimeLocal(n.ends_at):"";$("maintenance-notice-lead").value=n.lead_hours??24;$("maintenance-notice-message").value=n.message||"";$("maintenance-notice-cancel").hidden=false;
}
function maintenanceNoticeReset(){maintenanceNoticeEditingId=null;$("maintenance-notice-form")?.reset();$("maintenance-notice-lead").value=24;$("maintenance-notice-cancel").hidden=true}
async function maintenanceNoticeDelete(id){if(!confirm("Excluir este aviso de manutenção?"))return;const {error}=await sb.rpc("core_orca_delete_maintenance_notice",{p_id:id});if(error)return toast("Erro ao excluir aviso: "+error.message);await maintenanceAdminRefresh();toast("Aviso excluído.")}
$("maintenance-enable")?.addEventListener("click",()=>maintenanceSetActive(true));
$("maintenance-disable")?.addEventListener("click",()=>maintenanceSetActive(false));
$("maintenance-refresh")?.addEventListener("click",maintenanceAdminRefresh);
$("maintenance-notice-cancel")?.addEventListener("click",maintenanceNoticeReset);
$("maintenance-notice-form")?.addEventListener("submit",async e=>{e.preventDefault();if(!currentUserProfile?.is_platform_admin)return;const start=new Date($("maintenance-notice-start").value),end=$("maintenance-notice-end").value?new Date($("maintenance-notice-end").value):null;if(!Number.isFinite(start.getTime())||(end&&end<=start))return toast("Confira as datas: o término deve ser posterior ao início.");const payload={p_id:maintenanceNoticeEditingId,p_title:$("maintenance-notice-title").value.trim(),p_message:$("maintenance-notice-message").value.trim()||null,p_starts_at:start.toISOString(),p_ends_at:end?.toISOString()||null,p_lead_hours:Number($("maintenance-notice-lead").value||0)};const {error}=await sb.rpc("core_orca_save_maintenance_notice",payload);if(error)return toast("Erro ao salvar aviso: "+error.message);maintenanceNoticeReset();await maintenanceAdminRefresh();toast("Aviso de manutenção salvo.")});
$("maintenance-screen-retry")?.addEventListener("click",async()=>{try{const status=await fetchMaintenanceStatus();if(!status.active){maintenanceActive=false;$("maintenance-screen").classList.add("hidden");if(currentSession)await showApp(currentSession);else showLogin()}else showMaintenanceScreen(status)}catch(error){$("maintenance-screen-message").textContent="Não foi possível consultar o sistema. Verifique sua conexão e tente novamente."}});

async function refreshV054AdminStats(){
 if(!currentUserProfile?.is_platform_admin)return;
 const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"platform-license-overview-v054"}});
 if(error||data?.error){console.warn("Indicadores de licenças:",error||data?.error);return}
 v054AdminStats=data?.companies||{};
 renderSaasAdmin();
}
async function v054PresencePulse(){
 if(!currentSession?.user||document.visibilityState!=="visible")return;
 try{await sb.functions.invoke("core-orca-admin-users",{body:{action:"presence-heartbeat-v054"}})}catch(e){console.warn("Presença:",e)}
}
setInterval(()=>{v054PresencePulse();monitorSingleSession();maintenancePoll();if(currentUserProfile?.is_platform_admin&&currentPage==="admin-empresas"){refreshV054AdminStats()}else if(currentUserProfile?.is_platform_admin&&["admin-manutencao","admin-avisos"].includes(currentPage)){maintenanceAdminRefresh()}else if(currentUserProfile?.is_platform_admin&&currentPage==="admin-chamados"){supportLoadAdminTickets()}},15000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")v054PresencePulse()});

function renderCargos(){
 const q=$("cargo-search").value,rows=cargos.filter(c=>smartSearch(c,q));
 $("cargos-table").innerHTML=rows.map(c=>{
  const id="'"+c.id+"'";
  return '<tr><td><b>'+esc(c.nome)+'</b></td><td>'+esc(c.descricao||"-")+'</td><td>'+Object.keys(c.permissoes||{}).filter(k=>c.permissoes[k]?.read||c.permissoes[k]===true).map(statusLabel).join(", ")+'</td><td>'+(c.recebe_notificacoes_chamados?"Sim":"Não")+'</td><td><div class="actions"><button class="action-btn" onclick="cargoForm(cargos.find(x=>x.id==='+id+'))">Editar</button><button class="action-btn danger" onclick="deleteCargoInterno('+id+')">Excluir</button></div></td></tr>';
 }).join("")||'<tr><td colspan="5">Nenhum cargo personalizado.</td></tr>';
}
async function deleteCargoInterno(id){
 const c=cargos.find(x=>x.id===id);if(!c)return;
 if(!confirm('Excluir o cargo "'+c.nome+'"? Os usuários vinculados ficarão sem cargo, mas continuarão ativos.'))return;
 const {error}=await sb.rpc("core_orca_excluir_cargo_v070",{p_cargo_id:id});
 if(error)return toast("Não foi possível excluir o cargo: "+error.message);
 await loadCargos();renderCargos();toast("Cargo excluído. Usuários vinculados ficaram sem cargo.");
}
function cargoForm(c={}){
 const p=c.permissoes||{};
 const allowedModules=permissionModules.filter(m=>m!=="admin_plataforma"&&companyModules?.[m]===true);
 const cards=allowedModules.map(m=>'<div class="permission-card"><b>'+statusLabel(m)+'</b><label><input type="checkbox" data-pm="'+m+'" data-pa="read" '+(p[m]?.read||p[m]===true?"checked":"")+'> Visualizar</label><label><input type="checkbox" data-pm="'+m+'" data-pa="write" '+(p[m]?.write?"checked":"")+'> Criar/editar</label><label><input type="checkbox" data-pm="'+m+'" data-pa="delete" '+(p[m]?.delete?"checked":"")+'> Excluir</label></div>').join("");
 openModal(c.id?"Editar cargo":"Novo cargo",'<form id="entity-form"><div class="form-grid"><label>Nome*<input id="f-nome" required value="'+esc(c.nome||"")+'"></label><label>Descrição<input id="f-desc" value="'+esc(c.descricao||"")+'"></label></div><label class="permission-note"><input type="checkbox" id="cargo-notifica-chamados" '+(c.recebe_notificacoes_chamados?"checked":"")+'> Receber notificações de chamados internos</label><p class="permission-note">São exibidos somente os módulos liberados para esta empresa pelo Administrador da Plataforma.</p><div class="permission-grid">'+(cards||'<p class="muted">Nenhum módulo foi liberado para esta empresa.</p>')+'</div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary" '+(allowedModules.length?"":"disabled")+'>Salvar</button></div></form>');
 $("entity-form").onsubmit=async e=>{
  e.preventDefault();const perms={};
  document.querySelectorAll("[data-pm]").forEach(x=>{perms[x.dataset.pm]??={};perms[x.dataset.pm][x.dataset.pa]=x.checked});
  const {error}=await sb.rpc("salvar_cargo_chamados_v070",{p_id:c.id||null,p_nome:$("f-nome").value.trim(),p_descricao:$("f-desc").value.trim()||null,p_permissoes:perms,p_recebe_notificacoes_chamados:$("cargo-notifica-chamados").checked});
  if(error)return toast(error.message);closeModal();await loadCargos();renderCargos();toast("Cargo salvo");
 };
}
function renderSaasAdmin(){
 if(!currentUserProfile?.is_platform_admin)return;
 const total=empresasSaas.reduce((s,e)=>s+Number(e.licencas_max||0),0);
 const used=empresasSaas.reduce((s,e)=>s+Number(v054AdminStats[e.id]?.em_uso??e.licencas_usadas??0),0);
 $("saas-empresas").textContent=empresasSaas.length;
 $("saas-licencas").textContent=total;
 $("saas-usuarios").textContent=used;
 if($("saas-admin-email"))$("saas-admin-email").textContent=currentUserProfile?.email||"admin@coreorca.com.br";
 $("saas-table").innerHTML=empresasSaas.map(e=>`<tr>
   <td><b>${esc(e.nome)}</b></td>
   <td>${esc(e.documento||"-")}</td>
   <td>${esc(e.responsavel_nome||"-")}<br><small>${esc(e.responsavel_email||"")}</small></td>
   <td class="${e.ativa?"license-ok":"license-blocked"}">${e.ativa?"Ativa":"Bloqueada"}</td>
   <td>${Number(e.licencas_max||0)}</td><td>${v054AdminStats[e.id]?.em_uso??"—"}</td><td>${v054AdminStats[e.id]?.logadas??"—"}</td>
   <td>${e.licenca_validade?new Date(e.licenca_validade+"T12:00:00").toLocaleDateString("pt-BR"):"Sem limite"}</td>
   <td><div class="action-group">
     <button class="action-btn" onclick="manageLicenses('${e.id}')">Licenças</button>
     <button class="action-btn" onclick="manageCompanyModules('${e.id}')">Módulos</button>
     <button class="action-btn" onclick="empresaSaasForm(empresasSaas.find(x=>x.id==='${e.id}'))">Editar</button>
     <button class="action-btn" onclick="adminResetManager('${e.id}')">Senha gerente</button>
     ${e.nome==="Administração Core Orça"?"":`<button class="action-btn danger" onclick="deleteCompany('${e.id}')">Excluir</button>`}
   </div></td>
 </tr>`).join("")||'<tr><td colspan="9">Nenhuma empresa cadastrada.</td></tr>';
}
function empresaSaasForm(e={}){
 const creating=!e.id;
 openModal(creating?"Cadastrar empresa e Gerente":"Editar empresa/licenciamento",`<form id="entity-form">
 <div class="form-grid">
   <label>Empresa*<input id="f-nome" required value="${esc(e.nome)}"></label>
   <label>CNPJ/Documento<input id="f-doc" value="${esc(e.documento)}"></label>
   <label>Responsável<input id="f-resp-nome" value="${esc(e.responsavel_nome)}"></label>
   <label>E-mail do responsável<input id="f-resp-email" type="email" value="${esc(e.responsavel_email)}"></label>
   <label>Quantidade de licenças*<input id="f-lic" type="number" min="1" required value="${e.licencas_max||1}"></label>
   <label>Validade da licença<input id="f-validade" type="date" value="${e.licenca_validade||""}"></label>
   <label>Status<select id="f-ativa"><option value="true" ${e.ativa!==false?"selected":""}>Ativa</option><option value="false" ${e.ativa===false?"selected":""}>Bloqueada</option></select></label>
   <label>Nome do Gerente${creating?"*":""}<input id="f-gerente-nome" ${creating?"required":""} value="${esc(e.responsavel_nome||"")}"></label>
   <label>E-mail do Gerente${creating?"*":""}<input id="f-gerente" type="email" ${creating?"required":""} value="${esc(e.gerente_email||e.responsavel_email||"")}" placeholder="gerente@empresa.com.br"></label>
   <label class="span-2">Observações comerciais<textarea id="f-obs">${esc(e.observacoes_licenca)}</textarea></label>
 </div>
 ${creating?'<div class="force-password-note">Ao salvar, o sistema criará o login do Gerente e gerará uma senha temporária aleatória. Essa senha será exibida uma única vez para você repassar ao Gerente. No primeiro login, ele será obrigado a definir uma nova senha.</div>':""}
 <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar empresa</button></div>
 </form>`);
 $("entity-form").onsubmit=async ev=>{
   ev.preventDefault();
   const payload={
     p_id:e.id||null,p_nome:$("f-nome").value.trim(),p_documento:$("f-doc").value.trim()||null,
     p_licencas:Number($("f-lic").value)||1,p_validade:$("f-validade").value||null,
     p_ativa:$("f-ativa").value==="true",p_gerente_email:null,
     p_responsavel_nome:$("f-resp-nome").value.trim()||null,
     p_responsavel_email:$("f-resp-email").value.trim().toLowerCase()||null,
     p_observacoes:$("f-obs").value.trim()||null
   };
   const {data:empresaId,error}=await sb.rpc("admin_upsert_empresa_v11",payload);
   if(error)return toast("Erro: "+error.message);

   if(creating){
     const gerenteEmail=$("f-gerente").value.trim().toLowerCase();
     const gerenteNome=$("f-gerente-nome").value.trim();
     const {data:created,error:fnError}=await sb.functions.invoke("core-orca-admin-users",{
       body:{action:"create-manager",empresa_id:empresaId,email:gerenteEmail,nome:gerenteNome}
     });
     if(fnError||created?.error){
       return toast("Empresa criada, mas houve erro ao criar o Gerente: "+await edgeFunctionError(fnError,created));
     }
     closeModal();
     await loadSaasAdmin();renderSaasAdmin();
     showTemporaryPassword(gerenteEmail,created.temporary_password);
     return;
   }
   closeModal();await loadSaasAdmin();renderSaasAdmin();toast("Empresa atualizada.");
 };
}

async function edgeFunctionError(error,data){
 if(data?.error)return data.error;
 try{if(error?.context){const body=await error.context.clone().json();return body?.error||body?.message||error?.message||"erro desconhecido"}}catch(_){}
 return error?.message||"erro desconhecido";
}

function showTemporaryPassword(email,password){
 openModal("Gerente criado",`<p>O login do Gerente foi criado.</p>
 <div class="temp-password-box">
   <div><b>Login:</b> ${esc(email)}</div>
   <div style="margin-top:10px"><b>Senha temporária:</b></div>
   <div class="temp-password">${esc(password)}</div>
 </div>
 <p class="muted">Copie essa senha agora. Ela não será armazenada em texto aberto nem exibida novamente. No primeiro login o Gerente deverá criar uma nova senha.</p>
 <div class="modal-actions"><button class="btn primary" onclick="closeModal()">Concluir</button></div>`);
}

function forcePasswordChange(){
 openModal("Crie sua nova senha",`<div class="force-password-note"><b>Primeiro acesso.</b> Para continuar, substitua a senha temporária por uma senha pessoal.</div>
 <form id="force-password-form">
   <div class="form-grid">
     <label>Nova senha<input id="new-password" type="password" minlength="8" required autocomplete="new-password"></label>
     <label>Confirmar nova senha<input id="new-password-2" type="password" minlength="8" required autocomplete="new-password"></label>
   </div>
   <div id="password-change-error" class="error"></div>
   <div class="modal-actions"><button class="btn primary">Alterar senha e entrar</button></div>
 </form>`);
 $("modal-close").classList.add("hidden");
 $("force-password-form").onsubmit=async ev=>{
   ev.preventDefault();
   const p1=$("new-password").value,p2=$("new-password-2").value;
   if(p1!==p2){$("password-change-error").textContent="As senhas não coincidem.";return}
   if(p1.length<8){$("password-change-error").textContent="Use pelo menos 8 caracteres.";return}
   const {error}=await sb.auth.updateUser({password:p1});
   if(error){$("password-change-error").textContent=error.message;return}
   const r=await sb.rpc("concluir_primeira_troca_senha");
   if(r.error){$("password-change-error").textContent=r.error.message;return}
   $("modal-close").classList.remove("hidden");closeModal();
   await refreshAll();
   toast("Senha alterada com sucesso.");
 };
}

async function manageLicenses(empresaId){
 const empresa=empresasSaas.find(e=>e.id===empresaId);if(!empresa)return;
 const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"platform-license-users-v054",empresa_id:empresaId}});
 if(error||data?.error)return toast("Erro ao consultar licenças: "+await edgeFunctionError(error,data));
 const users=data.users||[],total=Number(empresa.licencas_max||0);
 const slots=Array.from({length:Math.max(total,users.length)},(_,i)=>users[i]||null);
 openModal("Licenças — "+empresa.nome,`<p class="muted">Contratadas: ${total} · Com e-mail: ${users.filter(x=>x.email).length} · Logadas agora: ${users.filter(x=>x.logada).length}. A presença considera atividade nos últimos 120 segundos.</p><div class="license-list">${slots.map((u,i)=>`<div class="license-row v054-license-row"><b>Licença ${i+1}</b><span class="${u?.logada?"license-active":""}">${u?.logada?"● Logada":u?.email?"Não logada":"Disponível"}</span><span>${esc(u?.nome||"")}<br><small>${esc(u?.email||"Sem e-mail cadastrado")}</small>${u?.bloqueado?'<br><b class="license-blocked">Usuário bloqueado</b>':''}</span><div class="action-group">${u?`<button class="action-btn" onclick="v054ResetLicenseUser('${u.id}','${empresaId}')">Gerar senha temporária</button><button class="action-btn ${u.bloqueado?'':'danger'}" onclick="v054BlockLicenseUser('${u.id}','${empresaId}',${u.bloqueado})">${u.bloqueado?'Desbloquear usuário':'Bloquear usuário'}</button>`:''}</div></div>`).join("")||'<p>Nenhuma licença cadastrada.</p>'}</div>`);
}
async function v054ResetLicenseUser(id,empresaId){
 if(!confirm("Gerar uma nova senha temporária para esta licença?"))return;
 const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"platform-reset-license-user-v054",empresa_id:empresaId,usuario_id:id}});
 if(error||data?.error)return toast("Erro: "+await edgeFunctionError(error,data));
 showTemporaryPassword(data.email,data.temporary_password,"Senha temporária gerada");
}
async function v054BlockLicenseUser(id,empresaId,blocked){
 if(!confirm(blocked?"Desbloquear este usuário?":"Bloquear este usuário? O acesso ao login será impedido."))return;
 const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"platform-set-user-block-v054",empresa_id:empresaId,usuario_id:id,bloquear:!blocked}});
 if(error||data?.error)return toast("Erro: "+await edgeFunctionError(error,data));
 await refreshV054AdminStats();await manageLicenses(empresaId);
 toast(blocked?"Usuário desbloqueado":"Usuário bloqueado");
}

async function licenseAction(id,action,empresaId){
 if(action==="delete"&&!confirm("Excluir esta licença? Se estiver vinculada a um usuário, o acesso desse usuário será desativado."))return;
 const {error}=await sb.rpc("admin_license_action_v11",{p_license_id:id,p_action:action});
 if(error)return toast(error.message);
 closeModal();await loadSaasAdmin();renderSaasAdmin();manageLicenses(empresaId);
}

async function deleteCompany(id){
 const e=empresasSaas.find(x=>x.id===id);
 if(!e)return;
 if(!confirm(`EXCLUIR a empresa "${e.nome}"? Todos os clientes, materiais, OS, financeiro e demais dados dessa empresa serão apagados. Esta ação não pode ser desfeita.`))return;
 const typed=prompt(`Para confirmar, digite exatamente o nome da empresa:\n${e.nome}`);
 if(typed!==e.nome)return toast("Exclusão cancelada.");
 const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"delete-company",empresa_id:id}});
 if(error||data?.error)return toast("Erro ao excluir: "+await edgeFunctionError(error,data));
 await loadSaasAdmin();renderSaasAdmin();toast("Empresa excluída.");
}

function renderFornecedores(){
 const q=$("fornecedor-search").value, rows=fornecedores.filter(f=>smartSearch(f,q));
 $("fornecedores-table").innerHTML=rows.map(f=>`<tr><td><b>${esc(f.nome)}</b><br><span class="muted">${esc(f.email||"")}</span></td><td>${esc(f.documento||"-")}</td><td>${esc(f.telefone||"-")}</td><td>${esc([f.cidade,f.uf].filter(Boolean).join("/")||"-")}</td><td><div class="actions"><button class="action-btn" onclick="editFornecedor('${f.id}')">Editar</button><button class="action-btn" onclick="deleteFornecedor('${f.id}')">Excluir</button></div></td></tr>`).join("")||'<tr><td colspan="5">Nenhum fornecedor.</td></tr>';
}
function fornecedorForm(f={}){
 openModal(f.id?"Editar fornecedor":"Novo fornecedor",`<form id="entity-form"><div class="form-grid"><label>Nome / Razão social*<input id="f-nome" required value="${esc(f.nome)}"></label><label>CNPJ / CPF<input id="f-doc" data-mask="document" inputmode="numeric" value="${esc(f.documento)}"></label><label>Telefone<input id="f-tel" data-mask="phone" inputmode="numeric" value="${esc(f.telefone)}"></label><label>E-mail<input id="f-email" type="email" value="${esc(f.email)}"></label><label>CEP<input id="f-cep" data-mask="cep" inputmode="numeric" value="${esc(f.cep)}"></label><label>Endereço<input id="f-end" value="${esc(f.endereco)}"></label><label>Cidade<input id="f-cidade" value="${esc(f.cidade)}"></label><label>UF<input id="f-uf" maxlength="2" value="${esc(f.uf)}"></label><label class="span-2">Observações<textarea id="f-obs">${esc(f.observacoes)}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 $("entity-form").onsubmit=async e=>{e.preventDefault();const obj={nome:$("f-nome").value.trim(),documento:$("f-doc").value.trim(),telefone:$("f-tel").value.trim(),email:$("f-email").value.trim(),cep:$("f-cep").value.trim(),endereco:$("f-end").value.trim(),cidade:$("f-cidade").value.trim(),uf:$("f-uf").value.trim().toUpperCase(),observacoes:$("f-obs").value.trim()};const r=f.id?await sb.from("fornecedores").update(obj).eq("id",f.id):await sb.from("fornecedores").insert(obj);if(r.error)return toast(r.error.message);closeModal();await loadFornecedores();renderFornecedores();toast("Fornecedor salvo")};
}
function editFornecedor(id){const f=fornecedores.find(x=>x.id===id);if(f)fornecedorForm(f)}
async function deleteFornecedor(id){if(!confirm("Excluir fornecedor?"))return;const {error}=await sb.from("fornecedores").update({ativo:false}).eq("id",id);if(error)return toast(error.message);await loadFornecedores();renderFornecedores()}

function renderCompras(){
 const q=$("compra-search").value, rows=compras.filter(c=>smartSearch(c,q));
 $("compras-table").innerHTML=rows.map(c=>`<tr><td><b>${esc(c.numero)}</b></td><td>${esc(c.fornecedores?.nome||"-")}</td><td>${new Date(c.data_compra+"T12:00:00").toLocaleDateString("pt-BR")}</td><td><span class="badge ${esc(c.status)}">${statusLabel(c.status)}</span></td><td>${money(c.total)}</td><td><div class="actions"><button class="action-btn" onclick="viewCompra('${c.id}')">Abrir</button>${c.status==="rascunho"?`<button class="action-btn" onclick="confirmCompra('${c.id}')">Confirmar entrada</button>`:""}</div></td></tr>`).join("")||'<tr><td colspan="6">Nenhuma compra.</td></tr>';
}
function compraForm(){
 editorItens=[];
 openModal("Nova compra",`<form id="entity-form"><div class="form-grid"><label>Fornecedor*<select id="f-fornecedor" required><option value="">Selecione...</option>${fornecedores.map(f=>`<option value="${f.id}">${esc(f.nome)}</option>`).join("")}</select></label><label>Data<input id="f-data" type="date" value="${today()}"></label><label>Vencimento<input id="f-vencimento" type="date"></label><label>Documento / NF<input id="f-documento"></label><label class="span-2">Observações<textarea id="f-obs"></textarea></label></div><div class="item-builder"><b>Itens da compra</b><div class="form-grid"><label class="span-2">Material cadastrado (opcional)<select id="buy-material"><option value="">Selecione um material do catálogo...</option>${materiais.slice().sort((a,b)=>String(a.nome||"").localeCompare(String(b.nome||""),"pt-BR")).map(m=>`<option value="${m.id}">${esc(m.codigo||"")} ${esc(m.nome)} — custo ${money(m.custo)}</option>`).join("")}</select></label><label>Descrição do item*<input id="buy-desc" placeholder="Descrição livre ou material selecionado"></label><label>Quantidade<input id="buy-qtd" type="number" min="0.001" step="0.001" value="1"></label><label>Custo unitário<input id="buy-cost" type="number" min="0" step="0.01"></label></div><button type="button" id="buy-add" class="btn secondary">Adicionar item</button><div class="items-table"><table><thead><tr><th>Item</th><th>Qtd.</th><th>Custo</th><th>Total</th><th></th></tr></thead><tbody id="buy-items"></tbody></table></div><div class="totals">Total: <span id="buy-total">R$ 0,00</span></div></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar compra</button></div></form>`);
 const materialSelect=$("buy-material");
 const hidden=document.createElement("input");hidden.type="hidden";hidden.id="buy-id";$("entity-form").appendChild(hidden);
 materialSelect.onchange=()=>{const m=materiais.find(x=>String(x.id)===String(materialSelect.value));$("buy-id").value=m?.id||"";if(m){$("buy-desc").value=m.nome;$("buy-cost").value=Number(m.custo||0).toFixed(2)}else{$("buy-desc").value="";$("buy-cost").value=""}};
 function draw(){$("buy-items").innerHTML=editorItens.map((i,n)=>`<tr><td>${esc(i.descricao)}</td><td>${i.quantidade}</td><td>${money(i.valor_unitario)}</td><td>${money(i.quantidade*i.valor_unitario)}</td><td><button type="button" class="action-btn" data-rm="${n}">Remover</button></td></tr>`).join("")||'<tr><td colspan="5">Sem itens.</td></tr>';$("buy-total").textContent=money(editorItens.reduce((a,i)=>a+i.quantidade*i.valor_unitario,0));document.querySelectorAll("#buy-items [data-rm]").forEach(btn=>btn.onclick=()=>{editorItens.splice(Number(btn.dataset.rm),1);draw()})}
 $("buy-add").onclick=()=>{const id=$("buy-id").value||null,q=Number($("buy-qtd").value),c=Number($("buy-cost").value),desc=$("buy-desc").value.trim();if(!desc||q<=0||!Number.isFinite(c)||c<0)return toast("Informe descrição, quantidade e custo válido.");editorItens.push({referencia_id:id,descricao:desc,quantidade:q,valor_unitario:c});$("buy-desc").value="";materialSelect.value="";$("buy-id").value="";$("buy-qtd").value=1;$("buy-cost").value="";draw()};
 draw();enhanceAllSelects($("modal-body"));
 $("entity-form").onsubmit=async e=>{e.preventDefault();if(!editorItens.length)return toast("Adicione pelo menos um item.");const total=editorItens.reduce((a,i)=>a+i.quantidade*i.valor_unitario,0);const {data,error}=await sb.from("compras").insert({fornecedor_id:$("f-fornecedor").value,data_compra:$("f-data").value,vencimento:$("f-vencimento").value||null,documento:$("f-documento").value.trim(),observacoes:$("f-obs").value.trim(),total,status:"rascunho"}).select().single();if(error)return toast(error.message);const rows=editorItens.map(i=>({compra_id:data.id,material_id:i.referencia_id||null,descricao:i.descricao,quantidade:i.quantidade,custo_unitario:i.valor_unitario}));const saved=await sb.from("compra_itens").insert(rows);if(saved.error)return toast("Compra criada, mas houve erro ao salvar os itens: "+saved.error.message);closeModal();await loadCompras();renderCompras();toast("Compra criada")};
}
async function viewCompra(id){const c=compras.find(x=>x.id===id);const {data,error}=await sb.from("compra_itens").select("*").eq("compra_id",id);if(error)return toast(error.message);openModal("Compra "+c.numero,`<p><b>Fornecedor:</b> ${esc(c.fornecedores?.nome||"-")}</p><p><b>Status:</b> ${statusLabel(c.status)}</p><div class="table-wrap"><table><thead><tr><th>Material</th><th>Qtd.</th><th>Custo</th><th>Total</th></tr></thead><tbody>${data.map(i=>`<tr><td>${esc(i.descricao)}</td><td>${i.quantidade}</td><td>${money(i.custo_unitario)}</td><td>${money(i.quantidade*i.custo_unitario)}</td></tr>`).join("")}</tbody></table></div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`)}
async function confirmCompra(id){if(!confirm("Confirmar compra? Isso dará entrada no estoque e criará a conta a pagar."))return;const {data,error}=await sb.rpc("confirmar_compra",{p_compra_id:id});if(error)return toast(error.message);await Promise.all([loadCompras(),loadMateriais(),loadFinanceiro()]);renderCompras();renderDashboard();toast(data)}

function renderUsuarios(){
 const q=$("usuario-search").value, rows=usuarios.filter(u=>smartSearch(u,q));
 $("usuarios-table").innerHTML=rows.map(u=>`<tr><td>${esc(u.nome||"-")}</td><td>${esc(u.email)}</td><td>${statusLabel(u.tipo)}</td><td>${esc(u.cargos?.nome||"-")}</td><td>${u.ativo?"Ativo":"Inativo"}</td><td><div class="actions"><button class="action-btn" onclick="editUsuario('${u.id}')">Editar</button>${currentUserProfile?.tipo==="gerente"?`<button class="action-btn" onclick="resetUserPassword('${u.id}')">Redefinir senha</button><button class="action-btn" onclick="deleteUsuario('${u.id}')">Excluir</button>`:""}</div></td></tr>`).join("")||'<tr><td colspan="6">Nenhum usuário da empresa.</td></tr>';
}
function usuarioForm(u={}){
 const creating=!u.id;
 openModal(creating?"Novo usuário da empresa":"Editar usuário",`<form id="entity-form">
 <div class="form-grid">
  <label>Nome*<input id="f-nome" required value="${esc(u.nome||"")}"></label>
  <label>E-mail de login*<input id="f-email" type="email" required value="${esc(u.email||"")}" ${creating?"":"readonly"}></label>
  <label>Tipo<select id="f-tipo"><option value="colaborador" ${u.tipo!=="gerente"?"selected":""}>Colaborador</option><option value="gerente" ${u.tipo==="gerente"?"selected":""}>Gerente</option></select></label>
  <label>Cargo do colaborador<select id="f-cargo"><option value="">Sem cargo</option>${cargos.map(c=>`<option value="${c.id}" ${u.cargo_id===c.id?"selected":""}>${esc(c.nome)}</option>`).join("")}</select></label>
  <label>Ativo<select id="f-ativo"><option value="true">Sim</option><option value="false" ${u.ativo===false?"selected":""}>Não</option></select></label>
 </div>
 ${creating?'<div class="force-password-note">Ao salvar, será criado o login no Supabase e uma senha temporária aleatória será exibida uma única vez. No primeiro acesso, o usuário deverá obrigatoriamente definir uma nova senha.</div>':""}
 <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar usuário</button></div>
 </form>`);
 $("entity-form").onsubmit=async e=>{
  e.preventDefault();
  const nome=$("f-nome").value.trim();
  const email=$("f-email").value.trim().toLowerCase();
  const tipo=$("f-tipo").value;
  const cargoId=tipo==="colaborador"?($("f-cargo").value||null):null;
  const ativo=$("f-ativo").value==="true";

  if(creating){
   const {data:created,error:fnError}=await sb.functions.invoke("core-orca-admin-users",{
    body:{action:"create-company-user",email,nome,tipo,cargo_id:cargoId,ativo}
   });
   if(fnError||created?.error)return toast("Erro ao criar usuário: "+await edgeFunctionError(fnError,created));
   closeModal();await loadUsuarios();renderUsuarios();
   showTemporaryPassword(email,created.temporary_password,"Usuário criado");
   return;
  }

  const {error}=await sb.rpc("gerente_upsert_usuario",{p_id:u.id,p_nome:nome,p_email:email,p_tipo:tipo,p_cargo_id:cargoId,p_ativo:ativo});
  if(error)return toast(error.message);
  closeModal();await loadUsuarios();renderUsuarios();toast("Usuário salvo");
 };
}

function editUsuario(id){const u=usuarios.find(x=>x.id===id);if(u)usuarioForm(u)}
async function deleteUsuario(id){
 const u=usuarios.find(x=>x.id===id);if(!u)return;
 if(currentUserProfile?.tipo!=="gerente")return toast("Somente o gerente pode excluir usuários.");
 if(!confirm(`Excluir o usuário ${u.nome||u.email}? O acesso dele será removido e a licença será liberada.`))return;
 const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"delete-company-user",usuario_id:id}});
 if(error||data?.error)return toast("Erro ao excluir usuário: "+await edgeFunctionError(error,data));
 await loadUsuarios();renderUsuarios();toast("Usuário excluído e licença liberada");
}

async function duplicateOrcamento(id){
 const o=orcamentos.find(x=>x.id===id);const {data:itens,error}=await sb.from("orcamento_itens").select("*").eq("orcamento_id",id).order("ordem");if(error)return toast(error.message);
 const {data:n,error:e}=await sb.from("orcamentos").insert({cliente_id:o.cliente_id,data_orcamento:today(),validade_dias:o.validade_dias,status:"rascunho",observacoes:o.observacoes,subtotal:o.subtotal,desconto:o.desconto,total:o.total}).select().single();if(e)return toast(e.message);
 const r=await sb.from("orcamento_itens").insert(itens.map(i=>({orcamento_id:n.id,tipo:i.tipo,material_id:i.material_id,servico_id:i.servico_id,descricao:i.descricao,quantidade:i.quantidade,valor_unitario:i.valor_unitario,ordem:i.ordem})));if(r.error)return toast(r.error.message);await loadOrcamentos();renderOrcamentos();toast("Orçamento duplicado: "+n.numero);
}
async function editOrcamento(id){
 const o=orcamentos.find(x=>x.id===id);const {data:itens,error}=await sb.from("orcamento_itens").select("*").eq("orcamento_id",id).order("ordem");if(error)return toast(error.message);
 editorItens=itens.map(i=>({tipo:i.tipo,referencia_id:i.material_id||i.servico_id,descricao:i.descricao,quantidade:Number(i.quantidade),valor_unitario:Number(i.valor_unitario)}));
 openModal("Editar "+o.numero,`<form id="entity-form"><div class="form-grid"><label>Status<select id="f-status"><option value="rascunho">Rascunho</option><option value="enviado">Enviado</option><option value="aprovado">Aprovado</option><option value="reprovado">Reprovado</option><option value="cancelado">Cancelado</option></select></label><label>Validade<input id="f-validade" type="number" value="${o.validade_dias}"></label><label>Desconto<input id="f-desconto" type="number" step="0.01" value="${o.desconto}"></label><label class="span-2">Observações<textarea id="f-obs">${esc(o.observacoes||"")}</textarea></label></div>${itemEditorHTML()}<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar alterações</button></div></form>`);
 $("f-status").value=o.status;setupItemEditor();$("f-desconto").oninput=calcEditorTotal;
 $("entity-form").onsubmit=async e=>{e.preventDefault();const resumo=resumoFinanceiroItens(editorItens,Number($("f-desconto").value)||0),subtotal=resumo.materiais+resumo.servicos,desconto=resumo.desconto;if(Number($("f-desconto").value)>resumo.servicos+0.005)return toast("O desconto não pode ser maior que o subtotal dos serviços.");const h=await sb.from("orcamentos").update({status:$("f-status").value,validade_dias:Number($("f-validade").value)||0,observacoes:$("f-obs").value.trim(),subtotal,desconto,total:resumo.total}).eq("id",id);if(h.error)return toast(h.error.message);await sb.from("orcamento_itens").delete().eq("orcamento_id",id);const r=await sb.from("orcamento_itens").insert(editorItens.map((i,n)=>({orcamento_id:id,tipo:i.tipo,material_id:i.tipo==="material"?i.referencia_id:null,servico_id:i.tipo==="servico"?i.referencia_id:null,descricao:i.descricao,quantidade:i.quantidade,valor_unitario:i.valor_unitario,ordem:n})));if(r.error)return toast(r.error.message);closeModal();await loadOrcamentos();renderOrcamentos();toast("Orçamento atualizado")};
}
async function editOS(id){
 const o=ordens.find(x=>x.id===id);openModal("Editar "+o.numero,`<form id="entity-form"><div class="form-grid"><label>Status<select id="f-status"><option value="aberta">Aberta</option><option value="em_andamento">Em andamento</option><option value="aguardando_material">Aguardando material</option><option value="cancelada">Cancelada</option></select></label><label>Responsável<select id="f-responsavel"><option value="">Selecione...</option>${tecnicos.filter(t=>t.ativo).map(t=>`<option value="${esc(t.nome)}">${esc(t.nome)}</option>`).join("")}</select></label><label class="span-2">Local<input id="f-local" value="${esc(o.local_servico||"")}"></label><label class="span-2">Solicitação<textarea id="f-problema">${esc(o.descricao_problema||"")}</textarea></label><label>Previsão<input id="f-previsao" type="date" value="${o.previsao_conclusao||""}"></label><label class="span-2">Observações<textarea id="f-obs">${esc(o.observacoes||"")}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 $("f-status").value=o.status==="concluida"?"em_andamento":o.status;$("f-responsavel").value=o.responsavel||"";
 $("entity-form").onsubmit=async e=>{e.preventDefault();const obj={status:$("f-status").value,responsavel:$("f-responsavel").value,local_servico:$("f-local").value.trim(),descricao_problema:$("f-problema").value.trim(),previsao_conclusao:$("f-previsao").value||null,observacoes:$("f-obs").value.trim()};const {error}=await sb.from("ordens_servico").update(obj).eq("id",id);if(error)return toast(error.message);await addOSTimeline(id,"edicao","Dados da Ordem de Serviço atualizados.");closeModal();await loadOrdens();renderOS();toast("OS atualizada")};
}

function renderTecnicos(){
 const q=$("tecnico-search").value, rows=tecnicos.filter(t=>smartSearch(t,q));
 $("tecnicos-table").innerHTML=rows.map(t=>`<tr><td><b>${esc(t.nome)}</b></td><td>${esc(t.funcao||"-")}</td><td>${esc(t.telefone||"-")}</td><td>${esc(t.email||"-")}</td><td>${t.ativo?"Ativo":"Inativo"}</td><td><div class="actions"><button class="action-btn" onclick="editTecnico('${t.id}')">Editar</button><button class="action-btn" onclick="toggleTecnico('${t.id}',${!t.ativo})">${t.ativo?"Inativar":"Ativar"}</button></div></td></tr>`).join("")||'<tr><td colspan="6">Nenhum técnico.</td></tr>';
}
function tecnicoForm(t={}){
 openModal(t.id?"Editar técnico":"Novo técnico",`<form id="entity-form"><div class="form-grid"><label>Nome*<input id="f-nome" required value="${esc(t.nome)}"></label><label>Função<input id="f-funcao" value="${esc(t.funcao)}"></label><label>Telefone<input id="f-telefone" data-mask="phone" inputmode="numeric" value="${esc(t.telefone)}"></label><label>E-mail<input id="f-email" type="email" value="${esc(t.email)}"></label><label class="span-2">Observações<textarea id="f-obs">${esc(t.observacoes)}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 $("entity-form").onsubmit=async e=>{e.preventDefault();const obj={nome:$("f-nome").value.trim(),funcao:$("f-funcao").value.trim(),telefone:$("f-telefone").value.trim(),email:$("f-email").value.trim(),observacoes:$("f-obs").value.trim()};const r=t.id?await sb.from("tecnicos").update(obj).eq("id",t.id):await sb.from("tecnicos").insert(obj);if(r.error)return toast(r.error.message);closeModal();await loadTecnicos();renderTecnicos();toast("Técnico salvo")};
}
function editTecnico(id){const t=tecnicos.find(x=>x.id===id);if(t)tecnicoForm(t)}
async function toggleTecnico(id,ativo){const {error}=await sb.from("tecnicos").update({ativo}).eq("id",id);if(error)return toast(error.message);await loadTecnicos();renderTecnicos()}

function defaultCollectionTemplate(){return "Olá, {cliente}!\n\nSegue a cobrança referente ao recibo {recibo}, no valor de {valor}, com vencimento em {vencimento}.\n\nPor gentileza, encaminhe o comprovante após o pagamento.\n\n{empresa}.";}
function collectionMessage(r,p,cli){const vals={cliente:cli?.nome||r.clientes?.nome||"",recibo:r.numero,valor:money(p?.valor||0),vencimento:dataBR(p?.vencimento),parcela:p?.parcela||"",empresa:empresa?.nome_fantasia||empresa?.razao_social||""};return (empresa?.mensagem_cobranca_padrao||defaultCollectionTemplate()).replace(/\{(cliente|recibo|valor|vencimento|parcela|empresa)\}/g,(_,k)=>String(vals[k]??""));}
function renderEmpresa(){
 if($("emp-cobranca"))$("emp-cobranca").value=empresa?.mensagem_cobranca_padrao||defaultCollectionTemplate();
 if(!$("empresa-form"))return;const e=empresa||{};
 $("emp-nome").value=e.nome_fantasia||"";$("emp-razao").value=e.razao_social||"";$("emp-cnpj").value=e.cnpj||"";$("emp-telefone").value=e.telefone||"";$("emp-email").value=e.email||"";$("emp-cep").value=e.cep||"";$("emp-endereco").value=e.endereco||"";$("emp-cidade").value=e.cidade||"";$("emp-uf").value=e.uf||"";$("emp-rodape").value=e.rodape_documentos||"";
}
async function saveEmpresa(e){
 e.preventDefault();if(currentUserProfile?.tipo!=="gerente")return toast("Somente o gerente da empresa pode alterar os dados da empresa.");const obj={nome_fantasia:$("emp-nome").value.trim(),razao_social:$("emp-razao").value.trim(),cnpj:$("emp-cnpj").value.trim(),telefone:$("emp-telefone").value.trim(),email:$("emp-email").value.trim(),cep:$("emp-cep").value.trim(),endereco:$("emp-endereco").value.trim(),cidade:$("emp-cidade").value.trim(),uf:$("emp-uf").value.trim().toUpperCase(),rodape_documentos:$("emp-rodape").value.trim()};
 const logo=$("emp-logo")?.files?.[0];if(logo){const ext=(logo.name.split(".").pop()||"png").toLowerCase(),path=`empresa/logo.${ext}`;const up=await sb.storage.from("empresa-assets").upload(path,logo,{upsert:true,contentType:logo.type});if(up.error)return toast("Logo: "+up.error.message);const {data:u}=sb.storage.from("empresa-assets").getPublicUrl(path);obj.logo_url=u.publicUrl}
 let r;if(empresa?.id)r=await sb.from("empresa_config").update(obj).eq("id",empresa.id);else r=await sb.from("empresa_config").insert(obj);
 if(r.error)return toast(r.error.message);await loadEmpresa();renderEmpresa();toast("Configurações salvas");
}
async function addOSTimeline(osId,tipo,descricao){
 const {error}=await sb.from("os_historico").insert({ordem_servico_id:osId,tipo,descricao});if(error)console.warn(error.message);
}
async function loadOSTimeline(osId){const {data}=await sb.from("os_historico").select("*").eq("ordem_servico_id",osId).order("created_at",{ascending:false});return data||[]}
function companyHeader(){
 const e=empresa||{};return `${e.logo_url?`<img src="${esc(e.logo_url)}" style="max-width:180px;max-height:70px;object-fit:contain">`:""}<h1>${esc(e.nome_fantasia||"Core Orça")}</h1>${e.razao_social?`<p>${esc(e.razao_social)}</p>`:""}${e.cnpj?`<p>CNPJ: ${esc(e.cnpj)}</p>`:""}<p>${esc([e.telefone,e.email].filter(Boolean).join(" | "))}</p><p>${esc([e.endereco,e.cidade,e.uf].filter(Boolean).join(" - "))}</p>`;
}

async function uploadOSPhoto(osId,file,tipo){
 if(!file)return;
 const {data:osRef,error:osRefError}=await sb.from("ordens_servico").select("id,empresa_id").eq("id",osId).single();
 if(osRefError||!osRef?.empresa_id)return toast("Não foi possível validar a empresa desta OS: "+(osRefError?.message||"OS não encontrada."));
 const empresaId=osRef.empresa_id;
 const tiposPermitidos={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
 const mime=String(file.type||"").toLowerCase();
 if(!tiposPermitidos[mime])return toast("Formato não permitido. Envie uma imagem JPG, PNG ou WEBP.");
 if(file.size>10*1024*1024)return toast("A foto ultrapassa o limite de 10 MB.");
 const path=`${empresaId}/${osId}/${crypto.randomUUID()}.${tiposPermitidos[mime]}`;
 try{
  const up=await sb.storage.from("os-fotos").upload(path,file,{contentType:mime,upsert:false});
  if(up.error)return toast("Falha ao enviar a foto: "+up.error.message);
  const {error}=await sb.from("os_fotos").insert({empresa_id:empresaId,ordem_servico_id:osId,storage_path:path,tipo,descricao:file.name});
  if(error){
   const cleanup=await sb.storage.from("os-fotos").remove([path]);
   if(cleanup.error)console.warn("Falha ao remover arquivo sem cadastro:",cleanup.error.message);
   return toast("A imagem foi enviada, mas não foi possível vinculá-la à OS: "+error.message);
  }
  await addOSTimeline(osId,"foto","Foto adicionada à OS.");
  toast("Foto enviada com sucesso.");
  await viewOS(osId);
 }catch(error){
  console.error("Erro ao enviar foto da OS:",error);
  toast("Erro ao enviar foto: "+(error?.message||"falha inesperada"));
 }
}
async function deleteOSPhoto(id,path,osId){
 if(!confirm("Excluir esta foto?"))return;
 await sb.storage.from("os-fotos").remove([path]);const {error}=await sb.from("os_fotos").delete().eq("id",id);if(error)return toast(error.message);await viewOS(osId);
}
async function openSignature(osId){
 const o=ordens.find(x=>x.id===osId);if(!o)return toast("OS não encontrada.");
 if(o.status==="cancelada")return toast("Não é possível assinar uma OS cancelada.");
 if(o.assinatura_em)return toast("Esta OS já possui uma assinatura registrada.");
 openModal("Assinatura do cliente",`<label>Nome do cliente<input id="sig-name" maxlength="160"></label><div class="signature-wrap"><canvas id="signature-canvas" width="850" height="190"></canvas></div><div class="modal-actions"><button type="button" id="sig-clear" class="btn secondary">Limpar</button><button type="button" class="btn secondary" onclick="viewOS('${osId}')">Cancelar</button><button type="button" id="sig-save" class="btn primary">Salvar assinatura</button></div>`);
 const canvas=$("signature-canvas"),rect=canvas.getBoundingClientRect(),ratio=Math.max(window.devicePixelRatio||1,1);canvas.width=Math.round(rect.width*ratio);canvas.height=Math.round(rect.height*ratio);canvas.getContext("2d").setTransform(ratio,0,0,ratio,0,0);const pad=new SignaturePad(canvas,{minWidth:1,maxWidth:2.5});
 $("sig-clear").onclick=()=>pad.clear();
 $("sig-save").onclick=async()=>{const nome=$("sig-name").value.trim();if(nome.length<3)return toast("Informe o nome do cliente.");if(pad.isEmpty())return toast("Faça a assinatura.");const {error}=await sb.from("ordens_servico").update({assinatura_nome:nome,assinatura_data_url:pad.toDataURL("image/png"),assinatura_em:new Date().toISOString()}).eq("id",osId);if(error)return toast(error.message);await addOSTimeline(osId,"assinatura","Assinatura do cliente registrada presencialmente no aplicativo.");toast("Assinatura salva");await loadOrdens();await viewOS(osId)};
}

async function solicitarAssinaturaOS(osId){
 const o=ordens.find(x=>x.id===osId);if(!o)return toast("OS não encontrada.");
 if(o.status==="cancelada")return toast("Não é possível solicitar assinatura de uma OS cancelada.");
 if(o.assinatura_em)return toast("Esta OS já possui uma assinatura registrada.");
 const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);
 const token=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 const expiraEm=new Date(Date.now()+7*24*60*60*1000).toISOString();
 const {data,error}=await sb.rpc("os_assinatura_criar_link",{p_ordem_servico_id:osId,p_token:token,p_expira_em:expiraEm});
 if(error)return toast("Não foi possível gerar o link: "+error.message);
 const url=new URL("assinar-os.html",location.href);url.searchParams.set("token",token);
 const link=url.toString();
 try{await navigator.clipboard.writeText(link);toast("Link de assinatura copiado. Válido por 7 dias.")}
 catch(e){prompt("Copie o link para enviar ao cliente:",link)}
 await addOSTimeline(osId,"assinatura_link","Link de assinatura gerado; validade até "+new Date(expiraEm).toLocaleString("pt-BR")+".");
 await viewOS(osId);
}

function clientePDFHTML(c, titulo="Dados cadastrais do cliente"){
 if(!c)return `<div class="client-data"><div class="client-data-title">${esc(titulo)}</div><p>Cliente não localizado.</p></div>`;
 const endereco=[c.endereco,c.numero,c.complemento,c.bairro,c.cidade,c.estado].filter(Boolean).map(esc).join(" — ");
 const contatos=Array.isArray(c.contatos_json)?c.contatos_json:[];
 const campos=[
  ["Tipo de pessoa",c.tipo_pessoa],[c.tipo_pessoa==="PJ"?"Razão social / Nome":"Nome",c.nome],[c.tipo_pessoa==="PJ"?"CNPJ":"CPF",c.documento],
  ["Telefone",c.telefone],["Celular",c.celular],["E-mail",c.email],["E-mail de cobrança",c.email_cobranca],["CEP",c.cep],["Endereço completo",endereco]
 ].filter(x=>x[1]);
 let html=`<div class="client-data"><div class="client-data-title">${esc(titulo)}</div><div class="client-data-grid">${campos.map(([k,v])=>`<p><b>${esc(k)}:</b> ${v}</p>`).join("")}</div>`;
 if(c.tipo_pessoa==="PJ"){
  const rep=[["Representante legal",c.representante_legal_nome],["CPF do representante",c.representante_legal_cpf],["Cargo / função",c.representante_legal_cargo],["E-mail do representante",c.representante_legal_email],["Telefone do representante",c.representante_legal_telefone]].filter(x=>x[1]);
  if(rep.length)html+=`<div class="client-subtitle">Representante legal</div><div class="client-data-grid">${rep.map(([k,v])=>`<p><b>${esc(k)}:</b> ${esc(v)}</p>`).join("")}</div>`;
  if(contatos.length)html+=`<div class="client-subtitle">Contatos da empresa</div><div class="client-data-grid">${contatos.map(x=>`<p><b>${esc(x.nome||"Contato")}:</b> ${[x.telefone,x.email].filter(Boolean).map(esc).join(" • ")||"-"}</p>`).join("")}</div>`;
 }
 if(c.observacoes)html+=`<div class="client-subtitle">Observações cadastrais</div><p>${esc(c.observacoes)}</p>`;
 return html+`</div>`;
}
function clienteDoDocumento(doc){return clientes.find(c=>c.id===doc?.cliente_id)||doc?.clientes||null}

function printDocument(title,header,items,notes,options={}){
 const w=window.open("","_blank");if(!w)return toast("Permita pop-ups para gerar o PDF.");
 const e=empresa||{};
 const showValues=options.showValues!==false;
 const rows=items.map(i=>`<tr><td><span class="pill">${esc(statusLabel(i.tipo))}</span></td><td class="desc">${richDisplay(i.descricao)}</td><td class="num">${Number(i.quantidade||0).toLocaleString("pt-BR")}</td>${showValues?`<td class="money">${money(i.valor_unitario)}</td><td class="money strong">${money(Number(i.quantidade||0)*Number(i.valor_unitario||0))}</td>`:""}</tr>`).join("");
 const itemHeaders=showValues?"<th style='text-align:right'>Unitário</th><th style='text-align:right'>Total</th>":"";
 const logo=e.logo_url?`<img class="brand-logo" src="${esc(e.logo_url)}">`:`<div class="brand-mark">⚡</div>`;
 const companyName=esc(e.nome_fantasia||e.razao_social||"Core-Orça");
 const companyMeta=[
   e.cnpj?`CNPJ ${esc(e.cnpj)}`:"",
   e.telefone?esc(e.telefone):"",
   e.email?esc(e.email):""
 ].filter(Boolean).join(" • ");
 const address=esc([e.endereco,e.cidade,e.uf].filter(Boolean).join(" — "));
 w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
 <style>
 @page{size:A4;margin:13mm 14mm 15mm}
 *{box-sizing:border-box}
 body{font-family:Arial,Helvetica,sans-serif;color:#172033;font-size:11px;line-height:1.45;margin:0;background:#fff}
 .doc{max-width:190mm;margin:auto}
 .top{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;padding-bottom:14px;border-bottom:2px solid #1f4fd6}
 .brand{display:flex;gap:12px;align-items:center;min-width:0}.brand-logo{max-width:155px;max-height:58px;object-fit:contain}
 .brand-mark{width:42px;height:42px;border-radius:10px;background:#1f4fd6;color:#fff;display:flex;align-items:center;justify-content:center;font-size:22px}
 .company h1{font-size:17px;margin:0 0 3px;color:#101828}.company p{margin:2px 0;color:#667085;font-size:9.5px}
 .doc-title{text-align:right}.doc-title .type{text-transform:uppercase;letter-spacing:1.3px;color:#667085;font-size:9px;font-weight:700}
 .doc-title h2{margin:3px 0 0;font-size:19px;color:#1f4fd6}
 .info{margin:16px 0 12px;padding:12px 14px;background:#f7f9fc;border:1px solid #e4e9f2;border-radius:9px}
 .info p{display:inline-block;vertical-align:top;width:48%;margin:3px 1% 3px 0}.info b{color:#344054}
 .client-data{margin:12px 0 16px;padding:12px 14px;border:1px solid #e4e9f2;border-radius:9px;background:#fff}.client-data-title,.client-subtitle{font-size:10px;text-transform:uppercase;letter-spacing:.7px;color:#475467;font-weight:700;border-bottom:1px solid #e4e9f2;padding-bottom:5px;margin-bottom:7px}.client-subtitle{margin-top:10px}.client-data-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:18px}.client-data p{margin:3px 0;overflow-wrap:anywhere}.client-data-grid p:has(b:first-child:nth-last-child(1)){min-width:0}
 table{width:100%;border-collapse:separate;border-spacing:0;margin-top:10px;border:1px solid #e4e9f2;border-radius:8px;overflow:hidden}
 th{background:#f2f5fa;color:#344054;text-transform:uppercase;letter-spacing:.35px;font-size:8.5px;padding:8px 9px;text-align:left}
 td{padding:8px 9px;border-top:1px solid #edf0f5;vertical-align:top}.desc{width:46%}.num{text-align:center}.money{text-align:right;white-space:nowrap}.strong{font-weight:700}
 .pill{font-size:8px;text-transform:uppercase;color:#475467}
 .total{margin:14px 0 4px;text-align:right;font-size:18px;font-weight:800;color:#101828}
 .muted{color:#667085}.section{margin-top:18px}.section-title{font-size:10px;text-transform:uppercase;letter-spacing:.7px;color:#475467;font-weight:700;border-bottom:1px solid #e4e9f2;padding-bottom:5px}
 .signature-box{margin-top:22px;border-top:1px solid #d0d5dd;padding-top:10px;display:flex;gap:20px;align-items:flex-end}
 .signature-image{display:block;max-width:260px;max-height:85px;object-fit:contain;margin:0 auto 3px}
 .signature-person{min-width:280px;text-align:center}.signature-line{border-top:1px solid #667085;padding-top:5px;margin-top:3px}
 .photo-section{break-inside:auto}.pdf-photo-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:10px}.pdf-photo{margin:0;border:1px solid #e4e9f2;border-radius:8px;padding:6px;break-inside:avoid;background:#fff}.pdf-photo img{display:block;width:100%;height:62mm;object-fit:contain;background:#f7f9fc;border-radius:5px}.pdf-photo figcaption{padding:5px 2px 1px;color:#667085;font-size:8.5px;text-align:center}
 .footer{margin-top:24px;padding-top:8px;border-top:1px solid #e4e9f2;color:#98a2b3;font-size:8.5px;display:flex;justify-content:space-between;gap:15px}
 h3{font-size:11px;margin:16px 0 5px;color:#344054}
 @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
 </style></head><body><div class="doc">
 <div class="top"><div class="brand">${logo}<div class="company"><h1>${companyName}</h1>${e.razao_social&&e.razao_social!==e.nome_fantasia?`<p>${esc(e.razao_social)}</p>`:""}<p>${companyMeta}</p><p>${address}</p></div></div>
 <div class="doc-title"><div class="type">Documento</div><h2>${esc(title)}</h2></div></div>
 <div class="info">${header}</div>
 <table><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd.</th>${itemHeaders}</tr></thead><tbody>${rows||`<tr><td colspan="${showValues?5:3}">Sem itens.</td></tr>`}</tbody></table>
 ${notes||""}
 <div class="footer"><span>${esc(e.rodape_documentos||"Documento emitido pelo Core-Orça")}</span><span>Emitido em ${new Date().toLocaleString("pt-BR")}</span></div>
 </div><script>
 window.onload=()=>{const imgs=[...document.images];Promise.all(imgs.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve}))).then(()=>setTimeout(()=>window.print(),450))};
<\/script></body></html>`);
 w.document.close();
}

async function printOrcamento(id){
 const o=orcamentos.find(x=>x.id===id);const {data,error}=await sb.from("orcamento_itens").select("*").eq("orcamento_id",id).order("ordem");if(error)return toast(error.message);
 const r=resumoFinanceiroItens(data||[],o.desconto);const resumo=`<p>Subtotal dos materiais: <b>${money(r.materiais)}</b></p><p>Subtotal dos serviços: <b>${money(r.servicos)}</b></p><p>Desconto nos serviços: <b>${money(r.desconto)}</b></p><p class="total">Total: ${money(r.total)}</p>`;printDocument(`Orçamento ${o.numero}`,`${clientePDFHTML(clienteDoDocumento(o))}<p><b>Data:</b> ${new Date(o.data_orcamento+"T12:00:00").toLocaleDateString("pt-BR")}</p><p><b>Validade:</b> ${o.validade_dias} dias</p>`,data||[],`${resumo}<p class="muted">${richDisplay(o.observacoes||"")}</p>`);
}
async function printOS(id){
 const o=ordens.find(x=>x.id===id);if(!o)return;
 const [{data:itens,error},{data:fotos,error:fotoError}]=await Promise.all([
  sb.from("ordem_servico_itens").select("*").eq("ordem_servico_id",id).order("ordem"),
  sb.from("os_fotos").select("*").eq("ordem_servico_id",id).order("created_at",{ascending:true})
 ]);
 if(error)return toast(error.message);if(fotoError)return toast(fotoError.message);
 const assinatura=o.assinatura_data_url?`<div class="section"><div class="section-title">Aceite e assinatura do cliente</div>
 <div class="signature-box"><div class="signature-person"><img class="signature-image" src="${o.assinatura_data_url}">
 <div class="signature-line"><b>${esc(o.assinatura_nome||o.clientes?.nome||"Cliente")}</b>${o.assinatura_em?`<br><span class="muted">${new Date(o.assinatura_em).toLocaleString("pt-BR")}</span>`:""}</div></div></div></div>`
 :`<div class="section"><div class="section-title">Aceite e assinatura do cliente</div><p class="muted">Assinatura ainda não registrada.</p></div>`;
 const fotosHTML=(fotos||[]).length?`<div class="section photo-section"><div class="section-title">Registro fotográfico da OS</div><div class="pdf-photo-grid">${(fotos||[]).map((f,n)=>{const {data:u}=sb.storage.from("os-fotos").getPublicUrl(f.storage_path);return `<figure class="pdf-photo"><img src="${u.publicUrl}" alt="Foto ${n+1} da OS"><figcaption>${esc(statusLabel(f.tipo)||"Foto")} ${n+1}</figcaption></figure>`}).join("")}</div></div>`:"";
 printDocument(`Ordem de Serviço ${o.numero}`,
 `${clientePDFHTML(clienteDoDocumento(o))}<p><b>Status:</b> ${esc(statusLabel(o.status))}</p>
  <p><b>Responsável:</b> ${esc(o.responsavel||"-")}</p><p><b>Local:</b> ${esc(o.local_servico||"-")}</p>
  <p style="width:98%"><b>Solicitação:</b> ${richDisplay(o.descricao_problema||"-")}</p>`,
 itens||[],`${fotosHTML}${assinatura}`,{showValues:false});
}
function openModal(title,body){const modal=$("modal");modal.dataset.theme=document.documentElement.dataset.theme||"light";$("modal-title").textContent=title;$("modal-body").innerHTML=body;modal.classList.remove("hidden");setTimeout(()=>enhanceObservationEditors($("modal-body")),0)}
function sanitizeRichText(html){
 const t=document.createElement("template");t.innerHTML=String(html||"");
 // execCommand(foreColor) pode gerar <font color=...>. Convertemos antes de sanitizar
 // para preservar vermelho/preto no banco, na tela e nos PDFs.
 [...t.content.querySelectorAll("font")].forEach(el=>{const sp=document.createElement("span");const c=String(el.getAttribute("color")||"").toLowerCase();if(c==="red"||c==="#ff0000"||c==="#f00"||c==="rgb(255, 0, 0)")sp.style.color="#ff0000";else if(c==="black"||c==="#000000"||c==="#000"||c==="rgb(0, 0, 0)")sp.style.color="#000000";while(el.firstChild)sp.appendChild(el.firstChild);el.replaceWith(sp)});
 const ok=new Set(["B","STRONG","I","EM","U","BR","DIV","P","SPAN"]);
 [...t.content.querySelectorAll("*")].forEach(el=>{if(!ok.has(el.tagName)){el.replaceWith(...el.childNodes);return}[...el.attributes].forEach(a=>{if(el.tagName==="SPAN"&&a.name==="style"){const v=a.value.toLowerCase();if(/color\s*:\s*(red|#ff0000|#f00|rgb\(255,\s*0,\s*0\))/i.test(v))el.setAttribute("style","color:#ff0000");else if(/color\s*:\s*(black|#000000|#000|rgb\(0,\s*0,\s*0\))/i.test(v))el.setAttribute("style","color:#000000");else el.removeAttribute(a.name)}else el.removeAttribute(a.name)})});return t.innerHTML
}
function richDisplay(v){const x=String(v||"");return /<(b|strong|i|em|u|br|div|p|span)\b/i.test(x)?sanitizeRichText(x):esc(x).replaceAll("\n","<br>")}
function enhanceObservationEditors(root=document){root.querySelectorAll("textarea").forEach(ta=>{if(ta.dataset.richDone)return;const label=ta.closest("label");const hint=(label?.textContent||"")+" "+(ta.placeholder||"");if(!/observ|referente|descri[cç][aã]o|solicita[cç][aã]o/i.test(hint))return;ta.dataset.richDone="1";ta.classList.add("rich-source");const wrap=document.createElement("div");wrap.className="rich-editor-wrap";const bar=document.createElement("div");bar.className="rich-toolbar";bar.innerHTML='<button type="button" data-cmd="bold" title="Negrito (Ctrl+N)"><b>N</b></button><button type="button" data-cmd="italic" title="Itálico (Ctrl+I)"><i>I</i></button><button type="button" data-cmd="underline" title="Sublinhado (Ctrl+S)"><u>S</u></button><button type="button" data-cmd="toggleRed" title="Alternar texto vermelho/preto"><span class="red-a">A</span></button>';const ed=document.createElement("div");ed.className="rich-editor";ed.contentEditable="true";ed.innerHTML=richDisplay(ta.value);ta.parentNode.insertBefore(wrap,ta);wrap.append(bar,ed,ta);const sync=()=>ta.value=sanitizeRichText(ed.innerHTML);const selectionIsRed=()=>{const sel=window.getSelection();if(!sel||!sel.rangeCount)return false;let n=sel.anchorNode;n=n?.nodeType===3?n.parentElement:n;while(n&&n!==ed){if(n.nodeType===1){const c=(n.style?.color||getComputedStyle(n).color||'').toLowerCase();if(c==='red'||c==='#ff0000'||c==='rgb(255, 0, 0)')return true}n=n.parentElement}return false};bar.querySelectorAll("button").forEach(b=>b.onclick=()=>{ed.focus();if(b.dataset.cmd==="toggleRed"){document.execCommand("foreColor",false,selectionIsRed()?"#000000":"#ff0000")}else document.execCommand(b.dataset.cmd,false,b.dataset.value||null);sync()});ed.addEventListener("input",sync);ed.addEventListener("keydown",e=>{if(!e.ctrlKey)return;const k=e.key.toLowerCase();const cmd=k==="n"?"bold":k==="i"?"italic":k==="s"?"underline":null;if(cmd){e.preventDefault();document.execCommand(cmd,false,null);sync()}})})}

function closeModal(){$("modal").classList.add("hidden");editorItens=[];editorEditingIndex=-1;lmEditingIndex=-1}

function clienteForm(c={}){
 let contatos=Array.isArray(c.contatos_json)?c.contatos_json:[];
 const contactsHTML=()=>contatos.map((x,n)=>`<div class="contact-row"><input data-cn="${n}" data-k="nome" placeholder="Nome" value="${esc(x.nome)}"><input data-cn="${n}" data-k="telefone" data-mask="phone" inputmode="numeric" placeholder="Telefone" value="${esc(x.telefone)}"><input data-cn="${n}" data-k="email" placeholder="E-mail" value="${esc(x.email)}"><button type="button" class="action-btn" data-crm="${n}">Remover</button></div>`).join("");
 openModal(c.id?"Editar cliente":"Novo cliente",`<form id="entity-form"><div class="form-grid">
 <label>Tipo<select id="f-tipo"><option ${c.tipo_pessoa==="PF"?"selected":""}>PF</option><option ${c.tipo_pessoa==="PJ"?"selected":""}>PJ</option></select></label>
 <label>Nome / Razão social*<input id="f-nome" required value="${esc(c.nome)}"></label><label>CPF / CNPJ<input id="f-documento" data-mask="document" inputmode="numeric" value="${esc(c.documento)}"></label>
 <label>Telefone<input id="f-telefone" data-mask="phone" inputmode="numeric" value="${esc(c.telefone)}"></label><label>Celular<input id="f-celular" data-mask="cell" inputmode="numeric" value="${esc(c.celular)}"></label>
 <label>E-mail<input id="f-email" type="email" value="${esc(c.email)}"></label><label>E-mail cobrança<input id="f-cobranca" type="email" value="${esc(c.email_cobranca)}"></label>
 <label>CEP<input id="f-cep" data-mask="cep" inputmode="numeric" value="${esc(c.cep)}"></label><label>Endereço<input id="f-endereco" value="${esc(c.endereco)}"></label>
 <label>Número<input id="f-numero" value="${esc(c.numero)}"></label><label>Complemento<input id="f-complemento" value="${esc(c.complemento)}"></label>
 <label>Bairro<input id="f-bairro" value="${esc(c.bairro)}"></label><label>Cidade<input id="f-cidade" value="${esc(c.cidade)}"></label>
 <label>Estado<input id="f-estado" maxlength="2" value="${esc(c.estado)}"></label>
 </div>
 <div id="pj-fields" class="pj-fields ${c.tipo_pessoa==="PJ"?"":"hidden"}"><b>Representante legal e contatos da empresa</b><div class="form-grid">
 <label>Representante legal<input id="f-rep-nome" value="${esc(c.representante_legal_nome)}"></label><label>CPF do representante<input id="f-rep-cpf" data-mask="cpf" inputmode="numeric" value="${esc(c.representante_legal_cpf)}"></label>
 <label>Cargo / função<input id="f-rep-cargo" value="${esc(c.representante_legal_cargo)}"></label><label>E-mail<input id="f-rep-email" type="email" value="${esc(c.representante_legal_email)}"></label>
 <label>Telefone<input id="f-rep-tel" data-mask="phone" inputmode="numeric" value="${esc(c.representante_legal_telefone)}"></label></div>
 <div id="contacts-box">${contactsHTML()}</div><button type="button" id="add-contact" class="btn secondary">+ Contato</button></div>
 <label class="span-2">Observações<textarea id="f-obs">${esc(c.observacoes)}</textarea></label>
 <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 const drawContacts=()=>{const box=$("contacts-box");box.innerHTML=contactsHTML();box.querySelectorAll("[data-cn]").forEach(i=>i.oninput=()=>contatos[Number(i.dataset.cn)][i.dataset.k]=i.value);box.querySelectorAll("[data-crm]").forEach(b=>b.onclick=()=>{contatos.splice(Number(b.dataset.crm),1);drawContacts()})};
 $("f-tipo").onchange=()=>$("pj-fields").classList.toggle("hidden",$("f-tipo").value!=="PJ");
 $("add-contact").onclick=()=>{contatos.push({nome:"",telefone:"",email:""});drawContacts()};
 drawContacts();
 $("entity-form").onsubmit=async e=>{e.preventDefault();const pj=$("f-tipo").value==="PJ";const obj={tipo_pessoa:$("f-tipo").value,nome:$("f-nome").value.trim(),documento:$("f-documento").value.trim(),telefone:$("f-telefone").value.trim(),celular:$("f-celular").value.trim(),email:$("f-email").value.trim(),email_cobranca:$("f-cobranca").value.trim(),cep:$("f-cep").value.trim(),endereco:$("f-endereco").value.trim(),numero:$("f-numero").value.trim(),complemento:$("f-complemento").value.trim(),bairro:$("f-bairro").value.trim(),cidade:$("f-cidade").value.trim(),estado:$("f-estado").value.trim().toUpperCase(),observacoes:$("f-obs").value.trim(),representante_legal_nome:pj?$("f-rep-nome").value.trim():null,representante_legal_cpf:pj?$("f-rep-cpf").value.trim():null,representante_legal_cargo:pj?$("f-rep-cargo").value.trim():null,representante_legal_email:pj?$("f-rep-email").value.trim():null,representante_legal_telefone:pj?$("f-rep-tel").value.trim():null,contatos_json:pj?contatos.filter(x=>x.nome||x.telefone||x.email):[],empresa_id:currentUserProfile?.empresa_id};const res=c.id?await sb.from("clientes").update(obj).eq("id",c.id).eq("empresa_id",currentUserProfile?.empresa_id):await sb.from("clientes").insert(obj);if(res.error)return toast("Erro: "+res.error.message);closeModal();toast("Cliente salvo");await loadClientes();renderClientes();renderDashboard()};
}
function editCliente(id){const c=clientes.find(x=>x.id===id);if(c)clienteForm(c)}
async function deleteCliente(id){if(!confirm("Excluir este cliente?"))return;const {error}=await sb.from("clientes").update({ativo:false}).eq("id",id).eq("empresa_id",currentUserProfile?.empresa_id);if(error)return toast("Erro: "+error.message);await loadClientes();renderClientes();renderDashboard()}

function materialForm(m={}){
 openModal(m.id?"Editar material":"Novo material",`<form id="entity-form"><div class="form-grid">
 <label>Código<input id="f-codigo" value="${esc(m.codigo||"Gerado automaticamente")}" disabled></label><label>Nome*<input id="f-nome" required value="${esc(m.nome)}"></label>
 <label>Descrição<input id="f-descricao" value="${esc(m.descricao)}"></label><label>Categoria<input id="f-categoria" value="${esc(m.categoria)}"></label>
 <label>Fabricante<input id="f-fabricante" value="${esc(m.fabricante)}"></label><label>Unidade<input id="f-unidade" value="${esc(m.unidade||"UN")}"></label>
 <label>Estoque atual<input id="f-estoque" type="number" step="0.001" value="${m.estoque_atual??0}"></label><label>Estoque mínimo<input id="f-minimo" type="number" step="0.001" value="${m.estoque_minimo??0}"></label>
 <label>Custo<input id="f-custo" type="number" min="0" step="0.01" value="${m.custo??0}"></label><label>Preço de venda<input id="f-preco" type="number" min="0" step="0.01" value="${m.preco_venda??0}"></label>
 <label>Lucro em R$<input id="f-lucro" disabled></label><label>Lucro sobre custo (%)<input id="f-margem" disabled></label><label class="span-2">Fotos do material<input id="f-fotos" type="file" accept="image/*" multiple></label>
 </div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 const calc=()=>{const c=Number($("f-custo").value)||0,p=Number($("f-preco").value)||0;$("f-lucro").value=money(p-c);$("f-margem").value=(c>0?((p-c)/c*100):0).toLocaleString("pt-BR",{maximumFractionDigits:2})+"%"};
 $("f-custo").oninput=calc;$("f-preco").oninput=calc;calc();
 $("entity-form").onsubmit=async e=>{e.preventDefault();const obj={nome:$("f-nome").value.trim(),descricao:$("f-descricao").value.trim(),categoria:$("f-categoria").value.trim(),fabricante:$("f-fabricante").value.trim(),unidade:$("f-unidade").value.trim()||"UN",estoque_atual:Number($("f-estoque").value)||0,estoque_minimo:Number($("f-minimo").value)||0,custo:Number($("f-custo").value)||0,preco_venda:Number($("f-preco").value)||0};const res=m.id?await sb.from("materiais").update(obj).eq("id",m.id).select("id").single():await sb.from("materiais").insert(obj).select("id").single();if(res.error)return toast("Erro: "+res.error.message);const materialId=m.id||res.data?.id;for(const file of [...($("f-fotos")?.files||[])])await uploadMaterialPhoto(materialId,file);closeModal();await loadMateriais();renderMateriais();renderDashboard();toast("Material salvo")};
}

async function uploadMaterialPhoto(materialId,file){
 if(!file)return;
 const ext=(file.name.split(".").pop()||"jpg").toLowerCase(),path=`${currentUserProfile?.empresa_id}/${materialId}/${crypto.randomUUID()}.${ext}`;
 const up=await sb.storage.from("material-fotos").upload(path,file,{contentType:file.type||"image/jpeg"});
 if(up.error)return toast("Foto do material: "+up.error.message);
 const {error}=await sb.from("material_fotos").insert({material_id:materialId,storage_path:path,nome_arquivo:file.name});
 if(error)toast(error.message);
}
async function materialPhotos(id){
 const {data,error}=await sb.from("material_fotos").select("*").eq("material_id",id).order("created_at",{ascending:false});if(error)return toast(error.message);
 openModal("Fotos do material",`<div class="photo-grid">${(data||[]).map(f=>{const {data:u}=sb.storage.from("material-fotos").getPublicUrl(f.storage_path);return `<div class="photo-card"><img src="${u.publicUrl}"><div><button class="action-btn danger" onclick="deleteMaterialPhoto('${f.id}','${f.storage_path}','${id}')">Excluir</button></div></div>`}).join("")||'<span class="muted">Nenhuma foto.</span>'}</div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`);
}
async function deleteMaterialPhoto(id,path,materialId){if(!confirm("Excluir esta foto?"))return;await sb.storage.from("material-fotos").remove([path]);const {error}=await sb.from("material_fotos").delete().eq("id",id);if(error)return toast(error.message);await materialPhotos(materialId)}

function editMaterial(id){const m=materiais.find(x=>x.id===id);if(m)materialForm(m)}
async function deleteMaterial(id){if(!confirm("Excluir este material?"))return;const {error}=await sb.from("materiais").update({ativo:false}).eq("id",id);if(error)return toast("Erro: "+error.message);await loadMateriais();renderMateriais();renderDashboard()}

async function servicoForm(s={}){
 let vinculados=[];
 if(s.id){const {data}=await sb.from("servico_materiais").select("*").eq("servico_id",s.id);vinculados=(data||[]).map(x=>({material_id:x.material_id,quantidade:Number(x.quantidade)}))}
 const draw=()=>{const tb=$("service-materials");if(!tb)return;tb.innerHTML=vinculados.map((x,n)=>{const m=materiais.find(a=>a.id===x.material_id);return `<tr><td>${esc(m?.codigo||"")} ${esc(m?.nome||"Material")}</td><td>${x.quantidade}</td><td><button type="button" class="action-btn" data-srm="${n}">Remover</button></td></tr>`}).join("")||'<tr><td colspan="3">Nenhum material vinculado.</td></tr>';tb.querySelectorAll("[data-srm]").forEach(b=>b.onclick=()=>{vinculados.splice(Number(b.dataset.srm),1);draw()})};
 openModal(s.id?"Editar serviço":"Novo serviço",`<form id="entity-form"><div class="form-grid"><label>Código<input id="f-codigo" value="${esc(s.codigo)}"></label><label>Nome*<input id="f-nome" required value="${esc(s.nome)}"></label><label>Categoria<input id="f-categoria" value="${esc(s.categoria)}"></label><label>Unidade<input id="f-unidade" value="${esc(s.unidade||"SV")}"></label><label>Valor<input id="f-valor" type="number" min="0" step="0.01" value="${s.valor??0}"></label><label class="span-2">Descrição<textarea id="f-descricao">${esc(s.descricao)}</textarea></label></div>
 <div class="item-builder"><b>Materiais vinculados ao serviço</b><div class="form-grid"><label>Material<select id="sm-material"><option value="">Selecione...</option>${materiais.filter(m=>oeValidUuid(m.id)).map(m=>`<option value="${m.id}">${esc(m.codigo||"")} ${esc(m.nome)}</option>`).join("")}</select></label><label>Quantidade<input id="sm-qtd" type="number" min="0.001" step="0.001" value="1"></label></div><button type="button" id="sm-add" class="btn secondary">+ Vincular material</button><div class="items-table"><table><thead><tr><th>Material</th><th>Qtd.</th><th></th></tr></thead><tbody id="service-materials"></tbody></table></div></div>
 <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 $("sm-add").onclick=()=>{const id=$("sm-material").value,q=Number($("sm-qtd").value);if(!id||q<=0)return toast("Selecione material e quantidade.");const ex=vinculados.find(x=>x.material_id===id);if(ex)ex.quantidade+=q;else vinculados.push({material_id:id,quantidade:q});draw()};draw();
 $("entity-form").onsubmit=async e=>{e.preventDefault();const obj={codigo:$("f-codigo").value.trim()||null,nome:$("f-nome").value.trim(),categoria:$("f-categoria").value.trim(),unidade:$("f-unidade").value.trim()||"SV",valor:Number($("f-valor").value)||0,descricao:$("f-descricao").value.trim()};let id=s.id;let res;if(id)res=await sb.from("servicos").update(obj).eq("id",id);else{res=await sb.from("servicos").insert(obj).select().single();id=res.data?.id}if(res.error)return toast("Erro: "+res.error.message);await sb.from("servico_materiais").delete().eq("servico_id",id);if(vinculados.length){const r=await sb.from("servico_materiais").insert(vinculados.map(x=>({servico_id:id,material_id:x.material_id,quantidade:x.quantidade})));if(r.error)return toast("Serviço salvo, mas erro nos materiais: "+r.error.message)}closeModal();await loadServicos();renderServicos();toast("Serviço salvo")};
}
function editServico(id){const s=servicos.find(x=>x.id===id);if(s)servicoForm(s)}
async function deleteServico(id){if(!confirm("Excluir este serviço?"))return;const {error}=await sb.from("servicos").update({ativo:false}).eq("id",id);if(error)return toast("Erro: "+error.message);await loadServicos();renderServicos()}

function movementForm(){
 openModal("Movimentar estoque",`<form id="entity-form"><label>Material<select id="f-material" required>${materiais.map(m=>`<option value="${m.id}">${esc(m.codigo?m.codigo+" - ":"")}${esc(m.nome)} — estoque: ${m.estoque_atual} ${esc(m.unidade)}</option>`).join("")}</select></label><label>Tipo<select id="f-tipo"><option>ENTRADA</option><option>SAIDA</option><option>AJUSTE</option></select></label><label>Quantidade*<input id="f-qtd" type="number" step="0.001" min="0.001" required></label><label>Motivo<input id="f-motivo"></label><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Registrar</button></div></form>`);
 $("entity-form").onsubmit=async e=>{e.preventDefault();const {error}=await sb.rpc("registrar_movimentacao_estoque",{p_material_id:$("f-material").value,p_tipo:$("f-tipo").value,p_quantidade:Number($("f-qtd").value),p_motivo:$("f-motivo").value.trim()});if(error)return toast("Erro: "+error.message);closeModal();await loadMateriais();renderEstoque();renderDashboard();toast("Movimentação registrada")};
}

function itemEditorHTML(){
 return `<div class="item-builder"><b>Itens</b>
 <div class="form-grid">
   <label>Tipo
     <select id="item-tipo">
       <option value="material">Material</option>
       <option value="servico">Serviço</option>
     </select>
   </label>
   <label>Material / Serviço
     <select id="item-select">
       <option value="">Selecione...</option>
     </select>
   </label>
   <label>Quantidade
     <input id="item-qtd" type="number" min="0.001" step="0.001" value="1">
   </label>
   <label>Valor unitário
     <input id="item-valor" type="number" min="0" step="0.01">
   </label>
 </div>
 <button type="button" id="add-item" class="btn secondary">Adicionar item</button>
 <div class="items-table"><table>
   <thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd.</th><th>Unitário</th><th>Total</th><th></th></tr></thead>
   <tbody id="editor-itens"></tbody>
 </table></div>
 <div class="totals">
   <span>Subtotal: <span id="editor-subtotal">R$ 0,00</span></span>
   <span id="editor-discount-info" class="muted"></span>
   <span>Total: <span id="editor-total">R$ 0,00</span></span>
 </div></div>`;
}
function setupItemEditor(){
 const tipoEl=$("item-tipo"), selectEl=$("item-select"), valorEl=$("item-valor"),
       qtdEl=$("item-qtd"), addEl=$("add-item");

 function preencherSelect(){
   const tipo=tipoEl.value;
   const source=(tipo==="material"?materiais:servicos).slice().sort((a,b)=>
     String(a.nome||"").localeCompare(String(b.nome||""),"pt-BR")
   );
   selectEl.innerHTML='<option value="">Selecione...</option>'+source.map(x=>{
     const codigo=x.codigo?`[${esc(x.codigo)}] `:"";
     const categoria=x.categoria?` — ${esc(x.categoria)}`:"";
     return `<option value="${x.id}">${codigo}${esc(x.nome||"")}${categoria}</option>`;
   }).join("");
   valorEl.value="";
 }

 tipoEl.onchange=()=>{
   preencherSelect();
   qtdEl.value=1;
 };

 selectEl.onchange=()=>{
   const tipo=tipoEl.value;
   const source=tipo==="material"?materiais:servicos;
   const x=source.find(y=>String(y.id)===String(selectEl.value));
   if(!x){valorEl.value="";return}
   valorEl.value=tipo==="material"
     ? Number(x.preco_venda||0).toFixed(2)
     : Number(x.valor||0).toFixed(2);
 };

 addEl.onclick=async()=>{
   const tipo=tipoEl.value;
   const id=selectEl.value;
   const qtd=Number(qtdEl.value);
   const valor=Number(valorEl.value);
   if(!id)return toast("Selecione um material ou serviço.");
   if(!Number.isFinite(qtd)||qtd<=0)return toast("Informe uma quantidade válida.");

   const source=tipo==="material"?materiais:servicos;
   const x=source.find(y=>String(y.id)===String(id));
   if(!x)return toast("Item não encontrado.");

   editorItens.push({
     tipo,
     referencia_id:x.id,
     descricao:x.nome,
     quantidade:qtd,
     valor_unitario:Number.isFinite(valor)?valor:0
   });

   if(tipo==="servico"){
     const {data,error}=await sb.from("servico_materiais")
       .select("*")
       .eq("servico_id",x.id);

     if(error){
       console.error("Erro ao carregar materiais vinculados:",error);
       toast("Serviço incluído, mas houve erro ao carregar os materiais vinculados.");
     }else{
       (data||[]).forEach(sm=>{
         const mat=materiais.find(mm=>String(mm.id)===String(sm.material_id));
         if(mat){
           editorItens.push({
             tipo:"material",
             referencia_id:mat.id,
             descricao:`${mat.nome} (material do serviço ${x.nome})`,
             quantidade:Number(sm.quantidade||0)*qtd,
             valor_unitario:Number(mat.preco_venda||0),
             origem_servico_id:x.id
           });
         }
       });
     }
   }

   selectEl.value="";
   qtdEl.value=1;
   valorEl.value="";
   renderEditorItens();
 };

 preencherSelect();
 renderEditorItens();
}
function renderEditorItens(){
 const tb=$("editor-itens");if(!tb)return;
 tb.innerHTML=editorItens.map((i,n)=>editorEditingIndex===n?`<tr class="editor-edit-row"><td>${i.tipo==="material"?"Material":"Serviço"}</td><td><input id="ei-desc-${n}" value="${esc(i.descricao)}"></td><td><input id="ei-qtd-${n}" type="number" min="0.001" step="0.001" value="${i.quantidade}"></td><td><input id="ei-val-${n}" type="number" min="0" step="0.01" value="${i.valor_unitario}"></td><td>${money(i.quantidade*i.valor_unitario)}</td><td><div class="actions"><button type="button" class="action-btn" onclick="saveEditorItemEdit(${n})">Aplicar</button><button type="button" class="action-btn" onclick="editorEditingIndex=-1;renderEditorItens()">Cancelar</button></div></td></tr>`:`<tr><td>${i.tipo==="material"?"Material":"Serviço"}</td><td>${esc(i.descricao)}</td><td>${i.quantidade}</td><td>${money(i.valor_unitario)}</td><td>${money(i.quantidade*i.valor_unitario)}</td><td><div class="actions"><button type="button" class="action-btn" onclick="editEditorItem(${n})">Editar</button><button type="button" class="action-btn danger" onclick="removeEditorItem(${n})">Excluir</button></div></td></tr>`).join("")||`<tr><td colspan="6">Nenhum item adicionado.</td></tr>`;
 const subtotal=editorItens.reduce((s,i)=>s+i.quantidade*i.valor_unitario,0);$("editor-subtotal").textContent=money(subtotal);calcEditorTotal();
}
function editEditorItem(n){editorEditingIndex=n;renderEditorItens()}
function saveEditorItemEdit(n){const i=editorItens[n];if(!i)return;const q=Number($("ei-qtd-"+n)?.value),v=Number($("ei-val-"+n)?.value);if(!Number.isFinite(q)||q<=0||!Number.isFinite(v)||v<0)return toast("Informe quantidade e valor válidos.");i.descricao=$("ei-desc-"+n)?.value.trim()||i.descricao;i.quantidade=q;i.valor_unitario=v;editorEditingIndex=-1;renderEditorItens()}
function removeEditorItem(n){editorItens.splice(n,1);renderEditorItens()}
function calcEditorTotal(){if(!$("editor-total"))return;const r=resumoFinanceiroItens(editorItens,Number($("f-desconto")?.value)||0);if($("f-desconto"))$("f-desconto").max=r.servicos.toFixed(2);$("editor-total").textContent=money(r.total);if($("editor-subtotal"))$("editor-subtotal").textContent=money(r.materiais+r.servicos);if($("editor-discount-info"))$("editor-discount-info").textContent="Materiais: "+money(r.materiais)+" | Serviços: "+money(r.servicos)+" | Desconto nos serviços: "+money(r.desconto)}

function orcamentoForm(){
 editorItens=[];openModal("Novo orçamento",`<form id="entity-form"><div class="form-grid"><label>Cliente*<select id="f-cliente" required><option value="">Selecione...</option>${clientes.map(c=>`<option value="${c.id}">${esc(c.nome)}</option>`).join("")}</select></label><label>Data<input id="f-data" type="date" value="${today()}"></label><label>Validade (dias)<input id="f-validade" type="number" min="0" value="15"></label><label>Status<select id="f-status"><option value="rascunho">Rascunho</option><option value="enviado">Enviado</option><option value="aprovado">Aprovado</option><option value="reprovado">Reprovado</option></select></label><label>Desconto (R$)<input id="f-desconto" type="number" min="0" step="0.01" value="0"></label><label class="span-2">Observações<textarea id="f-obs"></textarea></label></div>${itemEditorHTML()}<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar orçamento</button></div></form>`);
 setupItemEditor();$("f-desconto").oninput=calcEditorTotal;
 $("entity-form").onsubmit=async e=>{e.preventDefault();if(!editorItens.length)return toast("Adicione pelo menos um item.");const resumo=resumoFinanceiroItens(editorItens,Number($("f-desconto").value)||0),subtotal=resumo.materiais+resumo.servicos,desconto=resumo.desconto;if(Number($("f-desconto").value)>resumo.servicos+0.005)return toast("O desconto não pode ser maior que o subtotal dos serviços.");const header={cliente_id:$("f-cliente").value,data_orcamento:$("f-data").value,validade_dias:Number($("f-validade").value)||0,status:$("f-status").value,observacoes:$("f-obs").value.trim(),subtotal,desconto,total:resumo.total};const {data,error}=await sb.from("orcamentos").insert(header).select().single();if(error)return toast("Erro: "+error.message);const itens=editorItens.map((i,n)=>({orcamento_id:data.id,tipo:i.tipo,material_id:i.tipo==="material"?i.referencia_id:null,servico_id:i.tipo==="servico"?i.referencia_id:null,descricao:i.descricao,quantidade:i.quantidade,valor_unitario:i.valor_unitario,ordem:n}));const r=await sb.from("orcamento_itens").insert(itens);if(r.error)return toast("Orçamento criado, mas houve erro nos itens: "+r.error.message);closeModal();await loadOrcamentos();renderOrcamentos();renderDashboard();toast("Orçamento criado: "+data.numero)};
}
async function viewOrcamento(id){
 const o=orcamentos.find(x=>x.id===id);const {data,error}=await sb.from("orcamento_itens").select("*").eq("orcamento_id",id).order("ordem");if(error)return toast(error.message);
 openModal("Orçamento "+o.numero,`<div class="form-grid"><p><b>Cliente:</b> ${esc(o.clientes?.nome)}</p><p><b>Status:</b> ${statusLabel(o.status)}</p><p><b>Data:</b> ${new Date(o.data_orcamento+"T12:00:00").toLocaleDateString("pt-BR")}</p></div><div class="table-wrap"><table><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd.</th><th>Unitário</th><th>Total</th></tr></thead><tbody>${(data||[]).map(i=>`<tr><td>${statusLabel(i.tipo)}</td><td>${esc(i.descricao)}</td><td>${i.quantidade}</td><td>${money(i.valor_unitario)}</td><td>${money(i.quantidade*i.valor_unitario)}</td></tr>`).join("")}</tbody></table></div><div class="profit-box"><div><small>Subtotal materiais</small><br><b>${money(resumoFinanceiroItens(data||[],o.desconto).materiais)}</b></div><div><small>Subtotal serviços</small><br><b>${money(resumoFinanceiroItens(data||[],o.desconto).servicos)}</b></div><div><small>Desconto nos serviços</small><br><b>${money(resumoFinanceiroItens(data||[],o.desconto).desconto)}</b></div><div><small>Total</small><br><b>${money(o.total)}</b></div></div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button><button class="btn primary" onclick="printOrcamento(\'${o.id}\')">PDF / Imprimir</button></div>`);
}
async function convertOrcamento(id){
 if(!confirm("Gerar uma Ordem de Serviço a partir deste orçamento?"))return;
 const orc=orcamentos.find(x=>x.id===id);if(!orc)return toast("Orçamento não encontrado.");
 const {data,error}=await sb.rpc("converter_orcamento_em_os",{p_orcamento_id:id});if(error)return toast("Erro: "+error.message);
 // Mantém os preços originais dos itens. O desconto fica no cabeçalho e não é
 // redistribuído para materiais; valores não serão exibidos na OS.
 const numeroOS=String(data||"").trim();
 let q=sb.from("ordens_servico").select("*").eq("cliente_id",orc.cliente_id).order("created_at",{ascending:false}).limit(1);
 if(numeroOS)q=q.eq("numero",numeroOS);
 let {data:osRows,error:osErr}=await q;
 if(osErr)return toast("OS criada, mas não foi possível conferir o desconto: "+osErr.message);
 // Algumas versões da função retornam o identificador em vez do número da OS.
 if(!osRows?.length){const fallback=await sb.from("ordens_servico").select("*").eq("cliente_id",orc.cliente_id).order("created_at",{ascending:false}).limit(1);if(fallback.error)return toast("OS criada, mas não foi possível localizar o documento para aplicar o desconto.");osRows=fallback.data||[]}
 const os=osRows?.[0];
 if(os){
   const up=await sb.from("ordens_servico").update({subtotal:Number(orc.subtotal)||0,desconto:Number(orc.desconto)||0,total:Number(orc.total)||0}).eq("id",os.id);
   if(up.error)return toast("OS criada, mas não foi possível registrar os dados financeiros internos: "+up.error.message);
 }
 await Promise.all([loadOrcamentos(),loadOrdens()]);renderOrcamentos();renderOS();renderDashboard();toast("OS criada com o valor líquido do orçamento (desconto aplicado): "+data);
}

function osForm(){
 editorItens=[];openModal("Nova Ordem de Serviço",`<form id="entity-form"><div class="form-grid"><label>Cliente*<select id="f-cliente" required><option value="">Selecione...</option>${clientes.map(c=>`<option value="${c.id}">${esc(c.nome)}</option>`).join("")}</select></label><label>Data de abertura<input id="f-data" type="date" value="${today()}"></label><label>Responsável<input id="f-responsavel"></label><label>Status<select id="f-status"><option value="aberta">Aberta</option><option value="em_andamento">Em andamento</option><option value="aguardando_material">Aguardando material</option></select></label><label class="span-2">Endereço/local do serviço<input id="f-local"></label><label class="span-2">Problema / solicitação<textarea id="f-problema" required></textarea></label><label>Desconto (R$)<input id="f-desconto" type="number" min="0" step="0.01" value="0"></label><label>Previsão<input id="f-previsao" type="date"></label><label class="span-2">Observações<textarea id="f-obs"></textarea></label></div>${itemEditorHTML()}<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar OS</button></div></form>`);
 setupItemEditor();$("f-desconto").oninput=calcEditorTotal;
 $("entity-form").onsubmit=async e=>{e.preventDefault();const subtotal=editorItens.reduce((s,i)=>s+i.quantidade*i.valor_unitario,0),desconto=Number($("f-desconto").value)||0;const header={cliente_id:$("f-cliente").value,data_abertura:$("f-data").value,responsavel:$("f-responsavel").value.trim(),status:$("f-status").value,local_servico:$("f-local").value.trim(),descricao_problema:$("f-problema").value.trim(),previsao_conclusao:$("f-previsao").value||null,observacoes:$("f-obs").value.trim(),subtotal,desconto,total:Math.max(0,subtotal-desconto)};const {data,error}=await sb.from("ordens_servico").insert(header).select().single();if(error)return toast("Erro: "+error.message);if(editorItens.length){const itens=editorItens.map((i,n)=>({ordem_servico_id:data.id,tipo:i.tipo,material_id:i.tipo==="material"?i.referencia_id:null,servico_id:i.tipo==="servico"?i.referencia_id:null,descricao:i.descricao,quantidade:i.quantidade,valor_unitario:i.valor_unitario,ordem:n}));const r=await sb.from("ordem_servico_itens").insert(itens);if(r.error)return toast("OS criada, mas houve erro nos itens: "+r.error.message)}closeModal();await loadOrdens();renderOS();renderDashboard();toast("OS criada: "+data.numero)};
}
async function editOS(id){
 const o=ordens.find(x=>x.id===id);if(!o)return toast("Ordem de Serviço não encontrada.");
 const gerente=currentUserProfile?.tipo==="gerente";
 if(o.status==="concluida"&&!gerente)return toast("Somente o Gerente pode editar uma OS concluída.");
 if(o.status==="cancelada")return toast("Uma OS cancelada não pode ser editada.");
 if(!gerente&&!can("os","write"))return toast("Você não tem permissão para editar Ordens de Serviço.");
 const {data:itens,error}=await sb.from("ordem_servico_itens").select("*").eq("ordem_servico_id",id).order("ordem");
 if(error)return toast("Não foi possível carregar os itens: "+error.message);
 editorItens=(itens||[]).map(i=>({id:i.id,tipo:i.tipo,referencia_id:i.material_id||i.servico_id||null,descricao:i.descricao||"",quantidade:Number(i.quantidade)||1,valor_unitario:Number(i.valor_unitario)||0}));
 editorEditingIndex=-1;
 const opts=clientes.map(c=>`<option value="${c.id}" ${String(c.id)===String(o.cliente_id)?"selected":""}>${esc(c.nome)}</option>`).join("");
 openModal("Editar Ordem de Serviço "+o.numero,`<form id="entity-form"><div class="form-grid">
 <label>Cliente*<select id="f-cliente" required><option value="">Selecione...</option>${opts}</select></label>
 <label>Data de abertura<input id="f-data" type="date" value="${esc(o.data_abertura||today())}"></label>
 <label>Responsável<input id="f-responsavel" value="${esc(o.responsavel||"")}"></label>
 <label>Status<select id="f-status"><option value="aberta" ${o.status==="aberta"?"selected":""}>Aberta</option><option value="em_andamento" ${o.status==="em_andamento"?"selected":""}>Em andamento</option><option value="aguardando_material" ${o.status==="aguardando_material"?"selected":""}>Aguardando material</option>${gerente&&o.status==="concluida"?'<option value="concluida" selected>Concluída</option>':""}</select></label>
 <label class="span-2">Endereço/local do serviço<input id="f-local" value="${esc(o.local_servico||"")}"></label>
 <label class="span-2">Problema / solicitação<textarea id="f-problema" required>${esc(o.descricao_problema||"")}</textarea></label>
 <label>Desconto (R$)<input id="f-desconto" type="number" min="0" step="0.01" value="${Number(o.desconto)||0}"></label>
 <label>Previsão<input id="f-previsao" type="date" value="${esc(o.previsao_conclusao||"")}"></label>
 <label class="span-2">Observações<textarea id="f-obs">${esc(o.observacoes||"")}</textarea></label>
 </div>${itemEditorHTML()}<div class="modal-actions"><button type="button" class="btn secondary" onclick="viewOS('${id}')">Cancelar</button><button class="btn primary">Salvar alterações</button></div></form>`);
 setupItemEditor();$("f-desconto").oninput=calcEditorTotal;renderEditorItens();
 $("entity-form").onsubmit=async e=>{
   e.preventDefault();
   if(o.status==="concluida"&&currentUserProfile?.tipo!=="gerente")return toast("Somente o Gerente pode editar uma OS concluída.");
   if(!editorItens.length)return toast("Adicione pelo menos um serviço ou material.");
   const subtotal=editorItens.reduce((sum,i)=>sum+Number(i.quantidade)*Number(i.valor_unitario),0);
   const desconto=Number($("f-desconto").value)||0;
   if(desconto<0||desconto>subtotal)return toast("O desconto deve estar entre zero e o subtotal.");
   const header={cliente_id:$("f-cliente").value,data_abertura:$("f-data").value,responsavel:$("f-responsavel").value.trim(),status:$("f-status").value,local_servico:$("f-local").value.trim(),descricao_problema:$("f-problema").value.trim(),previsao_conclusao:$("f-previsao").value||null,observacoes:$("f-obs").value.trim(),subtotal,desconto,total:Math.max(0,subtotal-desconto)};
   if(!header.cliente_id)return toast("Selecione o cliente.");
   if(!confirm("Salvar todas as alterações desta Ordem de Serviço?"))return;
   const up=await sb.from("ordens_servico").update(header).eq("id",id);
   if(up.error)return toast("Erro ao atualizar a OS: "+up.error.message);
   const del=await sb.from("ordem_servico_itens").delete().eq("ordem_servico_id",id);
   if(del.error)return toast("Cabeçalho atualizado, mas não foi possível atualizar os itens: "+del.error.message);
   const payload=editorItens.map((i,n)=>({ordem_servico_id:id,tipo:i.tipo,material_id:i.tipo==="material"?i.referencia_id:null,servico_id:i.tipo==="servico"?i.referencia_id:null,descricao:i.descricao,quantidade:Number(i.quantidade),valor_unitario:Number(i.valor_unitario),ordem:n}));
   const ins=await sb.from("ordem_servico_itens").insert(payload);
   if(ins.error)return toast("Dados principais atualizados, mas houve erro ao salvar os itens: "+ins.error.message);
   await addOSTimeline(id,"edicao",`Ordem de Serviço editada por ${currentUserProfile?.nome||currentUserProfile?.email||"usuário"}. Itens e dados cadastrais da OS atualizados.`);
   await loadOrdens();renderOS();renderDashboard();toast("Ordem de Serviço atualizada com sucesso.");await viewOS(id);
 };
}

async function viewOS(id){
 const o=ordens.find(x=>x.id===id);
 const [{data:itens,error},{data:fotos,error:fotoError},historico]=await Promise.all([
   sb.from("ordem_servico_itens").select("*").eq("ordem_servico_id",id).order("ordem"),
   sb.from("os_fotos").select("*").eq("ordem_servico_id",id).order("created_at",{ascending:false}),
   loadOSTimeline(id)
 ]);
 if(error)return toast(error.message);if(fotoError)return toast(fotoError.message);
 const custoMateriais=(itens||[]).filter(i=>i.tipo==="material").reduce((s,i)=>{const m=materiais.find(x=>x.id===i.material_id);return s+Number(i.quantidade)*Number(m?.custo||0)},0);const lucro=Number(o.total)-custoMateriais;
 const timelineHTML=(historico||[]).map(h=>`<div class="timeline-item"><b>${esc(statusLabel(h.tipo))}</b><br>${esc(h.descricao)}<br><small>${new Date(h.created_at).toLocaleString("pt-BR")}</small></div>`).join("")||'<span class="muted">Sem histórico registrado.</span>';
 const photoCards=(fotos||[]).map(f=>{const {data:u}=sb.storage.from("os-fotos").getPublicUrl(f.storage_path);return `<div class="photo-card"><img src="${u.publicUrl}" alt="Foto da OS"><div>${esc(statusLabel(f.tipo))}<br><button class="action-btn" onclick="deleteOSPhoto('${f.id}','${f.storage_path}','${id}')">Excluir</button></div></div>`}).join("");
 openModal("Ordem de Serviço "+o.numero,`<div class="form-grid"><p><b>Cliente:</b> ${esc(o.clientes?.nome)}</p><p><b>Status:</b> ${statusLabel(o.status)}</p><p><b>Responsável:</b> ${esc(o.responsavel||"-")}</p><p class="span-2"><b>Local:</b> ${esc(o.local_servico||"-")}</p><p class="span-2"><b>Solicitação:</b> ${esc(o.descricao_problema||"-")}</p></div><div class="table-wrap"><table><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd.</th></tr></thead><tbody>${(itens||[]).map(i=>`<tr><td>${statusLabel(i.tipo)}</td><td>${esc(i.descricao)}</td><td>${i.quantidade}</td></tr>`).join("")||`<tr><td colspan="3">Sem itens.</td></tr>`}</tbody></table></div>
  <h4 class="section-title">Histórico</h4><div class="timeline">${timelineHTML}</div><h4 class="section-title">Fotos</h4><div class="form-grid"><label>Tipo<select id="photo-type"><option value="antes">Antes</option><option value="durante">Durante</option><option value="depois">Depois</option></select></label><div class="photo-picker-actions"><span class="muted">Adicionar foto</span><div class="actions"><button type="button" class="btn primary" id="photo-camera-btn">Tirar foto</button><button type="button" class="btn secondary" id="photo-gallery-btn">Escolher da galeria</button></div><input id="photo-camera-file" type="file" accept="image/*" capture="environment" hidden><input id="photo-gallery-file" type="file" accept="image/*" hidden></div></div><div class="photo-grid">${photoCards||'<span class="muted">Nenhuma foto.</span>'}</div>
 <h4 class="section-title">Recibos vinculados</h4><div>${recibos.filter(r=>r.ordem_servico_id===id).map(r=>`<button class="action-btn" onclick="viewRecibo(\'${r.id}\')">${esc(r.numero)}</button>`).join(" ")||'<span class="muted">Nenhum recibo vinculado.</span>'}</div><h4 class="section-title">Assinatura</h4><p>${o.assinatura_nome?`Assinado por <b>${esc(o.assinatura_nome)}</b> em ${new Date(o.assinatura_em).toLocaleString("pt-BR")}`:"Ainda não assinada."}</p>
 ${o.status!=="concluida"&&o.status!=="cancelada"?`<div class="warning">Ao concluir, os materiais desta OS serão baixados automaticamente do estoque.</div>`:""}
 <div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button>${(o.status==="concluida"?currentUserProfile?.tipo==="gerente":(o.status!=="cancelada"&&can("os","write")))?`<button class="btn primary" onclick="editOS('${o.id}')">Editar OS</button>`:""}<button class="btn secondary" onclick="printOS('${o.id}')">PDF / Imprimir</button>${!o.assinatura_em?`<button class="btn primary" onclick="openSignature('${o.id}')">Assinar no local</button><button class="btn secondary" onclick="solicitarAssinaturaOS('${o.id}')">Enviar link ao cliente</button>`:`<span class="badge success">Assinatura registrada</span>`}${o.status!=="concluida"&&o.status!=="cancelada"?`<button class="btn success" onclick="concluirOS('${o.id}')">Concluir OS</button>`:""}</div>`);
  const photoType=()=>$("photo-type").value;const handleOSPhoto=e=>{const file=e.target.files?.[0];if(file)uploadOSPhoto(id,file,photoType());e.target.value="";};$("photo-camera-btn").onclick=()=>$("photo-camera-file").click();$("photo-gallery-btn").onclick=()=>$("photo-gallery-file").click();$("photo-camera-file").onchange=handleOSPhoto;$("photo-gallery-file").onchange=handleOSPhoto;
}
async function concluirOS(id){
 if(!confirm("Concluir esta OS e baixar os materiais do estoque?"))return;
 const {data,error}=await sb.rpc("concluir_ordem_servico",{p_ordem_id:id});if(error)return toast("Não foi possível concluir: "+error.message);
 await addOSTimeline(id,"conclusao","Ordem de Serviço concluída.");closeModal();await Promise.all([loadMateriais(),loadOrdens(),loadFinanceiro()]);renderOS();renderDashboard();toast(data||"OS concluída.");
}

async function importCSV(file){
 const text=await file.text();const lines=text.split(/\r?\n/).filter(x=>x.trim());if(lines.length<2)return toast("CSV vazio.");
 const delimiter=lines[0].includes(";")?";":",";
 const parse=line=>{const out=[];let cur="",quote=false;for(let i=0;i<line.length;i++){const ch=line[i];if(ch==='"'){if(quote&&line[i+1]==='"'){cur+='"';i++}else quote=!quote}else if(ch===delimiter&&!quote){out.push(cur.trim());cur=""}else cur+=ch}out.push(cur.trim());return out};
 const headers=parse(lines[0]).map(h=>h.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g,"_"));
 const aliases={codigo:["codigo","cod"],nome:["nome","material","descricao_material"],descricao:["descricao"],categoria:["categoria"],fabricante:["fabricante","marca"],unidade:["unidade","un"],estoque_atual:["estoque_atual","estoque","quantidade"],estoque_minimo:["estoque_minimo","minimo","estoque_min"],custo:["custo","valor_custo"],preco_venda:["preco_venda","preco","valor_venda"]};
 const idx=k=>headers.findIndex(h=>aliases[k].includes(h));const num=v=>{let s=String(v||"0").trim();if(s.includes(",")&&s.includes("."))s=s.replace(/\./g,"").replace(",",".");else if(s.includes(","))s=s.replace(",",".");return Number(s.replace(/[^\d.-]/g,""))||0};
 const rows=[];for(let i=1;i<lines.length;i++){const a=parse(lines[i]),obj={};Object.keys(aliases).forEach(k=>{const j=idx(k);if(j>=0)obj[k]=a[j]});if(!obj.nome)continue;obj.codigo=obj.codigo||null;obj.unidade=obj.unidade||"UN";["estoque_atual","estoque_minimo","custo","preco_venda"].forEach(k=>obj[k]=num(obj[k]));rows.push(obj)}
 if(!rows.length)return toast("Nenhum material válido.");
 let count=0;
 for(let i=0;i<rows.length;i+=300){const batch=rows.slice(i,i+300);for(const row of batch){let res;if(row.codigo)res=await sb.from("materiais").upsert(row,{onConflict:"codigo"});else res=await sb.from("materiais").insert(row);if(res.error)return toast("Erro na importação: "+res.error.message);count++}}
 await loadMateriais();renderMateriais();renderDashboard();toast(`${count} materiais importados/atualizados`);
}

$("login-form").onsubmit=async e=>{e.preventDefault();$("login-error").textContent="";const {error}=await sb.auth.signInWithPassword({email:$("login-email").value.trim(),password:$("login-password").value});if(error)$("login-error").textContent="E-mail ou senha inválidos."};
if($("takeover-session-btn"))$("takeover-session-btn").onclick=takeoverSingleSession;
$("forgot-password-btn").onclick=async()=>{const email=$("login-email").value.trim().toLowerCase();if(!email){$("login-error").textContent="Informe seu e-mail para receber o link de redefinição.";return}const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});$("login-error").textContent=error?error.message:"Enviamos um link de redefinição para o seu e-mail."};
$("logout-btn").onclick=async()=>{await releaseSingleSession();await sb.auth.signOut();currentSession=null;showLogin()};
$("refresh-btn").onclick=refreshAll;$("modal-close").onclick=closeModal;$("modal").onclick=e=>{if(e.target===$("modal"))closeModal()};
$("novo-cliente").onclick=()=>clienteForm();$("novo-material").onclick=()=>materialForm();$("nova-lista-material").onclick=()=>openListaMaterialForm();$("novo-servico").onclick=()=>servicoForm();$("nova-movimentacao").onclick=movementForm;
if($("reposicao-selecionar-todos"))$("reposicao-selecionar-todos").onclick=toggleTodosReposicao;
if($("reposicao-gerar-pdf"))$("reposicao-gerar-pdf").onclick=gerarPDFReposicaoEstoque;
if($("reposicao-search"))$("reposicao-search").oninput=renderReposicaoEstoque;
if($("reposicao-categoria-filter"))$("reposicao-categoria-filter").onchange=renderReposicaoEstoque;
if($("reposicao-estoque-table"))$("reposicao-estoque-table").addEventListener("change",e=>{if(e.target.classList.contains("reposicao-check")){salvarEstadoReposicaoVisivel();atualizarBotaoSelecionarTodosReposicao()}});
if($("reposicao-estoque-table"))$("reposicao-estoque-table").addEventListener("input",e=>{if(e.target.classList.contains("reposicao-qtd")||e.target.classList.contains("reposicao-obs"))salvarEstadoReposicaoVisivel()});
$("novo-orcamento").onclick=orcamentoForm;$("nova-os").onclick=osForm;$("novo-recibo").onclick=reciboForm;$("novo-cargo").onclick=()=>cargoForm();$("nova-empresa-saas").onclick=()=>empresaSaasForm();
$("refresh-alerts").onclick=async()=>{await loadDashboardNotificationSettings();renderAlerts()};$("rel-aplicar").onclick=renderRelatorios;$("rel-export-fin").onclick=exportFinanceiro;$("rel-export-os").onclick=exportOS;$("rel-export-mat").onclick=exportMateriais;$("novo-agendamento").onclick=agendaForm;$("novo-lancamento").onclick=financeiroForm;$("novo-tecnico").onclick=()=>tecnicoForm();$("novo-fornecedor").onclick=()=>fornecedorForm();$("nova-compra").onclick=compraForm;$("novo-usuario").onclick=()=>usuarioForm();
$("importar-csv").onclick=()=>$("csv-file").click();$("csv-file").onchange=e=>{if(e.target.files[0])importCSV(e.target.files[0]);e.target.value=""};
$("cliente-search").oninput=renderClientes;$("material-search").oninput=renderMateriais;$("material-categoria-filter").onchange=renderMateriais;$("estoque-categoria-filter").onchange=renderEstoque;$("estoque-situacao-filter").onchange=renderEstoque;$("lista-material-search").oninput=renderListasMateriais;$("servico-search").oninput=renderServicos;$("estoque-search").oninput=renderEstoque;$("orcamento-search").oninput=renderOrcamentos;$("os-search").oninput=renderOS;
$("recibo-search").oninput=renderRecibos;if($("cobranca-search"))$("cobranca-search").oninput=renderCobrancas;if($("nova-cobranca"))$("nova-cobranca").onclick=()=>novaCobranca();$("cargo-search").oninput=renderCargos;$("agenda-search").oninput=renderAgenda;$("financeiro-search").oninput=renderFinanceiro;$("tecnico-search").oninput=renderTecnicos;$("fornecedor-search").oninput=renderFornecedores;$("compra-search").oninput=renderCompras;$("usuario-search").oninput=renderUsuarios;$("os-status-filter").onchange=renderOS;$("empresa-form").onsubmit=saveEmpresa;
$("menu-btn").onclick=()=>$("sidebar").classList.toggle("open");document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>{navigate(b.dataset.page)});initHierarchicalNav();
if($("notif-user"))$("notif-user").onchange=e=>openNotificationSettings(e.target.value);
if($("notif-save"))$("notif-save").onclick=saveNotificationSettings;


/* V26 — Lista de Materiais */
function listaMaterialForm(lista=null,itens=[]){
 listaMaterialItens=(itens||[]).map(i=>({material_id:i.material_id,codigo:i.codigo||"",descricao:i.descricao||"",categoria:i.categoria||"",unidade:i.unidade||"un",quantidade:Number(i.quantidade)||1,valor_unitario:Number(i.valor_unitario)||0,observacoes:i.observacoes||""}));
 const tipo=lista?.tipo_vinculo||"sem_vinculo";
 openModal(lista?.id?"Editar Lista de Materiais":"Nova Lista de Materiais",`<form id="lista-material-form"><div class="form-grid">
 <label>Nome da lista*<input id="lm-nome" required value="${esc(lista?.nome||"")}" placeholder="Ex.: Lista de compra - Obra Centro"></label>
 <label>Data*<input id="lm-data" type="date" required value="${lista?.data_lista||today()}"></label>
 <label>Vínculo<select id="lm-tipo" data-no-search="true"><option value="sem_vinculo" ${tipo==="sem_vinculo"?"selected":""}>Sem vínculo</option><option value="orcamento" ${tipo==="orcamento"?"selected":""}>Orçamento</option><option value="recibo" ${tipo==="recibo"?"selected":""}>Recibo</option><option value="ordem_servico" ${tipo==="ordem_servico"?"selected":""}>Ordem de Serviço (OS)</option></select></label>
 <label>Responsável pela emissão<input id="lm-responsavel" value="${esc(lista?.responsavel_emissao||currentUserProfile?.nome||currentSession?.user?.email||"")}" placeholder="Nome do responsável"></label><label>Cliente<select id="lm-cliente" data-no-search="true"><option value="">Selecione...</option>${clientes.map(c=>`<option value="${c.id}" ${c.id===lista?.cliente_id?"selected":""}>${esc(c.nome)}</option>`).join("")}</select></label>
 <label id="lm-orc-wrap" class="${tipo!=="orcamento"?"hidden":""}">Orçamento<select id="lm-orc"><option value="">Selecione...</option>${orcamentos.map(o=>`<option value="${o.id}" ${o.id===lista?.orcamento_id?"selected":""}>${esc(o.numero)} — ${esc(o.clientes?.nome||"")}</option>`).join("")}</select></label>
 <label id="lm-rec-wrap" class="${tipo!=="recibo"?"hidden":""}">Recibo<select id="lm-rec"><option value="">Selecione...</option>${recibos.map(r=>`<option value="${r.id}" ${r.id===lista?.recibo_id?"selected":""}>${esc(r.numero)} — ${esc(r.clientes?.nome||"")}</option>`).join("")}</select></label><label id="lm-os-wrap" class="${tipo!=="ordem_servico"?"hidden":""}">Ordem de Serviço<select id="lm-os"><option value="">Selecione...</option>${ordens.map(o=>`<option value="${o.id}" ${o.id===lista?.ordem_servico_id?"selected":""}>${esc(o.numero)} — ${esc(o.clientes?.nome||"")}</option>`).join("")}</select></label>
 <label class="span-2">Observações<textarea id="lm-obs" placeholder="Observações para compra, conferência ou execução...">${esc(lista?.observacoes||"")}</textarea></label></div>
 <div class="list-material-editor"><h4 class="section-title">Adicionar material</h4><div class="form-grid list-material-add-grid">
 <label class="span-2">Material cadastrado<select id="lm-material" data-no-search="true"><option value="">Selecione...</option>${materiais.map(m=>`<option value="${m.id}">${esc(m.codigo||"")} — ${esc(m.nome)} — ${money(m.custo)}</option>`).join("")}</select></label>
 <label>Quantidade<input id="lm-qtd" type="number" min="0.01" step="0.01" value="1"></label>
 <label>Observação do item<input id="lm-item-obs" placeholder="Opcional"></label></div>
 <div class="modal-actions left"><button type="button" id="lm-add" class="btn primary">Adicionar Material</button><button type="button" id="lm-load" class="btn secondary">Carregar materiais do vínculo</button></div>
 <div class="table-wrap list-material-items"><table><thead><tr><th>Código</th><th>Material</th><th>UN</th><th>Qtd.</th><th>Custo unit.</th><th>Total</th><th>Observação</th><th></th></tr></thead><tbody id="lm-items"></tbody></table></div><div class="list-material-total">Total geral: <strong id="lm-total">R$ 0,00</strong></div></div>
 <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar Lista</button></div></form>`);
 const syncVinculo=()=>{const t=$("lm-tipo").value;$("lm-orc-wrap").classList.toggle("hidden",t!=="orcamento");$("lm-rec-wrap").classList.toggle("hidden",t!=="recibo");$("lm-os-wrap").classList.toggle("hidden",t!=="ordem_servico")};
 $("lm-tipo").onchange=syncVinculo;
 $("lm-orc").onchange=()=>{const o=orcamentos.find(x=>x.id===$("lm-orc").value);if(o?.cliente_id)$("lm-cliente").value=o.cliente_id};
 $("lm-rec").onchange=()=>{const r=recibos.find(x=>x.id===$("lm-rec").value);if(r?.cliente_id)$("lm-cliente").value=r.cliente_id};$("lm-os").onchange=()=>{const o=ordens.find(x=>x.id===$("lm-os").value);if(o?.cliente_id)$("lm-cliente").value=o.cliente_id};
 $("lm-add").onclick=addListaMaterialItem;$("lm-load").onclick=loadListaMateriaisVinculo;
 $("lista-material-form").onsubmit=e=>saveListaMaterial(e,lista?.id||null);renderListaMaterialItens();enhanceAllSelects($("modal-body"));
}
function addListaMaterialItem(){const id=$("lm-material").value,q=Number($("lm-qtd").value);const m=materiais.find(x=>x.id===id);if(!m||q<=0)return toast("Selecione um material e informe a quantidade.");const existing=listaMaterialItens.find(x=>x.material_id===id);if(existing)existing.quantidade+=q;else listaMaterialItens.push({material_id:m.id,codigo:m.codigo||"",descricao:m.nome,categoria:m.categoria||"",unidade:m.unidade||"un",quantidade:q,valor_unitario:Number(m.custo)||0,observacoes:$("lm-item-obs").value.trim()});$("lm-qtd").value=1;$("lm-item-obs").value="";renderListaMaterialItens()}
function renderListaMaterialItens(){const tb=$("lm-items");if(!tb)return;tb.innerHTML=listaMaterialItens.map((i,n)=>`<tr><td>${esc(i.codigo||"-")}</td><td><b>${esc(i.descricao)}</b><br><small class="muted">${esc(i.categoria||"")}</small></td><td>${esc(i.unidade)}</td><td><input class="lm-inline" type="number" min="0.01" step="0.01" value="${i.quantidade}" oninput="listaMaterialItens[${n}].quantidade=Number(this.value)||0;updateListaMaterialTotal()"></td><td><input class="lm-inline money-input" type="number" min="0" step="0.01" value="${i.valor_unitario}" oninput="listaMaterialItens[${n}].valor_unitario=Number(this.value)||0;updateListaMaterialTotal()"></td><td class="lm-row-total">${money(i.quantidade*i.valor_unitario)}</td><td><input value="${esc(i.observacoes||"")}" oninput="listaMaterialItens[${n}].observacoes=this.value"></td><td><button type="button" class="action-btn danger" onclick="removeListaMaterialItem(${n})">Excluir</button></td></tr>`).join("")||'<tr><td colspan="8">Nenhum material adicionado.</td></tr>';updateListaMaterialTotal()}
function removeListaMaterialItem(n){listaMaterialItens.splice(n,1);renderListaMaterialItens()}
function updateListaMaterialTotal(){let total=0;listaMaterialItens.forEach(i=>total+=Number(i.quantidade)*Number(i.valor_unitario));document.querySelectorAll("#lm-items .lm-row-total").forEach((el,n)=>el.textContent=money(Number(listaMaterialItens[n].quantidade)*Number(listaMaterialItens[n].valor_unitario)));if($("lm-total"))$("lm-total").textContent=money(total);return total}
async function loadListaMateriaisVinculo(){const t=$("lm-tipo").value;let table="",fk="",id="";if(t==="orcamento"){table="orcamento_itens";fk="orcamento_id";id=$("lm-orc").value}else if(t==="recibo"){table="recibo_itens";fk="recibo_id";id=$("lm-rec").value}else if(t==="ordem_servico"){table="ordem_servico_itens";fk="ordem_servico_id";id=$("lm-os").value}else return toast("Selecione Orçamento, Recibo ou OS como vínculo.");if(!id)return toast("Selecione o documento vinculado.");const {data,error}=await sb.from(table).select("*").eq(fk,id);if(error)return toast(error.message);const mats=(data||[]).filter(i=>i.material_id||i.tipo==="material");listaMaterialItens=mats.map(i=>{const m=materiais.find(x=>x.id===i.material_id);return {material_id:i.material_id||m?.id||null,codigo:m?.codigo||"",descricao:m?.nome||i.descricao||"Material",categoria:m?.categoria||"",unidade:m?.unidade||"un",quantidade:Number(i.quantidade)||1,valor_unitario:Number(m?.custo??i.valor_unitario)||0,observacoes:""}});renderListaMaterialItens();toast(`${listaMaterialItens.length} material(is) carregado(s).`)}
async function saveListaMaterial(e,id){e.preventDefault();if(!listaMaterialItens.length)return toast("Adicione pelo menos um material.");const tipo=$("lm-tipo").value;const header={nome:$("lm-nome").value.trim(),data_lista:$("lm-data").value,cliente_id:$("lm-cliente").value||null,responsavel_emissao:$("lm-responsavel").value.trim()||null,tipo_vinculo:tipo,orcamento_id:tipo==="orcamento"?$("lm-orc").value||null:null,recibo_id:tipo==="recibo"?$("lm-rec").value||null:null,ordem_servico_id:tipo==="ordem_servico"?$("lm-os").value||null:null,observacoes:$("lm-obs").value.trim()||null,total:updateListaMaterialTotal(),updated_at:new Date().toISOString()};let listaId=id;if(id){const r=await sb.from("listas_materiais").update(header).eq("id",id);if(r.error)return toast("Erro: "+r.error.message);const del=await sb.from("lista_materiais_itens").delete().eq("lista_id",id);if(del.error)return toast("Erro nos itens: "+del.error.message)}else{const {data,error}=await sb.from("listas_materiais").insert(header).select().single();if(error)return toast("Erro: "+error.message);listaId=data.id}const payload=listaMaterialItens.map((i,n)=>({lista_id:listaId,material_id:i.material_id||null,codigo:i.codigo||null,descricao:i.descricao,categoria:i.categoria||null,unidade:i.unidade||"un",quantidade:Number(i.quantidade),valor_unitario:Number(i.valor_unitario),observacoes:i.observacoes||null,ordem:n}));const ins=await sb.from("lista_materiais_itens").insert(payload);if(ins.error)return toast("Lista salva, mas houve erro nos itens: "+ins.error.message);closeModal();await loadListasMateriais();renderListasMateriais();toast("Lista de materiais salva com sucesso.")}
async function getListaMaterial(id){const {data,error}=await sb.from("listas_materiais").select("*,clientes(*),orcamentos(numero),recibos!listas_materiais_recibo_id_fkey(numero),ordens_servico(numero)").eq("id",id).single();if(error){toast(error.message);return null}const r=await sb.from("lista_materiais_itens").select("*").eq("lista_id",id).order("ordem");if(r.error){toast(r.error.message);return null}return {lista:data,itens:r.data||[]}}
async function editListaMaterial(id){return openListaMaterialForm(id)}
async function viewListaMaterial(id){const x=await getListaMaterial(id);if(!x)return;const l=x.lista;const vinc=l.tipo_vinculo==="orcamento"?`Orçamento ${esc(l.orcamentos?.numero||"")}`:l.tipo_vinculo==="recibo"?`Recibo ${esc(l.recibos?.numero||"")}`:l.tipo_vinculo==="ordem_servico"?`OS ${esc(l.ordens_servico?.numero||"")}`:"Sem vínculo";openModal(l.nome,`<div class="form-grid"><p><b>Data:</b> ${new Date(l.data_lista+"T12:00:00").toLocaleDateString("pt-BR")}</p><p><b>Cliente:</b> ${esc(l.clientes?.nome||"-")}</p><p><b>Responsável pela emissão:</b> ${esc(l.responsavel_emissao||"-")}</p><p><b>Vínculo:</b> ${vinc}</p><p><b>Total:</b> ${money(l.total)}</p></div><p>${esc(l.observacoes||"")}</p><div class="table-wrap"><table><thead><tr><th>Código</th><th>Material</th><th>UN</th><th>Qtd.</th><th>Custo unit.</th><th>Total</th><th>Observação</th></tr></thead><tbody>${x.itens.map(i=>`<tr><td>${esc(i.codigo||"-")}</td><td>${esc(i.descricao)}</td><td>${esc(i.unidade)}</td><td>${Number(i.quantidade).toLocaleString("pt-BR")}</td><td>${money(i.valor_unitario)}</td><td>${money(i.quantidade*i.valor_unitario)}</td><td>${esc(i.observacoes||"")}</td></tr>`).join("")}</tbody></table></div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button><button class="btn primary" onclick="printListaMaterial('${id}')">PDF / Imprimir</button></div>`)}
async function printListaMaterial(id){const x=await getListaMaterial(id);if(!x)return;const l=x.lista;const vinc=l.tipo_vinculo==="orcamento"?`Orçamento ${l.orcamentos?.numero||""}`:l.tipo_vinculo==="recibo"?`Recibo ${l.recibos?.numero||""}`:l.tipo_vinculo==="ordem_servico"?`OS ${l.ordens_servico?.numero||""}`:"Sem vínculo";const itens=x.itens.map(i=>({tipo:"material",descricao:`${i.codigo?i.codigo+" — ":""}${i.descricao}${i.observacoes?" — "+i.observacoes:""}`,quantidade:i.quantidade,valor_unitario:i.valor_unitario}));printDocument(`Lista de Materiais — ${l.nome}`,`${clientePDFHTML(l.clientes)}<p><b>Data:</b> ${new Date(l.data_lista+"T12:00:00").toLocaleDateString("pt-BR")}</p><p><b>Vínculo:</b> ${esc(vinc)}</p><p><b>Responsável pela emissão:</b> ${esc(l.responsavel_emissao||"-")}</p><p><b>Itens:</b> ${x.itens.length}</p>`,itens,`<p class="total">Total geral: ${money(l.total)}</p>${l.observacoes?`<div class="section"><div class="section-title">Observações</div><p>${esc(l.observacoes)}</p></div>`:""}`)}
async function deleteListaMaterial(id){const l=listasMateriais.find(x=>x.id===id);if(!l||!confirm(`Excluir a lista ${l.nome}?`))return;const {error}=await sb.from("listas_materiais").delete().eq("id",id);if(error)return toast(error.message);await loadListasMateriais();renderListasMateriais();toast("Lista de materiais excluída.")}


init();


/* V14 — pesquisa genérica em menus suspensos */
function enhanceSearchableSelect(select){
 if(!select || select.dataset?.noSearch==="true") return;
 if(!select || select.dataset.searchableReady==="1" || select.multiple || select.size>1) return;
 if(select.id==="item-tipo" || select.id==="f-ativa") return;

 select.dataset.searchableReady="1";
 const wrap=document.createElement("div");
 wrap.className="searchable-select";
 select.parentNode.insertBefore(wrap,select);
 wrap.appendChild(select);

 const button=document.createElement("button");
 button.type="button";
 button.className="searchable-select-button";
 const dropdown=document.createElement("div");
 dropdown.className="searchable-select-dropdown hidden";
 const input=document.createElement("input");
 input.type="search";
 input.className="searchable-select-search";
 input.placeholder="Pesquisar...";
 input.autocomplete="off";
 const options=document.createElement("div");
 options.className="searchable-select-options";

 wrap.insertBefore(button,select);
 dropdown.appendChild(input);
 dropdown.appendChild(options);
 wrap.appendChild(dropdown);
 select.classList.add("native-select-hidden");

 const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();

 function selectedText(){
   const op=select.options[select.selectedIndex];
   return op ? op.textContent : "Selecione...";
 }
 function syncButton(){button.textContent=selectedText()||"Selecione..."}
 function render(){
   const q=norm(input.value);
   const list=[...select.options].filter(op=>!op.disabled && (!q || smartSearch(op.textContent,q)));
   options.innerHTML=list.length?list.map(op=>`<button type="button" class="searchable-option ${op.selected?"selected":""}" data-value="${encodeURIComponent(op.value)}">${esc(op.textContent)}</button>`).join("")
     :'<div class="searchable-empty">Nenhuma opção encontrada.</div>';
   options.querySelectorAll(".searchable-option").forEach(el=>el.onclick=()=>{
     select.value=decodeURIComponent(el.dataset.value);
     select.dispatchEvent(new Event("change",{bubbles:true}));
     syncButton();
     dropdown.classList.add("hidden");
   });
 }
 button.onclick=()=>{
   document.querySelectorAll(".searchable-select-dropdown").forEach(d=>{if(d!==dropdown)d.classList.add("hidden")});
   dropdown.classList.toggle("hidden");
   if(!dropdown.classList.contains("hidden")){
     input.value="";render();setTimeout(()=>input.focus(),0);
   }
 };
 input.oninput=render;
 select.addEventListener("change",syncButton);

 // Permite que código existente repovoe o select e o botão acompanhe.
 new MutationObserver(()=>{syncButton();if(!dropdown.classList.contains("hidden"))render()})
   .observe(select,{childList:true,subtree:true,attributes:true});

 syncButton();
}

function enhanceAllSelects(root=document){
 root.querySelectorAll("select").forEach(enhanceSearchableSelect);
}

const searchableSelectObserver=new MutationObserver(mutations=>{
 mutations.forEach(m=>m.addedNodes.forEach(node=>{
   if(node.nodeType!==1)return;
   if(node.matches?.("select"))enhanceSearchableSelect(node);
   enhanceAllSelects(node);
 }));
});
document.addEventListener("DOMContentLoaded",()=>{
 enhanceAllSelects();
 searchableSelectObserver.observe(document.body,{childList:true,subtree:true});
});

/* V060 — Banco de Dados Padrão exclusivo do Administrador da Plataforma */
async function loadCatalogoBase(){
 if(!currentUserProfile?.is_platform_admin)return toast("Acesso exclusivo ao Administrador da Plataforma.");
 try{
   const all=[];let from=0;const pageSize=1000;
   while(true){
     const {data,error}=await sb.from("catalogo_materiais_base").select("*").order("codigo").range(from,from+pageSize-1);
     if(error)throw error;
     const rows=data||[];all.push(...rows);if(rows.length<pageSize)break;from+=pageSize;
   }
   catalogoBase=all;renderCatalogoBase();
 }catch(error){console.error("Catálogo padrão:",error);toast("Erro ao carregar banco padrão: "+error.message)}
}
async function loadMateriaisEmpresasAdmin(){
 if(!currentUserProfile?.is_platform_admin)return toast("Acesso exclusivo ao Administrador da Plataforma.");
 try{
   const all=[];let offset=0;const pageSize=1000;
   while(true){
     const {data,error}=await sb.rpc("admin_listar_materiais_empresas_v1",{p_limit:pageSize,p_offset:offset});
     if(error)throw error;
     const rows=data||[];all.push(...rows);if(rows.length<pageSize)break;offset+=pageSize;
   }
   materiaisEmpresasAdmin=all;renderMateriaisEmpresasAdmin();
 }catch(error){console.error("Materiais das empresas:",error);toast("Erro ao consultar materiais das empresas: "+error.message)}
}
const catalogPageState={base:1,empresas:1,size:30};
function catalogPaginate(rows,type,tbodyId,paginationId,renderRow,cols){
 const page=catalogPageState[type],size=catalogPageState.size,total=rows.length,pages=Math.max(1,Math.ceil(total/size));
 catalogPageState[type]=Math.min(page,pages);
 const visible=rows.slice((catalogPageState[type]-1)*size,catalogPageState[type]*size);
 const tbody=$(tbodyId);if(tbody)tbody.innerHTML=visible.map(renderRow).join("")||`<tr><td colspan="${cols}">Nenhum material encontrado.</td></tr>`;
 const box=$(paginationId);if(box){box.querySelector("span").textContent=`${total.toLocaleString("pt-BR")} materiais · Página ${catalogPageState[type]} de ${pages}`;box.querySelector("[data-page-prev]").disabled=catalogPageState[type]<=1;box.querySelector("[data-page-next]").disabled=catalogPageState[type]>=pages;}
}
function renderCatalogoBase(){
 if(!currentUserProfile?.is_platform_admin)return;
 const n=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const q=n($("catalogo-busca")?.value),cat=$("catalogo-categoria-filter")?.value||"";
 const cats=[...new Set(catalogoBase.map(x=>x.categoria).filter(Boolean))].sort();const sel=$("catalogo-categoria-filter");if(sel){const old=sel.value;sel.innerHTML='<option value="">Todas as categorias</option>'+cats.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("");sel.value=old;}
 const rows=catalogoBase.filter(x=>(!cat||x.categoria===cat)&&(!q||n([x.codigo,x.descricao,x.categoria,x.subcategoria,x.fabricante,x.modelo,x.especificacao].join(" ")).includes(q)));
 catalogPaginate(rows,"base","catalogo-table","catalogo-pagination",x=>`<tr><td><b>${esc(x.codigo)}</b></td><td>${esc(x.descricao)}</td><td>${esc(x.categoria||"")}</td><td>${esc(x.unidade||"")}</td><td>${esc(x.fabricante||"")}</td><td><div class="action-group"><button class="action-btn" onclick="catalogoForm(catalogoBase.find(y=>y.id==='${x.id}'))">Editar padrão</button><button class="action-btn danger" onclick="deleteCatalogoItem('${x.id}')">Excluir padrão</button></div></td></tr>`,6);
}
function renderMateriaisEmpresasAdmin(){
 if(!currentUserProfile?.is_platform_admin)return;
 const n=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const q=n($("catalogo-empresas-busca")?.value),empresaFilter=$("catalogo-empresa-filter")?.value||"",existFilter=$("catalogo-empresa-status-filter")?.value||"";
 const companies=[...new Set(materiaisEmpresasAdmin.map(x=>x.empresa_nome).filter(Boolean))].sort();const es=$("catalogo-empresa-filter");if(es){const old=es.value;es.innerHTML='<option value="">Todas as empresas</option>'+companies.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("");es.value=old;}
 const rows=materiaisEmpresasAdmin.filter(x=>{const code=String(x.codigo||"").trim()||("EMP-"+String(x.id).replaceAll("-","").slice(0,12).toUpperCase());const exists=catalogoBase.some(c=>String(c.codigo||"").trim().toLowerCase()===code.toLowerCase());return (!empresaFilter||x.empresa_nome===empresaFilter)&&(!existFilter||(existFilter==="existe"?exists:!exists))&&(!q||n([x.empresa_nome,x.codigo,x.nome,x.descricao,x.categoria,x.fabricante,x.unidade].join(" ")).includes(q));});
 catalogPaginate(rows,"empresas","catalogo-empresas-table","catalogo-empresas-pagination",x=>{const code=String(x.codigo||"").trim();const effectiveCode=code||("EMP-"+String(x.id).replaceAll("-","").slice(0,12).toUpperCase());const exists=catalogoBase.some(c=>String(c.codigo||"").trim().toLowerCase()===effectiveCode.toLowerCase());return `<tr><td>${esc(x.empresa_nome||"Empresa não identificada")}</td><td>${esc(code||"(sem código)")}</td><td><b>${esc(x.nome)}</b><br><small class="muted">${esc(x.descricao||"")}</small></td><td>${esc(x.categoria||"")}</td><td>${esc(x.fabricante||"")}</td><td>${esc(x.unidade||"")}</td><td>${exists?'<span class="muted">Código já existe no padrão</span>':`<button class="action-btn" onclick="importarMaterialEmpresaParaBase('${x.id}')">Importar para padrão</button>`}</td></tr>`},7);
}
async function catalogoAdminRefresh(){
 if(!currentUserProfile?.is_platform_admin)return toast("Acesso exclusivo ao Administrador da Plataforma.");
 await loadCatalogoBase();await loadMateriaisEmpresasAdmin();
}
function catalogoForm(x={}){
 if(!currentUserProfile?.is_platform_admin)return toast("Somente o Administrador da Plataforma pode editar o banco padrão.");
 openModal(x.id?"Editar material do banco padrão":"Novo material no banco padrão",`<form id="catalogo-form"><div class="form-grid">
 <label>Código*<input id="cb-codigo" required value="${esc(x.codigo||"")}"></label><label>Descrição*<input id="cb-descricao" required value="${esc(x.descricao||"")}"></label>
 <label>Categoria<input id="cb-categoria" value="${esc(x.categoria||"")}"></label><label>Subcategoria<input id="cb-subcategoria" value="${esc(x.subcategoria||"")}"></label>
 <label>Unidade<input id="cb-unidade" value="${esc(x.unidade||"unidade")}"></label><label>Fabricante<input id="cb-fabricante" value="${esc(x.fabricante||"")}"></label>
 <label>Modelo<input id="cb-modelo" value="${esc(x.modelo||"")}"></label><label class="span-2">Especificação<textarea id="cb-especificacao">${esc(x.especificacao||"")}</textarea></label>
 <label class="span-2">Observações<textarea id="cb-observacoes">${esc(x.observacoes||"")}</textarea></label></div>
 <p class="muted">Este formulário altera exclusivamente o banco de dados padrão. Os cadastros originais das empresas não são modificados.</p>
 <div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar no padrão</button></div></form>`);
 $("catalogo-form").onsubmit=async e=>{e.preventDefault();if(!currentUserProfile?.is_platform_admin)return toast("Acesso negado.");const v={codigo:$("cb-codigo").value.trim(),descricao:$("cb-descricao").value.trim(),categoria:$("cb-categoria").value.trim()||null,subcategoria:$("cb-subcategoria").value.trim()||null,unidade:$("cb-unidade").value.trim()||"unidade",fabricante:$("cb-fabricante").value.trim()||null,modelo:$("cb-modelo").value.trim()||null,especificacao:$("cb-especificacao").value.trim()||null,observacoes:$("cb-observacoes").value.trim()||null};const r=x.id?await sb.from("catalogo_materiais_base").update(v).eq("id",x.id):await sb.from("catalogo_materiais_base").insert(v);if(r.error)return toast("Erro ao salvar banco padrão: "+r.error.message);closeModal();await catalogoAdminRefresh();toast("Material padrão salvo.")};
}
async function deleteCatalogoItem(id){
 if(!currentUserProfile?.is_platform_admin)return toast("Acesso exclusivo ao Administrador da Plataforma.");
 if(!confirm("Excluir este item do banco padrão? Os materiais já cadastrados nas empresas não serão apagados."))return;
 const {error}=await sb.from("catalogo_materiais_base").delete().eq("id",id);if(error)return toast(error.message);await catalogoAdminRefresh();
}
async function importarMaterialEmpresaParaBase(materialId){
 if(!currentUserProfile?.is_platform_admin)return toast("Acesso exclusivo ao Administrador da Plataforma.");
 const m=materiaisEmpresasAdmin.find(x=>String(x.id)===String(materialId));if(!m)return toast("Material de origem não encontrado. Atualize a lista.");
 const codigo=String(m.codigo||"").trim()||("EMP-"+String(m.id).replaceAll("-","").slice(0,12).toUpperCase());
 if(catalogoBase.some(c=>String(c.codigo||"").trim().toLowerCase()===codigo.toLowerCase()))return toast("Já existe um material com esse código no banco padrão. Edite o cadastro padrão existente.");
 if(!confirm(`Importar “${m.nome}” da empresa “${m.empresa_nome}” para o banco padrão? O cadastro original da empresa permanecerá inalterado.`))return;
 const {data,error}=await sb.rpc("admin_importar_material_catalogo_v1",{p_material_id:materialId});
 if(error)return toast("Não foi possível importar: "+error.message);
 await catalogoAdminRefresh();toast("Material copiado para o banco padrão. Agora você pode editá-lo na lista de materiais padrão.");
}

async function abrirCatalogoEmpresa(){
 if(!commercialModuleEnabled("importar_catalogo")||!can("materiais","write"))return toast("Importação não autorizada.");
 const {data,error}=await sb.rpc("listar_catalogo_disponivel_v15");if(error)return toast(error.message);const lista=data||[];
 openModal("Adicionar do Catálogo Core-Orça",`<div><input id="cat-busca" placeholder="Pesquisar no catálogo..."><div class="catalog-actions"><button type="button" id="cat-marcar" class="btn secondary">Selecionar visíveis</button><button type="button" id="cat-todos" class="btn secondary">Importar catálogo completo</button></div><div id="cat-list" class="catalog-check-list"></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button type="button" id="cat-importar" class="btn primary">Adicionar selecionados</button></div></div>`);
 const n=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();let vis=[];
 function draw(){const q=n($("cat-busca").value);vis=lista.filter(x=>smartSearch(x,q));$("cat-list").innerHTML=vis.map(x=>`<label class="catalog-check"><input type="checkbox" value="${x.id}" ${x.ja_importado?"disabled":""}><span><b>${esc(x.codigo)}</b> — ${esc(x.descricao)}<small>${esc(x.categoria||"")}${x.ja_importado?" • Já adicionado":""}</small></span></label>`).join("");}
 $("cat-busca").oninput=draw;$("cat-marcar").onclick=()=>document.querySelectorAll("#cat-list input:not(:disabled)").forEach(c=>c.checked=true);
 $("cat-importar").onclick=async()=>{const ids=[...document.querySelectorAll("#cat-list input:checked")].map(c=>c.value);if(!ids.length)return toast("Selecione ao menos um material.");const r=await sb.rpc("importar_catalogo_v15",{p_catalogo_ids:ids});if(r.error)return toast(r.error.message);closeModal();await refreshAll();toast(`${r.data||0} material(is) adicionado(s).`);};
 $("cat-todos").onclick=async()=>{
   if(!confirm("Importar todos os materiais faltantes do Catálogo Core-Orça para esta empresa?"))return;
   const r=await sb.rpc("importar_catalogo_completo_v152");
   if(r.error)return toast("Erro na importação: "+r.error.message);
   const info=Array.isArray(r.data)?r.data[0]:r.data;
   closeModal();
   await refreshAll();
   const adicionados=Number(info?.adicionados||0);
   const presentes=Number(info?.presentes||0);
   const total=Number(info?.total_catalogo||0);
   toast(`${adicionados} material(is) importado(s). Catálogo: ${presentes}/${total}.`);
 };draw();
}
document.addEventListener("click",e=>{if(e.target.closest?.('[data-page="catalogo-base"]'))setTimeout(catalogoAdminRefresh,0);});
document.addEventListener("DOMContentLoaded",()=>{
 $("catalogo-busca")?.addEventListener("input",renderCatalogoBase);
 $("catalogo-empresas-busca")?.addEventListener("input",renderMateriaisEmpresasAdmin);
 $("catalogo-atualizar")?.addEventListener("click",catalogoAdminRefresh);
 $("catalogo-novo")?.addEventListener("click",()=>catalogoForm({}));
});


/* V15.1 — botão fixo do Catálogo Core-Orça na página Materiais */
document.addEventListener("DOMContentLoaded",()=>{
 const catalogButton=$("abrir-catalogo-empresa");
 if(catalogButton){
   catalogButton.onclick=abrirCatalogoEmpresa;
   // O botão segue a permissão de escrita do módulo Materiais.
   const applyCatalogPermission=()=>{
     const ctx=(typeof currentProfile!=="undefined" ? currentProfile : null);
     if(!ctx){ catalogButton.classList.remove("hidden"); return; }
     const manager=ctx.tipo==="gerente";
     const allowed=manager || (typeof can==="function" && can("materiais","write"));
     catalogButton.classList.toggle("hidden",!allowed);
   };
   setTimeout(applyCatalogPermission,250);
 }
});


/* V15.4 — máscaras brasileiras */
function onlyDigits(v){return String(v??"").replace(/\D/g,"")}
function maskCPF(v){let d=onlyDigits(v).slice(0,11);return d.replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d)/,"$1.$2").replace(/(\d{3})(\d{1,2})$/,"$1-$2")}
function maskCNPJ(v){let d=onlyDigits(v).slice(0,14);return d.replace(/^(\d{2})(\d)/,"$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/,"$1.$2.$3").replace(/\.(\d{3})(\d)/,".$1/$2").replace(/(\d{4})(\d)/,"$1-$2")}
function maskDocument(v){const d=onlyDigits(v);return d.length>11?maskCNPJ(d):maskCPF(d)}
function maskCEP(v){let d=onlyDigits(v).slice(0,8);return d.replace(/(\d{5})(\d)/,"$1-$2")}
function maskPhone(v){
 let d=onlyDigits(v).slice(0,11);
 if(d.length<=10)return d.replace(/^(\d{2})(\d)/,"($1) $2").replace(/(\d{4})(\d)/,"$1-$2");
 return d.replace(/^(\d{2})(\d)/,"($1) $2").replace(/(\d{5})(\d)/,"$1-$2");
}
function applyInputMask(el,type){
 if(!el)return;
 const fn={cpf:maskCPF,cnpj:maskCNPJ,document:maskDocument,cep:maskCEP,phone:maskPhone,cell:maskPhone}[type];
 if(!fn)return;
 const run=()=>{el.value=fn(el.value)};
 el.addEventListener("input",run);el.addEventListener("blur",run);run();
}
function applyDeclaredMasks(root=document){
 root.querySelectorAll("[data-mask]").forEach(el=>{
   if(el.dataset.maskReady==="1")return;
   el.dataset.maskReady="1";applyInputMask(el,el.dataset.mask);
 });
}
const maskObserver=new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{if(n.nodeType===1)applyDeclaredMasks(n)})));
document.addEventListener("DOMContentLoaded",()=>{applyDeclaredMasks();maskObserver.observe(document.body,{childList:true,subtree:true})});


function showRecoveryPasswordForm(){
 showLogin();openModal("Redefinir senha",`<form id="recovery-password-form"><p class="muted">Defina uma nova senha para concluir a recuperação da conta.</p><label>Nova senha<input id="recovery-p1" type="password" minlength="8" required></label><label>Confirmar senha<input id="recovery-p2" type="password" minlength="8" required></label><div id="recovery-error" class="error"></div><div class="modal-actions"><button class="btn primary">Salvar nova senha</button></div></form>`);$("recovery-password-form").onsubmit=async e=>{e.preventDefault();const a=$("recovery-p1").value,b=$("recovery-p2").value;if(a!==b)return $("recovery-error").textContent="As senhas não coincidem.";const {error}=await sb.auth.updateUser({password:a});if(error)return $("recovery-error").textContent=error.message;closeModal();toast("Senha redefinida. Você já pode entrar.");await sb.auth.signOut();showLogin()}}
function changeMyPassword(){openModal("Alterar minha senha",`<form id="my-password-form"><label>Nova senha<input id="myp1" type="password" minlength="8" required></label><label>Confirmar nova senha<input id="myp2" type="password" minlength="8" required></label><div id="myp-err" class="error"></div><div class="modal-actions"><button class="btn primary">Alterar senha</button></div></form>`);$("my-password-form").onsubmit=async e=>{e.preventDefault();const a=$("myp1").value,b=$("myp2").value;if(a!==b)return $("myp-err").textContent="As senhas não coincidem.";const {error}=await sb.auth.updateUser({password:a});if(error)return $("myp-err").textContent=error.message;closeModal();toast("Senha alterada com sucesso")}}
document.addEventListener("DOMContentLoaded",()=>$("change-my-password")?.addEventListener("click",changeMyPassword));

/* V040 — módulos comerciais */
async function manageCompanyModules(empresaId){
 const e=empresasSaas.find(x=>x.id===empresaId); if(!e)return;
 const m=e.modulos_ativos||{};
 openModal("Módulos — "+e.nome,`<p class="muted">Ative somente os módulos contratados por esta empresa. As permissões de cargo continuam valendo dentro dos módulos ativos.</p><div class="module-grid">${commercialModules.map(k=>`<label><input type="checkbox" data-cm="${k}" ${m[k]!==false?"checked":""}> ${moduleLabels[k]||statusLabel(k)}</label>`).join("")}</div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancelar</button><button id="save-company-modules" class="btn primary">Salvar módulos</button></div>`);
 $("save-company-modules").onclick=async()=>{const mods={};document.querySelectorAll("[data-cm]").forEach(x=>mods[x.dataset.cm]=x.checked);const {error}=await sb.rpc("admin_set_empresa_modulos_v040",{p_empresa_id:empresaId,p_modulos:mods});if(error)return toast(error.message);closeModal();await loadSaasAdmin();renderSaasAdmin();toast("Módulos atualizados")};
}
async function resetUserPassword(id){
 const u=usuarios.find(x=>x.id===id);if(!u||!confirm(`Gerar uma nova senha temporária para ${u.email}?`))return;
 const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"reset-user-password",usuario_id:id}});if(error||data?.error)return toast("Erro: "+await edgeFunctionError(error,data));showTemporaryPassword(data.email,data.temporary_password,"Senha redefinida");
}
async function adminResetManager(empresaId){
 const {data,error}=await sb.rpc("admin_list_gerentes_v040",{p_empresa_id:empresaId});if(error)return toast(error.message);const rows=data||[];if(!rows.length)return toast("Nenhum gerente ativo.");
 openModal("Redefinir senha do gerente",rows.map(u=>`<div class="license-row"><span><b>${esc(u.nome||"Gerente")}</b><br>${esc(u.email)}</span><button class="action-btn" onclick="adminResetManagerUser('${u.id}')">Gerar senha temporária</button></div>`).join(""));
}
async function adminResetManagerUser(id){const {data,error}=await sb.functions.invoke("core-orca-admin-users",{body:{action:"reset-user-password",usuario_id:id}});if(error||data?.error)return toast("Erro: "+await edgeFunctionError(error,data));showTemporaryPassword(data.email,data.temporary_password,"Senha redefinida")}

/* V041 — editor unifilar CAD-like, barramentos e biblioteca de símbolos */
const UF={
 entrada:{label:"Entrada",svg:'<path d="M30 4V44M20 14l10-10 10 10"/>'},medidor:{label:"Medidor",svg:'<path d="M2 26H12M48 26H58"/><rect x="12" y="13" width="36" height="26"/><line x1="21" y1="13" x2="21" y2="39"/><text x="35" y="30">kW.h</text>'},
 transformador:{label:"Transformador",svg:'<circle cx="24" cy="26" r="11"/><circle cx="38" cy="26" r="11"/>'},gerador:{label:"Gerador",svg:'<circle cx="30" cy="26" r="17"/><text x="30" y="31">G</text>'},
 quadro:{label:"Quadro",svg:'<rect x="12" y="6" width="36" height="40" stroke-dasharray="4 3"/><line x1="22" y1="12" x2="22" y2="40"/><line x1="30" y1="12" x2="30" y2="40"/><line x1="38" y1="12" x2="38" y2="40"/>'},
 barramento:{label:"Barramento",svg:'<rect x="5" y="20" width="50" height="12"/><circle cx="14" cy="26" r="2"/><circle cx="26" cy="26" r="2"/><circle cx="38" cy="26" r="2"/><circle cx="50" cy="26" r="2"/>'},
 pente:{label:"Barramento Pente",svg:'<path d="M5 34H55M12 34V15M24 34V15M36 34V15M48 34V15"/>'},barramento_n:{label:"Barramento N",svg:'<rect x="5" y="20" width="50" height="12"/><text x="30" y="29">N</text>'},
 disjuntor:{label:"Disjuntor",svg:'<path d="M30 2V13M30 39V50"/><circle cx="30" cy="13" r="2.5"/><circle cx="30" cy="39" r="2.5"/><path d="M30 16 C44 17 45 35 32 37"/>'},
 idr:{label:"IDR",svg:'<path d="M30 1V8M23 1V8M37 1V8M16 26H7M53 26H44"/><rect x="16" y="8" width="28" height="36"/><text x="30" y="31" style="font-size:18px">DR</text>'},dps:{label:"DPS",svg:'<path d="M30 2V8M30 44V50"/><rect x="20" y="8" width="20" height="36"/><text x="30" y="31" transform="rotate(-90 30 26)" style="font-size:8px">DPS CL II</text>'},
 fusivel:{label:"Fusível",svg:'<path d="M30 4V14M30 38V48"/><rect x="23" y="14" width="14" height="24"/>'},seccionadora:{label:"Seccionadora",svg:'<path d="M30 4V18M30 38V48M30 18L43 32"/><circle cx="30" cy="18" r="2"/><circle cx="30" cy="38" r="2"/>'},
 circuito:{label:"Circuito",svg:'<path d="M30 4V40"/><path d="M24 34L30 42L36 34"/>'},tomada:{label:"Tomada",svg:'<circle cx="30" cy="26" r="17"/><circle cx="24" cy="24" r="2"/><circle cx="36" cy="24" r="2"/><path d="M30 28V37"/>'},
 iluminacao:{label:"Iluminação",svg:'<circle cx="30" cy="26" r="17"/><path d="M18 14L42 38M42 14L18 38"/>'},motor:{label:"Motor",svg:'<circle cx="30" cy="26" r="17"/><text x="30" y="31">M</text>'},
 terra:{label:"PE / Terra",svg:'<path d="M30 4V25M16 25H44M20 31H40M24 37H36"/>'}
};
let ufCustomSymbols=[];
function ufId(){return crypto.randomUUID?.()||Math.random().toString(36).slice(2)}
function ufSvg(def){return `<svg viewBox="0 0 60 52" class="uf-svg" aria-hidden="true">${def||''}</svg>`}
function ufDef(n){if(n.type==="custom")return {label:n.custom_name||"Personalizado",svg:n.custom_svg||""};return UF[n.type]||{label:n.type,svg:'<rect x="12" y="10" width="36" height="32"/>'}}
async function loadUfCustomSymbols(){if(!currentUserProfile?.empresa_id)return;const {data,error}=await sb.from("unifilar_simbolos").select("*").eq("empresa_id",currentUserProfile.empresa_id).eq("ativo",true).order("nome");if(!error)ufCustomSymbols=data||[];renderUfCustomList()}
function renderUfCustomList(){const el=$("uf-custom-list");if(!el)return;el.innerHTML=ufCustomSymbols.map(s=>`<button type="button" data-uf-custom="${s.id}">${ufSvg(s.svg)}<span>${esc(s.nome)}</span></button>`).join("");el.querySelectorAll("[data-uf-custom]").forEach(b=>b.onclick=e=>{e.stopPropagation();selectUfInsertTool("custom",b.dataset.ufCustom)})}
function renderUnifilar(){if(!$("unifilar-canvas"))return;$("unifilar-name").value=unifilarDoc.nome||"";$("unifilar-vinculo-tipo").value=unifilarDoc.vinculo_tipo||"";unifilarDoc.sistema=unifilarDoc.sistema||"tri";$("unifilar-system").value=unifilarDoc.sistema;document.querySelectorAll("[data-uf-system]").forEach(b=>b.classList.toggle("active",b.dataset.ufSystem===unifilarDoc.sistema));updateUnifilarLinks();drawUnifilar();loadUfCustomSymbols()}
function updateUnifilarLinks(){const t=$("unifilar-vinculo-tipo")?.value||unifilarDoc.vinculo_tipo;let a=[];if(t==="orcamento")a=orcamentos.map(x=>[x.id,x.numero]);if(t==="os")a=ordens.map(x=>[x.id,x.numero]);if(t==="lista_materiais")a=listasMateriais.map(x=>[x.id,x.numero||x.nome||"Lista"]);if($("unifilar-vinculo-id"))$("unifilar-vinculo-id").innerHTML='<option value="">Selecione...</option>'+a.map(x=>`<option value="${x[0]}" ${x[0]===unifilarDoc.vinculo_id?"selected":""}>${esc(x[1])}</option>`).join("")}
function ufDefaultSize(type){if(["barramento","pente","barramento_n"].includes(type))return {w:180,h:72};if(type==="quadro")return {w:150,h:110};return {w:96,h:96}}
function addUfNode(type,x,y,custom=null){const d=custom?{label:custom.nome,svg:custom.svg}:UF[type];if(!d)return;const sz=ufDefaultSize(custom?"custom":type);unifilarDoc.elementos.push({id:ufId(),type:custom?"custom":type,custom_symbol_id:custom?.id||null,custom_name:custom?.nome||null,custom_svg:custom?.svg||null,x:Math.max(10,Math.round(x/10)*10),y:Math.max(10,Math.round(y/10)*10),w:sz.w,h:sz.h,label:d.label,corrente:["idr","disjuntor"].includes(type)?40:null,sensibilidade:type==="idr"?30:null,polos:type==="idr"?2:null,potencia:type==="circuito"?1000:null,tensao:type==="circuito"?220:null,fp:1,material_id:null});unifilarInsertTool=null;updateUfToolSelection();drawUnifilar()}
function selectUfInsertTool(type,customId=null){unifilarInsertTool={type,customId};unifilarSelected=null;updateUfToolSelection();drawUfProperties();const c=$("unifilar-canvas");if(c)c.style.cursor="crosshair"}
function updateUfToolSelection(){document.querySelectorAll("[data-uf-type],[data-uf-custom]").forEach(b=>{const hit=unifilarInsertTool&&(b.dataset.ufType===unifilarInsertTool.type||b.dataset.ufCustom===unifilarInsertTool.customId);b.classList.toggle("uf-tool-active",!!hit)});const c=$("unifilar-canvas");if(c&&!unifilarInsertTool)c.style.cursor="default"}
function ufSub(n){if(n.type==="idr")return `${n.polos||2}P · ${n.corrente||40} A · IΔn ${n.sensibilidade||30} mA`;if(n.type==="disjuntor")return `${n.polos||1}P · ${n.corrente||20} A · ${n.icc||6} kA`;if(n.type==="circuito")return `${n.potencia||0} W · ${n.tensao||220} V`;if(n.type==="pente")return `${n.corrente||63} A`;return ""}
function drawUnifilar(){const box=$("unifilar-nodes"),svg=$("unifilar-lines");if(!box||!svg)return;box.innerHTML=unifilarDoc.elementos.map(n=>{const d=ufDef(n),sz=ufDefaultSize(n.type);n.w=Number(n.w)||sz.w;n.h=Number(n.h)||sz.h;return `<div class="uf-node uf-${n.type} ${unifilarSelected===n.id?"selected":""} ${unifilarConnectFrom===n.id?"connect-source":""}" data-uf-id="${n.id}" style="left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;transform:rotate(${Number(n.rotation)||0}deg)"><i class="uf-port in" data-port="in"></i><div class="uf-symbol">${ufSvg(d.svg)}</div><div class="uf-label">${esc(n.label||d.label)}</div><div class="uf-sub">${esc(ufSub(n))}</div><i class="uf-port out" data-port="out"></i><i class="uf-resize" title="Redimensionar"></i></div>`}).join("");drawUfLines();box.querySelectorAll(".uf-node").forEach(el=>{el.onclick=e=>{e.stopPropagation();const id=el.dataset.ufId;if(e.target.closest(".uf-resize"))return;if(e.target.closest(".uf-port")?.dataset.port==="out"){unifilarConnectFrom=id;toast("Selecione a entrada do componente de destino");return}if(e.target.closest(".uf-port")?.dataset.port==="in"&&unifilarConnectFrom&&unifilarConnectFrom!==id){if(!unifilarDoc.conexoes.some(c=>c.from===unifilarConnectFrom&&c.to===id))unifilarDoc.conexoes.push({id:ufId(),from:unifilarConnectFrom,to:id,condutor:"fase"});unifilarConnectFrom=null;drawUnifilar();return}unifilarSelected=id;drawUnifilar()};el.onpointerdown=e=>{const n=unifilarDoc.elementos.find(x=>x.id===el.dataset.ufId),canvas=$("unifilar-canvas"),r=canvas.getBoundingClientRect();if(e.target.closest(".uf-port"))return;if(e.target.closest(".uf-resize")){e.preventDefault();e.stopPropagation();const sx=e.clientX,sy=e.clientY,sw=n.w,sh=n.h;el.setPointerCapture(e.pointerId);el.onpointermove=ev=>{n.w=Math.max(50,Math.round((sw+ev.clientX-sx)/10)*10);n.h=Math.max(50,Math.round((sh+ev.clientY-sy)/10)*10);el.style.width=n.w+"px";el.style.height=n.h+"px";drawUfLines()};el.onpointerup=()=>{el.onpointermove=null;drawUfProperties()};return}const dx=e.clientX-r.left+canvas.scrollLeft-n.x,dy=e.clientY-r.top+canvas.scrollTop-n.y;el.setPointerCapture(e.pointerId);el.onpointermove=ev=>{n.x=Math.max(0,Math.round((ev.clientX-r.left+canvas.scrollLeft-dx)/10)*10);n.y=Math.max(0,Math.round((ev.clientY-r.top+canvas.scrollTop-dy)/10)*10);el.style.left=n.x+"px";el.style.top=n.y+"px";drawUfLines()};el.onpointerup=()=>el.onpointermove=null}});drawUfProperties();calcUfSummary();updateUfToolSelection()}
function drawUfLines(){const by=Object.fromEntries(unifilarDoc.elementos.map(n=>[n.id,n]));$("unifilar-lines").innerHTML=unifilarDoc.conexoes.map(c=>{const a=by[c.from],b=by[c.to];if(!a||!b)return"";const x1=a.x+(Number(a.w)||96)/2,y1=a.y+(Number(a.h)||96),x2=b.x+(Number(b.w)||96)/2,y2=b.y,ym=Math.round((y1+y2)/2/10)*10;const color=c.condutor==="neutro"?"#13b5ea":c.condutor==="terra"?"#36d657":c.condutor==="fase"?"#ef2b2b":c.condutor==="fase_s"?"#d7dee7":c.condutor==="fase_t"?"#168cff":"#d7dee7";return `<path d="M ${x1} ${y1} V ${ym} H ${x2} V ${y2}" fill="none" stroke="${color}" stroke-width="2"/><circle cx="${x1}" cy="${ym}" r="3" fill="${color}"/>`}).join("")}
function drawUfProperties(){const p=$("unifilar-properties"),n=unifilarDoc.elementos.find(x=>x.id===unifilarSelected);if(!p)return;if(!n){p.innerHTML='<div class="uf-side-title">Propriedades</div><p class="muted">Selecione um componente.</p>';return}p.innerHTML=`<div class="uf-side-title">Propriedades</div><label>Identificação<input id="uf-label" value="${esc(n.label||"")}"></label>${["disjuntor","idr","pente","barramento"].includes(n.type)?`<label>Corrente (A)<input id="uf-current" type="number" value="${n.corrente||0}"></label>`:""}${["disjuntor","idr"].includes(n.type)?`<label>Polos<select id="uf-poles"><option>1</option><option>2</option><option>3</option><option>4</option></select></label>`:""}${n.type==="disjuntor"?`<label>Icc/Icn (kA)<input id="uf-icc" type="number" step="0.1" value="${n.icc||6}"></label>`:""}${n.type==="idr"?`<label>Sensibilidade IΔn (mA)<input id="uf-sens" type="number" value="${n.sensibilidade||30}"></label>`:""}${n.type==="circuito"?`<label>Potência (W)<input id="uf-power" type="number" value="${n.potencia||0}"></label><label>Tensão (V)<input id="uf-voltage" type="number" value="${n.tensao||220}"></label><label>FP<input id="uf-fp" type="number" step="0.01" value="${n.fp||1}"></label>`:""}<div class="uf-size-grid"><label>Largura<input id="uf-width" type="number" min="50" step="10" value="${n.w||96}"></label><label>Altura<input id="uf-height" type="number" min="50" step="10" value="${n.h||96}"></label></div><label>Material associado<select id="uf-material"><option value="">Nenhum</option>${materiais.map(m=>`<option value="${m.id}" ${m.id===n.material_id?"selected":""}>${esc((m.codigo||"")+" - "+m.nome)}</option>`).join("")}</select></label><button id="uf-delete" class="btn secondary full">Excluir componente</button>`;if($("uf-poles"))$("uf-poles").value=String(n.polos||1);p.querySelectorAll("input,select").forEach(x=>x.onchange=()=>{n.label=$("uf-label")?.value||n.label;if($("uf-current"))n.corrente=Number($("uf-current").value);if($("uf-poles"))n.polos=Number($("uf-poles").value);if($("uf-icc"))n.icc=Number($("uf-icc").value);if($("uf-sens"))n.sensibilidade=Number($("uf-sens").value);if($("uf-power"))n.potencia=Number($("uf-power").value);if($("uf-voltage"))n.tensao=Number($("uf-voltage").value);if($("uf-fp"))n.fp=Number($("uf-fp").value)||1;if($("uf-width"))n.w=Math.max(50,Number($("uf-width").value)||96);if($("uf-height"))n.h=Math.max(50,Number($("uf-height").value)||96);n.material_id=$("uf-material")?.value||null;drawUnifilar()});$("uf-delete").onclick=()=>{unifilarDoc.elementos=unifilarDoc.elementos.filter(x=>x.id!==n.id);unifilarDoc.conexoes=unifilarDoc.conexoes.filter(c=>c.from!==n.id&&c.to!==n.id);unifilarSelected=null;drawUnifilar()}}
function calcUfSummary(){const cs=unifilarDoc.elementos.filter(n=>n.type==="circuito"),p=cs.reduce((a,n)=>a+Number(n.potencia||0),0),i=cs.reduce((a,n)=>a+(Number(n.potencia||0)/(Number(n.tensao||220)*Number(n.fp||1))),0);if($("unifilar-summary"))$("unifilar-summary").textContent=`Potência: ${p.toLocaleString("pt-BR")} W · Corrente somada: ${i.toFixed(2)} A · IDRs: ${unifilarDoc.elementos.filter(n=>n.type==="idr").length}`}
function organizeUnifilar(){const nodes=unifilarDoc.elementos;const roots=nodes.filter(n=>![...unifilarDoc.conexoes].some(c=>c.to===n.id));let y=60;const children=id=>unifilarDoc.conexoes.filter(c=>c.from===id).map(c=>nodes.find(n=>n.id===c.to)).filter(Boolean);function place(n,x){n.x=x;n.y=y;const ch=children(n.id);if(ch.length){const yy=y;y+=140;ch.forEach((c,i)=>{c.x=x+(i-(ch.length-1)/2)*180;c.y=y;place(c,c.x)});y=Math.max(y,yy+140)}}roots.forEach((r,i)=>{y=60;place(r,300+i*500)});drawUnifilar()}
async function saveUnifilar(){unifilarDoc.nome=$("unifilar-name").value.trim()||"Novo esquema";unifilarDoc.sistema=$("unifilar-system").value||"tri";unifilarDoc.vinculo_tipo=$("unifilar-vinculo-tipo").value||null;unifilarDoc.vinculo_id=$("unifilar-vinculo-id").value||null;unifilarDoc.materiais=unifilarDoc.elementos.filter(n=>n.material_id).map(n=>({material_id:n.material_id,quantidade:1,elemento_id:n.id}));const obj={empresa_id:currentUserProfile.empresa_id,nome:unifilarDoc.nome,vinculo_tipo:unifilarDoc.vinculo_tipo,vinculo_id:unifilarDoc.vinculo_id,elementos:unifilarDoc.elementos,conexoes:unifilarDoc.conexoes,materiais:unifilarDoc.materiais,updated_at:new Date().toISOString()};const r=unifilarDoc.id?await sb.from("esquemas_unifilares").update(obj).eq("id",unifilarDoc.id).select().single():await sb.from("esquemas_unifilares").insert(obj).select().single();if(r.error)return toast(r.error.message);unifilarDoc={...unifilarDoc,...r.data};toast("Esquema salvo")}
async function openUnifilarList(){const {data,error}=await sb.from("esquemas_unifilares").select("id,nome,updated_at").order("updated_at",{ascending:false});if(error)return toast(error.message);openModal("Abrir esquema unifilar",`<div class="license-list">${(data||[]).map(x=>`<div class="license-row"><span><b>${esc(x.nome)}</b><br><small>${new Date(x.updated_at).toLocaleString("pt-BR")}</small></span><button class="action-btn" onclick="loadUnifilar('${x.id}')">Abrir</button></div>`).join("")||'<p>Nenhum esquema salvo.</p>'}</div>`)}
async function loadUnifilar(id){const {data,error}=await sb.from("esquemas_unifilares").select("*").eq("id",id).single();if(error)return toast(error.message);unifilarDoc={...data,elementos:data.elementos||[],conexoes:data.conexoes||[],materiais:data.materiais||[],sistema:data.sistema||"tri"};unifilarSelected=null;closeModal();renderUnifilar()}
function newUnifilar(){unifilarDoc={id:null,nome:"Novo esquema",sistema:"tri",vinculo_tipo:"",vinculo_id:null,elementos:[],conexoes:[],materiais:[]};unifilarSelected=null;renderUnifilar()}
async function importUnifilarLinkedMaterials(){const t=$("unifilar-vinculo-tipo").value,id=$("unifilar-vinculo-id").value;if(!t||!id)return toast("Selecione o documento vinculado.");let table,fk;if(t==="orcamento"){table="orcamento_itens";fk="orcamento_id"}else if(t==="os"){table="ordem_servico_itens";fk="ordem_servico_id"}else{table="lista_materiais_itens";fk="lista_id"}const {data,error}=await sb.from(table).select("*").eq(fk,id);if(error)return toast(error.message);const rows=(data||[]).filter(x=>x.material_id);unifilarDoc.materiais=rows.map(x=>({material_id:x.material_id,quantidade:Number(x.quantidade)||1,origem:t}));toast(`${rows.length} material(is) importado(s) do vínculo.`)}
function showUnifilarMaterials(){const all=[...(unifilarDoc.materiais||[]),...unifilarDoc.elementos.filter(n=>n.material_id).map(n=>({material_id:n.material_id,quantidade:1}))];const map={};all.forEach(i=>{if(i.material_id)map[i.material_id]=(map[i.material_id]||0)+Number(i.quantidade||1)});const rows=Object.entries(map).map(([id,q])=>{const m=materiais.find(x=>x.id===id);return m?`<tr><td>${esc(m.codigo||"")}</td><td>${esc(m.nome)}</td><td>${Number(q).toLocaleString("pt-BR")}</td></tr>`:""}).join("");openModal("Materiais do esquema",`<div class="table-wrap"><table><thead><tr><th>Código</th><th>Material</th><th>Qtd.</th></tr></thead><tbody>${rows||'<tr><td colspan="3">Nenhum material associado ou importado.</td></tr>'}</tbody></table></div>`)}
function printUnifilar(){const c=$("unifilar-canvas").cloneNode(true);c.querySelectorAll('.uf-port').forEach(x=>x.remove());const w=window.open("","_blank");w.document.write(`<html><head><title>${esc(unifilarDoc.nome)}</title><style>body{font-family:Arial;background:#fff;color:#111;padding:12mm}.sheet{border:1px solid #111;padding:8mm}.canvas{position:relative;width:1100px;height:750px;overflow:hidden}.uf-node{position:absolute;width:120px;text-align:center}.uf-svg{width:60px;height:52px;fill:none;stroke:#111;stroke-width:1.7}.uf-svg text{fill:#111;stroke:none;text-anchor:middle;font:10px Arial}.uf-label{font-weight:700;font-size:11px}.uf-sub{font-size:9px}svg{position:absolute;width:2400px;height:1600px}.title{border-top:2px solid #111;margin-top:10px;padding-top:8px;display:flex;justify-content:space-between}</style></head><body><div class="sheet"><h2>DIAGRAMA UNIFILAR — ${esc(unifilarDoc.nome)}</h2><div class="canvas">${c.innerHTML}</div><div class="title"><b>${esc(empresa?.nome_fantasia||empresa?.razao_social||"Core Orça")}</b><span>${new Date().toLocaleDateString("pt-BR")} · S/E</span></div></div><script>onload=()=>print()<\/script></body></html>`);w.document.close()}
function openSymbolCreator(){openModal("Criar novo símbolo",`<div class="symbol-editor"><label>Nome<input id="ufs-name" placeholder="Ex.: Contator"></label><label>Categoria<input id="ufs-category" placeholder="Ex.: Proteção / Comando"></label><p class="muted">Desenhe com o mouse. O símbolo é salvo como geometria vetorial da sua empresa.</p><canvas id="ufs-canvas" width="360" height="240"></canvas><div class="action-group"><button id="ufs-clear" class="btn secondary">Limpar</button><button id="ufs-save" class="btn primary">Salvar símbolo</button></div></div>`);const cv=$("ufs-canvas"),ctx=cv.getContext("2d");let strokes=[],cur=null;function grid(){ctx.clearRect(0,0,cv.width,cv.height);ctx.strokeStyle="#dbe3ec";ctx.lineWidth=1;for(let x=0;x<cv.width;x+=20){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,cv.height);ctx.stroke()}for(let y=0;y<cv.height;y+=20){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(cv.width,y);ctx.stroke()}ctx.strokeStyle="#111827";ctx.lineWidth=2;strokes.forEach(s=>{ctx.beginPath();s.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke()})}grid();cv.onpointerdown=e=>{cur=[];strokes.push(cur);cv.setPointerCapture(e.pointerId)};cv.onpointermove=e=>{if(!cur)return;const r=cv.getBoundingClientRect();cur.push({x:Math.round((e.clientX-r.left)/5)*5,y:Math.round((e.clientY-r.top)/5)*5});grid()};cv.onpointerup=()=>cur=null;$("ufs-clear").onclick=()=>{strokes=[];grid()};$("ufs-save").onclick=async()=>{const nome=$("ufs-name").value.trim();if(!nome||!strokes.length)return toast("Informe o nome e desenhe o símbolo.");const pts=strokes.flat();const minx=Math.min(...pts.map(p=>p.x)),maxx=Math.max(...pts.map(p=>p.x)),miny=Math.min(...pts.map(p=>p.y)),maxy=Math.max(...pts.map(p=>p.y)),w=Math.max(1,maxx-minx),h=Math.max(1,maxy-miny);const svg=strokes.map(s=>`<polyline points="${s.map(p=>`${((p.x-minx)/w*50+5).toFixed(1)},${((p.y-miny)/h*42+5).toFixed(1)}`).join(' ')}"/>`).join('');const {error}=await sb.from("unifilar_simbolos").insert({empresa_id:currentUserProfile.empresa_id,nome,categoria:$("ufs-category").value.trim()||"Personalizados",svg,ativo:true});if(error)return toast(error.message);closeModal();await loadUfCustomSymbols();toast("Símbolo criado")}}
document.addEventListener("DOMContentLoaded",()=>{document.querySelectorAll("[data-uf-type]").forEach(b=>{b.removeAttribute("draggable");b.onclick=e=>{e.stopPropagation();selectUfInsertTool(b.dataset.ufType)}});const c=$("unifilar-canvas");if(c){c.onclick=e=>{if(e.target.closest(".uf-node"))return;if(unifilarInsertTool){const r=c.getBoundingClientRect(),x=e.clientX-r.left+c.scrollLeft,y=e.clientY-r.top+c.scrollTop;if(unifilarInsertTool.customId){const cs=ufCustomSymbols.find(x=>x.id===unifilarInsertTool.customId);if(cs)addUfNode("custom",x,y,cs)}else addUfNode(unifilarInsertTool.type,x,y);return}unifilarSelected=null;drawUnifilar()}}$("unifilar-new")?.addEventListener("click",newUnifilar);$("unifilar-open")?.addEventListener("click",openUnifilarList);$("unifilar-organize")?.addEventListener("click",organizeUnifilar);$("unifilar-save")?.addEventListener("click",saveUnifilar);$("unifilar-pdf")?.addEventListener("click",printUnifilar);$("unifilar-materials")?.addEventListener("click",showUnifilarMaterials);$("unifilar-import-materials")?.addEventListener("click",importUnifilarLinkedMaterials);$("unifilar-vinculo-tipo")?.addEventListener("change",updateUnifilarLinks);$("unifilar-system")?.addEventListener("change",e=>{unifilarDoc.sistema=e.target.value;renderUnifilar()});document.querySelectorAll("[data-uf-system]").forEach(b=>b.onclick=()=>{$("unifilar-system").value=b.dataset.ufSystem;unifilarDoc.sistema=b.dataset.ufSystem;renderUnifilar()});$("uf-create-symbol")?.addEventListener("click",openSymbolCreator);$("uf-search")?.addEventListener("input",e=>{const q=e.target.value.toLowerCase();document.querySelectorAll(".unifilar-palette button[draggable=true]").forEach(b=>b.style.display=b.textContent.toLowerCase().includes(q)?"":"none")})});


/* V043 — ferramentas CAD e modo explícito de ligação */
let ufInteractionMode="select";
function setUfInteractionMode(mode){
  ufInteractionMode=mode;
  if(mode!=="connect") unifilarConnectFrom=null;
  document.body.classList.toggle("uf-connect-mode",mode==="connect");
  document.querySelectorAll("#uf-mode-select,#uf-mode-connect").forEach(b=>b?.classList.remove("active"));
  $(mode==="connect"?"uf-mode-connect":"uf-mode-select")?.classList.add("active");
  if($("uf-mode-status")) $("uf-mode-status").textContent=mode==="connect"?"Modo: Ligar — clique na origem e depois no destino":"Modo: Selecionar";
  drawUnifilar();
}
function deleteUfSelected(){if(!unifilarSelected)return;const id=unifilarSelected;unifilarDoc.elementos=unifilarDoc.elementos.filter(n=>n.id!==id);unifilarDoc.conexoes=unifilarDoc.conexoes.filter(c=>c.from!==id&&c.to!==id);unifilarSelected=null;drawUnifilar()}
function rotateUfSelected(){const n=unifilarDoc.elementos.find(n=>n.id===unifilarSelected);if(!n)return;n.rotation=((Number(n.rotation)||0)+90)%360;drawUnifilar()}
function ufConnectNodes(from,to){if(!from||!to||from===to)return;const condutor=$("uf-wire-type")?.value||"fase";if(!unifilarDoc.conexoes.some(c=>c.from===from&&c.to===to&&c.condutor===condutor))unifilarDoc.conexoes.push({id:ufId(),from,to,condutor});unifilarConnectFrom=null;drawUnifilar()}
document.addEventListener("click",e=>{
  if(ufInteractionMode!=="connect")return;
  const node=e.target.closest?.("#unifilar-nodes .uf-node");
  if(!node)return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
  const id=node.dataset.ufId;
  if(!unifilarConnectFrom){unifilarConnectFrom=id;unifilarSelected=id;if($("uf-mode-status"))$("uf-mode-status").textContent="Origem selecionada — clique no componente de destino";drawUnifilar();return}
  ufConnectNodes(unifilarConnectFrom,id);
},true);
document.addEventListener("DOMContentLoaded",()=>{
  $("uf-mode-select")?.addEventListener("click",()=>setUfInteractionMode("select"));
  $("uf-mode-connect")?.addEventListener("click",()=>setUfInteractionMode("connect"));
  $("uf-delete-selected")?.addEventListener("click",deleteUfSelected);
  $("uf-rotate-selected")?.addEventListener("click",rotateUfSelected);
  document.addEventListener("keydown",e=>{if(new URLSearchParams(location.search).get("view")!=="unifilar")return;if(e.key==="Delete")deleteUfSelected();if(e.key==="Escape")setUfInteractionMode("select")});
});


/* =========================================================
   V045 — ESQUEMA VERTICAL
   Cadastro estruturado, edição completa, abertura com busca dinâmica,
   geração automática de pavimentos e PDFs profissionais.
   ========================================================= */
let obraEletricaAtual=null;
let obraEletricaPavimentos=[];
let obraEletricaEstruturas=[];
let obraEletricaComponentes=[];
let listaMaterialTopicos=[];

function oeDados(){return obraEletricaAtual?.dados||{}}
function oeOpt(){return obraEletricaAtual?.opcoes||{}}
function oeNum(v){return Number(v||0)}
function oeFmtKw(v){return v===null||v===undefined||v===''?'-':`${Number(v).toLocaleString('pt-BR')} kW`}
function oeTipoLabel(t){return ({apartamento:'Apartamento',quadro_medicao:'Quadro de medição',qgbt:'QGBT',subestacao:'Subestação',quadro_condominio:'Quadro de condomínio',lazer:'Lazer',garagem:'Garagem',gerador:'Gerador',barramento_blindado:'Barramento blindado',quadro:'Quadro',outro:'Outro'})[t]||String(t||'').replaceAll('_',' ')}
async function renderUnifilar(){
 if(!$('oe-empty'))return;
 if(!obraEletricaAtual){$('oe-empty').classList.remove('hidden');$('oe-work').classList.add('hidden');return}
 $('oe-empty').classList.add('hidden');$('oe-work').classList.remove('hidden');
 $('oe-title').textContent=obraEletricaAtual.nome||'-';$('oe-client').textContent=clientes.find(c=>c.id===obraEletricaAtual.cliente_id)?.nome||'-';$('oe-floor-count').textContent=obraEletricaPavimentos.length;$('oe-item-count').textContent=obraEletricaComponentes.length;
 const opts=oeOpt();document.querySelectorAll('[data-oe-option]').forEach(x=>x.checked=!!opts[x.dataset.oeOption]);renderObraEletricaPavimentos();
}
function oeValidUuid(v){return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(v||'').trim())}
function oeEmpresaId(){const v=obraEletricaAtual?.empresa_id||currentUserProfile?.empresa_id||null;return oeValidUuid(v)?v:null}
function oeRequireUuid(v,label){const x=String(v??'').trim();if(!oeValidUuid(x)){toast(`${label} inválido. Reabra o esquema e tente novamente.`);return null}return x}
function oeMaterialOptions(sel=''){return '<option value="">Selecione o material...</option>'+materiais.map(m=>`<option value="${m.id}" ${m.id===sel?'selected':''}>${esc(m.codigo||'')} — ${esc(m.nome)}</option>`).join('')}
function oeOptionsHTML(o={}){return `<div class="oe-popup-section"><h4>O que existe na obra?</h4><div class="oe-choice-grid"><label><input id="oen-sub" type="checkbox" ${o.subestacao?'checked':''}> Subestação</label><label><input id="oen-lazer" type="checkbox" ${o.lazer?'checked':''}> Lazer</label><label><input id="oen-ger" type="checkbox" ${o.gerador?'checked':''}> Gerador</label><label><input id="oen-bus" type="checkbox" ${o.barramento_blindado?'checked':''}> Barramento blindado</label></div></div>`}
function oeTechnicalFieldsHTML(d={},o={}){return `<div class="oe-popup-section"><h4>Dados elétricos da obra</h4><div class="form-grid"><label>Carga instalada (kW)<input id="oen-carga" type="number" min="0" step="0.01" value="${d.carga_instalada??''}"></label><label>Demanda (kW)<input id="oen-demanda" type="number" min="0" step="0.01" value="${d.demanda??''}"></label><label>Quantidade de garagens<input id="oen-garagens" type="number" min="0" step="1" value="${d.qtd_garagens??0}"></label><label>Quantidade de pavimentos tipo<input id="oen-tipos" type="number" min="0" step="1" value="${d.qtd_tipos??0}"></label><label>Quantidade de quadros de medição<input id="oen-qm" type="number" min="0" step="1" value="${d.qtd_quadros_medicao??0}"></label><label>Quantidade total de pavimentos<input id="oen-total-pav" readonly value="${d.qtd_pavimentos??1}"></label></div><div id="oen-conditional"></div></div>`}
function refreshOeConditional(d={}){const box=$('oen-conditional');if(!box)return;let h='';if($('oen-bus')?.checked)h+=`<div class="form-grid oe-conditional"><label>Marca do barramento blindado<input id="oen-bus-marca" value="${esc(d.barramento_marca||'')}"></label><label>Modelo do barramento blindado<input id="oen-bus-modelo" value="${esc(d.barramento_modelo||'')}"></label></div>`;if($('oen-sub')?.checked)h+=`<div class="form-grid oe-conditional"><label>Quantidade de transformadores<input id="oen-trafos" type="number" min="1" step="1" value="${d.qtd_transformadores??1}"></label><label>Potências dos transformadores (kVA)<input id="oen-trafo-pot" value="${esc(d.transformadores_potencias||'')}" placeholder="Ex.: 500; 500; 300"></label></div>`;if($('oen-ger')?.checked)h+=`<div class="form-grid oe-conditional"><label>Marca do gerador<input id="oen-ger-marca" value="${esc(d.gerador_marca||'')}"></label><label>Potência do gerador (kVA)<input id="oen-ger-pot" type="number" min="0" step="0.01" value="${d.gerador_potencia??''}"></label></div>`;box.innerHTML=h;const upd=()=>{const g=oeNum($('oen-garagens')?.value),t=oeNum($('oen-tipos')?.value),l=$('oen-lazer')?.checked?1:0;if($('oen-total-pav'))$('oen-total-pav').value=1+g+l+t};['oen-garagens','oen-tipos','oen-lazer'].forEach(id=>$(id)?.addEventListener('input',upd));upd()}
function collectOeForm(){const opcoes={subestacao:$('oen-sub').checked,lazer:$('oen-lazer').checked,gerador:$('oen-ger').checked,barramento_blindado:$('oen-bus').checked};const dados={carga_instalada:$('oen-carga').value===''?null:oeNum($('oen-carga').value),demanda:$('oen-demanda').value===''?null:oeNum($('oen-demanda').value),qtd_garagens:oeNum($('oen-garagens').value),qtd_tipos:oeNum($('oen-tipos').value),qtd_quadros_medicao:oeNum($('oen-qm').value),qtd_pavimentos:oeNum($('oen-total-pav').value),barramento_marca:$('oen-bus-marca')?.value.trim()||null,barramento_modelo:$('oen-bus-modelo')?.value.trim()||null,qtd_transformadores:oeNum($('oen-trafos')?.value),transformadores_potencias:$('oen-trafo-pot')?.value.trim()||null,gerador_marca:$('oen-ger-marca')?.value.trim()||null,gerador_potencia:$('oen-ger-pot')?.value===''?null:oeNum($('oen-ger-pot')?.value)};return {opcoes,dados}}
function autoFloorNames(d,o){const names=['Térreo'];for(let i=1;i<=oeNum(d.qtd_garagens);i++)names.push(`G${i}`);if(o.lazer)names.push('Lazer');for(let i=1;i<=oeNum(d.qtd_tipos);i++)names.push(`Tipo ${String(i).padStart(2,'0')}`);return names}
async function syncAutoPavimentos(obraId,d,o){const wanted=autoFloorNames(d,o);const existing=obraEletricaPavimentos.length?obraEletricaPavimentos:(await sb.from('obra_eletrica_pavimentos').select('*').eq('obra_id',obraId).order('ordem')).data||[];for(let i=0;i<wanted.length;i++){if(existing.some(p=>p.nome.toLowerCase()===wanted[i].toLowerCase()))continue;const r=await sb.from('obra_eletrica_pavimentos').insert({obra_id:obraId,nome:wanted[i],ordem:i}).select().single();if(!r.error)existing.push(r.data)}obraEletricaPavimentos=existing.sort((a,b)=>a.ordem-b.ordem)}
async function syncQuadrosMedicao(){const qtd=oeNum(oeDados().qtd_quadros_medicao);if(!qtd||!obraEletricaPavimentos.length)return;const floor=obraEletricaPavimentos.find(p=>p.nome==='Térreo')||obraEletricaPavimentos[0];for(let i=1;i<=qtd;i++){const nome=`QM-${String(i).padStart(2,'0')}`;if(obraEletricaEstruturas.some(s=>s.tipo==='quadro_medicao'&&s.nome===nome))continue;const r=await sb.from('obra_eletrica_estruturas').insert({obra_id:obraEletricaAtual.id,pavimento_id:floor.id,tipo:'quadro_medicao',nome,sistema:'Trifásico',observacoes:null,detalhes:{gerado_automaticamente:true},ordem:obraEletricaEstruturas.length}).select().single();if(!r.error)obraEletricaEstruturas.push(r.data)}}
async function novaObraEletrica(){openModal('Novo esquema vertical',`<form id="oe-new-form"><div class="form-grid"><label>Nome da obra*<input id="oen-name" required></label><label>Cliente<select id="oen-client"><option value="">Sem cliente</option>${clientes.map(c=>`<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label><label class="span-2">Observações<textarea id="oen-obs"></textarea></label></div>${oeOptionsHTML()}${oeTechnicalFieldsHTML()}<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Criar esquema</button></div></form>`);['oen-sub','oen-lazer','oen-ger','oen-bus'].forEach(id=>$(id).onchange=()=>refreshOeConditional());refreshOeConditional();$('oe-new-form').onsubmit=async e=>{e.preventDefault();const empresaId=oeEmpresaId();if(!empresaId)return toast('Não foi possível identificar a empresa ativa. Saia e entre novamente.');const {opcoes,dados}=collectOeForm();const payload={nome:$('oen-name').value.trim(),cliente_id:$('oen-client').value||null,observacoes:$('oen-obs').value.trim()||null,opcoes,dados};const {data,error}=await sb.from('obras_eletricas').insert(payload).select().single();if(error)return toast(error.message);obraEletricaAtual=data;obraEletricaPavimentos=[];obraEletricaEstruturas=[];obraEletricaComponentes=[];await syncAutoPavimentos(data.id,dados,opcoes);await syncQuadrosMedicao();closeModal();renderUnifilar();toast('Esquema vertical criado') }}
async function editarObraEletrica(){if(!obraEletricaAtual)return toast('Abra um esquema vertical.');const d=oeDados(),o=oeOpt();openModal('Editar dados da obra',`<form id="oe-edit-form"><div class="form-grid"><label>Nome da obra*<input id="oen-name" required value="${esc(obraEletricaAtual.nome||'')}"></label><label>Cliente<select id="oen-client"><option value="">Sem cliente</option>${clientes.map(c=>`<option value="${c.id}" ${c.id===obraEletricaAtual.cliente_id?'selected':''}>${esc(c.nome)}</option>`).join('')}</select></label><label class="span-2">Observações<textarea id="oen-obs">${esc(obraEletricaAtual.observacoes||'')}</textarea></label></div>${oeOptionsHTML(o)}${oeTechnicalFieldsHTML(d,o)}<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar alterações</button></div></form>`);['oen-sub','oen-lazer','oen-ger','oen-bus'].forEach(id=>$(id).onchange=()=>refreshOeConditional(d));refreshOeConditional(d);$('oe-edit-form').onsubmit=async e=>{e.preventDefault();const {opcoes,dados}=collectOeForm();const patch={nome:$('oen-name').value.trim(),cliente_id:$('oen-client').value||null,observacoes:$('oen-obs').value.trim()||null,opcoes,dados,updated_at:new Date().toISOString()};const r=await sb.from('obras_eletricas').update(patch).eq('id',obraEletricaAtual.id).select().single();if(r.error)return toast(r.error.message);obraEletricaAtual=r.data;await syncAutoPavimentos(r.data.id,dados,opcoes);await syncQuadrosMedicao();closeModal();renderUnifilar();toast('Dados atualizados')}}
async function abrirObraEletrica(){const {data,error}=await sb.from('obras_eletricas').select('*').order('updated_at',{ascending:false});if(error)return toast(error.message);const rows=data||[];openModal('Abrir esquema vertical',`<div class="oe-open-search"><input id="oe-open-search" placeholder="Pesquisar obra ou cliente..."></div><div id="oe-open-results" class="license-list"></div>`);const draw=()=>{const q=($('oe-open-search').value||'').toLowerCase().trim();const f=rows.filter(o=>{const cli=clientes.find(c=>c.id===o.cliente_id)?.nome||'';return !q||`${o.nome} ${cli}`.toLowerCase().includes(q)});$('oe-open-results').innerHTML=f.map(o=>{const cli=clientes.find(c=>c.id===o.cliente_id)?.nome||'Sem cliente';return `<div class="license-row"><span><b>${esc(o.nome)}</b><br><small>${esc(cli)} • Atualizado ${new Date(o.updated_at).toLocaleString('pt-BR')}</small></span><button class="action-btn" onclick="carregarObraEletrica('${o.id}')">Abrir</button></div>`}).join('')||'<p>Nenhuma obra encontrada.</p>'};$('oe-open-search').oninput=draw;draw()}
async function carregarObraEletrica(id){const [a,b,c,d]=await Promise.all([sb.from('obras_eletricas').select('*').eq('id',id).single(),sb.from('obra_eletrica_pavimentos').select('*').eq('obra_id',id).order('ordem'),sb.from('obra_eletrica_estruturas').select('*').eq('obra_id',id).order('ordem'),sb.from('obra_eletrica_componentes').select('*').eq('obra_id',id).order('ordem')]);if(a.error||b.error||c.error||d.error)return toast(a.error?.message||b.error?.message||c.error?.message||d.error?.message);obraEletricaAtual=a.data;obraEletricaPavimentos=b.data||[];obraEletricaEstruturas=c.data||[];obraEletricaComponentes=d.data||[];closeModal();renderUnifilar()}
async function salvarOpcoesObra(){if(!obraEletricaAtual)return;const opcoes={...oeOpt()};document.querySelectorAll('[data-oe-option]').forEach(x=>opcoes[x.dataset.oeOption]=x.checked);obraEletricaAtual.opcoes=opcoes;const {error}=await sb.from('obras_eletricas').update({opcoes,updated_at:new Date().toISOString()}).eq('id',obraEletricaAtual.id);if(error)return toast(error.message);toast('Esquema salvo')}
function adicionarPavimento(p=null){p=(p&&oeValidUuid(p.id))?p:null;if(!obraEletricaAtual)return toast('Crie ou abra um esquema.');openModal(p?'Editar pavimento':'Adicionar pavimento',`<form id="oe-floor-form"><div class="form-grid"><label>Nome*<input id="oef-name" required value="${esc(p?.nome||'')}" placeholder="Ex.: Térreo, G1, Lazer, Tipo 01"></label><label>Ordem<input id="oef-order" type="number" value="${p?.ordem??obraEletricaPavimentos.length}"></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);$('oe-floor-form').onsubmit=async e=>{e.preventDefault();const payload={nome:$('oef-name').value.trim(),ordem:Number($('oef-order').value)||0};let r=p?await sb.from('obra_eletrica_pavimentos').update(payload).eq('id',p.id).select().single():await sb.from('obra_eletrica_pavimentos').insert({...payload,obra_id:obraEletricaAtual.id}).select().single();if(r.error)return toast(r.error.message);if(p)obraEletricaPavimentos=obraEletricaPavimentos.map(x=>x.id===p.id?r.data:x);else obraEletricaPavimentos.push(r.data);closeModal();renderUnifilar()}}
function editarPavimento(id){const p=obraEletricaPavimentos.find(x=>x.id===id);if(p)adicionarPavimento(p)}
function adicionarEstrutura(tipoInicial='quadro',s0=null){s0=(s0&&oeValidUuid(s0.id))?s0:null;if(!obraEletricaAtual)return toast('Crie ou abra um esquema.');if(!obraEletricaPavimentos.length)return toast('Cadastre primeiro um pavimento.');const tipos=['apartamento','quadro_medicao','qgbt','subestacao','quadro_condominio','lazer','garagem','gerador','barramento_blindado','quadro','outro'];const det=s0?.detalhes||{};openModal(s0?'Editar quadro / equipamento':(tipoInicial==='apartamento'?'Adicionar apartamento':'Adicionar quadro / equipamento'),`<form id="oe-struct-form"><div class="form-grid"><label>Tipo<select id="oes-type">${tipos.map(t=>`<option value="${t}" ${t===(s0?.tipo||tipoInicial)?'selected':''}>${oeTipoLabel(t)}</option>`).join('')}</select></label><label>Identificação*<input id="oes-name" required value="${esc(s0?.nome||'')}" placeholder="Ex.: Apto 101, QD-101, QGBT"></label><label>Pavimento<select id="oes-floor">${obraEletricaPavimentos.map(p=>`<option value="${p.id}" ${p.id===s0?.pavimento_id?'selected':''}>${esc(p.nome)}</option>`).join('')}</select></label><label>Sistema<select id="oes-system">${['Monofásico','Bifásico','Trifásico'].map(x=>`<option ${x===s0?.sistema?'selected':''}>${x}</option>`).join('')}</select></label><label>Carga instalada (kW)<input id="oes-carga" type="number" min="0" step="0.01" value="${det.carga_instalada??''}"></label><label>Demanda (kW)<input id="oes-demanda" type="number" min="0" step="0.01" value="${det.demanda??''}"></label><label class="span-2">Observações<textarea id="oes-obs">${esc(s0?.observacoes||'')}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);$('oe-struct-form').onsubmit=async e=>{e.preventDefault();const payload={pavimento_id:$('oes-floor').value,tipo:$('oes-type').value,nome:$('oes-name').value.trim(),sistema:$('oes-system').value,observacoes:$('oes-obs').value.trim()||null,detalhes:{...det,carga_instalada:$('oes-carga').value===''?null:oeNum($('oes-carga').value),demanda:$('oes-demanda').value===''?null:oeNum($('oes-demanda').value)}};let r=s0?await sb.from('obra_eletrica_estruturas').update(payload).eq('id',s0.id).select().single():await sb.from('obra_eletrica_estruturas').insert({...payload,obra_id:obraEletricaAtual.id,ordem:obraEletricaEstruturas.length}).select().single();if(r.error)return toast(r.error.message);if(s0){obraEletricaEstruturas=obraEletricaEstruturas.map(x=>x.id===s0.id?r.data:x);await sb.from('obra_eletrica_componentes').update({pavimento_id:r.data.pavimento_id}).eq('estrutura_id',r.data.id);obraEletricaComponentes=obraEletricaComponentes.map(c=>c.estrutura_id===r.data.id?{...c,pavimento_id:r.data.pavimento_id}:c)}else obraEletricaEstruturas.push(r.data);closeModal();renderUnifilar()}}
function editarEstrutura(id){const s=obraEletricaEstruturas.find(x=>x.id===id);if(s)adicionarEstrutura(s.tipo,s)}
function adicionarComponente(c0=null){
 c0=(c0&&oeValidUuid(c0.id))?c0:null;
 if(!obraEletricaAtual)return toast('Crie ou abra um esquema vertical.');
 if(!obraEletricaEstruturas.length)return toast('Cadastre primeiro um apartamento, quadro ou equipamento.');
 const tipos=['cabo_entrada','cabo_saida','disjuntor','idr','dps','barramento_pente','barramento_neutro','barramento_terra','medidor','transformador','gerador','outro'];
 openModal(c0?'Editar componente':'Adicionar componente',`<form id="oe-comp-form"><div class="form-grid"><label>Local / quadro<select id="oec-struct" data-no-search="true">${obraEletricaEstruturas.map(s=>`<option value="${s.id}" ${s.id===c0?.estrutura_id?'selected':''}>${esc(s.nome)}</option>`).join('')}</select></label><label>Tipo<select id="oec-type" data-no-search="true">${tipos.map(t=>`<option value="${t}" ${t===c0?.tipo?'selected':''}>${t.replaceAll('_',' ')}</option>`).join('')}</select></label><label class="span-2">Material do banco*<select id="oec-material" required>${oeMaterialOptions(c0?.material_id)}</select></label><label>Quantidade<input id="oec-qtd" type="number" min="0.01" step="0.01" value="${c0?.quantidade??1}"></label><label>Identificação<input id="oec-label" value="${esc(c0?.identificacao||'')}" placeholder="Ex.: DJ Geral, IDR-01"></label><label class="span-2">Observações técnicas<input id="oec-obs" value="${esc(c0?.observacoes||'')}" placeholder="Marca, modelo, cor, corrente, seção, comprimento..."></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar</button></div></form>`);
 enhanceSearchableSelect($('oec-material'));
 $('oe-comp-form').onsubmit=async e=>{
  e.preventDefault();
  const sid=oeRequireUuid($('oec-struct')?.value,'Local / quadro'); if(!sid)return;
  const mid=oeRequireUuid($('oec-material')?.value,'Material'); if(!mid)return;
  const st=obraEletricaEstruturas.find(x=>String(x.id)===sid);
  if(!st)return toast('O quadro selecionado não está carregado. Reabra o esquema.');
  if(!materiais.some(x=>String(x.id)===mid))return toast('O material selecionado não está disponível para esta empresa.');
  const payload={pavimento_id:st.pavimento_id,estrutura_id:st.id,tipo:$('oec-type').value,material_id:mid,quantidade:Number($('oec-qtd').value)||1,identificacao:$('oec-label').value.trim()||null,observacoes:$('oec-obs').value.trim()||null};
  if(!oeValidUuid(payload.pavimento_id))return toast('O quadro selecionado não possui pavimento válido. Edite o quadro e selecione o pavimento.');
  const empresaId=oeEmpresaId(); if(!empresaId)return toast('Empresa ativa inválida. Saia e entre novamente.');
  const obraId=oeRequireUuid(obraEletricaAtual?.id,'Obra'); if(!obraId)return;
  let r=c0?await sb.from('obra_eletrica_componentes').update(payload).eq('id',c0.id).select().single():await sb.from('obra_eletrica_componentes').insert({...payload,obra_id:obraId,ordem:obraEletricaComponentes.length}).select().single();
  if(r.error)return toast(r.error.message);
  if(c0)obraEletricaComponentes=obraEletricaComponentes.map(x=>x.id===c0.id?r.data:x);else obraEletricaComponentes.push(r.data);
  closeModal();renderUnifilar();toast(c0?'Componente atualizado.':'Componente adicionado.');
 };
}
function editarComponente(id){const c=obraEletricaComponentes.find(x=>x.id===id);if(c)adicionarComponente(c)}
async function excluirComponente(id){if(!confirm('Excluir este componente?'))return;const r=await sb.from('obra_eletrica_componentes').delete().eq('id',id);if(r.error)return toast(r.error.message);obraEletricaComponentes=obraEletricaComponentes.filter(x=>x.id!==id);renderUnifilar()}
async function excluirEstrutura(id){const st=obraEletricaEstruturas.find(x=>x.id===id);if(!st||!confirm(`Excluir ${st.nome} e todos os componentes vinculados?`))return;let r=await sb.from('obra_eletrica_componentes').delete().eq('estrutura_id',id);if(r.error)return toast(r.error.message);r=await sb.from('obra_eletrica_estruturas').delete().eq('id',id);if(r.error)return toast(r.error.message);obraEletricaComponentes=obraEletricaComponentes.filter(x=>x.estrutura_id!==id);obraEletricaEstruturas=obraEletricaEstruturas.filter(x=>x.id!==id);renderUnifilar();toast('Quadro / equipamento excluído.')}
async function excluirPavimento(id){const p=obraEletricaPavimentos.find(x=>x.id===id);if(!p||!confirm(`Excluir o pavimento ${p.nome}, seus quadros e componentes?`))return;const ids=obraEletricaEstruturas.filter(x=>x.pavimento_id===id).map(x=>x.id);for(const sid of ids){const a=await sb.from('obra_eletrica_componentes').delete().eq('estrutura_id',sid);if(a.error)return toast(a.error.message)}let r=await sb.from('obra_eletrica_estruturas').delete().eq('pavimento_id',id);if(r.error)return toast(r.error.message);r=await sb.from('obra_eletrica_pavimentos').delete().eq('id',id);if(r.error)return toast(r.error.message);obraEletricaComponentes=obraEletricaComponentes.filter(x=>x.pavimento_id!==id);obraEletricaEstruturas=obraEletricaEstruturas.filter(x=>x.pavimento_id!==id);obraEletricaPavimentos=obraEletricaPavimentos.filter(x=>x.id!==id);renderUnifilar();toast('Pavimento excluído.')}
async function excluirObraEletrica(){if(!obraEletricaAtual||!confirm(`Excluir definitivamente o esquema vertical ${obraEletricaAtual.nome} e todos os seus cadastros?`))return;const id=obraEletricaAtual.id;let r=await sb.from('obra_eletrica_componentes').delete().eq('obra_id',id);if(r.error)return toast(r.error.message);r=await sb.from('obra_eletrica_estruturas').delete().eq('obra_id',id);if(r.error)return toast(r.error.message);r=await sb.from('obra_eletrica_pavimentos').delete().eq('obra_id',id);if(r.error)return toast(r.error.message);r=await sb.from('obras_eletricas').delete().eq('id',id);if(r.error)return toast(r.error.message);obraEletricaAtual=null;obraEletricaPavimentos=[];obraEletricaEstruturas=[];obraEletricaComponentes=[];renderUnifilar();toast('Esquema vertical excluído.')}
function renderObraEletricaPavimentos(){const el=$('oe-floors');if(!el)return;el.innerHTML=obraEletricaPavimentos.map(p=>{const ss=obraEletricaEstruturas.filter(s=>s.pavimento_id===p.id);return `<section class="oe-floor"><header><div><small>PAVIMENTO</small><h3>${esc(p.nome)}</h3></div><div class="oe-card-actions"><span>${ss.length} cadastro(s)</span><button class="action-btn" onclick="editarPavimento('${p.id}')">Editar</button><button class="action-btn danger" onclick="excluirPavimento('${p.id}')">Excluir</button></div></header><div class="oe-struct-grid">${ss.map(s=>{const cc=obraEletricaComponentes.filter(c=>c.estrutura_id===s.id),det=s.detalhes||{};return `<article class="oe-struct"><div class="oe-struct-head"><div><small>${esc(oeTipoLabel(s.tipo).toUpperCase())}</small><b>${esc(s.nome)}</b><em>${esc(s.sistema||'')}${det.carga_instalada!=null?` • Carga ${oeFmtKw(det.carga_instalada)}`:''}${det.demanda!=null?` • Demanda ${oeFmtKw(det.demanda)}`:''}</em></div><div class="oe-inline-actions"><button class="action-btn" onclick="editarEstrutura('${s.id}')">Editar</button><button class="action-btn danger" onclick="excluirEstrutura('${s.id}')">Excluir</button></div></div><div class="oe-components">${cc.map(c=>{const m=materiais.find(x=>x.id===c.material_id);return `<div class="oe-component"><span><b>${esc(c.identificacao||c.tipo.replaceAll('_',' '))}</b><small>${esc(m?.nome||'Material não encontrado')}${c.observacoes?'<br>'+esc(c.observacoes):''}</small></span><strong>${Number(c.quantidade).toLocaleString('pt-BR')} ${esc(m?.unidade||'un')}</strong><div class="oe-inline-actions"><button class="action-btn" onclick="editarComponente('${c.id}')">Editar</button><button class="action-btn danger" onclick="excluirComponente('${c.id}')">Excluir</button></div></div>`}).join('')||'<span class="muted">Nenhum componente.</span>'}</div></article>`}).join('')||'<p class="muted">Nenhum quadro/equipamento neste pavimento.</p>'}</div></section>`}).join('')||'<div class="oe-empty"><b>Cadastre o primeiro pavimento.</b></div>'}
function materiaisDaObra(){const map={};obraEletricaComponentes.forEach(c=>{if(!c.material_id)return;const k=c.material_id;if(!map[k])map[k]={material_id:k,quantidade:0,observacoes:new Set()};map[k].quantidade+=Number(c.quantidade)||0;if(c.observacoes)map[k].observacoes.add(c.observacoes)});return Object.values(map).map(x=>({...x,observacoes:[...x.observacoes].join('; ')}))}
async function gerarListaMateriaisObra(){if(!obraEletricaAtual)return toast('Abra um esquema vertical.');const rows=materiaisDaObra();if(!rows.length)return toast('A obra ainda não possui materiais vinculados.');const {data:l,error}=await sb.from('listas_materiais').insert({nome:`Materiais — ${obraEletricaAtual.nome}`,data_lista:today(),cliente_id:obraEletricaAtual.cliente_id||null,responsavel_emissao:currentUserProfile?.nome||currentSession?.user?.email||'',tipo_vinculo:'sem_vinculo',observacoes:`Gerada automaticamente a partir do Esquema Vertical: ${obraEletricaAtual.nome}`,total:0,topicos:['Materiais do Esquema Vertical']}).select().single();if(error)return toast(error.message);const payload=rows.map((r,n)=>{const m=materiais.find(x=>x.id===r.material_id);const details=[m?.fabricante?`Marca: ${m.fabricante}`:'',r.observacoes||''].filter(Boolean).join('\n');return {lista_id:l.id,material_id:r.material_id,codigo:m?.codigo||null,descricao:m?.nome||'Material',categoria:m?.categoria||null,unidade:m?.unidade||'un',quantidade:r.quantidade,valor_unitario:0,observacoes:details||null,ordem:n,topico:'Materiais do Esquema Vertical'}});const ins=await sb.from('lista_materiais_itens').insert(payload);if(ins.error)return toast(ins.error.message);await loadListasMateriais();toast('Lista de materiais gerada sem valores.')}
function esquemaPavimentosHTML(){return obraEletricaPavimentos.map(p=>{const ss=obraEletricaEstruturas.filter(s=>s.pavimento_id===p.id);return `<section class="floor-block"><div class="floor-title"><span>PAVIMENTO</span><h2>${esc(p.nome)}</h2></div>${ss.map(s=>{const cc=obraEletricaComponentes.filter(c=>c.estrutura_id===s.id),det=s.detalhes||{};return `<div class="vertical-card"><div class="vertical-card-head"><div><small>${esc(oeTipoLabel(s.tipo).toUpperCase())}</small><h3>${esc(s.nome)}</h3></div><div class="vertical-meta">${esc(s.sistema||'')}${det.carga_instalada!=null?`<br>Carga: ${oeFmtKw(det.carga_instalada)}`:''}${det.demanda!=null?`<br>Demanda: ${oeFmtKw(det.demanda)}`:''}</div></div>${cc.map(c=>{const m=materiais.find(x=>x.id===c.material_id);return `<div class="vertical-line"><span class="vertical-dot"></span><div><b>${esc(c.identificacao||c.tipo.replaceAll('_',' '))}</b><small>${esc(m?.nome||'Material')}${c.observacoes?` • ${esc(c.observacoes)}`:''}</small></div><strong>${Number(c.quantidade).toLocaleString('pt-BR')} ${esc(m?.unidade||'un')}</strong></div>`}).join('')||'<p class="empty-line">Sem componentes cadastrados.</p>'}</div>`}).join('')||'<p class="empty-line">Sem quadros/equipamentos cadastrados.</p>'}</section>`}).join('')}
function printBrandHeader(title,subtitle=''){const e=empresa||{},logo=e.logo_url?`<img class="brand-logo" src="${esc(e.logo_url)}">`:`<div class="brand-mark">⚡</div>`,meta=[e.cnpj?`CNPJ ${esc(e.cnpj)}`:'',e.telefone?esc(e.telefone):'',e.email?esc(e.email):''].filter(Boolean).join(' • ');return `<div class="top"><div class="brand">${logo}<div class="company"><h1>${esc(e.nome_fantasia||e.razao_social||'Core Orça')}</h1><p>${meta}</p><p>${esc([e.endereco,e.cidade,e.uf].filter(Boolean).join(' — '))}</p></div></div><div class="doc-title"><div class="type">${esc(subtitle)}</div><h2>${esc(title)}</h2></div></div>`}
function imprimirEsquemaPavimentos(){if(!obraEletricaAtual)return toast('Abra um esquema vertical.');const d=oeDados(),o=oeOpt(),cli=clientes.find(c=>c.id===obraEletricaAtual.cliente_id),w=window.open('','_blank');if(!w)return toast('Permita pop-ups para gerar o PDF.');const extras=[o.subestacao?`Subestação: ${d.qtd_transformadores||'-'} trafo(s) • ${d.transformadores_potencias||'-'} kVA`:'',o.gerador?`Gerador: ${d.gerador_marca||'-'} • ${d.gerador_potencia||'-'} kVA`:'',o.barramento_blindado?`Barramento blindado: ${d.barramento_marca||'-'} ${d.barramento_modelo||''}`:''].filter(Boolean);w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(obraEletricaAtual.nome)}</title><style>@page{size:A4 landscape;margin:11mm 12mm 13mm}*{box-sizing:border-box}body{font:10px Arial;color:#172033;margin:0}.doc{width:100%}.top{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:10px;border-bottom:2px solid #1f4fd6}.brand{display:flex;gap:10px;align-items:center}.brand-logo{max-width:140px;max-height:50px}.brand-mark{width:38px;height:38px;border-radius:8px;background:#1f4fd6;color:#fff;display:flex;align-items:center;justify-content:center}.company h1{font-size:16px;margin:0}.company p{font-size:8.5px;color:#667085;margin:2px 0}.doc-title{text-align:right}.doc-title .type{font-size:8px;text-transform:uppercase;color:#667085;letter-spacing:1px}.doc-title h2{font-size:18px;color:#1f4fd6;margin:3px 0}.client-data{border:1px solid #d0d5dd;border-radius:7px;padding:8px;margin:10px 0;break-inside:avoid}.client-data-title{font-size:9px;font-weight:700;text-transform:uppercase;color:#1f4fd6;margin-bottom:5px}.client-data-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:2px 12px}.client-data p{margin:2px 0;font-size:8.5px}.client-subtitle{font-size:8px;font-weight:700;margin-top:6px;color:#475467}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:10px 0}.summary div{border:1px solid #e4e9f2;border-radius:7px;padding:7px;background:#f8fafc}.summary small{display:block;color:#667085;text-transform:uppercase;font-size:7.5px}.summary b{font-size:10px}.extra{font-size:8.5px;color:#475467;margin:5px 0}.floor-block{break-before:page;padding-top:3px}.floor-block:first-of-type{break-before:auto}.floor-title{display:flex;align-items:end;gap:8px;border-bottom:2px solid #1f4fd6;margin:8px 0}.floor-title span{font-size:7.5px;color:#667085}.floor-title h2{font-size:15px;margin:0 0 4px}.vertical-card{border:1px solid #d0d5dd;border-radius:7px;margin:7px 0;break-inside:avoid;overflow:hidden}.vertical-card-head{display:flex;justify-content:space-between;background:#f2f5fa;padding:7px 9px}.vertical-card-head h3{margin:1px 0;font-size:11px}.vertical-card-head small{font-size:7px;color:#667085}.vertical-meta{text-align:right;font-size:8px;color:#475467}.vertical-line{display:grid;grid-template-columns:12px 1fr 100px;gap:7px;align-items:center;border-top:1px solid #edf0f5;padding:6px 9px}.vertical-dot{width:6px;height:6px;background:#1f4fd6;border-radius:50%}.vertical-line b,.vertical-line small{display:block}.vertical-line small{font-size:8px;color:#667085;margin-top:2px}.vertical-line strong{text-align:right}.empty-line{padding:8px;color:#98a2b3}.footer{margin-top:10px;padding-top:6px;border-top:1px solid #e4e9f2;color:#98a2b3;font-size:7.5px;display:flex;justify-content:space-between}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><div class="doc">${printBrandHeader('Esquema Vertical','Documento técnico')}<div class="summary"><div><small>Obra</small><b>${esc(obraEletricaAtual.nome)}</b></div><div><small>Cliente</small><b>${esc(cli?.nome||'-')}</b></div><div><small>Carga instalada</small><b>${oeFmtKw(d.carga_instalada)}</b></div><div><small>Demanda</small><b>${oeFmtKw(d.demanda)}</b></div></div>${clientePDFHTML(cli)}${extras.length?`<div class="extra">${extras.map(esc).join(' &nbsp; | &nbsp; ')}</div>`:''}${esquemaPavimentosHTML()}<div class="footer"><span>${esc(empresa?.rodape_documentos||'Documento emitido pelo Core Orça')}</span><span>Emitido em ${new Date().toLocaleString('pt-BR')}</span></div></div><script>onload=()=>setTimeout(()=>print(),350)<\/script></body></html>`);w.document.close()}

/* Lista de materiais V045 — editor em planilha, tópicos reordenáveis e PDF institucional sem valores */
async function openListaMaterialForm(id=null){let lista=null;if(id){const x=await getListaMaterial(id);if(!x)return;lista=x.lista;listaMaterialItens=x.itens.map(i=>({...i}));listaMaterialTopicos=(lista.topicos?.length?lista.topicos:[...new Set(listaMaterialItens.map(i=>i.topico||'Geral'))]);}else{listaMaterialItens=[];listaMaterialTopicos=['Geral']}openModal(lista?.id?'Editar Lista de Materiais':'Nova Lista de Materiais',`<form id="lista-material-form"><div class="form-grid"><label>Nome da lista*<input id="lm-nome" required value="${esc(lista?.nome||'')}"></label><label>Data*<input id="lm-data" type="date" required value="${lista?.data_lista||today()}"></label><label>Cliente<select id="lm-cliente" data-no-search="true"><option value="">Selecione...</option>${clientes.map(c=>`<option value="${c.id}" ${c.id===lista?.cliente_id?'selected':''}>${esc(c.nome)}</option>`).join('')}</select></label><label>Responsável<input id="lm-responsavel" value="${esc(lista?.responsavel_emissao||currentUserProfile?.nome||'')}"></label><label>Vínculo<select id="lm-tipo" data-no-search="true"><option value="sem_vinculo">Sem vínculo</option><option value="orcamento">Orçamento</option><option value="recibo">Recibo</option><option value="ordem_servico">OS</option></select></label><label class="span-2">Observações<textarea id="lm-obs">${esc(lista?.observacoes||'')}</textarea></label></div><div class="toolbar" id="lm-load-link-wrap"><button type="button" class="btn secondary" id="lm-load-link">Carregar materiais do documento</button></div><div class="lm-topic-toolbar"><button type="button" class="btn secondary" id="lm-add-topic">+ Tópico</button><select id="lm-material"><option value="">Selecione...</option>${materiais.filter(m=>m.id).map(m=>`<option value="${m.id}">${esc(m.codigo||'')} — ${esc(m.nome)}</option>`).join('')}</select><input id="lm-qtd" type="number" min="0.01" step="0.01" value="1"><label class="lm-obs-add">Observações<textarea id="lm-item-obs" placeholder="Marca, modelo, cor, observações..."></textarea></label><button type="button" class="btn primary" id="lm-add">Adicionar</button></div><div class="lm-sheet"><div class="lm-sheet-head"><span>Material / especificação</span><span>Quantidade</span><span>Tópico</span><span>Ações</span></div><div id="lm-topic-editor" class="lm-topic-editor"></div></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar Lista</button></div></form>`);if(lista)$('lm-tipo').value=lista.tipo_vinculo||'sem_vinculo';const refreshTopics=()=>renderListaMaterialItens();$('lm-add-topic').onclick=()=>{const n=prompt('Nome do tópico:');if(n?.trim()&&!listaMaterialTopicos.includes(n.trim())){listaMaterialTopicos.push(n.trim());refreshTopics();renderListaMaterialItens()}};$('lm-add').onclick=()=>{const materialId=String($('lm-material')?.value||'');const m=materiais.find(x=>String(x.id)===materialId);if(!m)return toast('Selecione um material.');const obs=[$('lm-item-obs').value.trim(),m.fabricante?`Marca: ${m.fabricante}`:''].filter(Boolean).join('\n');listaMaterialItens.push({material_id:m.id,codigo:m.codigo,descricao:m.nome,categoria:m.categoria,unidade:m.unidade||'un',quantidade:Number($('lm-qtd').value)||1,valor_unitario:0,observacoes:obs,topico:listaMaterialTopicos[0]||'Geral'});renderListaMaterialItens()};$('lista-material-form').onsubmit=e=>saveListaMaterial(e,id);renderListaMaterialItens();enhanceSearchableSelect($('lm-material'))}
function renderListaMaterialItens(){const box=$("lm-topic-editor");if(!box)return;box.innerHTML=listaMaterialTopicos.map((t,ti)=>`<section class="lm-topic" draggable="true" data-topic="${esc(t)}"><header><span class="drag-handle">⋮⋮</span><b>${esc(t)}</b><div><button type="button" class="action-btn" onclick="moveLmTopic(${ti},-1)">↑</button><button type="button" class="action-btn" onclick="moveLmTopic(${ti},1)">↓</button></div></header><div class="lm-topic-items">${listaMaterialItens.filter(i=>(i.topico||"Geral")===t).map(i=>{const n=listaMaterialItens.indexOf(i);return `<div class="lm-item" draggable="true" data-index="${n}"><span class="drag-handle">⋮⋮</span><div class="lm-item-desc"><b>${richDisplay(i.descricao)}</b>${i.observacoes?`<small>${richDisplay(i.observacoes)}</small>`:""}</div><span>${Number(i.quantidade).toLocaleString("pt-BR")} ${esc(i.unidade)}</span><div class="actions"><button type="button" class="action-btn" onclick="editListaMaterialItem(${n})">Editar</button><button type="button" class="action-btn danger" onclick="removeListaMaterialItem(${n})">Excluir</button></div>${lmEditingIndex===n?`<div class="lm-inline-editor"><label>Quantidade<input id="lm-eq-${n}" type="number" min="0.01" step="0.01" value="${Number(i.quantidade)||1}"></label><label>Unidade<input id="lm-eu-${n}" value="${esc(i.unidade||"un")}"></label><label class="span-2">Observações<textarea id="lm-eo-${n}">${esc(i.observacoes||"")}</textarea></label><div class="span-2 actions"><button type="button" class="btn primary" onclick="saveListaMaterialItemEdit(${n})">Aplicar</button><button type="button" class="btn secondary" onclick="lmEditingIndex=-1;renderListaMaterialItens()">Cancelar</button></div></div>`:""}</div>`}).join("")||'<p class="muted">Arraste materiais para este tópico.</p>'}</div></section>`).join("");enableLmDrag();setTimeout(()=>enhanceObservationEditors(box),0)}
function editListaMaterialItem(n){lmEditingIndex=n;renderListaMaterialItens();setTimeout(()=>enhanceObservationEditors($("lm-topic-editor")),0)}
function saveListaMaterialItemEdit(n){const i=listaMaterialItens[n];if(!i)return;i.quantidade=Number($("lm-eq-"+n)?.value)||1;i.unidade=$("lm-eu-"+n)?.value.trim()||"un";i.observacoes=$("lm-eo-"+n)?.value||"";lmEditingIndex=-1;renderListaMaterialItens()}
function moveLmTopic(i,d){const j=i+d;if(j<0||j>=listaMaterialTopicos.length)return;[listaMaterialTopicos[i],listaMaterialTopicos[j]]=[listaMaterialTopicos[j],listaMaterialTopicos[i]];renderListaMaterialItens()}
function removeListaMaterialItem(n){listaMaterialItens.splice(n,1);renderListaMaterialItens()}
function updateListaMaterialTotal(){return 0}
function enableLmDrag(){let src=null;document.querySelectorAll('.lm-item').forEach(el=>{el.ondragstart=e=>{src=Number(el.dataset.index);e.stopPropagation()};el.ondragover=e=>e.preventDefault();el.ondrop=e=>{e.preventDefault();e.stopPropagation();const dst=Number(el.dataset.index);if(src==null||src===dst)return;const targetTopic=listaMaterialItens[dst]?.topico||'Geral';const [x]=listaMaterialItens.splice(src,1);x.topico=targetTopic;let pos=dst;if(src<dst)pos--;listaMaterialItens.splice(Math.max(0,pos),0,x);renderListaMaterialItens()}});document.querySelectorAll('.lm-topic').forEach(el=>{el.ondragover=e=>{e.preventDefault();el.classList.add('drag-over')};el.ondragleave=()=>el.classList.remove('drag-over');el.ondrop=e=>{if(src==null)return;e.preventDefault();el.classList.remove('drag-over');const x=listaMaterialItens[src];if(x)x.topico=el.dataset.topic;renderListaMaterialItens()}})}
async function saveListaMaterial(e,id){e.preventDefault();if(!listaMaterialItens.length)return toast('Adicione pelo menos um material.');const header={nome:$('lm-nome').value.trim(),data_lista:$('lm-data').value,cliente_id:$('lm-cliente').value||null,responsavel_emissao:$('lm-responsavel').value.trim()||null,tipo_vinculo:$('lm-tipo').value,observacoes:$('lm-obs').value.trim()||null,total:0,topicos:listaMaterialTopicos,updated_at:new Date().toISOString()};let listaId=id;if(id){let r=await sb.from('listas_materiais').update(header).eq('id',id);if(r.error)return toast(r.error.message);await sb.from('lista_materiais_itens').delete().eq('lista_id',id)}else{const r=await sb.from('listas_materiais').insert(header).select().single();if(r.error)return toast(r.error.message);listaId=r.data.id}const payload=listaMaterialItens.map((i,n)=>({lista_id:listaId,material_id:i.material_id||null,codigo:i.codigo||null,descricao:i.descricao,categoria:i.categoria||null,unidade:i.unidade||'un',quantidade:Number(i.quantidade),valor_unitario:0,observacoes:i.observacoes||null,ordem:n,topico:i.topico||'Geral'}));const ins=await sb.from('lista_materiais_itens').insert(payload);if(ins.error)return toast(ins.error.message);closeModal();await loadListasMateriais();renderListasMateriais();toast('Lista salva')}
async function viewListaMaterial(id){const x=await getListaMaterial(id);if(!x)return;const groups=x.lista.topicos?.length?x.lista.topicos:[...new Set(x.itens.map(i=>i.topico||'Geral'))];openModal(x.lista.nome,`${groups.map(t=>`<section class="lm-view-topic"><h4>${esc(t)}</h4>${x.itens.filter(i=>(i.topico||'Geral')===t).map(i=>`<div class="lm-view-row"><div><b>${richDisplay(i.descricao)}</b>${i.observacoes?`<small>${richDisplay(i.observacoes)}</small>`:''}</div><span>${Number(i.quantidade).toLocaleString('pt-BR')} ${esc(i.unidade)}</span></div>`).join('')}</section>`).join('')}<div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button><button class="btn primary" onclick="printListaMaterial('${id}')">PDF / Imprimir</button></div>`)}
async function printListaMaterial(id){const x=await getListaMaterial(id);if(!x)return;const l=x.lista,topics=(l.topicos?.length?l.topicos:[...new Set(x.itens.map(i=>i.topico||'Geral'))]),cli=l.clientes,w=window.open('','_blank');if(!w)return toast('Permita pop-ups para gerar o PDF.');w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(l.nome)}</title><style>@page{size:A4;margin:12mm 13mm 14mm}*{box-sizing:border-box}body{font:10px Arial;color:#172033;margin:0}.doc{max-width:190mm;margin:auto}.top{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:11px;border-bottom:2px solid #1f4fd6}.brand{display:flex;gap:10px;align-items:center}.brand-logo{max-width:145px;max-height:52px}.brand-mark{width:40px;height:40px;border-radius:9px;background:#1f4fd6;color:#fff;display:flex;align-items:center;justify-content:center}.company h1{font-size:16px;margin:0}.company p{font-size:8.5px;color:#667085;margin:2px 0}.doc-title{text-align:right}.doc-title .type{font-size:8px;text-transform:uppercase;color:#667085;letter-spacing:1px}.doc-title h2{font-size:18px;color:#1f4fd6;margin:3px 0}.client-data{border:1px solid #d0d5dd;border-radius:7px;padding:8px;margin:10px 0;break-inside:avoid}.client-data-title{font-size:9px;font-weight:700;text-transform:uppercase;color:#1f4fd6;margin-bottom:5px}.client-data-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:2px 12px}.client-data p{margin:2px 0;font-size:8.5px}.client-subtitle{font-size:8px;font-weight:700;margin-top:6px;color:#475467}.info{display:grid;grid-template-columns:2fr 1fr 1fr;gap:7px;margin:10px 0}.info div{border:1px solid #e4e9f2;border-radius:7px;padding:7px;background:#f8fafc}.info small{display:block;color:#667085;text-transform:uppercase;font-size:7.5px}.topic{margin:12px 0;break-inside:auto}.topic h2{font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#344054;background:#f2f5fa;border-left:3px solid #1f4fd6;padding:6px 8px;margin:0;break-after:avoid}.table{border:1px solid #d0d5dd;border-radius:6px;overflow:hidden}.thead,.row{display:grid;grid-template-columns:1fr 125px}.thead{background:#fff;font-size:8px;text-transform:uppercase;text-align:center;font-weight:700;border-bottom:1px solid #98a2b3}.thead span{padding:5px}.thead span+span,.qty{border-left:1px solid #d0d5dd}.row{min-height:42px;border-bottom:1px solid #e4e7ec;break-inside:avoid;page-break-inside:avoid}.row:last-child{border-bottom:0}.mat{padding:7px 9px}.mat b{display:block;font-size:10.5px}.mat small{display:block;font-size:8.5px;font-style:italic;line-height:1.35;margin-top:3px;color:#344054}.qty{display:flex;align-items:center;justify-content:center;padding:7px;text-align:center}.notes{margin-top:12px;border-top:1px solid #e4e9f2;padding-top:7px;color:#667085;font-size:8.5px}.footer{margin-top:16px;padding-top:7px;border-top:1px solid #e4e9f2;color:#98a2b3;font-size:7.5px;display:flex;justify-content:space-between;break-inside:avoid}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.topic{orphans:2;widows:2}}</style></head><body><div class="doc">${printBrandHeader(l.nome,'Lista de Materiais')}${clientePDFHTML(cli)}<div class="info"><div><small>Cliente</small><b>${esc(cli?.nome||'-')}</b></div><div><small>Data</small><b>${new Date(l.data_lista+'T12:00:00').toLocaleDateString('pt-BR')}</b></div><div><small>Responsável</small><b>${esc(l.responsavel_emissao||'-')}</b></div></div>${topics.map(t=>{const its=x.itens.filter(i=>(i.topico||'Geral')===t);if(!its.length)return '';return `<section class="topic"><h2>${esc(t)}</h2><div class="table"><div class="thead"><span>Material</span><span>Quantidade</span></div>${its.map(i=>`<div class="row"><div class="mat"><b>${richDisplay(i.descricao)}</b>${i.observacoes?`<small>${richDisplay(i.observacoes)}</small>`:''}</div><div class="qty">${Number(i.quantidade).toLocaleString('pt-BR')} ${esc(i.unidade)}</div></div>`).join('')}</div></section>`}).join('')}${l.observacoes?`<div class="notes"><b>Observações:</b> ${esc(l.observacoes)}</div>`:''}<div class="footer"><span>${esc(empresa?.rodape_documentos||'Documento emitido pelo Core Orça')}</span><span>Emitido em ${new Date().toLocaleString('pt-BR')}</span></div></div><script>onload=()=>{const imgs=[...document.images];Promise.all(imgs.map(i=>i.complete?Promise.resolve():new Promise(r=>{i.onload=r;i.onerror=r}))).then(()=>setTimeout(()=>print(),400))}<\/script></body></html>`);w.document.close()}

// Esqueci minha senha: solicita senha temporária por e-mail pela Edge Function.
async function solicitarSenhaTemporaria(){const email=$('login-email').value.trim().toLowerCase();if(!email){$('login-error').textContent='Informe seu e-mail.';return}const {data,error}=await sb.functions.invoke('core-orca-admin-users',{body:{action:'forgot-password-email',email}});$('login-error').textContent=error?'Não foi possível processar agora.':(data?.message||'Se o e-mail estiver cadastrado, uma senha temporária será enviada.')}
if($('forgot-password-btn'))$('forgot-password-btn').onclick=solicitarSenhaTemporaria;

// Bind do novo módulo
setTimeout(()=>{if($('oe-new'))$('oe-new').onclick=novaObraEletrica;if($('oe-open'))$('oe-open').onclick=abrirObraEletrica;if($('oe-add-floor'))$('oe-add-floor').onclick=()=>adicionarPavimento();if($('oe-add-apartment'))$('oe-add-apartment').onclick=()=>adicionarEstrutura('apartamento');if($('oe-add-board'))$('oe-add-board').onclick=()=>adicionarEstrutura('quadro');if($('oe-add-component'))$('oe-add-component').onclick=()=>adicionarComponente();if($('oe-edit-work'))$('oe-edit-work').onclick=editarObraEletrica;if($('oe-delete-work'))$('oe-delete-work').onclick=excluirObraEletrica;if($('oe-save'))$('oe-save').onclick=salvarOpcoesObra;if($('oe-materials'))$('oe-materials').onclick=gerarListaMateriaisObra;if($('oe-pdf'))$('oe-pdf').onclick=imprimirEsquemaPavimentos},0);

// V048 — atalhos globais
document.addEventListener("keydown",e=>{if(!e.ctrlKey||e.altKey)return;const k=e.key.toLowerCase();const inRich=!!e.target.closest?.(".rich-editor");if(inRich)return;if(k==="l"&&currentPage==="lista-materiais"){e.preventDefault();openListaMaterialForm()}else if(k==="m"&&currentPage==="materiais"){e.preventDefault();materialForm()}});

/* =========================================================
   V052 — revisão completa do Esquema Vertical
   - renderização única e consistente
   - ações contextuais por pavimento/quadro
   - validação de UUID antes de qualquer request
   - bloqueio de duplo clique durante gravação
   - eventos por delegação, sem depender de onclick inline
   ========================================================= */
let oeV052Busy=false;
function oeV052SetBusy(v){oeV052Busy=!!v;document.querySelector('#page-unifilar')?.classList.toggle('oe-v052-loading',!!v)}
function oeV052Err(error,fallback='Não foi possível concluir a operação.'){console.error('[Esquema Vertical]',error);toast(error?.message||fallback)}
function oeV052Id(v,label){const id=String(v||'').trim();if(!oeValidUuid(id)){toast(`${label} inválido. Atualize a página e reabra a obra.`);return null}return id}
async function oeV052Reload(){const id=oeV052Id(obraEletricaAtual?.id,'Obra');if(!id)return;await carregarObraEletrica(id)}

async function renderUnifilar(){
 const empty=$('oe-empty'),work=$('oe-work');if(!empty||!work)return;
 if(!obraEletricaAtual){empty.classList.remove('hidden');work.classList.add('hidden');return}
 empty.classList.add('hidden');work.classList.remove('hidden');
 $('oe-title').textContent=obraEletricaAtual.nome||'-';
 $('oe-client').textContent=clientes.find(c=>c.id===obraEletricaAtual.cliente_id)?.nome||'Sem cliente';
 $('oe-floor-count').textContent=obraEletricaPavimentos.length;
 $('oe-item-count').textContent=obraEletricaComponentes.length;
 const opts=oeOpt();document.querySelectorAll('[data-oe-option]').forEach(x=>x.checked=!!opts[x.dataset.oeOption]);
 renderObraEletricaPavimentos();
}

function renderObraEletricaPavimentos(){
 const el=$('oe-floors');if(!el)return;
 const floors=[...obraEletricaPavimentos].sort((a,b)=>(a.ordem??0)-(b.ordem??0));
 el.innerHTML=floors.map((p,pi)=>{
  const ss=obraEletricaEstruturas.filter(s=>s.pavimento_id===p.id).sort((a,b)=>(a.ordem??0)-(b.ordem??0));
  return `<section class="oe-floor" data-floor-id="${p.id}"><header><div class="oe-floor-title"><span class="oe-floor-badge">${pi+1}</span><div><small>PAVIMENTO</small><h3>${esc(p.nome)}</h3></div></div><div class="oe-card-actions"><span>${ss.length} local(is)</span><button class="action-btn" data-oe-action="add-struct" data-floor="${p.id}">+ Quadro</button><button class="action-btn" data-oe-action="edit-floor" data-id="${p.id}">Editar</button><button class="action-btn danger" data-oe-action="delete-floor" data-id="${p.id}">Excluir</button></div></header><div class="oe-struct-grid">${ss.length?ss.map(s=>{
   const cc=obraEletricaComponentes.filter(c=>c.estrutura_id===s.id).sort((a,b)=>(a.ordem??0)-(b.ordem??0)),det=s.detalhes||{};
   return `<article class="oe-struct" data-struct-id="${s.id}"><div class="oe-struct-head"><div><small>${esc(oeTipoLabel(s.tipo).toUpperCase())}</small><b>${esc(s.nome)}</b><em>${esc(s.sistema||'')}${det.carga_instalada!=null?` • Carga ${oeFmtKw(det.carga_instalada)}`:''}${det.demanda!=null?` • Demanda ${oeFmtKw(det.demanda)}`:''}</em></div><div class="oe-inline-actions"><button class="action-btn" data-oe-action="add-component" data-struct="${s.id}">+ Componente</button><button class="action-btn" data-oe-action="edit-struct" data-id="${s.id}">Editar</button><button class="action-btn danger" data-oe-action="delete-struct" data-id="${s.id}">Excluir</button></div></div><div class="oe-components">${cc.map(c=>{const m=materiais.find(x=>x.id===c.material_id);return `<div class="oe-component" data-component-id="${c.id}"><div class="oe-component-main"><b>${esc(c.identificacao||oeTipoLabel(c.tipo))}</b><small>${esc(m?.nome||'Material não encontrado')}${c.observacoes?'<br>'+esc(c.observacoes):''}</small></div><strong>${Number(c.quantidade||0).toLocaleString('pt-BR')} ${esc(m?.unidade||'un')}</strong><div class="oe-inline-actions"><button class="action-btn" data-oe-action="edit-component" data-id="${c.id}">Editar</button><button class="action-btn danger" data-oe-action="delete-component" data-id="${c.id}">Excluir</button></div></div>`}).join('')}<button class="oe-add-inline" data-oe-action="add-component" data-struct="${s.id}">+ Adicionar componente a ${esc(s.nome)}</button></div></article>`}).join(''):`<div class="oe-floor-empty">Nenhum quadro ou equipamento neste pavimento.<br><button class="btn secondary" data-oe-action="add-struct" data-floor="${p.id}">+ Adicionar quadro / equipamento</button></div>`}</div></section>`
 }).join('')||`<div class="oe-empty"><div class="oe-empty-icon">＋</div><b>Nenhum pavimento cadastrado</b><span>Adicione o primeiro pavimento para organizar os quadros e componentes.</span><button class="btn primary" data-oe-action="add-floor">+ Adicionar pavimento</button></div>`;
}

function adicionarPavimento(p=null){
 p=(p&&oeValidUuid(p.id))?p:null;if(!obraEletricaAtual)return toast('Crie ou abra um esquema vertical.');
 const obraId=oeV052Id(obraEletricaAtual.id,'Obra');if(!obraId)return;
 openModal(p?'Editar pavimento':'Adicionar pavimento',`<form id="oe-floor-form"><p class="oe-modal-help">Defina o nome exibido no esquema e a ordem do pavimento.</p><div class="form-grid"><label>Nome*<input id="oef-name" required value="${esc(p?.nome||'')}" placeholder="Ex.: Térreo, G1, Lazer, Tipo 01"></label><label>Ordem<input id="oef-order" type="number" min="0" value="${p?.ordem??obraEletricaPavimentos.length}"></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary" type="submit">${p?'Salvar alterações':'Adicionar pavimento'}</button></div></form>`);
 $('oe-floor-form').onsubmit=async e=>{e.preventDefault();if(oeV052Busy)return;const nome=$('oef-name').value.trim();if(!nome)return toast('Informe o nome do pavimento.');oeV052SetBusy(true);try{const payload={nome,ordem:Number($('oef-order').value)||0};const r=p?await sb.from('obra_eletrica_pavimentos').update(payload).eq('id',p.id).select().single():await sb.from('obra_eletrica_pavimentos').insert({...payload,obra_id:obraId}).select().single();if(r.error)return oeV052Err(r.error);closeModal();await oeV052Reload();toast(p?'Pavimento atualizado.':'Pavimento adicionado.')}finally{oeV052SetBusy(false)}};
}

function adicionarEstrutura(tipoInicial='quadro',s0=null,preFloor=null){
 s0=(s0&&oeValidUuid(s0.id))?s0:null;if(!obraEletricaAtual)return toast('Crie ou abra um esquema vertical.');if(!obraEletricaPavimentos.length)return toast('Cadastre primeiro um pavimento.');
 const obraId=oeV052Id(obraEletricaAtual.id,'Obra');if(!obraId)return;const tipos=['apartamento','quadro_medicao','qgbt','subestacao','quadro_condominio','lazer','garagem','gerador','barramento_blindado','quadro','outro'];const det=s0?.detalhes||{};const floorDefault=s0?.pavimento_id||preFloor||obraEletricaPavimentos[0]?.id;
 openModal(s0?'Editar quadro / equipamento':(tipoInicial==='apartamento'?'Adicionar apartamento':'Adicionar quadro / equipamento'),`<form id="oe-struct-form"><p class="oe-modal-help">Cadastre o local elétrico e vincule-o ao pavimento correto.</p><div class="form-grid"><label>Tipo<select id="oes-type">${tipos.map(t=>`<option value="${t}" ${t===(s0?.tipo||tipoInicial)?'selected':''}>${oeTipoLabel(t)}</option>`).join('')}</select></label><label>Identificação*<input id="oes-name" required value="${esc(s0?.nome||'')}" placeholder="Ex.: Apto 101, QD-101, QGBT"></label><label>Pavimento*<select id="oes-floor">${obraEletricaPavimentos.map(p=>`<option value="${p.id}" ${p.id===floorDefault?'selected':''}>${esc(p.nome)}</option>`).join('')}</select></label><label>Sistema<select id="oes-system">${['Monofásico','Bifásico','Trifásico'].map(x=>`<option ${x===s0?.sistema?'selected':''}>${x}</option>`).join('')}</select></label><label>Carga instalada (kW)<input id="oes-carga" type="number" min="0" step="0.01" value="${det.carga_instalada??''}"></label><label>Demanda (kW)<input id="oes-demanda" type="number" min="0" step="0.01" value="${det.demanda??''}"></label><label class="span-2">Observações<textarea id="oes-obs" rows="4">${esc(s0?.observacoes||'')}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary" type="submit">Salvar</button></div></form>`);
 $('oe-struct-form').onsubmit=async e=>{e.preventDefault();if(oeV052Busy)return;const floorId=oeV052Id($('oes-floor').value,'Pavimento');if(!floorId)return;const nome=$('oes-name').value.trim();if(!nome)return toast('Informe a identificação.');oeV052SetBusy(true);try{const payload={pavimento_id:floorId,tipo:$('oes-type').value,nome,sistema:$('oes-system').value,observacoes:$('oes-obs').value.trim()||null,detalhes:{...det,carga_instalada:$('oes-carga').value===''?null:oeNum($('oes-carga').value),demanda:$('oes-demanda').value===''?null:oeNum($('oes-demanda').value)}};const r=s0?await sb.from('obra_eletrica_estruturas').update(payload).eq('id',s0.id).select().single():await sb.from('obra_eletrica_estruturas').insert({...payload,obra_id:obraId,ordem:obraEletricaEstruturas.length}).select().single();if(r.error)return oeV052Err(r.error);if(s0&&s0.pavimento_id!==floorId){const cr=await sb.from('obra_eletrica_componentes').update({pavimento_id:floorId}).eq('estrutura_id',s0.id);if(cr.error)return oeV052Err(cr.error)}closeModal();await oeV052Reload();toast(s0?'Cadastro atualizado.':'Quadro / equipamento adicionado.')}finally{oeV052SetBusy(false)}};
}

function adicionarComponente(c0=null,preStruct=null){
 c0=(c0&&oeValidUuid(c0.id))?c0:null;if(!obraEletricaAtual)return toast('Crie ou abra um esquema vertical.');if(!obraEletricaEstruturas.length)return toast('Cadastre primeiro um apartamento, quadro ou equipamento.');
 const obraId=oeV052Id(obraEletricaAtual.id,'Obra');if(!obraId)return;const tipos=['cabo_entrada','cabo_saida','disjuntor','idr','dps','barramento_pente','barramento_neutro','barramento_terra','medidor','transformador','gerador','outro'];const structDefault=c0?.estrutura_id||preStruct||obraEletricaEstruturas[0]?.id;
 openModal(c0?'Editar componente':'Adicionar componente',`<form id="oe-comp-form"><p class="oe-modal-help">Todo componente deve estar vinculado a um material cadastrado no banco.</p><div class="form-grid"><label>Local / quadro*<select id="oec-struct" data-no-search="true">${obraEletricaEstruturas.map(s=>`<option value="${s.id}" ${s.id===structDefault?'selected':''}>${esc(s.nome)}</option>`).join('')}</select></label><label>Tipo<select id="oec-type" data-no-search="true">${tipos.map(t=>`<option value="${t}" ${t===c0?.tipo?'selected':''}>${oeTipoLabel(t)}</option>`).join('')}</select></label><label class="span-2">Material do banco*<select id="oec-material" required>${oeMaterialOptions(c0?.material_id)}</select></label><label>Quantidade<input id="oec-qtd" type="number" min="0.01" step="0.01" value="${c0?.quantidade??1}"></label><label>Identificação<input id="oec-label" value="${esc(c0?.identificacao||'')}" placeholder="Ex.: DJ Geral, IDR-01"></label><label class="span-2">Observações técnicas<textarea id="oec-obs" rows="4" placeholder="Marca, modelo, cor, corrente, seção, comprimento...">${esc(c0?.observacoes||'')}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary" type="submit">Salvar</button></div></form>`);
 enhanceSearchableSelect($('oec-material'));
 $('oe-comp-form').onsubmit=async e=>{e.preventDefault();if(oeV052Busy)return;const sid=oeV052Id($('oec-struct')?.value,'Local / quadro');const mid=oeV052Id($('oec-material')?.value,'Material');if(!sid||!mid)return;const st=obraEletricaEstruturas.find(x=>x.id===sid);if(!st)return toast('O local selecionado não está carregado. Reabra a obra.');const pavId=oeV052Id(st.pavimento_id,'Pavimento do quadro');if(!pavId)return;if(!materiais.some(x=>x.id===mid))return toast('O material selecionado não pertence ao catálogo disponível.');oeV052SetBusy(true);try{const payload={pavimento_id:pavId,estrutura_id:sid,tipo:$('oec-type').value,material_id:mid,quantidade:Number($('oec-qtd').value)||1,identificacao:$('oec-label').value.trim()||null,observacoes:$('oec-obs').value.trim()||null};const r=c0?await sb.from('obra_eletrica_componentes').update(payload).eq('id',c0.id).select().single():await sb.from('obra_eletrica_componentes').insert({...payload,obra_id:obraId,ordem:obraEletricaComponentes.length}).select().single();if(r.error)return oeV052Err(r.error);closeModal();await oeV052Reload();toast(c0?'Componente atualizado.':'Componente adicionado.')}finally{oeV052SetBusy(false)}};
}

function editarPavimento(id){const p=obraEletricaPavimentos.find(x=>x.id===id);if(!p)return toast('Pavimento não encontrado.');adicionarPavimento(p)}
function editarEstrutura(id){const s=obraEletricaEstruturas.find(x=>x.id===id);if(!s)return toast('Quadro / equipamento não encontrado.');adicionarEstrutura(s.tipo,s)}
function editarComponente(id){const c=obraEletricaComponentes.find(x=>x.id===id);if(!c)return toast('Componente não encontrado.');adicionarComponente(c)}

function oeV052HandleAction(btn){const a=btn.dataset.oeAction;if(!a)return;const id=btn.dataset.id;switch(a){case'add-floor':return adicionarPavimento();case'edit-floor':return editarPavimento(id);case'delete-floor':return excluirPavimento(id);case'add-struct':return adicionarEstrutura('quadro',null,btn.dataset.floor);case'edit-struct':return editarEstrutura(id);case'delete-struct':return excluirEstrutura(id);case'add-component':return adicionarComponente(null,btn.dataset.struct);case'edit-component':return editarComponente(id);case'delete-component':return excluirComponente(id)}}
document.addEventListener('click',e=>{const b=e.target.closest?.('[data-oe-action]');if(b){e.preventDefault();oeV052HandleAction(b);return}const m=e.target.closest?.('[data-oe-main]');if(m){e.preventDefault();m.dataset.oeMain==='new'?novaObraEletrica():abrirObraEletrica()}});

// Rebind explícito após todo o app estar carregado.
setTimeout(()=>{const binds={
 'oe-new':novaObraEletrica,'oe-open':abrirObraEletrica,'oe-add-floor':()=>adicionarPavimento(),'oe-add-apartment':()=>adicionarEstrutura('apartamento'),'oe-add-board':()=>adicionarEstrutura('quadro'),'oe-add-component':()=>adicionarComponente(),'oe-edit-work':editarObraEletrica,'oe-delete-work':excluirObraEletrica,'oe-save':salvarOpcoesObra,'oe-materials':gerarListaMateriaisObra,'oe-pdf':imprimirEsquemaPavimentos};
 Object.entries(binds).forEach(([id,fn])=>{const el=$(id);if(el)el.onclick=e=>{e.preventDefault();fn()}});renderUnifilar();
},50);

 document.addEventListener("DOMContentLoaded",()=>{for(const b of document.querySelectorAll("[data-config-tab]"))b.onclick=()=>{if(b.classList.contains("hidden"))return;for(const p of document.querySelectorAll("[data-config-panel]"))p.classList.toggle("hidden",p.dataset.configPanel!==b.dataset.configTab);document.querySelectorAll("[data-config-tab]").forEach(x=>x.classList.toggle("active",x===b))};$("cobranca-config-form").onsubmit=async e=>{e.preventDefault();if(currentUserProfile?.tipo!=="gerente"||companyModules?.cobrancas!==true)return toast("Recurso não liberado para este usuário ou empresa.");const obj={mensagem_cobranca_padrao:$("emp-cobranca").value.trim()};const r=empresa?.id?await sb.from("empresa_config").update(obj).eq("id",empresa.id):await sb.from("empresa_config").insert({...obj,empresa_id:currentUserProfile.empresa_id});if(r.error)return toast(r.error.message);await loadEmpresa();renderEmpresa();toast("Mensagem padrão salva.");};});


/* V067 — Chamados de suporte com anexos privados */
const SUPPORT_BUCKET="core-orca-support";
let supportUserTickets=[],supportAdminTickets=[],supportActiveUserTicket=null,supportActiveAdminTicket=null;
const supportStatusLabel={aberto:"Aberto",em_atendimento:"Em atendimento",aguardando_usuario:"Aguardando usuário",resolvido:"Resolvido"};
function supportIsAdmin(){return isAuthorizedPlatformAdmin()}
function supportSafeDate(v){return v?new Date(v).toLocaleString("pt-BR"):""}
function supportStatus(s){return `<span class="support-status ${esc(s)}">${esc(supportStatusLabel[s]||s)}</span>`}
async function supportUploadFiles(ticketId,files){const out=[];for(const file of [...(files||[])]){if(!["image/png","image/jpeg","image/webp","image/gif"].includes(file.type))throw new Error("Anexe imagens PNG, JPG, WEBP ou GIF.");if(file.size>8*1024*1024)throw new Error("Cada print deve ter no máximo 8 MB.");const ext=(file.name.split('.').pop()||'png').toLowerCase().replace(/[^a-z0-9]/g,'');const path=`${currentSession.user.id}/${ticketId}/${crypto.randomUUID()}.${ext}`;const {error}=await sb.storage.from(SUPPORT_BUCKET).upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;out.push({path,name:file.name,mime:file.type,size:file.size});}return out}
async function supportCreateTicket(){
 if(!currentSession?.user?.id)return toast("Entre no sistema para abrir um chamado.");
 const subject=$("support-ticket-subject")?.value.trim(),message=$("support-ticket-message")?.value.trim(),files=$("support-ticket-files")?.files;
 if(!subject||!message)return toast("Informe o assunto e descreva sua solicitação.");
 const payload={user_id:currentSession.user.id,empresa_id:currentUserProfile?.empresa_id||null,user_email:currentSession.user.email||"",user_name:currentUserProfile?.nome||currentSession.user.email||"Usuário",subject,status:"aberto"};
 const {data,error}=await sb.from("core_orca_support_tickets").insert(payload).select().single();if(error)return toast("Não foi possível abrir o chamado: "+error.message);
 try{const attachments=await supportUploadFiles(data.id,files);const ins=await sb.from("core_orca_support_messages").insert({ticket_id:data.id,sender_id:currentSession.user.id,sender_name:payload.user_name,sender_role:"usuario",message,attachments});if(ins.error)throw ins.error;
   // Mantém a primeira mensagem no ticket como resumo; a conversa é registrada na tabela de mensagens.
   closeModal();await supportLoadUserTickets();await supportOpenUserTicket(data.id);toast("Chamado aberto. O suporte poderá responder por aqui.");
 }catch(e){console.error(e);toast("O chamado foi criado, mas houve falha ao salvar mensagem/anexos: "+e.message)}
}

const CHAMADOS_CAMPOS=[
 {key:"prioridade",label:"Prioridade"},
 {key:"orcamento",label:"Orçamento vinculado"},
 {key:"ordem_servico",label:"Ordem de Serviço vinculada"},
 {key:"recibo",label:"Recibo vinculado"},
 {key:"esquema_unifilar",label:"Esquema vertical vinculado"},
 {key:"levantamento",label:"Levantamento em obra vinculado"}
];
function chamadosCampoObrigatorio(key){return (chamadosInternosConfig?.campos_obrigatorios||[]).includes(key)}
async function renderChamadosConfig(){
 if(currentUserProfile?.tipo!=="gerente"||!$("chamados-config-body"))return;
 const {data,error}=await sb.from("chamados_internos_config").select("campos_obrigatorios").maybeSingle();
 if(error){$("chamados-config-body").innerHTML='<p class="error">Não foi possível carregar. Execute o SQL V070.</p>';return}
 chamadosInternosConfig=data||{campos_obrigatorios:[]};
 const opts=CHAMADOS_CAMPOS.map(c=>'<div class="permission-card"><b>'+esc(c.label)+'</b><label><input type="checkbox" data-chamado-required="'+c.key+'" '+(chamadosCampoObrigatorio(c.key)?"checked":"")+'> Obrigatório</label></div>').join("");
 $("chamados-config-body").innerHTML='<p class="muted">Defina quais informações os colaboradores precisam preencher ao abrir um chamado. Assunto e descrição são sempre obrigatórios.</p><div class="permission-grid"><div class="permission-card"><b>Assunto</b><label><input type="checkbox" checked disabled> Sempre obrigatório</label></div><div class="permission-card"><b>Descrição</b><label><input type="checkbox" checked disabled> Sempre obrigatório</label></div>'+opts+'</div><div class="modal-actions"><button class="btn primary" type="button" onclick="chamadosSalvarConfig()">Salvar campos obrigatórios</button></div>';
}
async function chamadosSalvarConfig(){
 if(currentUserProfile?.tipo!=="gerente")return toast("Somente o gerente pode alterar esta configuração.");
 const campos=CHAMADOS_CAMPOS.filter(c=>document.querySelector('[data-chamado-required="'+c.key+'"]')?.checked).map(c=>c.key);
 const {error}=await sb.rpc("core_orca_chamado_config_salvar_v070",{p_campos:campos});
 if(error)return toast("Erro ao salvar configuração: "+error.message);
 chamadosInternosConfig={campos_obrigatorios:campos};toast("Campos obrigatórios atualizados.");
}
async function chamadosCarregarAuxiliares(){
 const results=await Promise.all([
  sb.rpc("core_orca_chamado_usuarios_v070"),
  sb.from("esquemas_unifilares").select("id,nome").order("nome"),
  sb.from("levantamentos_obra").select("id,nome").order("nome"),
  sb.rpc("core_orca_chamado_config_obter_v070")
 ]);
 if(results[0].error)throw results[0].error;chamadosInternosUsuarios=results[0].data||[];
 if(results[1].error)throw results[1].error;chamadosUnifilares=results[1].data||[];
 if(results[2].error)throw results[2].error;chamadosLevantamentos=results[2].data||[];
 if(results[3].error)throw results[3].error;chamadosInternosConfig={campos_obrigatorios:results[3].data||[]};
}
async function chamadosInternosLoad(keepActive=true){
 if(!currentSession?.user?.id||!currentUserProfile?.empresa_id)return;
 try{
  await chamadosCarregarAuxiliares();
  const results=await Promise.all([
   sb.from("chamados_internos").select("*").order("updated_at",{ascending:false}),
   sb.from("chamados_internos_destinatarios").select("ticket_id,lido_em").eq("usuario_auth_id",currentSession.user.id)
  ]);
  if(results[0].error)throw results[0].error;if(results[1].error)throw results[1].error;
  chamadosInternos=results[0].data||[];
  chamadosInternosNaoLidos=new Set((results[1].data||[]).filter(x=>!x.lido_em).map(x=>x.ticket_id));
  if(!keepActive||!chamadosInternos.some(t=>t.id===chamadosInternosAtivo))chamadosInternosAtivo=chamadosInternos[0]?.id||null;
  chamadosInternosRender();
  if(chamadosInternosAtivo)await chamadosInternosAbrir(chamadosInternosAtivo,false);
 }catch(e){console.error("Chamados internos:",e);const el=$("chamados-internos-list");if(el)el.innerHTML='<p class="error">Não foi possível carregar: '+esc(e.message||e)+'. Confira se o SQL V070 foi executado.</p>';}
}
function chamadosInternosRender(){
 const el=$("chamados-internos-list");if(!el)return;
 const labels={aberto:"Aberto",em_atendimento:"Em atendimento",aguardando:"Aguardando",resolvido:"Resolvido",cancelado:"Cancelado"};
 el.innerHTML=chamadosInternos.map(t=>{
  const u=chamadosInternosUsuarios.find(x=>x.id===t.atribuir_usuario_id);
  const dest=t.atribuir_tipo==="gerencia"?"Gerência":(u?.nome||"Usuário específico");
  return '<button type="button" class="support-ticket-item '+(chamadosInternosAtivo===t.id?"active":"")+'" onclick="chamadosInternosAbrir(\''+t.id+'\')"><strong>'+esc(t.assunto)+'</strong><small>'+esc(labels[t.status]||t.status)+' · '+esc(dest)+' · '+esc(statusLabel(t.prioridade))+'</small>'+(chamadosInternosNaoLidos.has(t.id)?'<span class="badge">Nova atualização</span>':"")+'</button>';
 }).join("")||'<p class="muted">Nenhum chamado interno encontrado.</p>';
}
function chamadosSelectOptions(rows,labelFn){return '<option value="">Não vincular</option>'+rows.map(x=>'<option value="'+x.id+'">'+esc(labelFn(x))+'</option>').join("")}
async function chamadosNovo(){
 if(!currentUserProfile?.empresa_id)return toast("Usuário sem empresa vinculada.");
 try{await chamadosCarregarAuxiliares()}catch(e){return toast("Não foi possível carregar usuários e vínculos: "+e.message)}
 const cfg=chamadosInternosConfig?.campos_obrigatorios||[];
 const req=k=>cfg.includes(k)?"required":"";
 const users=chamadosInternosUsuarios.map(u=>'<option value="'+u.id+'">'+esc(u.nome)+' — '+esc(u.tipo)+'</option>').join("");
 const content='<form id="chamado-interno-form">'+
 '<label>Assunto*<input id="ci-assunto" maxlength="180" required placeholder="Resuma o motivo do chamado"></label>'+
 '<label>Descrição*<textarea id="ci-descricao" rows="5" maxlength="6000" required placeholder="Descreva a solicitação, dúvida ou problema"></textarea></label>'+
 '<div class="form-grid">'+
 '<label>Prioridade '+(cfg.includes("prioridade")?"*":"")+'<select id="ci-prioridade" '+req("prioridade")+'><option value="">Selecione...</option><option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option></select></label>'+
 '<label>Encaminhar para*<select id="ci-destino" required><option value="gerencia">Gerência</option><option value="usuario">Usuário específico</option></select></label>'+
 '<label id="ci-usuario-wrap" class="hidden">Usuário responsável*<select id="ci-usuario"><option value="">Selecione...</option>'+users+'</select></label>'+
 '<label>Orçamento '+(cfg.includes("orcamento")?"*":"")+'<select id="ci-orcamento" '+req("orcamento")+'>'+chamadosSelectOptions(orcamentos,o=>o.numero+" · "+(o.clientes?.nome||""))+'</select></label>'+
 '<label>Ordem de Serviço '+(cfg.includes("ordem_servico")?"*":"")+'<select id="ci-os" '+req("ordem_servico")+'>'+chamadosSelectOptions(ordens,o=>o.numero+" · "+(o.clientes?.nome||""))+'</select></label>'+
 '<label>Recibo '+(cfg.includes("recibo")?"*":"")+'<select id="ci-recibo" '+req("recibo")+'>'+chamadosSelectOptions(recibos,r=>r.numero+" · "+money(r.total))+'</select></label>'+
 '<label>Esquema vertical '+(cfg.includes("esquema_unifilar")?"*":"")+'<select id="ci-unifilar" '+req("esquema_unifilar")+'>'+chamadosSelectOptions(chamadosUnifilares,u=>u.nome)+'</select></label>'+
 '<label>Levantamento '+(cfg.includes("levantamento")?"*":"")+'<select id="ci-levantamento" '+req("levantamento")+'>'+chamadosSelectOptions(chamadosLevantamentos,l=>l.nome)+'</select></label></div>'+
 '<p class="muted small">O chamado ficará visível ao solicitante, ao responsável e aos usuários que recebem notificações pelo cargo.</p>'+
 '<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Enviar chamado</button></div></form>';
 openModal("Abrir chamado interno",content);
 $("ci-destino").onchange=()=>{const specific=$("ci-destino").value==="usuario";$("ci-usuario-wrap").classList.toggle("hidden",!specific);$("ci-usuario").required=specific};
 $("chamado-interno-form").onsubmit=async e=>{
  e.preventDefault();const tipo=$("ci-destino").value,uid=$("ci-usuario").value;
  if(tipo==="usuario"&&!uid)return toast("Selecione o usuário responsável.");
  const obj={empresa_id:currentUserProfile.empresa_id,criado_por:currentSession.user.id,criado_por_usuario_id:currentUserProfile.usuario_empresa_id||null,
   assunto:$("ci-assunto").value.trim(),descricao:$("ci-descricao").value.trim(),prioridade:$("ci-prioridade").value||"normal",
   atribuir_tipo:tipo,atribuir_usuario_id:tipo==="usuario"?uid:null,orcamento_id:$("ci-orcamento").value||null,
   ordem_servico_id:$("ci-os").value||null,recibo_id:$("ci-recibo").value||null,
   esquema_unifilar_id:$("ci-unifilar").value||null,levantamento_id:$("ci-levantamento").value||null};
  const {data,error}=await sb.from("chamados_internos").insert(obj).select("id").single();
  if(error)return toast("Erro ao abrir chamado: "+error.message);
  closeModal();chamadosInternosAtivo=data.id;await chamadosInternosLoad(false);toast("Chamado interno enviado.");
 };
}
async function chamadosInternosAbrir(id,markRead=true){
 chamadosInternosAtivo=id;const t=chamadosInternos.find(x=>x.id===id);if(!t)return;
 if(markRead){
  const {error}=await sb.from("chamados_internos_destinatarios").update({lido_em:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("ticket_id",id).eq("usuario_auth_id",currentSession.user.id);
  if(error)console.warn("Marcação de leitura:",error.message);chamadosInternosNaoLidos.delete(id);
 }
 const {data:msgs,error}=await sb.from("chamados_internos_mensagens").select("*").eq("ticket_id",id).order("created_at");
 if(error){$("chamados-internos-chat").innerHTML='<p class="error">'+esc(error.message)+'</p>';return}
 const user=chamadosInternosUsuarios.find(x=>x.id===t.atribuir_usuario_id);
 const dest=t.atribuir_tipo==="gerencia"?"Gerência":(user?.nome||"Usuário específico");
 const manager=currentUserProfile?.tipo==="gerente",assigned=t.atribuir_usuario_id===currentUserProfile?.usuario_empresa_id,canChange=manager||assigned;
 const statusOpts=[["aberto","Aberto"],["em_atendimento","Em atendimento"],["aguardando","Aguardando"],["resolvido","Resolvido"],["cancelado","Cancelado"]];
 const links=[];
 if(t.orcamento_id)links.push("Orçamento: "+(orcamentos.find(x=>x.id===t.orcamento_id)?.numero||"vinculado"));
 if(t.ordem_servico_id)links.push("OS: "+(ordens.find(x=>x.id===t.ordem_servico_id)?.numero||"vinculada"));
 if(t.recibo_id)links.push("Recibo: "+(recibos.find(x=>x.id===t.recibo_id)?.numero||"vinculado"));
 if(t.esquema_unifilar_id)links.push("Esquema vertical: "+(chamadosUnifilares.find(x=>x.id===t.esquema_unifilar_id)?.nome||"vinculado"));
 if(t.levantamento_id)links.push("Levantamento: "+(chamadosLevantamentos.find(x=>x.id===t.levantamento_id)?.nome||"vinculado"));
 const messages=(msgs||[]).map(m=>'<article class="support-message '+(m.autor_id===currentSession.user.id?"mine":"")+'"><b>'+esc(m.autor_nome||"Usuário")+'</b><div>'+esc(m.mensagem).replace(/\n/g,"<br>")+'</div><small>'+new Date(m.created_at).toLocaleString("pt-BR")+'</small></article>').join("");
 const statusSelect=statusOpts.map(x=>'<option value="'+x[0]+'" '+(t.status===x[0]?"selected":"")+'>'+x[1]+'</option>').join("");
 $("chamados-internos-chat").innerHTML='<div class="support-chat"><div class="support-chat-head"><b>'+esc(t.assunto)+'</b><div>'+esc(statusLabel(t.status))+' · '+esc(dest)+' · Prioridade: '+esc(statusLabel(t.prioridade))+'</div>'+(links.length?'<small>'+esc(links.join(" | "))+'</small>':"")+'</div><div class="support-messages">'+(messages||'<p class="muted">Nenhuma mensagem até o momento.</p>')+'</div>'+
 (canChange?'<div class="toolbar"><label>Status<select id="ci-status">'+statusSelect+'</select></label><button type="button" class="btn secondary" onclick="chamadosAtualizarStatus(\''+t.id+'\')">Atualizar status</button></div>':"")+
 '<form class="support-reply" id="ci-reply-form"><textarea id="ci-reply" maxlength="6000" required placeholder="Escreva uma resposta ou atualização..."></textarea><div class="toolbar"><button class="btn primary">Enviar resposta</button></div></form></div>';
 $("ci-reply-form").onsubmit=async e=>{
  e.preventDefault();const mensagem=$("ci-reply").value.trim();if(!mensagem)return;
  const {error}=await sb.from("chamados_internos_mensagens").insert({ticket_id:t.id,empresa_id:currentUserProfile.empresa_id,autor_id:currentSession.user.id,autor_nome:currentUserProfile.nome||currentSession.user.email,autor_tipo:manager?"gerente":"usuario",mensagem});
  if(error)return toast("Erro ao enviar resposta: "+error.message);
  await chamadosInternosLoad(true);toast("Resposta enviada.");
 };
 chamadosInternosRender();
}
async function chamadosAtualizarStatus(id){
 const status=$("ci-status")?.value;if(!status)return;
 const {error}=await sb.rpc("core_orca_chamado_status_v070",{p_ticket_id:id,p_status:status});
 if(error)return toast("Não foi possível atualizar o status: "+error.message);
 await chamadosInternosLoad(true);toast("Status atualizado.");
}

function supportOpenNewTicket(){openModal("Novo chamado de suporte",`<form id="support-new-form"><label>Assunto<input id="support-ticket-subject" maxlength="140" required placeholder="Ex.: Erro ao gerar orçamento"></label><label>Descreva o problema<textarea id="support-ticket-message" rows="5" maxlength="5000" required placeholder="Explique o que aconteceu e como reproduzir o problema..."></textarea></label><label>Prints / imagens<input id="support-ticket-files" type="file" accept="image/*" multiple></label><p class="muted small">Até 8 MB por imagem. Os anexos ficam privados e visíveis somente ao usuário do chamado e ao administrador da plataforma.</p><div class="modal-actions"><button class="btn secondary" type="button" onclick="closeModal()">Cancelar</button><button class="btn primary">Enviar chamado</button></div></form>`);$("support-new-form").onsubmit=e=>{e.preventDefault();supportCreateTicket()}}
async function supportLoadUserTickets(){if(!currentSession?.user?.id)return;const {data,error}=await sb.from("core_orca_support_tickets").select("id,subject,status,created_at,updated_at").eq("user_id",currentSession.user.id).order("updated_at",{ascending:false});if(error){console.warn("Chamados do usuário:",error.message);$("support-user-tickets").innerHTML='<p class="muted">Não foi possível carregar os chamados. Verifique se a estrutura de suporte foi instalada no Supabase.</p>';return}supportUserTickets=data||[];const el=$("support-user-tickets");if(el)el.innerHTML=supportUserTickets.map(t=>`<button type="button" class="support-ticket-item ${supportActiveUserTicket===t.id?'active':''}" onclick="supportOpenUserTicket('${t.id}')"><strong>${esc(t.subject)}</strong><small>${supportStatus(t.status)} · ${supportSafeDate(t.updated_at||t.created_at)}</small></button>`).join("")||'<p class="muted">Você ainda não abriu chamados.</p>'}
async function supportRenderMessages(ticketId,targetId,adminMode){const target=$(targetId);if(!target)return;const {data,error}=await sb.from("core_orca_support_messages").select("*").eq("ticket_id",ticketId).order("created_at");if(error){target.innerHTML=`<p class="error">Erro ao carregar conversa: ${esc(error.message)}</p>`;return}const msgs=data||[];const messageHtml=await Promise.all(msgs.map(async m=>{let imgs="";for(const a of (m.attachments||[])){const {data:u}=await sb.storage.from(SUPPORT_BUCKET).createSignedUrl(a.path,3600);if(u?.signedUrl)imgs+=`<a href="${u.signedUrl}" target="_blank" rel="noopener"><img src="${u.signedUrl}" alt="${esc(a.name||'Anexo')}" loading="lazy"></a>`}return `<article class="support-message ${m.sender_id===currentSession.user.id?'mine':''}"><b>${esc(m.sender_name||'Usuário')}</b><div>${esc(m.message||'').replace(/\n/g,'<br>')}</div>${imgs}<small>${supportSafeDate(m.created_at)}</small></article>`}));
 const t=adminMode?supportActiveAdminTicket:supportActiveUserTicket;const canReply=(adminMode||t?.status!=="resolvido");target.innerHTML=`<div class="support-chat"><div class="support-chat-head"><b>${esc(t?.subject||'Chamado')}</b><div>${supportStatus(t?.status||'aberto')} ${adminMode?`<span class="muted">· ${esc(t?.user_name||'')} · ${esc(t?.user_email||'')}</span>`:''}</div></div><div class="support-messages">${messageHtml.join('')||'<p class="muted">Nenhuma mensagem.</p>'}</div>${canReply?`<form class="support-reply" id="${adminMode?'support-admin-reply-form':'support-user-reply-form'}"><textarea id="${adminMode?'support-admin-reply':'support-user-reply'}" required maxlength="5000" placeholder="Escreva sua mensagem..."></textarea><div class="toolbar"><input id="${adminMode?'support-admin-files':'support-user-files'}" type="file" accept="image/*" multiple><button class="btn primary">Enviar resposta</button>${adminMode?`<select id="support-admin-new-status"><option value="em_atendimento">Em atendimento</option><option value="aguardando_usuario">Aguardando usuário</option><option value="resolvido">Resolvido</option><option value="aberto">Aberto</option></select>`:''}</div></form>`:'<p class="muted">Chamado resolvido. Abra um novo chamado se precisar de mais ajuda.</p>'}</div>`;
 const form=$(adminMode?'support-admin-reply-form':'support-user-reply-form');if(form)form.onsubmit=e=>{e.preventDefault();supportSendReply(ticketId,adminMode)};
}
async function supportSendReply(ticketId,adminMode){const field=$(adminMode?'support-admin-reply':'support-user-reply'),fileInput=$(adminMode?'support-admin-files':'support-user-files');const message=field?.value.trim();if(!message)return;const files=fileInput?.files;try{const attachments=await supportUploadFiles(ticketId,files);const senderName=adminMode?'Suporte Core-Orça':(currentUserProfile?.nome||currentSession.user.email);const {error}=await sb.from("core_orca_support_messages").insert({ticket_id:ticketId,sender_id:currentSession.user.id,sender_name:senderName,sender_role:adminMode?'admin':'usuario',message,attachments});if(error)throw error;if(adminMode){const status=$("support-admin-new-status")?.value||"em_atendimento";const up=await sb.from("core_orca_support_tickets").update({status,updated_at:new Date().toISOString()}).eq("id",ticketId);if(up.error)throw up.error;await supportLoadAdminTickets();}else{await supportLoadUserTickets();}await (adminMode?supportOpenAdminTicket(ticketId):supportOpenUserTicket(ticketId));toast("Resposta enviada.")}catch(e){console.error(e);toast("Erro ao enviar resposta: "+e.message)}}
async function supportOpenUserTicket(id){supportActiveUserTicket=supportUserTickets.find(t=>t.id===id)||supportActiveUserTicket;if(!supportActiveUserTicket){const {data}=await sb.from("core_orca_support_tickets").select("*").eq("id",id).single();supportActiveUserTicket=data}await supportLoadUserTickets();await supportRenderMessages(id,"support-user-chat",false)}
async function supportLoadAdminTickets(){if(!supportIsAdmin())return;const {data,error}=await sb.from("core_orca_support_tickets").select("*").order("updated_at",{ascending:false});if(error){console.warn("Chamados do suporte:",error.message);$("support-admin-tickets").innerHTML='<p class="muted">Não foi possível carregar. Verifique se o SQL de suporte foi aplicado.</p>';return}supportAdminTickets=data||[];supportRenderAdminList()}
function supportRenderAdminList(){const q=String($("support-admin-search")?.value||'').toLowerCase(),st=$("support-admin-status")?.value||'';const rows=supportAdminTickets.filter(t=>(!st||t.status===st)&&(!q||[t.subject,t.user_name,t.user_email,t.empresa_nome].join(' ').toLowerCase().includes(q)));const el=$("support-admin-tickets");if(el)el.innerHTML=rows.map(t=>`<button type="button" class="support-ticket-item ${supportActiveAdminTicket?.id===t.id?'active':''}" onclick="supportOpenAdminTicket('${t.id}')"><strong>${esc(t.subject)}</strong><small>${esc(t.user_name||t.user_email||'Usuário')} · ${supportStatus(t.status)}<br>${supportSafeDate(t.updated_at||t.created_at)}</small></button>`).join('')||'<p class="muted">Nenhum chamado encontrado.</p>'}
async function supportOpenAdminTicket(id){if(!supportIsAdmin())return;supportActiveAdminTicket=supportAdminTickets.find(t=>t.id===id);if(!supportActiveAdminTicket){const {data}=await sb.from("core_orca_support_tickets").select("*").eq("id",id).single();supportActiveAdminTicket=data}supportRenderAdminList();await supportRenderMessages(id,"support-admin-chat",true)}
$("support-new-ticket")?.addEventListener("click",supportOpenNewTicket);
$("support-admin-refresh")?.addEventListener("click",supportLoadAdminTickets);
$("support-admin-search")?.addEventListener("input",supportRenderAdminList);
$("support-admin-status")?.addEventListener("change",supportRenderAdminList);
$("catalogo-busca")?.addEventListener("input",()=>{catalogPageState.base=1;renderCatalogoBase()});
$("catalogo-categoria-filter")?.addEventListener("change",()=>{catalogPageState.base=1;renderCatalogoBase()});
$("catalogo-empresas-busca")?.addEventListener("input",()=>{catalogPageState.empresas=1;renderMateriaisEmpresasAdmin()});
$("catalogo-empresa-filter")?.addEventListener("change",()=>{catalogPageState.empresas=1;renderMateriaisEmpresasAdmin()});
$("catalogo-empresa-status-filter")?.addEventListener("change",()=>{catalogPageState.empresas=1;renderMateriaisEmpresasAdmin()});
$("catalogo-pagination")?.addEventListener("click",e=>{if(e.target.matches('[data-page-prev]'))catalogPageState.base=Math.max(1,catalogPageState.base-1);if(e.target.matches('[data-page-next]'))catalogPageState.base++;renderCatalogoBase()});
$("catalogo-empresas-pagination")?.addEventListener("click",e=>{if(e.target.matches('[data-page-prev]'))catalogPageState.empresas=Math.max(1,catalogPageState.empresas-1);if(e.target.matches('[data-page-next]'))catalogPageState.empresas++;renderMateriaisEmpresasAdmin()});


/* V076 — regras de exibição de valores nas listas de materiais */

async function openListaMaterialForm(id=null){
 let l=null;
 if(id){const x=await getListaMaterial(id);if(!x)return;l=x.lista;listaMaterialItens=x.itens.map(i=>({...i}));listaMaterialTopicos=l.topicos?.length?l.topicos:[...new Set(listaMaterialItens.map(i=>i.topico||"Geral"))]}
 else{listaMaterialItens=[];listaMaterialTopicos=["Geral"]}
 const typ=l?.tipo_vinculo||"sem_vinculo";
 const opts=(arr,fn,sel)=>arr.map(x=>'<option value="'+x.id+'" '+(String(x.id)===String(sel||"")?"selected":"")+'>'+esc(fn(x))+'</option>').join("");
 const html='<form id="lista-material-form"><div class="form-grid">'+
 '<label>Nome da lista*<input id="lm-nome" required value="'+esc(l?.nome||"")+'"></label>'+
 '<label>Data*<input id="lm-data" type="date" required value="'+(l?.data_lista||today())+'"></label>'+
 '<label>Cliente<select id="lm-cliente" data-no-search="true"><option value="">Selecione...</option>'+clientes.map(c=>'<option value="'+c.id+'" '+(c.id===l?.cliente_id?"selected":"")+'>'+esc(c.nome)+'</option>').join("")+'</select></label>'+
 '<label>Responsável<input id="lm-responsavel" value="'+esc(l?.responsavel_emissao||currentUserProfile?.nome||"")+'"></label>'+
 '<label>Origem<select id="lm-tipo" data-no-search="true"><option value="sem_vinculo">Manual</option><option value="orcamento">Orçamento</option><option value="ordem_servico">Ordem de Serviço</option></select></label>'+
 '<label id="lm-orc-wrap" class="'+(typ==="orcamento"?"":"hidden")+'">Orçamento<select id="lm-orc" data-no-search="true"><option value="">Selecione...</option>'+opts(orcamentos,o=>(o.numero||"Orçamento")+" · "+(o.clientes?.nome||""),l?.orcamento_id)+'</select></label>'+
 '<label id="lm-os-wrap" class="'+(typ==="ordem_servico"?"":"hidden")+'">Ordem de Serviço<select id="lm-os" data-no-search="true"><option value="">Selecione...</option>'+opts(ordens,o=>(o.numero||"OS")+" · "+(o.clientes?.nome||""),l?.ordem_servico_id)+'</select></label>'+
 '<label id="lm-values-wrap" class="span-2 '+(typ==="sem_vinculo"?"":"hidden")+'"><span><input type="checkbox" id="lm-exibir-valores" '+(l?.exibir_valores?"checked":"")+'> Exibir valores dos materiais nesta lista</span></label>'+
 '<div id="lm-load-link-wrap" class="span-2 '+(typ==="sem_vinculo"?"hidden":"")+'"><button type="button" class="btn secondary" id="lm-load-link">Carregar materiais do documento</button><small class="muted">Selecione o orçamento ou a ordem de serviço acima antes de carregar os materiais.</small></div>'+
 '<label class="span-2">Observações<textarea id="lm-obs">'+esc(l?.observacoes||"")+'</textarea></label></div>'+
 '<div class="lm-topic-toolbar"><button type="button" class="btn secondary" id="lm-add-topic">+ Tópico</button><select id="lm-material"><option value="">Selecione material...</option>'+materiais.filter(m=>m.id).map(m=>'<option value="'+m.id+'">'+esc(m.codigo||"")+' — '+esc(m.nome)+'</option>').join("")+'</select><input id="lm-qtd" type="number" min="0.01" step="0.01" value="1"><label class="lm-obs-add">Observações<textarea id="lm-item-obs"></textarea></label><button type="button" class="btn primary" id="lm-add">Adicionar</button></div>'+
 '<div class="lm-sheet"><div class="lm-sheet-head"><span>Material / especificação</span><span>Quantidade</span><span>Tópico</span><span>Ações</span></div><div id="lm-topic-editor" class="lm-topic-editor"></div></div>'+
 '<div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar Lista</button></div></form>';
 openModal(l?"Editar Lista de Materiais":"Nova Lista de Materiais",html);$("lm-tipo").value=typ;
 const sync=()=>{const t=$("lm-tipo").value;$("lm-orc-wrap").classList.toggle("hidden",t!=="orcamento");$("lm-os-wrap").classList.toggle("hidden",t!=="ordem_servico");$("lm-values-wrap").classList.toggle("hidden",t!=="sem_vinculo");$("lm-load-link-wrap").classList.toggle("hidden",t==="sem_vinculo");$("lm-orc").required=t==="orcamento";$("lm-os").required=t==="ordem_servico";if(t!=="sem_vinculo")$("lm-exibir-valores").checked=false};
 sync();$("lm-tipo").onchange=()=>{sync();listaMaterialItens=[];renderListaMaterialItens()};$("lm-load-link").onclick=loadListaMateriaisVinculo;
 $("lm-add-topic").onclick=()=>{const n=prompt("Nome do tópico:");if(n?.trim()&&!listaMaterialTopicos.includes(n.trim())){listaMaterialTopicos.push(n.trim());renderListaMaterialItens()}};
 $("lm-add").onclick=()=>{const m=materiais.find(x=>String(x.id)===String($("lm-material").value));if(!m)return toast("Selecione um material.");listaMaterialItens.push({material_id:m.id,codigo:m.codigo,descricao:m.nome,categoria:m.categoria,unidade:m.unidade||"un",quantidade:Number($("lm-qtd").value)||1,valor_unitario:Number(m.valor_venda??m.preco_venda??m.valor??0),observacoes:$("lm-item-obs").value.trim(),topico:listaMaterialTopicos[0]||"Geral"});renderListaMaterialItens()};
 $("lista-material-form").onsubmit=e=>saveListaMaterial(e,id);renderListaMaterialItens();enhanceSearchableSelect($("lm-material"));
}
async function loadListaMateriaisVinculo(){
 const t=$("lm-tipo").value;let table="",fk="",id="";
 if(t==="orcamento"){table="orcamento_itens";fk="orcamento_id";id=$("lm-orc").value}
 else if(t==="ordem_servico"){table="ordem_servico_itens";fk="ordem_servico_id";id=$("lm-os").value}
 else return toast("Selecione um orçamento ou uma ordem de serviço.");
 if(!id)return toast("Selecione o documento de origem.");
 const {data,error}=await sb.from(table).select("*").eq(fk,id);if(error)return toast(error.message);
 const mats=(data||[]).filter(i=>i.material_id||i.tipo==="material");
 listaMaterialItens=mats.map(i=>{const m=materiais.find(x=>String(x.id)===String(i.material_id));return {material_id:i.material_id||m?.id||null,codigo:m?.codigo||i.codigo||"",descricao:m?.nome||i.descricao||"Material",categoria:m?.categoria||i.categoria||"",unidade:m?.unidade||i.unidade||"un",quantidade:Number(i.quantidade)||1,valor_unitario:0,observacoes:i.observacoes||"",topico:"Geral"}});
 listaMaterialTopicos=["Geral"];renderListaMaterialItens();toast(listaMaterialItens.length+" material(is) carregado(s). Os valores ficarão ocultos.");
}
async function saveListaMaterial(e,id){
 e.preventDefault();if(!listaMaterialItens.length)return toast("Adicione ou carregue pelo menos um material.");
 const tipo=$("lm-tipo").value;
 if(tipo==="orcamento"&&!$("lm-orc").value)return toast("Selecione o orçamento que deseja vincular.");
 if(tipo==="ordem_servico"&&!$("lm-os").value)return toast("Selecione a ordem de serviço que deseja vincular.");
 const show=tipo==="sem_vinculo"&&!!$("lm-exibir-valores")?.checked;
 const header={nome:$("lm-nome").value.trim(),data_lista:$("lm-data").value,cliente_id:$("lm-cliente").value||null,responsavel_emissao:$("lm-responsavel").value.trim()||null,tipo_vinculo:tipo,orcamento_id:tipo==="orcamento"?$("lm-orc").value||null:null,ordem_servico_id:tipo==="ordem_servico"?$("lm-os").value||null:null,recibo_id:null,exibir_valores:show,total:show?listaMaterialItens.reduce((s,i)=>s+Number(i.quantidade||0)*Number(i.valor_unitario||0),0):0,observacoes:$("lm-obs").value.trim()||null,topicos:listaMaterialTopicos,updated_at:new Date().toISOString()};
 let lid=id;
 if(id){const r=await sb.from("listas_materiais").update(header).eq("id",id);if(r.error)return toast(r.error.message);const d=await sb.from("lista_materiais_itens").delete().eq("lista_id",id);if(d.error)return toast(d.error.message)}
 else{const r=await sb.from("listas_materiais").insert(header).select().single();if(r.error)return toast(r.error.message);lid=r.data.id}
 const payload=listaMaterialItens.map((i,n)=>({lista_id:lid,material_id:i.material_id||null,codigo:i.codigo||null,descricao:i.descricao,categoria:i.categoria||null,unidade:i.unidade||"un",quantidade:Number(i.quantidade),valor_unitario:show?Number(i.valor_unitario||0):0,observacoes:i.observacoes||null,ordem:n,topico:i.topico||"Geral"}));
 const ins=await sb.from("lista_materiais_itens").insert(payload);if(ins.error)return toast("Erro ao salvar itens: "+ins.error.message);
 closeModal();await loadListasMateriais();renderListasMateriais();toast("Lista de materiais salva.");
}
async function viewListaMaterial(id){
 const x=await getListaMaterial(id);if(!x)return;const l=x.lista,show=l.tipo_vinculo==="sem_vinculo"&&!!l.exibir_valores;
 const vinc=l.tipo_vinculo==="orcamento"?"Orçamento "+esc(l.orcamentos?.numero||""):l.tipo_vinculo==="ordem_servico"?"OS "+esc(l.ordens_servico?.numero||""):"Manual";
 const rows=x.itens.map(i=>'<tr><td>'+esc(i.codigo||"-")+'</td><td><b>'+richDisplay(i.descricao)+'</b>'+(i.observacoes?'<small>'+richDisplay(i.observacoes)+'</small>':"")+'</td><td>'+esc(i.unidade||"")+'</td><td>'+Number(i.quantidade).toLocaleString("pt-BR")+'</td>'+(show?'<td>'+money(i.valor_unitario)+'</td><td>'+money(Number(i.quantidade)*Number(i.valor_unitario))+'</td>':"")+'</tr>').join("");
 openModal(l.nome,'<div class="form-grid"><p><b>Data:</b> '+new Date(l.data_lista+"T12:00:00").toLocaleDateString("pt-BR")+'</p><p><b>Cliente:</b> '+esc(l.clientes?.nome||"-")+'</p><p><b>Responsável:</b> '+esc(l.responsavel_emissao||"-")+'</p><p><b>Origem:</b> '+vinc+'</p></div><p>'+esc(l.observacoes||"")+'</p><div class="table-wrap"><table><thead><tr><th>Código</th><th>Material / observações</th><th>UN</th><th>Qtd.</th>'+(show?"<th>Unitário</th><th>Total</th>":"")+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+(show?'<p class="total">Total geral: '+money(l.total)+'</p>':"")+'<div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button><button class="btn primary" onclick="printListaMaterial(\''+id+'\')">PDF / Imprimir</button></div>');
}
async function printListaMaterial(id){
 const x=await getListaMaterial(id);if(!x)return;const l=x.lista,show=l.tipo_vinculo==="sem_vinculo"&&!!l.exibir_valores,topics=l.topicos?.length?l.topicos:[...new Set(x.itens.map(i=>i.topico||"Geral"))],w=window.open("","_blank");if(!w)return toast("Permita pop-ups para gerar o PDF.");
 const grid=show?"1fr 78px 82px 82px":"1fr 125px",extra=show?'<span>Unitário</span><span>Total</span>':"";
 w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(l.nome)+'</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:10px Arial;color:#172033;margin:0}.doc{max-width:190mm;margin:auto}.info{display:grid;grid-template-columns:2fr 1fr 1fr;gap:7px;margin:10px 0}.info div{border:1px solid #e4e9f2;padding:7px;background:#f8fafc}.info small{display:block;color:#667085;text-transform:uppercase;font-size:7.5px}.topic{margin:12px 0}.topic h2{font-size:11px;text-transform:uppercase;color:#344054;background:#f2f5fa;padding:6px 8px;margin:0}.table{border:1px solid #d0d5dd}.thead,.row{display:grid;grid-template-columns:'+grid+'}.thead{font-size:8px;text-transform:uppercase;text-align:center;font-weight:bold;border-bottom:1px solid #98a2b3}.thead span{padding:5px}.row{min-height:38px;border-bottom:1px solid #e4e7ec}.mat{padding:7px 9px}.mat b{display:block}.mat small{display:block;font-size:8.5px;margin-top:3px}.qty,.price{display:flex;align-items:center;justify-content:center;padding:7px;border-left:1px solid #d0d5dd}.price{justify-content:flex-end}.total{text-align:right;font-size:15px;font-weight:bold}.notes{margin-top:12px;border-top:1px solid #e4e9f2;padding-top:7px}.footer{margin-top:16px;padding-top:7px;border-top:1px solid #e4e9f2;color:#98a2b3;font-size:7.5px;display:flex;justify-content:space-between}</style></head><body><div class="doc">'+printBrandHeader(l.nome,"Lista de Materiais")+clientePDFHTML(l.clientes)+'<div class="info"><div><small>Cliente</small><b>'+esc(l.clientes?.nome||"-")+'</b></div><div><small>Data</small><b>'+new Date(l.data_lista+"T12:00:00").toLocaleDateString("pt-BR")+'</b></div><div><small>Responsável</small><b>'+esc(l.responsavel_emissao||"-")+'</b></div></div>'+topics.map(t=>{const its=x.itens.filter(i=>(i.topico||"Geral")===t);return its.length?'<section class="topic"><h2>'+esc(t)+'</h2><div class="table"><div class="thead"><span>Material / observações</span><span>Quantidade</span>'+extra+'</div>'+its.map(i=>'<div class="row"><div class="mat"><b>'+richDisplay(i.descricao)+'</b>'+(i.observacoes?'<small>'+richDisplay(i.observacoes)+'</small>':"")+'</div><div class="qty">'+Number(i.quantidade).toLocaleString("pt-BR")+' '+esc(i.unidade||"")+'</div>'+(show?'<div class="price">'+money(i.valor_unitario)+'</div><div class="price">'+money(Number(i.quantidade)*Number(i.valor_unitario))+'</div>':"")+'</div>').join("")+'</div></section>':""}).join("")+(show?'<p class="total">Total geral: '+money(l.total)+'</p>':"")+(l.observacoes?'<div class="notes"><b>Observações:</b> '+esc(l.observacoes)+'</div>':"")+'<div class="footer"><span>'+esc(empresa?.rodape_documentos||"Documento emitido pelo Core Orça")+'</span><span>Emitido em '+new Date().toLocaleString("pt-BR")+'</span></div></div><script>onload=()=>setTimeout(()=>print(),350)<\/script></body></html>');w.document.close();
}



/* V081.2 — classifica ações por rótulo real, inclusive botões criados depois da renderização. */
(function coreOrcaSemanticActionButtons(){
  function classify(root){
    const buttons=[];
    if(root instanceof Element && root.matches('button')) buttons.push(root);
    if(root.querySelectorAll) buttons.push(...root.querySelectorAll('button'));
    for(const button of buttons){
      const label=(button.getAttribute('aria-label')||button.getAttribute('title')||button.innerText||button.textContent||'')
        .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
      if(/^(excluir|excluir\b|remover|remover\b|deletar|deletar\b|apagar|apagar\b)/.test(label)){
        button.classList.add('core-action-delete');
        button.classList.remove('core-action-save');
      } else if(/^(salvar|salvar\b|save\b|registrar|registrar\b|gravar|gravar\b)/.test(label)){
        button.classList.add('core-action-save');
        button.classList.remove('core-action-delete');
      }
    }
  }
  function start(){
    classify(document);
    if(!document.body || !window.MutationObserver) return;
    const observer=new MutationObserver(records=>{
      for(const record of records) for(const node of record.addedNodes)
        if(node.nodeType===1) classify(node);
    });
    observer.observe(document.body,{childList:true,subtree:true});
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();


/* V085 — classificação semântica automática de ações, inclusive conteúdo dinâmico. */
(function bindSemanticActionButtons(){
  const RE_DELETE = /\b(excluir|deletar|remover|apagar|inativar|desativar|arquivar|estornar)\b/i;
  const RE_SAVE = /\b(salvar|atualizar|gravar|registrar|confirmar|reativar|ativar)\b/i;

  function classifyButton(button){
    if (!(button instanceof HTMLButtonElement)) return;
    if (button.id === 'theme-toggle' || button.closest('.sidebar nav')) return;

    const label = [
      button.textContent,
      button.getAttribute('aria-label'),
      button.getAttribute('title'),
      button.dataset?.action,
      button.id
    ].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

    if (RE_DELETE.test(label)) {
      button.classList.remove('core-action-save');
      button.classList.add('core-action-delete');
    } else if (RE_SAVE.test(label)) {
      button.classList.remove('core-action-delete');
      button.classList.add('core-action-save');
    }
  }

  function scanAll(root){
    if (!root) return;
    if (root instanceof HTMLButtonElement) classifyButton(root);
    if (root.querySelectorAll) root.querySelectorAll('button').forEach(classifyButton);
  }

  function start(){
    scanAll(document);
    if (!document.documentElement || !window.MutationObserver) return;
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) scanAll(node);
        }
      }
    });
    observer.observe(document.documentElement, {childList:true, subtree:true});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, {once:true});
  } else {
    start();
  }
})();
