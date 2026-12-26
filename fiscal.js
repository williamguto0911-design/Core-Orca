/* V059.12.12 — emissão guiada */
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
function fiscalEtapa1209(r,q){
 if(r.numero_nota||q?.consulta_chave)return ['Nota localizada','Visualizar NFS-e','fiscalVisualizar1211'];
 if(r.status==='cancelada')return ['Programação cancelada','Excluir','fiscalExcluirCancelada'];
 if(r.status!=='aguardando_integracao')return [r.status,'Detalhes','fiscalDetalhes1209'];
 if(!fiscalQueueReady)return ['Carregando situação','Atualizar','fiscalLoad'];
 if(q?.envio_estado)return ['Autorização '+(q.envio_estado==='reservada'?'reservada — consultar resultado':'registrada — aguardando envio'),'Acompanhar','fiscalDetalhes1209'];
 if(!q)return ['Aguardando preparação','Emitir NFS-e','fiscalDpsDraft'];
 if(q.status!=='assinada')return ['Aguardando assinatura: '+q.status,'Acompanhar','fiscalDetalhes1209'];
 if(q.preflight_status!=='revisao_fiscal')return ['Validação técnica pendente','Continuar emissão',q.preflight_status==='pendente'?'fiscalDetalhes1209':'fiscalPreflight'];
 if(q.consulta_status!=='nao_localizada')return ['Consulta fiscal pendente','Continuar emissão',q.consulta_status==='pendente'?'fiscalDetalhes1209':'fiscalConsultaSefin'];
 return ['Revisão e autorização fiscal','Continuar emissão','fiscalRevisar1209'];
}
function fiscalRender(){const busca=$('fiscal-busca').value; $('fiscal-rows').innerHTML=fiscalRows.filter(r=>smartSearch(r,busca)).map(r=>{const q=fiscalQueueStatus.get(r.id),[status,label,fn]=fiscalEtapa1209(r,q);const id=String(r.id);const gerente=currentUserProfile?.tipo==='gerente'&&/^[0-9a-f-]{36}$/i.test(id);const allowed=gerente&&(r.status!=='cancelada'||(fiscalQueueReady&&!q&&!r.numero_nota));return `<tr><td>${esc(new Date(r.programada_para).toLocaleString('pt-BR'))}</td><td>${esc(fiscalLabels[r.origem_tipo]||r.origem_tipo)} ${esc(r.origem_numero)}</td><td>${esc(r.cliente)}</td><td>${money(r.valor)}</td><td>${esc(status)}</td><td>${esc(r.numero_nota||'—')}</td><td>${allowed?`<button class="action-btn" onclick="${fn}('${id}')">${esc(label)}</button> ${fn!=='fiscalDetalhes1209'?`<button class="action-btn" onclick="fiscalDetalhes1209('${id}')">Mais opções</button>`:''}`:''}</td></tr>`}).join('')||'<tr><td colspan="7">Nenhuma programação registrada.</td></tr>'}
function fiscalDetalhes1209(id){const r=fiscalRows.find(x=>x.id===id),q=fiscalQueueStatus.get(id);if(!r||currentUserProfile?.tipo!=='gerente'||!fiscalQueueReady)return;const [status]=fiscalEtapa1209(r,q);const button=(fn,label)=>`<button class="action-btn" onclick="${fn}('${id}')">${label}</button>`;const active=r.status==='aguardando_integracao';let hint=q?.envio_estado==='autorizada'?'Aguarde o processamento automático em homologação.':q?.envio_estado==='reservada'?'Não repita o envio. Consulte o resultado na SEFIN.':q?.status==='pendente'?'Aguarde a assinatura automática.':q?.preflight_status==='pendente'?'Aguarde a validação automática.':q?.consulta_status==='pendente'?'Aguarde a consulta automática.':'';openModal('Acompanhamento da NFS-e',`<p><strong>${esc(status)}</strong></p><p>${esc(hint)}</p><p>${q?esc('DPS '+q.numero+' | '+q.status+' | '+(q.consulta_status||'')+' | '+(q.preflight_status||'')):''}</p><button class="action-btn" onclick="closeModal();fiscalLoad()">Atualizar situação</button> ${r.numero_nota||q?.consulta_chave?button('fiscalVisualizar1211','Visualizar NFS-e'):''}<details><summary>Opções avançadas</summary>${active?button('fiscalPrevia','Conferir dados fiscais')+button('fiscalPreparacao1203','Pendências fiscais')+button('fiscalPrevia1204','Simular tributação'):''}${active&&q?.status==='assinada'?button('fiscalFila','Baixar DPS assinada')+button('fiscalConsultaSefin','Consultar SEFIN')+(!q.envio_estado?button('fiscalPreflight','Revisar pré-envio')+button('fiscalRevisaoTributaria','Revisão / correção')+button('fiscalAutorizar1201','Autorizar homologação'):''):''}${active&&!q?button('fiscalCancelar','Cancelar programação'):''}</details>`)}
async function fiscalRevisar1209(id){const identity=window.coreOrcaNfseContext?.()?.identity;try{const {revisao:r}=await fiscalCall('dps-revisao-tributaria',{id});if(window.coreOrcaNfseContext?.()?.identity!==identity)return;if(r.pendencias.length)return fiscalRevisaoTributaria(id);openModal('Confirmar emissão em homologação',`<p>Código ${esc(String(r.codigo))} | ${esc(String(r.config.regime))} | ${money(r.valor)}</p><p>Sem valor fiscal. Confirme somente após revisão efetiva.</p><form id="f1209confirm"><label>Referência da revisão fiscal<input id="f1209ref" required minlength="10" maxlength="500"></label><label><input id="f1209ok" type="checkbox" required> Confirmo classificação, regime e incidência e autorizo somente homologação.</label><button class="action-btn" type="submit">Confirmar emissão de teste</button></form>`);$('f1209confirm').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;if(btn.disabled||!$('f1209ok').checked||window.coreOrcaNfseContext?.()?.identity!==identity)return;const referencia=$('f1209ref').value.trim();if(referencia.length<10)return toast('Informe referência válida.');btn.disabled=true;try{await fiscalCall('dps-revisao-tributaria',{id,registrar:true,confirmacao:'REVISAO REGISTRADA',referencia});if(window.coreOrcaNfseContext?.()?.identity!==identity)return;await fiscalCall('autorizar-homolog-v1201',{id,referencia,confirmacao:'AUTORIZO SOMENTE HOMOLOGACAO'});if(window.coreOrcaNfseContext?.()?.identity===identity){closeModal();await fiscalLoad();toast('Autorização registrada. Aguarde o processamento automático em homologação.')}}catch(e){toast(e.message)}finally{btn.disabled=false}}}catch(e){toast(e.message)}}
function fiscalSelect(includeList=false){return Object.entries(fiscalSources()).filter(([k])=>includeList||k!=='lista').map(([k,rows])=>`<optgroup label="${fiscalLabels[k]}">${rows.map(r=>`<option value="${k}:${esc(r.id)}">${esc(r.numero||r.nome||r.id)} — ${esc(r.clientes?.nome||'')}</option>`).join('')}</optgroup>`).join('')}
function fiscalNova(){if(currentUserProfile?.tipo!=='gerente')return toast('Somente gerente pode programar.');openModal('Programar nota fiscal',`<form id="fiscal-new"><p class="muted">Registro preparatório: não será enviado à Receita até a integração ser habilitada.</p><label>Documento<select id="fiscal-source" required>${fiscalSelect()}</select></label><label>Data e hora local<input id="fiscal-date" type="datetime-local" required></label><label>Descrição do serviço<textarea id="fiscal-desc" required></textarea></label><div class="modal-actions"><button class="btn primary">Salvar programação</button></div></form>`);$('fiscal-new').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const [tipo,id]=$('fiscal-source').value.split(':');await fiscalCall('schedule',{tipo,id,programada_para:new Date($('fiscal-date').value).toISOString(),descricao:$('fiscal-desc').value});closeModal();await fiscalLoad();toast('Programação registrada, sem transmissão fiscal.')}catch(e){toast(e.message)}finally{b.disabled=false}}}
async function fiscalCancelar(id){if(!confirm('Cancelar somente a programação interna?'))return;try{await fiscalCall('cancel',{id});await fiscalLoad()}catch(e){toast(e.message)}}
async function fiscalCertStatus(){try{const r=await fiscalCall('cert-status');$('fiscal-cert-status').textContent=r.certificado?'Certificado armazenado: '+r.certificado.nome+' — validade '+r.certificado.validade:'Nenhum certificado importado.'}catch(e){$('fiscal-cert-status').textContent=e.message}}
function fiscalBase64(file){return file.arrayBuffer().then(b=>{let s='';for(const x of new Uint8Array(b))s+=String.fromCharCode(x);return btoa(s)})}
function fiscalAssinar(){if(currentUserProfile?.tipo!=='gerente')return toast('Somente gerente.');openModal('Assinatura digital',`<form id="fiscal-sign"><p>Selecione o PDF final exportado do documento. A assinatura PAdES ainda depende do serviço de assinatura.</p><label>Documento<select id="fiscal-sign-source" required>${fiscalSelect(true)}</select></label><label>PDF<input type="file" id="fiscal-sign-file" accept="application/pdf" required></label><div class="modal-actions"><button class="btn primary">Verificar disponibilidade</button></div></form>`);$('fiscal-sign').onsubmit=async e=>{e.preventDefault();toast('Assinatura PAdES indisponível nesta versão; nenhum arquivo foi assinado.')}}
document.addEventListener('DOMContentLoaded',()=>{document.querySelector('[data-config-tab="certificado"]').addEventListener('click',fiscalCertStatus);$('fiscal-cert-form').onsubmit=async e=>{e.preventDefault();if(currentUserProfile?.tipo!=='gerente'||companyModules?.notas_fiscais!==true)return toast('Módulo fiscal não liberado para este usuário ou empresa.');const b=e.submitter;b.disabled=true;try{$('fiscal-cert-diagnostic').hidden=true;$('fiscal-cert-diagnostic').textContent='';const f=$('fiscal-cert-file').files[0];if(!f||f.size>1048576)throw Error('Arquivo inválido ou maior que 1 MB.');await fiscalCall('cert-import',{nome:f.name,pfx:await fiscalBase64(f),senha:$('fiscal-cert-password').value});toast('Certificado importado.');await fiscalCertStatus()}catch(e){toast(e.message)}finally{$('fiscal-cert-password').value='';$('fiscal-cert-file').value='';b.disabled=false}}});

const fiscalUFs='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RO RR RS SC SE SP TO'.split(' ');
let fiscalCityRequest=0;
async function fiscalCities(uf,selected=''){const seq=++fiscalCityRequest;const el=$('fiscal-municipio');el.innerHTML='<option value="">Carregando...</option>';try{const r=await fetch('https://servicodados.ibge.gov.br/api/v1/localidades/estados/'+encodeURIComponent(uf)+'/municipios?orderBy=nome');if(!r.ok)throw Error('IBGE indisponível');const cities=await r.json();if(seq!==fiscalCityRequest)return;el.innerHTML='<option value="">Selecione</option>'+cities.map(c=>`<option value="${Number(c.id)}">${esc(c.nome)}</option>`).join('');el.value=selected}catch(e){if(seq===fiscalCityRequest)el.innerHTML='<option value="">Falha ao consultar IBGE</option>';}}
async function fiscalConfigLoad(){try{const {config:c}=await fiscalCall('config-get');$('fiscal-uf').value=c?.uf||'SC';await fiscalCities($('fiscal-uf').value,c?.municipio||'');$('fiscal-regime').value=c?.regime||'MEI';$('fiscal-im').value=c?.im||'';$('fiscal-ctn').value=c?.ctn||'';$('fiscal-ctm').value=c?.ctm||'';$('fiscal-amb').value=c?.ambiente||'restrita'}catch(e){toast(e.message)}}
document.addEventListener('DOMContentLoaded',()=>{$('fiscal-uf').innerHTML=fiscalUFs.map(u=>`<option>${u}</option>`).join('');$('fiscal-uf').onchange=()=>fiscalCities($('fiscal-uf').value);document.querySelector('[data-config-tab="certificado"]').addEventListener('click',fiscalConfigLoad);$('fiscal-config-form').onsubmit=async e=>{e.preventDefault();if(currentUserProfile?.tipo!=='gerente'||companyModules?.notas_fiscais!==true)return toast('Módulo fiscal não liberado para este usuário ou empresa.');e.submitter.disabled=true;try{await fiscalCall('config-save',{uf:$('fiscal-uf').value,municipio:$('fiscal-municipio').value,regime:$('fiscal-regime').value,im:$('fiscal-im').value,ctn:$('fiscal-ctn').value,ctm:$('fiscal-ctm').value,ambiente:$('fiscal-amb').value});toast('Dados fiscais salvos. Emissão ainda bloqueada; teste a conexão fiscal.')}catch(e){toast(e.message)}finally{e.submitter.disabled=false}}});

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

async function fiscalDpsDraft(id){return fiscalPrevia1204(id,true);}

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

async function fiscalConsultaSefin(id){try{await fiscalCall('dps-consulta-solicitar',{id});toast('Consulta solicitada. Aguarde a consulta automática.');await fiscalLoad()}catch(e){toast(e.message)}}

async function fiscalPreflight(id){if(!confirm("Solicitar revisão fiscal e criptográfica em homologação? Nenhuma DPS será transmitida."))return;try{await fiscalCall("dps-preflight-solicitar",{id});toast("Validação solicitada. Aguarde a validação automática.");await fiscalLoad()}catch(e){toast(e.message)}}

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
 $('auth1202').onsubmit=async e=>{e.preventDefault();if(blocked||!current())return;const referencia=$('auth1202ref').value.trim();if(referencia.length<10||referencia.length>500||!$('auth1202confirm').checked)return toast('Informe referência válida e confirme a revisão fiscal.');const btn=e.submitter;btn.disabled=true;try{await fiscalCall('autorizar-homolog-v1201',{id,referencia,confirmacao:'AUTORIZO SOMENTE HOMOLOGACAO'});if(current()){closeModal();toast('Autorização registrada. Aguarde o processamento automático em homologação.');await fiscalLoad()}}catch(e){if(current())toast(e.message)}finally{btn.disabled=false}};
 }catch(e){if(current())toast(e.message)}
}

async function fiscalPreparacao1203(id){
 const identity=window.coreOrcaNfseContext?.()?.identity;
 try{const r=await fiscalCall('preparacao-v1203',{id});if(window.coreOrcaNfseContext?.()?.identity!==identity)return;
 openModal('Preparação para emissão — V059.12.12',`<p>${esc(fiscalLabels[r.origem]||r.origem)} ${esc(r.documento)} | ${money(r.valor)}</p><p>Configuração: ${esc(r.codigo||'Não informado')} / ${esc(r.regime||'Não informado')} / ${esc(r.ambiente||'Não informado')}</p><ul>${r.pendencias.map(x=>'<li>'+esc(x)+'</li>').join('')}</ul><h4>Classificação do serviço</h4><p>Informe a atividade efetivamente prestada. O código nacional e eventual código municipal devem ser confirmados pelo responsável fiscal.</p><p>Regimes cadastráveis: MEI, Simples Nacional, Lucro Presumido e Lucro Real. A emissão depende de revisão fiscal e autorização de homologação.</p><h4>Sequência de liberação</h4><ol><li>Corrigir configuração fiscal da empresa.</li><li>Se houver DPS antiga, consultar SEFIN e arquivar somente se elegível.</li><li>Gerar e assinar nova DPS; consultar e revisar pré-envio.</li><li>Registrar revisão fiscal efetiva e autorizar homologação.</li><li>Validar retorno e vínculo com documento de origem.</li><li>Validar produção separadamente.</li></ol><p><strong>Produção bloqueada.</strong> Nenhuma transmissão é realizada por esta janela.</p>`);
 }catch(e){toast(e.message)}
}

async function fiscalPrevia1204(id,enfileirar=false){
 const identity=window.coreOrcaNfseContext?.()?.identity;if(!identity)return;
 const current=()=>window.coreOrcaNfseContext?.()?.identity===identity;
 try{const {config:c}=await fiscalCall('config-get');if(!current())return;
 if(!c||(enfileirar&&(c.ambiente!=='restrita')))return toast('Corrija o código tributário e configure ambiente restrito antes da prévia.');
 if(!enfileirar){return fiscalSimular1206(id,c,current);} const sn=c.regime==='SN',mei=c.regime==='MEI';
 openModal((enfileirar?'Preparar emissão de teste':'Prévia tributária multirregime')+' — V059.12.12',`<p>Regime: ${esc(c.regime)} | Código: ${esc(c.ctn)}. Operação tributável, sem regime especial, sem retenções federais. ${enfileirar?'Fila de assinatura em homologação, sem transmissão.':'XML de estudo, não enfileirado.'}</p><form id="prev1204"><label>Código nacional do serviço</label><input id="p1212ctn" required pattern="[0-9]{6}" value="${esc(c.ctn||'')}"><label>Código municipal (se aplicável)</label><input id="p1212ctm" pattern="[0-9]{3}" value="${esc(c.ctm||'')}"><label>Descrição efetiva do serviço</label><textarea id="p1212desc" required maxlength="2000">${esc(fiscalRows.find(r=>r.id===id)?.descricao||'')}</textarea><label>Município IBGE da prestação</label><input id="p1204mun" required pattern="[0-9]{7}"><label>Competência</label><input id="p1204date" type="date" required><label>Retenção ISS</label><select id="p1204ret"><option value="1">Não retido</option>${mei?'':'<option value="2">Retido pelo tomador</option>'}</select>${sn?'<label>Apuração SN</label><select id="p1204ap"><option value="">Selecione</option><option value="1">Federal e municipal pelo SN</option><option value="2">ISS fora do SN</option><option value="3">Federal e municipal fora do SN</option></select><label>Total aproximado SN (%)</label><input id="p1204sn" required type="number" min="0" max="100" step="0.01">':mei?'':['Fed','Est','Mun'].map((k,i)=>`<label>Total aproximado ${['federal','estadual','municipal'][i]} (%)</label><input id="p1204${k}" required type="number" min="0" max="100" step="0.01">`).join('')}<label><input id="p1204ok" type="checkbox" required> Dados conferidos pelo responsável fiscal para esta operação.</label><button type="submit" class="action-btn">${enfileirar?'Continuar emissão':'Baixar prévia XML'}</button></form>`);
 $('p1204mun').value=c.municipio||'';$('p1204date').value=new Date(Date.now()-10800000).toISOString().slice(0,10);
 $('prev1204').onsubmit=async e=>{e.preventDefault();if(!current()||!$('p1204ok').checked)return;const btn=e.submitter;btn.disabled=true;try{const r=await fiscalCall('dps-draft',{id,somentePrevia:!enfileirar,tributacao:"multirregime_v1205",confirmarTributacao:true,codigoNota:$('p1212ctn').value,codigoMunicipalNota:$('p1212ctm').value,descricaoNota:$('p1212desc').value,localPrestacao:$('p1204mun').value,competencia:$('p1204date').value,retencao:$('p1204ret').value,apuracao:$('p1204ap')?.value,totalSN:$('p1204sn')?.value,totalFed:$('p1204Fed')?.value,totalEst:$('p1204Est')?.value,totalMun:$('p1204Mun')?.value});if(!current())return;if((enfileirar?!/^[1-9]\d*$/.test(String(r.numero)):r.isolada!==true)||r.transmissao!==false||typeof r.xml!=='string')throw Error('Retorno inválido');const url=URL.createObjectURL(new Blob([r.xml],{type:'application/xml'}));const a=document.createElement('a');a.href=url;a.download=enfileirar?'dps-fila-'+r.numero+'.xml':'previa-multirregime-NAO-TRANSMITIR.xml';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(enfileirar?'DPS enfileirada. Aguarde a assinatura automática, sem transmissão.':'Prévia baixada. Nenhuma fila ou transmissão criada.');if(enfileirar){closeModal();await fiscalLoad()}}catch(e){if(current())toast(e.message)}finally{btn.disabled=false}};
 }catch(e){if(current())toast(e.message)}
}

function fiscalSimular1206(id,c,current){
 openModal('Simulação isolada — V059.12.12',`<p>Estudo técnico sem valor fiscal. Não altera cadastro, não reserva número, não assina e não transmite.</p><form id="sim1206"><label>Regime hipotético</label><select id="sreg"><option value="MEI">MEI</option><option value="SN">Simples Nacional</option><option value="LP">Lucro Presumido</option><option value="LR">Lucro Real</option></select><label>Código nacional hipotético</label><input id="sctn" required pattern="[0-9]{6}"><label>Município da prestação (IBGE)</label><input id="smun" required pattern="[0-9]{7}"><label>Competência</label><input id="sdate" type="date" required><div id="strib"></div><button class="action-btn" type="submit">Baixar XML de estudo</button></form>`);
 $('sreg').value=c.regime;$('sctn').value=c.ctn||'';$('smun').value=c.municipio||'';$('sdate').value=new Date(Date.now()-10800000).toISOString().slice(0,10);
 const render=()=>{const r=$('sreg').value;$('strib').innerHTML='<label>Retenção ISS</label><select id="sret"><option value="1">Não retido</option>'+(r==='MEI'?'':'<option value="2">Retido pelo tomador</option>')+'</select>'+(r==='SN'?'<label>Apuração SN</label><select id="sap"><option value="1">Federal e municipal pelo SN</option><option value="2">ISS fora do SN</option><option value="3">Federal e municipal fora do SN</option></select><label>Tributos aproximados SN (%)</label><input id="ssn" required type="number" min="0" max="100" step="0.01">':r==='MEI'?'':['Fed','Est','Mun'].map(k=>'<label>Tributos aproximados '+k+' (%)</label><input id="s'+k+'" required type="number" min="0" max="100" step="0.01">').join(''));};$('sreg').onchange=render;render();
 $('sim1206').onsubmit=async e=>{e.preventDefault();if(!current())return;const btn=e.submitter;btn.disabled=true;try{const r=await fiscalCall('dps-draft',{id,somentePrevia:true,simulacao:true,regimeSim:$('sreg').value,codigoSim:$('sctn').value,localPrestacao:$('smun').value,competencia:$('sdate').value,retencao:$('sret').value,apuracao:$('sap')?.value,totalSN:$('ssn')?.value,totalFed:$('sFed')?.value,totalEst:$('sEst')?.value,totalMun:$('sMun')?.value});if(!current())return;if(r.simulacao!==true||r.isolada!==true||r.transmissao!==false||typeof r.xml!=='string')throw Error('Retorno inválido');const u=URL.createObjectURL(new Blob([r.xml],{type:'application/xml'}));const a=document.createElement('a');a.href=u;a.download='SIMULACAO-NAO-TRANSMITIR.xml';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);toast('Simulação concluída sem alterar configuração ou fila.');}catch(e){if(current())toast(e.message)}finally{btn.disabled=false}};
}

// Visualização local do XML autorizado. Não é DANFSe oficial.
async function fiscalVisualizar1211(id){
 const ctx=window.coreOrcaNfseContext?.();if(!ctx)return;
 const current=()=>window.coreOrcaNfseContext?.()?.identity===ctx.identity;
 try{const {vinculo}=await fiscalCall('nfse-origem-v1200',{id});if(!current())return;
 if(!vinculo||!/^\d{50}$/.test(vinculo.chave))throw Error('Nenhuma nota vinculada disponível.');
 const {nota}=await fiscalCall('nfse-xml',{chave:vinculo.chave});if(!current())return;
 if(nota?.ambiente!==2||nota.chave!==vinculo.chave||typeof nota.xml!=='string')throw Error('XML inválido.');
 const doc=new DOMParser().parseFromString(nota.xml,'application/xml');
 const nodes=(root,n)=>Array.from(root.getElementsByTagNameNS('http://www.sped.fazenda.gov.br/nfse',n));
 const inf=nodes(doc,'infNFSe')[0];if(!inf||inf.getAttribute('Id')!=='NFS'+vinculo.chave||doc.getElementsByTagName('parsererror').length)throw Error('Estrutura NFS-e inválida.');
 const val=(root,n)=>nodes(root,n)[0]?.textContent||'—';
 if(val(inf,'tpAmb')!=='2')throw Error('Ambiente inesperado.');
 const dps=nodes(inf,'infDPS')[0];if(!dps)throw Error('DPS ausente.');
 const campos=[['Chave',vinculo.chave],['Número',val(inf,'nNFSe')],['Emissão',val(dps,'dhEmi')],['Serviço',val(dps,'xDescServ')],['Valor do serviço (R$)',val(dps,'vServ')]];
 const html='<h2>Espelho de NFS-e de homologação</h2><p>SEM VALOR FISCAL — NÃO É DANFSe OFICIAL</p>'+campos.map(([k,v])=>'<p><strong>'+esc(k)+':</strong> '+esc(v)+'</p>').join('');
 openModal('Nota fiscal de teste',html+'<button class="action-btn" id="nf1211xml">Baixar XML</button> <button class="action-btn" id="nf1211print">Imprimir espelho / salvar PDF</button><p>Cancelamento fiscal e DANFSe oficial ainda indisponíveis.</p>');
 $('nf1211xml').onclick=()=>{if(current())fiscalNotaV1200(id)};
 $('nf1211print').onclick=()=>{if(!current())return;const w=window.open('','_blank');if(!w)return toast('Permita a abertura da janela de impressão.');w.opener=null;w.document.write('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Espelho de homologação</title><style>body{font:16px Arial;margin:40px;overflow-wrap:anywhere}p{line-height:1.5}</style><body>'+html+'</body></html>');w.document.close();w.focus();w.print();};
 }catch(e){if(current())toast(e.message)}
}
