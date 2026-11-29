/* V059.12.03 — preparação fiscal assistida */
let fiscalRows=[];
const fiscalSources=()=>({orcamento:orcamentos,recibo:recibos,os:ordens,lista:listasMateriais});
const fiscalLabels={orcamento:'Orçamento',recibo:'Recibo',os:'OS',lista:'Lista de materiais'};
function fiscalDiagnostic(d){
  if(!d)return;
  const el=$('fiscal-cert-diagnostic');if(!el)return;
  const fmt=v=>v?new Date(v).toLocaleString('pt-BR',{timeZone:'UTC'})+' UTC':'Não interpretada';
  const lines=['Diagnóstico V'+d.versao,'Relógio do servidor: '+fmt(d.servidor),'Certificados no PFX: '+d.total+' | Correspondentes à chave: '+d.correspondentes];
  for(const c of d.candidatos||[])lines.push('Série '+c.serial+(c.ca?' (autoridade certificadora)':' (titular)')+' — início: '+fmt(c.inicio)+' | vencimento: '+fmt(c.fim));
  if(d.selecionado)lines.push('Selecionado: série '+d.selecionado.serial+' — vigente até '+fmt(d.selecionado.fim));
  el.textContent=lines.join('\n');el.hidden=false;
}
async function fiscalCall(action,body={}){
  const {data,error}=await sb.functions.invoke('core-orca-fiscal',{body:{action,...body}});
  if(error){
    const ctx=error.context;
    const status=ctx?.status;
    let detail='';
    if(typeof ctx?.json==='function'){
      try{const payload=await ctx.json();if(action==='cert-import')fiscalDiagnostic(payload?.diagnostico);if(typeof payload?.error==='string')detail=payload.error+(typeof payload.code==='string'?' ['+payload.code+']':'');}catch{}
    }
    const fallback={400:'Dados inválidos. Confira os campos e o certificado.',401:'Sessão inválida. Entre novamente.',403:'Sem permissão para esta operação.',404:'Função fiscal ou registro não encontrado.',429:'Muitas solicitações. Tente novamente.',500:'Falha interna na operação fiscal.',503:'Serviço fiscal indisponível ou chave de criptografia não configurada.'};
    throw Error((detail||fallback[status]||'Não foi possível comunicar com o serviço fiscal.')+(status?' (HTTP '+status+')':''));
  }
  if(data?.error)throw Error(data.error);
  if(action==='cert-import')fiscalDiagnostic(data?.diagnostico);
  return data;
}
let fiscalQueueStatus=new Map(), fiscalQueueReady=false, fiscalLoadEpoch=0;
async function fiscalLoad(){const epoch=++fiscalLoadEpoch;const identity=window.coreOrcaNfseContext?.()?.identity;const current=()=>epoch===fiscalLoadEpoch&&window.coreOrcaNfseContext?.()?.identity===identity;fiscalRows=[];fiscalQueueStatus=new Map();fiscalQueueReady=false;fiscalRender();try{const {data,error}=await sb.from('fiscal_notas').select('*').order('programada_para',{ascending:false});if(error)throw error;if(!current())return;fiscalRows=data||[];fiscalRender();if(currentUserProfile?.tipo==='gerente'){const map=new Map();for(let i=0;i<fiscalRows.length;i+=100){const {filas}=await fiscalCall('dps-queue-status',{ids:fiscalRows.slice(i,i+100).map(r=>r.id)});for(const row of filas)map.set(row.nota_id,row);}if(!current())return;fiscalQueueStatus=map;fiscalQueueReady=true;fiscalRender();}}catch(e){if(current())toast('Não foi possível atualizar a fila: '+e.message)}}
function fiscalRender(){const q=$('fiscal-busca').value; $('fiscal-rows').innerHTML=fiscalRows.filter(r=>smartSearch(r,q)).map(r=>`<tr><td>${esc(new Date(r.programada_para).toLocaleString('pt-BR'))}</td><td>${esc(fiscalLabels[r.origem_tipo]||r.origem_tipo)} ${esc(r.origem_numero)}</td><td>${esc(r.cliente)}</td><td>${money(r.valor)}</td><td>${esc(r.status)}${fiscalQueueStatus.has(r.id)?'<br>'+esc('DPS '+fiscalQueueStatus.get(r.id).numero+' — '+fiscalQueueStatus.get(r.id).status+(fiscalQueueStatus.get(r.id).consulta_status?' | SEFIN: '+fiscalQueueStatus.get(r.id).consulta_status:'')+(fiscalQueueStatus.get(r.id).preflight_status?' | Pré-envio: '+fiscalQueueStatus.get(r.id).preflight_status:'')):''}</td><td>${esc(r.numero_nota||'—')}</td><td>${r.status==='aguardando_integracao'&&currentUserProfile?.tipo==='gerente'?`${fiscalQueueReady&&! ["processando","assinada"].includes(fiscalQueueStatus.get(r.id)?.status)?`<button class="action-btn" onclick="fiscalCancelar('${r.id}')">Cancelar programação</button>`:""} <button class="action-btn" onclick="fiscalPrevia('${r.id}')">Conferir dados fiscais</button> <button class="action-btn" onclick="fiscalPreparacao1203('${r.id}')">Preparar emissão</button> <button class="action-btn" onclick="fiscalPrevia1204('${r.id}')">Prévia multirregime</button> ${fiscalQueueReady&&!fiscalQueueStatus.has(r.id)?`<button class="action-btn" onclick="fiscalDpsDraft('${r.id}')">Gerar DPS e enfileirar</button>`:""} <button class="action-btn" onclick="fiscalLoad()">Atualizar status</button> ${fiscalQueueStatus.get(r.id)?.status==="assinada"?`<button class="action-btn" onclick="fiscalFila('${r.id}')">Baixar DPS assinada</button> <button class="action-btn" onclick="fiscalConsultaSefin('${r.id}')">Consultar DPS na SEFIN</button> <button class="action-btn" onclick="fiscalPreflight('${r.id}')">Revisar pré-envio</button> <button class="action-btn" onclick="fiscalRevisaoTributaria('${r.id}')">Revisão tributária</button> <button class="action-btn" onclick="fiscalNotaV1200('${r.id}')">NFS-e vinculada</button> <button class="action-btn" onclick="fiscalAutorizar1201('${r.id}')">Autorizar homologação</button>`:""}`:r.status==='cancelada'&&currentUserProfile?.tipo==='gerente'&&fiscalQueueReady&&!fiscalQueueStatus.has(r.id)&&!r.numero_nota?`<button class="action-btn" onclick="fiscalExcluirCancelada('${r.id}')">Excluir programação</button>`:''}</td></tr>`).join('')||'<tr><td colspan="7">Nenhuma programação registrada.</td></tr>'}
function fiscalSelect(includeList=false){return Object.entries(fiscalSources()).filter(([k])=>includeList||k!=='lista').map(([k,rows])=>`<optgroup label="${fiscalLabels[k]}">${rows.map(r=>`<option value="${k}:${esc(r.id)}">${esc(r.numero||r.nome||r.id)} — ${esc(r.clientes?.nome||'')}</option>`).join('')}</optgroup>`).join('')}
function fiscalNova(){if(currentUserProfile?.tipo!=='gerente')return toast('Somente gerente pode programar.');openModal('Programar nota fiscal',`<form id="fiscal-new"><p class="muted">Registro preparatório: não será enviado à Receita até a integração ser habilitada.</p><label>Documento<select id="fiscal-source" required>${fiscalSelect()}</select></label><label>Data e hora local<input id="fiscal-date" type="datetime-local" required></label><label>Descrição do serviço<textarea id="fiscal-desc" required></textarea></label><div class="modal-actions"><button class="btn primary">Salvar programação</button></div></form>`);$('fiscal-new').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const [tipo,id]=$('fiscal-source').value.split(':');await fiscalCall('schedule',{tipo,id,programada_para:new Date($('fiscal-date').value).toISOString(),descricao:$('fiscal-desc').value});closeModal();await fiscalLoad();toast('Programação registrada, sem transmissão fiscal.')}catch(e){toast(e.message)}finally{b.disabled=false}}}
async function fiscalCancelar(id){if(!confirm('Cancelar somente a programação interna?'))return;try{await fiscalCall('cancel',{id});await fiscalLoad()}catch(e){toast(e.message)}}
async function fiscalCertStatus(){try{const r=await fiscalCall('cert-status');$('fiscal-cert-status').textContent=r.certificado?'Certificado armazenado: '+r.certificado.nome+' — validade '+r.certificado.validade:'Nenhum certificado importado.'}catch(e){$('fiscal-cert-status').textContent=e.message}}
function fiscalBase64(file){return file.arrayBuffer().then(b=>{let s='';for(const x of new Uint8Array(b))s+=String.fromCharCode(x);return btoa(s)})}
function fiscalAssinar(){if(currentUserProfile?.tipo!=='gerente')return toast('Somente gerente.');openModal('Assinatura digital',`<form id="fiscal-sign"><p>Selecione o PDF final exportado do documento. A assinatura PAdES ainda depende do serviço de assinatura.</p><label>Documento<select id="fiscal-sign-source" required>${fiscalSelect(true)}</select></label><label>PDF<input type="file" id="fiscal-sign-file" accept="application/pdf" required></label><div class="modal-actions"><button class="btn primary">Verificar disponibilidade</button></div></form>`);$('fiscal-sign').onsubmit=async e=>{e.preventDefault();toast('Assinatura PAdES indisponível nesta versão; nenhum arquivo foi assinado.')}}
document.addEventListener('DOMContentLoaded',()=>{document.querySelector('[data-config-tab="certificado"]').addEventListener('click',fiscalCertStatus);$('fiscal-cert-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{$('fiscal-cert-diagnostic').hidden=true;$('fiscal-cert-diagnostic').textContent='';const f=$('fiscal-cert-file').files[0];if(!f||f.size>1048576)throw Error('Arquivo inválido ou maior que 1 MB.');await fiscalCall('cert-import',{nome:f.name,pfx:await fiscalBase64(f),senha:$('fiscal-cert-password').value});toast('Certificado importado.');await fiscalCertStatus()}catch(e){toast(e.message)}finally{$('fiscal-cert-password').value='';$('fiscal-cert-file').value='';b.disabled=false}}});

const fiscalUFs='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RO RR RS SC SE SP TO'.split(' ');
let fiscalCityRequest=0;
async function fiscalCities(uf,selected=''){const seq=++fiscalCityRequest;const el=$('fiscal-municipio');el.innerHTML='<option value="">Carregando...</option>';try{const r=await fetch('https://servicodados.ibge.gov.br/api/v1/localidades/estados/'+encodeURIComponent(uf)+'/municipios?orderBy=nome');if(!r.ok)throw Error('IBGE indisponível');const cities=await r.json();if(seq!==fiscalCityRequest)return;el.innerHTML='<option value="">Selecione</option>'+cities.map(c=>`<option value="${Number(c.id)}">${esc(c.nome)}</option>`).join('');el.value=selected}catch(e){if(seq===fiscalCityRequest)el.innerHTML='<option value="">Falha ao consultar IBGE</option>';}}
async function fiscalConfigLoad(){try{const {config:c}=await fiscalCall('config-get');$('fiscal-uf').value=c?.uf||'SC';await fiscalCities($('fiscal-uf').value,c?.municipio||'');$('fiscal-regime').value=c?.regime||'MEI';$('fiscal-im').value=c?.im||'';$('fiscal-ctn').value=c?.ctn||'';$('fiscal-ctm').value=c?.ctm||'';$('fiscal-amb').value=c?.ambiente||'restrita'}catch(e){toast(e.message)}}
document.addEventListener('DOMContentLoaded',()=>{$('fiscal-uf').innerHTML=fiscalUFs.map(u=>`<option>${u}</option>`).join('');$('fiscal-uf').onchange=()=>fiscalCities($('fiscal-uf').value);document.querySelector('[data-config-tab="certificado"]').addEventListener('click',fiscalConfigLoad);$('fiscal-config-form').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{await fiscalCall('config-save',{uf:$('fiscal-uf').value,municipio:$('fiscal-municipio').value,regime:$('fiscal-regime').value,im:$('fiscal-im').value,ctn:$('fiscal-ctn').value,ctm:$('fiscal-ctm').value,ambiente:$('fiscal-amb').value});toast('Dados fiscais salvos. Emissão ainda bloqueada; teste a conexão fiscal.')}catch(e){toast(e.message)}finally{e.submitter.disabled=false}}});

async function fiscalTestMTLS(){const el=$('fiscal-mtls-result'),btn=$('fiscal-mtls-test');btn.disabled=true;el.textContent='Executando testes de rede (até 35 segundos)...';try{const r=await fiscalCall('test-mtls');el.style.whiteSpace='pre-wrap';el.textContent=['Diagnóstico V058.4',...(r.diagnostico||[]).map(x=>x.etapa+' — '+x.status.toUpperCase()+': '+x.detalhe),r.mensagem].join('\n')}catch(e){el.textContent=e.message}finally{btn.disabled=false}}

// V059.11.30 — ponte de consulta somente leitura, sem expor credenciais.
window.coreOrcaNfseContext = () => {
  if (!currentSession?.user?.id || !currentUserProfile?.empresa_id || currentUserProfile.tipo !== 'gerente' || currentUserProfile.is_platform_admin || !commercialModuleEnabled('notas_fiscais') || currentPage !== 'notas-fiscais' || $('app').classList.contains('hidden')) return null;
  return {client: sb, identity: JSON.stringify([currentSession.user.id,currentUserProfile.empresa_id])};
};

// V059.11.34 — consulta preparatória, sem emissão.
async function fiscalPrevia(id){
 const context=window.coreOrcaNfseContext?.();if(!context)return;
 try{const {previa:p}=await fiscalCall('nfse-preview',{id});
 if(window.coreOrcaNfseContext?.()?.identity!==context.identity)return;
 const campos=[['Documento',p.documento],['Emissor',p.emissor],['CNPJ',p.cnpj],['Município IBGE',p.municipio],['Regime',p.regime],['Código nacional',p.ctn],['Código municipal',p.ctm],['Tomador',p.tomador],['CPF/CNPJ do tomador',p.tomador_documento],['Tipo de pessoa',p.tomador_tipo],['Ambiente configurado',p.ambiente],['Valor',p.valor==null?'—':money(p.valor)],['Descrição',p.descricao]];
 openModal('Conferência fiscal — homologação', '<p>Prévia de dados. Nenhuma DPS gerada ou transmitida.</p>'+campos.map(([k,v])=>'<p><strong>'+esc(k)+':</strong> '+esc(String(v??'—'))+'</p>').join('')+'<p>'+esc(p.pendencias.length?p.pendencias.join('; '):'Conferências básicas concluídas. Dados tributários completos ainda pendentes.')+'</p>');
 }catch(e){if(window.coreOrcaNfseContext?.()?.identity===context.identity)toast(e.message)}
}

async function fiscalDpsDraft(id){
 const context=window.coreOrcaNfseContext?.();if(!context)return;
 try{const {config}=await fiscalCall('config-get');if(window.coreOrcaNfseContext?.()?.identity!==context.identity)return;if(!config||config.ambiente!=='restrita'||config.regime!=='MEI'||config.ctn==='010301'||!/^\d{6}$/.test(config.ctn)){return fiscalPreparacao1203(id);}}catch(e){return toast(e.message)}
 const localPrestacao=prompt('Código IBGE de 7 dígitos do município da prestação do serviço:');if(localPrestacao===null)return;
 if(!/^\d{7}$/.test(localPrestacao)){toast('Código IBGE inválido');return;}
 const competencia=prompt('Data de competência (AAAA-MM-DD):');if(!competencia)return;
 if(!confirm('Confirma com o responsável fiscal: MEI, serviço tributável, sem retenção de ISS, sem destinatário distinto, sem regime especial e classificação correta? Apenas prévia interna sem validade fiscal.'))return;
 try{const r=await fiscalCall('dps-draft',{id,localPrestacao,competencia,tributacao:"mei_tributavel_sem_retencao",confirmarTributacao:true});if(window.coreOrcaNfseContext?.()?.identity!==context.identity)return;
 if(r.rascunho!==true||r.transmissao!==false||typeof r.xml!=='string')throw Error('Retorno inesperado');
 const url=URL.createObjectURL(new Blob([r.xml],{type:'application/xml'}));const a=document.createElement('a');a.href=url;a.download='previa-dps-'+r.numero+'.xml';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('DPS enfileirada. Nenhuma transmissão realizada.');await fiscalLoad();
 }catch(e){if(window.coreOrcaNfseContext?.()?.identity===context.identity)toast(e.message)}
}

async function fiscalFila(id){
 const context=window.coreOrcaNfseContext?.();if(!context)return;
 try{const {fila}=await fiscalCall('dps-queue-get',{id});if(window.coreOrcaNfseContext?.()?.identity!==context.identity)return;
 if(!fila)return toast('Nenhuma DPS na fila.');if(fila.status!=='assinada')return toast('Status da assinatura: '+fila.status);
 if(typeof fila.xml_assinado!=='string')throw Error('XML indisponível');
 const url=URL.createObjectURL(new Blob([fila.xml_assinado],{type:'application/xml'}));const a=document.createElement('a');a.href=url;a.download='dps-assinada-'+fila.numero+'.xml';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('DPS assinada baixada. Sem transmissão.');
 }catch(e){if(window.coreOrcaNfseContext?.()?.identity===context.identity)toast(e.message)}
}

const fiscalDeletingV40=new Set();
async function fiscalExcluirCancelada(id){
 const row=fiscalRows.find(r=>r.id===id);
 if(currentUserProfile?.tipo!=='gerente'||!fiscalQueueReady||row?.status!=='cancelada'||row.numero_nota||fiscalQueueStatus.has(id)||fiscalDeletingV40.has(id))return;
 const identity=window.coreOrcaNfseContext?.()?.identity;
 if(!confirm('Excluir definitivamente esta programação cancelada? O documento original será preservado.'))return;
 if(window.coreOrcaNfseContext?.()?.identity!==identity)return;
 fiscalDeletingV40.add(id);
 try{await fiscalCall('delete-cancelled',{id});if(window.coreOrcaNfseContext?.()?.identity===identity){await fiscalLoad();toast('Programação excluída.')}}catch(e){toast(e.message)}finally{fiscalDeletingV40.delete(id)}
}

async function fiscalConsultaSefin(id){try{await fiscalCall('dps-consulta-solicitar',{id});toast('Consulta solicitada. Execute Fiscal - Consultar DPS no GitHub Actions.');await fiscalLoad()}catch(e){toast(e.message)}}

async function fiscalPreflight(id){if(!confirm("Solicitar revisão fiscal e criptográfica em homologação? Nenhuma DPS será transmitida."))return;try{await fiscalCall("dps-preflight-solicitar",{id});toast("Validação solicitada. Execute Fiscal - Validar pre-envio no GitHub Actions.");await fiscalLoad()}catch(e){toast(e.message)}}

async function fiscalRevisaoTributaria(id){
 const ctx=window.coreOrcaNfseContext?.();if(!ctx)return;
 const current=()=>window.coreOrcaNfseContext?.()?.identity===ctx.identity;
 try{const {revisao:r}=await fiscalCall('dps-revisao-tributaria',{id});if(!current())return;
 openModal('Revisão tributária — homologação',`<p>DPS ${esc(String(r.numero))} | ${esc(fiscalLabels[r.origem_tipo]||r.origem_tipo)} | ${money(r.valor)}</p><p>Código XML: ${esc(String(r.codigo))} — Regime XML: ${esc(String(r.regime))} — Município: ${esc(String(r.municipio))}</p><p>Configuração atual: ${esc(String(r.config.ctn))} / ${esc(String(r.config.regime))}</p><ul>${r.pendencias.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul><p>Nenhuma transmissão será autorizada. Para corrigir a classificação, salve os dados fiscais na configuração da empresa antes de gerar outra DPS.</p><form id="rev47"><label>Referência da revisão (sem dados sensíveis)<input id="rev47ref" required minlength="5" maxlength="500" style="width:100%"></label><p><button type="submit" class="action-btn">Registrar revisão</button></p></form><hr><p>Substituição: arquiva a DPS anterior sem apagar o histórico. Disponível somente após consulta negativa recente à SEFIN e sem processamento pendente.</p><label><input type="checkbox" id="rev47confirm"> Confirmo que a DPS nunca foi transmitida e que desejo gerar uma nova após corrigir a configuração.</label><p><button type="button" class="action-btn" id="rev47replace">Arquivar DPS para correção</button></p>`);
 $('rev47').onsubmit=async e=>{e.preventDefault();if(!current())return;const btn=e.submitter;btn.disabled=true;try{await fiscalCall('dps-revisao-tributaria',{id,registrar:true,confirmacao:'REVISAO REGISTRADA',referencia:$('rev47ref').value});if(current()){toast('Revisão registrada, sem autorização.');closeModal();await fiscalLoad()}}catch(e){if(current())toast(e.message)}finally{btn.disabled=false}};
 $('rev47replace').onclick=async()=>{if(!current()||!$('rev47confirm').checked)return toast('Confirme a substituição.');const btn=$('rev47replace');btn.disabled=true;try{await fiscalCall('dps-arquivar-v47',{id,confirmacao:'NUNCA TRANSMITIDA'});if(current()){closeModal();toast('DPS arquivada. Corrija a configuração e gere uma nova DPS.');await fiscalLoad()}}catch(e){if(current())toast(e.message)}finally{btn.disabled=false}};
 }catch(e){if(current())toast(e.message)}
}

async function fiscalNotaV1200(id){const identity=window.coreOrcaNfseContext?.()?.identity;try{const {vinculo}=await fiscalCall('nfse-origem-v1200',{id});if(window.coreOrcaNfseContext?.()?.identity!==identity)return;if(!vinculo)return toast('Nenhuma NFS-e autorizada vinculada.');const {nota}=await fiscalCall('nfse-xml',{chave:vinculo.chave});if(window.coreOrcaNfseContext?.()?.identity!==identity)return;if(nota?.ambiente!==2||nota.chave!==vinculo.chave||typeof nota.xml!=='string')throw Error('XML inválido');const u=URL.createObjectURL(new Blob([nota.xml],{type:'application/xml'}));const a=document.createElement('a');a.href=u;a.download='NFSe-homologacao-'+vinculo.chave+'.xml';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}catch(e){toast(e.message)}}

async function fiscalAutorizar1201(id){
 const ctx=window.coreOrcaNfseContext?.();if(!ctx)return;
 const current=()=>window.coreOrcaNfseContext?.()?.identity===ctx.identity;
 try{const r=await fiscalCall('autorizar-homolog-check-v1202',{id});if(!current())return;
 const blocked=r.pendencias.length>0;
 openModal('Autorização fiscal — somente homologação',`<p>DPS ${esc(String(r.numero))} | ${esc(fiscalLabels[r.origem]||r.origem)} | ${money(r.valor)}</p><p>Código: ${esc(String(r.codigo))} | Regime: ${esc(String(r.regime))} | Município: ${esc(String(r.municipio))} | Ambiente: ${esc(String(r.ambiente))}</p><p><strong>${blocked?'Pendências que impedem autorização':'Verificações preliminares concluídas'}</strong></p>${blocked?'<ul>'+r.pendencias.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':''}<p>Somente teste, sem valor fiscal. Não registre aprovação fictícia.</p>${blocked?`<p><button type="button" class="action-btn" id="prep1203">Ver plano de correção</button></p>`:''}<form id="auth1202"><label>Referência da aprovação fiscal (10 a 500 caracteres)<input id="auth1202ref" required minlength="10" maxlength="500" style="width:100%" ${blocked?'disabled':''}></label><p><label><input type="checkbox" id="auth1202confirm" required ${blocked?'disabled':''}> Confirmo que classificação, regime e incidência foram conferidos pelo responsável fiscal.</label></p><button class="action-btn" type="submit" ${blocked?'disabled':''}>Autorizar somente homologação</button></form>`);
 if(blocked)$('prep1203').onclick=()=>fiscalPreparacao1203(id);
 $('auth1202').onsubmit=async e=>{e.preventDefault();if(blocked||!current())return;const referencia=$('auth1202ref').value.trim();if(referencia.length<10||referencia.length>500||!$('auth1202confirm').checked)return toast('Informe referência válida e confirme a revisão fiscal.');const btn=e.submitter;btn.disabled=true;try{await fiscalCall('autorizar-homolog-v1201',{id,referencia,confirmacao:'AUTORIZO SOMENTE HOMOLOGACAO'});if(current()){closeModal();toast('Autorização registrada. Execute Fiscal - Emitir homologacao uma única vez.');await fiscalLoad()}}catch(e){if(current())toast(e.message)}finally{btn.disabled=false}};
 }catch(e){if(current())toast(e.message)}
}

async function fiscalPreparacao1203(id){
 const identity=window.coreOrcaNfseContext?.()?.identity;
 try{const r=await fiscalCall('preparacao-v1203',{id});if(window.coreOrcaNfseContext?.()?.identity!==identity)return;
 openModal('Preparação para emissão — V059.12.04',`<p>${esc(fiscalLabels[r.origem]||r.origem)} ${esc(r.documento)} | ${money(r.valor)}</p><p>Configuração: ${esc(r.codigo||'Não informado')} / ${esc(r.regime||'Não informado')} / ${esc(r.ambiente||'Não informado')}</p><ul>${r.pendencias.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul><h4>Classificação do serviço</h4><p>Engenharia e projetos elétricos: avaliar item 7.01 da LC 116. O código nacional de seis dígitos e eventual código municipal devem ser confirmados pelo responsável fiscal. 010301 corresponde a processamento de dados.</p><p>Regimes cadastráveis: MEI, Simples Nacional, Lucro Presumido e Lucro Real. O motor atual só gera DPS no perfil MEI validado; outros regimes exigem implementação e testes próprios.</p><h4>Sequência de liberação</h4><ol><li>Corrigir configuração fiscal da empresa.</li><li>Se houver DPS antiga, consultar SEFIN e arquivar somente se elegível.</li><li>Gerar e assinar nova DPS; consultar e revisar pré-envio.</li><li>Registrar revisão fiscal efetiva e autorizar homologação.</li><li>Validar retorno e vínculo com documento de origem.</li><li>Validar produção separadamente.</li></ol><p><strong>Produção bloqueada.</strong> Nenhuma transmissão é realizada por esta janela.</p>`);
 }catch(e){toast(e.message)}
}

async function fiscalPrevia1204(id){
 const identity=window.coreOrcaNfseContext?.()?.identity;if(!identity)return;
 const current=()=>window.coreOrcaNfseContext?.()?.identity===identity;
 try{const {config:c}=await fiscalCall('config-get');if(!current())return;
 if(!c||c.ambiente!=='restrita'||!/^\d{6}$/.test(c.ctn)||c.ctn==='010301')return toast('Corrija o código tributário e configure ambiente restrito antes da prévia.');
 const sn=c.regime==='SN',mei=c.regime==='MEI';
 openModal('Prévia tributária multirregime — V059.12.04',`<p>Regime: ${esc(c.regime)} | Código: ${esc(c.ctn)}. Operação tributável, sem regime especial, sem retenções federais. XML de estudo, não enfileirado.</p><form id="prev1204"><label>Município IBGE da prestação</label><input id="p1204mun" required pattern="[0-9]{7}"><label>Competência</label><input id="p1204date" type="date" required><label>Retenção ISS</label><select id="p1204ret"><option value="1">Não retido</option>${mei?'':'<option value="2">Retido pelo tomador</option>'}</select>${sn?'<label>Apuração SN</label><select id="p1204ap"><option value="">Selecione</option><option value="1">Federal e municipal pelo SN</option><option value="2">ISS fora do SN</option><option value="3">Federal e municipal fora do SN</option></select><label>Total aproximado SN (%)</label><input id="p1204sn" required type="number" min="0" max="100" step="0.01">':mei?'':['Fed','Est','Mun'].map((k,i)=>`<label>Total aproximado ${['federal','estadual','municipal'][i]} (%)</label><input id="p1204${k}" required type="number" min="0" max="100" step="0.01">`).join('')}<label><input id="p1204ok" type="checkbox" required> Dados conferidos pelo responsável fiscal para esta simulação.</label><button type="submit" class="action-btn">Baixar prévia XML</button></form>`);
 $('prev1204').onsubmit=async e=>{e.preventDefault();if(!current()||!$('p1204ok').checked)return;const btn=e.submitter;btn.disabled=true;try{const r=await fiscalCall('dps-draft',{id,somentePrevia:true,confirmarTributacao:true,localPrestacao:$('p1204mun').value,competencia:$('p1204date').value,retencao:$('p1204ret').value,apuracao:$('p1204ap')?.value,totalSN:$('p1204sn')?.value,totalFed:$('p1204Fed')?.value,totalEst:$('p1204Est')?.value,totalMun:$('p1204Mun')?.value});if(!current())return;if(r.isolada!==true||r.transmissao!==false||typeof r.xml!=='string')throw Error('Retorno inválido');const url=URL.createObjectURL(new Blob([r.xml],{type:'application/xml'}));const a=document.createElement('a');a.href=url;a.download='previa-multirregime-NAO-TRANSMITIR.xml';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Prévia baixada. Nenhuma fila ou transmissão criada.')}catch(e){if(current())toast(e.message)}finally{btn.disabled=false}};
 }catch(e){if(current())toast(e.message)}
}
