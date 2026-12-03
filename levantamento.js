/* Core Orça V054.4 - Templates com múltiplos levantamentos e pontos */
let levDocs=[],levDoc=null,levRegistros=[],levMateriais=[],levFotos=[],levObras=[],levPavimentos=[],levEstruturas=[],levComponentes=[],levTemplates=[],levTemplateItens=[],levTemplatePontos=[],levPontos=[];
let levFotosPendentes=[];
const levSituacoes={instalar:'A instalar',instalado:'Instalado',ajuste:'Necessita ajuste',verificar:'A verificar'};
const levE= v=>esc(String(v??''));
const levEmpresa=()=>currentUserProfile?.empresa_id;
const levData=()=>new Date().toISOString().slice(0,10);
const levOpt=(arr,sel='',name='nome')=>arr.map(x=>`<option value="${levE(x.id)}" ${x.id===sel?'selected':''}>${levE(x[name]||x.codigo||x.id)}</option>`).join('');
function levAviso(e){toast(e?.message||String(e));console.error('Levantamento:',e)}
async function levInit(){
 if(!levEmpresa())return;
 const [l,o,t,i,p]=await Promise.all([sb.from('levantamentos_obra').select('*').eq('empresa_id',levEmpresa()).order('created_at',{ascending:false}),sb.from('obras_eletricas').select('id,nome,cliente_id').order('nome'),sb.from('levantamento_templates').select('*').eq('empresa_id',levEmpresa()).order('nome'),sb.from('levantamento_template_itens').select('*').eq('empresa_id',levEmpresa()).order('ordem'),sb.from('levantamento_template_pontos').select('*').eq('empresa_id',levEmpresa()).order('ordem')]);
 if(l.error||o.error||t.error||i.error||p.error)return levAviso(l.error||o.error||t.error||i.error||p.error);
 levDocs=l.data||[];levObras=o.data||[];levTemplates=t.data||[];levTemplateItens=i.data||[];levTemplatePontos=p.data||[];
 levTemplateItens.forEach(i=>i.pontos=levTemplatePontos.filter(p=>p.template_item_id===i.id));
 levTemplates.forEach(t=>t.itens=levTemplateItens.filter(i=>i.template_id===t.id));
 if(levDoc){levDoc=levDocs.find(x=>x.id===levDoc.id)||null;if(levDoc)await levAbrir(levDoc.id,false)}
 levRender();
}
function levRender(){
 const p=document.getElementById('lev-conteudo');if(!p)return;
 p.innerHTML=`<div class="lev-bar"><button class="btn primary" onclick="levNovo()">+ Novo levantamento</button><button class="btn secondary" onclick="levGerenciarTemplates()">Templates (${levTemplates.length})</button><button class="btn secondary" onclick="levInit()">Atualizar</button>${levDoc?`<button class="btn secondary" onclick="levAbrir(null)">Todos os levantamentos</button>`:''}</div>`+
 (levDoc?levRenderDetalhe():`<div class="card"><h3>Levantamentos cadastrados</h3><div class="table-wrap"><table><thead><tr><th>Levantamento</th><th>Obra</th><th>Cliente</th><th>Criado em</th><th>Ações</th></tr></thead><tbody>${levDocs.map(d=>`<tr><td><b>${levE(d.nome)}</b></td><td>${levE(levObras.find(o=>o.id===d.obra_id)?.nome||'—')}</td><td>${levE(clientes.find(c=>c.id===d.cliente_id)?.nome||'—')}</td><td>${levE(d.created_at?.slice(0,10))}</td><td><button class="action-btn" onclick="levAbrir('${d.id}')">Abrir</button><button class="action-btn" onclick="levExcluirDoc('${d.id}')">Excluir</button></td></tr>`).join('')||'<tr><td colspan="5">Nenhum levantamento cadastrado.</td></tr>'}</tbody></table></div></div>`);
}
function levRenderDetalhe(){
 const d=levDoc,group=levAgrupar();return `<div class="card"><h3>${levE(d.nome)}</h3><p>Obra: <b>${levE(levObras.find(o=>o.id===d.obra_id)?.nome||'Sem vínculo')}</b> · Cliente: <b>${levE(clientes.find(c=>c.id===d.cliente_id)?.nome||'Sem vínculo')}</b></p><div class="lev-bar"><button class="btn primary" onclick="levEditarRegistro()">+ Registrar ponto</button><button class="btn secondary" onclick="levGerarLista()">Gerar lista no Core Orça</button><button class="btn secondary" onclick="levCSV()">Exportar CSV</button><button class="btn secondary" onclick="levImprimir()">Relatório / PDF</button><button class="btn secondary" onclick="levGerenciarTemplates()">Templates</button><button class="btn secondary" onclick="levNovo('${d.id}')">Editar cabeçalho</button></div></div><div class="lev-stats">${Object.keys(levSituacoes).map(s=>`<div class="card"><small>${levSituacoes[s]}</small><h2>${levRegistros.filter(r=>r.situacao===s).length}</h2></div>`).join('')}</div><div class="card"><h3>Pontos previstos</h3><p class="muted">Pontos trazidos do template. Use Registrar para preencher as informações da vistoria.</p><div class="table-wrap"><table><thead><tr><th>Nome do ponto</th><th>Status</th><th>Ação</th></tr></thead><tbody>${levPontos.map(p=>{const r=levRegistros.find(x=>x.id===p.registro_id);return `<tr><td>${levE(p.nome)}</td><td>${r?'Registro preenchido':'Pendente de registro'}</td><td>${r?`<button class="action-btn" onclick="levEditarRegistro('${r.id}')">Abrir registro</button>`:`<button class="action-btn" onclick="levEditarRegistro('', ${levE(JSON.stringify(p.nome))}, '${p.id}')">Registrar</button>`}</td></tr>`}).join('')||'<tr><td colspan="3">Este levantamento não possui pontos previstos no template.</td></tr>'}</tbody></table></div></div><div class="card"><h3>Registros de campo</h3><div class="table-wrap"><table><thead><tr><th>Pavimento / Ambiente</th><th>Ponto</th><th>Situação</th><th>Descrição</th><th>Fotos</th><th>Ações</th></tr></thead><tbody>${levRegistros.map(r=>`<tr><td>${levE(r.pavimento)}<br><small>${levE(r.ambiente)}</small></td><td>${levE(r.ponto)}</td><td>${levE(levSituacoes[r.situacao])}</td><td>${levE(r.descricao)}</td><td>${levFotos.filter(f=>f.registro_id===r.id).length} <button type=\"button\" class=\"action-btn\" onclick=\"levVerFotos('${r.id}')\">Ver fotos</button></td><td><button class="action-btn" onclick="levEditarRegistro('${r.id}')">Editar</button><button class="action-btn" onclick="levExcluirRegistro('${r.id}')">Excluir</button></td></tr>`).join('')||'<tr><td colspan="6">Nenhum ponto registrado.</td></tr>'}</tbody></table></div></div><div class="card"><h3>Materiais consolidados</h3><p class="muted">Os materiais são vinculados aos cadastros reais da sua empresa. A lista criada no sistema utiliza apenas itens marcados como “A instalar” ou “Necessita ajuste”.</p><div class="table-wrap"><table><thead><tr><th>Código</th><th>Material</th><th>Unidade</th><th>A instalar</th><th>Instalado</th><th>Ajuste</th><th>A verificar</th></tr></thead><tbody>${group.map(x=>`<tr><td>${levE(x.m.codigo)}</td><td>${levE(x.m.nome)}</td><td>${levE(x.m.unidade)}</td>${Object.keys(levSituacoes).map(s=>`<td>${x[s]||0}</td>`).join('')}</tr>`).join('')||'<tr><td colspan="7">Sem materiais.</td></tr>'}</tbody></table></div></div>`;
}
async function levAbrir(id,redraw=true){
 if(!id){levDoc=null;levRegistros=[];levMateriais=[];levFotos=[];levPontos=[];levPavimentos=[];levEstruturas=[];levComponentes=[];levRender();return}
 levDoc=levDocs.find(x=>x.id===id);if(!levDoc)return;
 const req=[sb.from('levantamento_registros').select('*').eq('levantamento_id',id).order('created_at'),sb.from('obra_eletrica_pavimentos').select('*').eq('obra_id',levDoc.obra_id||'00000000-0000-0000-0000-000000000000'),sb.from('obra_eletrica_estruturas').select('*').eq('obra_id',levDoc.obra_id||'00000000-0000-0000-0000-000000000000'),sb.from('obra_eletrica_componentes').select('*').eq('obra_id',levDoc.obra_id||'00000000-0000-0000-0000-000000000000'),sb.from('levantamento_pontos').select('*').eq('levantamento_id',id).order('ordem')];
 const [a,b,c,d,e]=await Promise.all(req);if(a.error||b.error||c.error||d.error||e.error)return levAviso(a.error||b.error||c.error||d.error||e.error);
 levRegistros=a.data||[];levPavimentos=b.data||[];levEstruturas=c.data||[];levComponentes=d.data||[];levPontos=e.data||[];
 const ids=levRegistros.map(r=>r.id);levMateriais=[];levFotos=[];
 if(ids.length){const [m,f]=await Promise.all([sb.from('levantamento_materiais').select('*').in('registro_id',ids),sb.from('levantamento_fotos').select('*').in('registro_id',ids)]);if(m.error||f.error)return levAviso(m.error||f.error);levMateriais=m.data||[];levFotos=f.data||[]}
 if(redraw)levRender();
}
function levNovo(id){
 const d=levDocs.find(x=>x.id===id);
 openModal(d?'Editar levantamento':'Novo levantamento',`<form id="lev-doc-form"><div class="form-grid"><label>Nome do levantamento*<input id="lev-nome" required value="${levE(d?.nome||'')}"></label><label>Obra (Esquema Vertical)<select id="lev-obra"><option value="">Sem obra</option>${levOpt(levObras,d?.obra_id)}</select></label><label>Cliente<select id="lev-cliente"><option value="">Sem cliente</option>${levOpt(clientes,d?.cliente_id)}</select></label><label class="span-2">Observações<textarea id="lev-obs">${levE(d?.observacoes||'')}</textarea></label></div><div class="modal-actions">${!d?'<button type="button" class="btn secondary" onclick="levGerenciarTemplates()">Gerenciar templates</button>':''}<button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar levantamento</button></div></form>`);
 $('lev-obra').onchange=()=>{const o=levObras.find(x=>x.id===$('lev-obra').value);if(o?.cliente_id)$('lev-cliente').value=o.cliente_id};
 $('lev-doc-form').onsubmit=async e=>{e.preventDefault();const nome=$('lev-nome').value.trim();if(!nome)return toast('Informe o nome do levantamento.');const payload={empresa_id:levEmpresa(),nome,obra_id:$('lev-obra').value||null,cliente_id:$('lev-cliente').value||null,observacoes:$('lev-obs').value.trim()||null,updated_at:new Date().toISOString()};const q=d?await sb.from('levantamentos_obra').update(payload).eq('id',d.id).select().single():await sb.from('levantamentos_obra').insert(payload).select().single();if(q.error)return levAviso(q.error);closeModal();levDoc=q.data;await levInit();await levAbrir(q.data.id);toast('Levantamento salvo.');};
}
function levGerenciarTemplates(){
 const linhas=levTemplates.map(t=>{
  const total=(t.itens||[]).reduce((n,i)=>n+(i.pontos||[]).length,0);
  const resumo=(t.itens||[]).map(i=>`${i.nome} (${(i.pontos||[]).length} ponto(s))`).join(' · ');
  return `<tr><td><b>${levE(t.nome)}</b><br><small>${(t.itens||[]).length} levantamento(s) · ${total} ponto(s)</small><br><small>${levE(resumo||'Nenhum levantamento cadastrado')}</small></td><td><button class="action-btn" onclick="levAplicarTemplate('${t.id}')">Criar levantamentos</button><button class="action-btn" onclick="levEditarTemplate('${t.id}')">Editar</button><button class="action-btn" onclick="levExcluirTemplate('${t.id}')">Excluir</button></td></tr>`;
 }).join('');
 openModal('Templates de levantamento',`<p class="muted">Cada template pode conter vários levantamentos e cada levantamento pode conter vários pontos. Para os pontos, informe somente o nome. Esses nomes serão copiados para os levantamentos criados.</p><div class="modal-actions"><button class="btn primary" type="button" onclick="levNovoTemplate()">+ Criar template</button></div><div class="table-wrap" style="margin-top:16px"><table><thead><tr><th>Template / Estrutura</th><th>Ações</th></tr></thead><tbody>${linhas||'<tr><td colspan="2">Nenhum template salvo.</td></tr>'}</tbody></table></div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`);
}
function levNovoTemplate(){levFormTemplate();}
function levEditarTemplate(id){const t=levTemplates.find(x=>x.id===id);if(t)levFormTemplate(t);}
function levTemplateItemHtml(item={}){
 const pontos=(item.pontos||[]).map(p=>p.nome).join('\n');
 return `<div class="lev-template-item card" style="margin:12px 0;padding:14px"><div class="lev-bar" style="justify-content:space-between"><b>Levantamento do template</b><button type="button" class="action-btn" onclick="this.closest('.lev-template-item').remove()">Remover levantamento</button></div><label>Nome do levantamento*<input class="lev-template-item-nome" required maxlength="120" value="${levE(item.nome||'')}" placeholder="Ex.: Quadros elétricos"></label><label style="display:block;margin-top:10px">Pontos deste levantamento*<textarea class="lev-template-item-pontos" rows="4" required placeholder="QDG\nQDL - Térreo\nQDL - Pavimento 1">${levE(pontos)}</textarea><small class="muted">Digite somente o nome de cada ponto, um por linha.</small></label></div>`;
}
function levAdicionarItemTemplate(item={}){
 const area=$('lev-template-levantamentos');if(!area)return;
 area.insertAdjacentHTML('beforeend',levTemplateItemHtml(item));
}
function levFormTemplate(t=null){
 openModal(t?'Editar template':'Novo template',`<form id="lev-template-form"><div class="form-grid"><label class="span-2">Nome do template*<input id="lev-template-nome" required maxlength="120" value="${levE(t?.nome||'')}" placeholder="Ex.: Vistoria elétrica residencial"></label></div><div class="lev-bar" style="justify-content:space-between;margin-top:16px"><b>Levantamentos e seus pontos</b><button type="button" class="btn secondary" onclick="levAdicionarItemTemplate()">+ Adicionar levantamento</button></div><div id="lev-template-levantamentos"></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="levGerenciarTemplates()">Voltar</button><button class="btn primary">Salvar template</button></div></form>`);
 const area=$('lev-template-levantamentos');
 if(t?.itens?.length)t.itens.forEach(i=>levAdicionarItemTemplate(i));else levAdicionarItemTemplate();
 $('lev-template-form').onsubmit=e=>levSalvarTemplateGrupo(e,t?.id||null);
}
async function levSalvarTemplateGrupo(e,id){
 e.preventDefault();const nome=$('lev-template-nome').value.trim();
 const itens=[...document.querySelectorAll('#lev-template-levantamentos .lev-template-item')].map(el=>({nome:el.querySelector('.lev-template-item-nome').value.trim(),pontos:[...new Set(el.querySelector('.lev-template-item-pontos').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))]}));
 if(!nome)return toast('Informe o nome do template.');if(!itens.length)return toast('Adicione pelo menos um levantamento.');
 if(itens.some(i=>!i.nome))return toast('Informe o nome de todos os levantamentos.');
 if(itens.some(i=>!i.pontos.length))return toast('Cadastre pelo menos um ponto em cada levantamento.');
 const nomes=itens.map(i=>i.nome.toLocaleLowerCase('pt-BR'));if(new Set(nomes).size!==nomes.length)return toast('Não repita o nome de um levantamento dentro do mesmo template.');
 if(itens.some(i=>new Set(i.pontos.map(p=>p.toLocaleLowerCase('pt-BR'))).size!==i.pontos.length))return toast('Não repita o nome de um ponto dentro do mesmo levantamento.');
 if(levTemplates.some(t=>t.id!==id&&t.nome.toLocaleLowerCase('pt-BR')===nome.toLocaleLowerCase('pt-BR')))return toast('Já existe um template com esse nome.');
 let template;
 if(id){const q=await sb.from('levantamento_templates').update({nome,updated_at:new Date().toISOString()}).eq('id',id).eq('empresa_id',levEmpresa()).select().single();if(q.error)return levAviso(q.error);template=q.data;const del=await sb.from('levantamento_template_itens').delete().eq('template_id',id).eq('empresa_id',levEmpresa());if(del.error)return levAviso(del.error);}
 else {const q=await sb.from('levantamento_templates').insert({empresa_id:levEmpresa(),nome}).select().single();if(q.error)return levAviso(q.error);template=q.data;}
 const rows=itens.map((i,n)=>({empresa_id:levEmpresa(),template_id:template.id,nome:i.nome,ordem:n+1}));
 const ins=await sb.from('levantamento_template_itens').insert(rows).select();if(ins.error){if(!id)await sb.from('levantamento_templates').delete().eq('id',template.id);return levAviso(ins.error);}
 const pontos=ins.data.flatMap((item,n)=>itens[n].pontos.map((p,j)=>({empresa_id:levEmpresa(),template_item_id:item.id,nome:p,ordem:j+1})));
 const ip=await sb.from('levantamento_template_pontos').insert(pontos);if(ip.error){await sb.from('levantamento_template_itens').delete().eq('template_id',template.id).eq('empresa_id',levEmpresa());if(!id)await sb.from('levantamento_templates').delete().eq('id',template.id);return levAviso(ip.error);}
 await levInit();levGerenciarTemplates();toast(`Template salvo: ${itens.length} levantamento(s) e ${pontos.length} ponto(s).`);
}
async function levAplicarTemplate(id){
 const t=levTemplates.find(x=>x.id===id);if(!t)return;if(!t.itens?.length)return toast('Este template ainda não tem levantamentos. Edite-o e adicione os nomes.');
 const total=t.itens.reduce((n,i)=>n+(i.pontos||[]).length,0);
 openModal('Criar levantamentos pelo template',`<p>O template <b>${levE(t.nome)}</b> criará <b>${t.itens.length}</b> levantamentos e <b>${total}</b> pontos:</p><div style="max-height:260px;overflow:auto">${t.itens.map(i=>`<div style="margin:8px 0"><b>${levE(i.nome)}</b><ul>${(i.pontos||[]).map(p=>`<li>${levE(p.nome)}</li>`).join('')}</ul></div>`).join('')}</div><form id="lev-aplicar-form"><div class="form-grid"><label class="span-2">Obra (opcional)<select id="lev-aplicar-obra"><option value="">Sem obra</option>${levOpt(levObras)}</select></label><label class="span-2">Cliente (opcional)<select id="lev-aplicar-cliente"><option value="">Sem cliente</option>${levOpt(clientes)}</select></label></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="levGerenciarTemplates()">Cancelar</button><button class="btn primary">Criar ${t.itens.length} levantamento(s) e ${total} ponto(s)</button></div></form>`);
 $('lev-aplicar-obra').onchange=()=>{const o=levObras.find(x=>x.id===$('lev-aplicar-obra').value);if(o?.cliente_id)$('lev-aplicar-cliente').value=o.cliente_id};
 $('lev-aplicar-form').onsubmit=async e=>{
  e.preventDefault();const obra=$('lev-aplicar-obra').value||null,cliente=$('lev-aplicar-cliente').value||null,criados=[];
  const btn=e.target.querySelector('button.btn.primary');if(btn)btn.disabled=true;
  try{
   for(const item of t.itens){
    const q=await sb.from('levantamentos_obra').insert({empresa_id:levEmpresa(),nome:item.nome,obra_id:obra,cliente_id:cliente,observacoes:null}).select().single();
    if(q.error){for(const d of criados)await sb.from('levantamentos_obra').delete().eq('id',d.id).eq('empresa_id',levEmpresa());return levAviso(q.error);}
    criados.push(q.data);
    const pontos=(item.pontos||[]).map((p,n)=>({empresa_id:levEmpresa(),levantamento_id:q.data.id,nome:p.nome,ordem:n+1}));
    if(pontos.length){const ip=await sb.from('levantamento_pontos').insert(pontos);if(ip.error){for(const d of criados)await sb.from('levantamentos_obra').delete().eq('id',d.id).eq('empresa_id',levEmpresa());return levAviso(ip.error);}}
   }
   closeModal();await levInit();toast(`${criados.length} levantamento(s) e ${total} ponto(s) criados a partir do template.`);
  }finally{if(btn)btn.disabled=false;}
 };
}
async function levExcluirTemplate(id){const t=levTemplates.find(x=>x.id===id);if(!t||!confirm(`Excluir o template "${t.nome}"? Os levantamentos já criados não serão alterados.`))return;const q=await sb.from('levantamento_templates').delete().eq('id',id).eq('empresa_id',levEmpresa());if(q.error)return levAviso(q.error);const idsItens=levTemplateItens.filter(i=>i.template_id===id).map(i=>i.id);levTemplates=levTemplates.filter(x=>x.id!==id);levTemplateItens=levTemplateItens.filter(i=>i.template_id!==id);levTemplatePontos=levTemplatePontos.filter(p=>!idsItens.includes(p.template_item_id));levGerenciarTemplates();toast('Template excluído.');}

function levSelectChange(event){
 const pav=$('lev-pav-id'),estrutura=$('lev-estrutura-id'),componente=$('lev-componente-id');
 if(!pav||!estrutura||!componente)return;
 if(event?.target?.id==='lev-pav-id'){
  const novoPav=pav.value||'';
  const atual=levEstruturas.find(x=>x.id===estrutura.value);
  // Ao trocar o pavimento, não manter um quadro que pertence a outro pavimento.
  if(atual&&novoPav&&atual.pavimento_id!==novoPav)estrutura.value='';
  const piso=levPavimentos.find(x=>x.id===novoPav);if(piso)$('lev-pav-text').value=piso.nome;
 }
 const s=estrutura.value||'';
 if(s){
  const x=levEstruturas.find(z=>z.id===s);
  if(x){$('lev-ambiente').value=x.nome;if(pav.value!==x.pavimento_id)pav.value=x.pavimento_id;const piso=levPavimentos.find(z=>z.id===x.pavimento_id);if(piso)$('lev-pav-text').value=piso.nome;}
 }
 levAtualizarVinculos({preservarComponente:event?.target?.id!=='lev-estrutura-id'});
}
function levAtualizarVinculos(opcoes={}){
 const pav=$('lev-pav-id'),estrutura=$('lev-estrutura-id'),componente=$('lev-componente-id');if(!pav||!estrutura||!componente)return;
 const p=pav.value||'',estruturaAnterior=estrutura.value||'',componenteAnterior=componente.value||'';
 const estruturas=levEstruturas.filter(x=>!p||x.pavimento_id===p);
 const estruturaValida=estruturas.some(x=>x.id===estruturaAnterior)?estruturaAnterior:'';
 estrutura.innerHTML='<option value="">Sem vínculo</option>'+levOpt(estruturas,estruturaValida);
 const s=estrutura.value||'';
 const componentes=levComponentes.filter(x=>s&&x.estrutura_id===s&&(!p||x.pavimento_id===p));
 componente.innerHTML='<option value="">Sem vínculo</option>'+componentes.map(x=>{const mat=typeof materiais!=='undefined'?materiais.find(m=>m.id===x.material_id):null;const rotulo=x.identificacao||x.tipo||mat?.nome||x.id;return `<option value="${levE(x.id)}">${levE(rotulo)}${mat?.nome&&rotulo!==mat.nome?' — '+levE(mat.nome):''}</option>`}).join('');
 if(opcoes.preservarComponente!==false&&componentes.some(x=>x.id===componenteAnterior))componente.value=componenteAnterior;
}

function levEditarRegistro(id,pontoNome='',pontoModeloId=''){levFotosPendentes=[];const r=levRegistros.find(x=>x.id===id);openModal(r?'Editar registro de campo':'Novo registro de campo',`<form id="lev-reg-form"><input type="hidden" id="lev-ponto-modelo-id" value="${levE(pontoModeloId)}"><div class="form-grid"><label>Pavimento do esquema<select id="lev-pav-id"><option value="">Sem vínculo</option>${levOpt(levPavimentos,r?.pavimento_id)}</select></label><label>Pavimento (texto)*<input id="lev-pav-text" required value="${levE(r?.pavimento||'')}"></label><label>Estrutura / quadro<select id="lev-estrutura-id"><option value="">Sem vínculo</option>${levOpt(levEstruturas,r?.estrutura_id)}</select></label><label>Componente do esquema<select id="lev-componente-id"><option value="">Sem vínculo</option></select></label><label>Ambiente*<input id="lev-ambiente" required value="${levE(r?.ambiente||'')}"></label><label>Ponto / identificação*<input id="lev-ponto" required value="${levE(r?.ponto||pontoNome||'')}"></label><label>Disciplina<select id="lev-disciplina">${['Elétrica','Hidráulica','Sanitária','PCI','Climatização','Sistemas','Outra'].map(x=>`<option ${x===r?.disciplina?'selected':''}>${x}</option>`).join('')}</select></label><label>Situação<select id="lev-situacao">${Object.keys(levSituacoes).map(s=>`<option value="${s}" ${s===(r?.situacao||'instalar')?'selected':''}>${levSituacoes[s]}</option>`).join('')}</select></label><label>Data<input type="date" id="lev-data" value="${levE(r?.data_registro||levData())}"></label><label>Prazo<input type="date" id="lev-prazo" value="${levE(r?.prazo||'')}"></label><label>Responsável<input id="lev-responsavel" value="${levE(r?.responsavel||'')}"></label><label class="span-2">Descrição*<textarea id="lev-descricao" required>${levE(r?.descricao||'')}</textarea></label></div><h4>Materiais cadastrados</h4><div id="lev-mat-rows"></div><button type="button" class="btn secondary" onclick="levAddMaterial()">+ Vincular material</button><h4>Fotos de campo</h4><div class="lev-bar"><button type="button" class="btn secondary" onclick="document.getElementById('lev-upload').click()">📁 Escolher arquivos</button><button type="button" class="btn secondary" onclick="document.getElementById('lev-camera').click()">📷 Abrir câmera</button></div><input id="lev-upload" type="file" accept="image/jpeg,image/png,image/webp" multiple style="display:none"><input id="lev-camera" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" style="display:none"><small>Escolha fotos existentes ou tire uma foto com a câmera do dispositivo. Até 10 MB por foto. Fotos enviadas ao Supabase ao salvar.</small><div id="lev-prev-fotos" class="lev-preview-grid"></div><div id="lev-fotos-atuais"></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar registro</button></div></form>`);
 $('lev-pav-id').onchange=levSelectChange;$('lev-estrutura-id').onchange=levSelectChange;levAtualizarVinculos({preservarComponente:true});if(r?.componente_id){const c=levComponentes.find(x=>x.id===r.componente_id);if(c){$('lev-estrutura-id').value=c.estrutura_id;const st=levEstruturas.find(x=>x.id===c.estrutura_id);if(st){$('lev-pav-id').value=st.pavimento_id;const piso=levPavimentos.find(x=>x.id===st.pavimento_id);if(piso)$('lev-pav-text').value=piso.nome;}levAtualizarVinculos({preservarComponente:false});$('lev-componente-id').value=r.componente_id;}}
 (r?levMateriais.filter(x=>x.registro_id===r.id):[]).forEach(levAddMaterial);if(r)levRenderFotos(r.id);
 $('lev-upload').onchange=levPrevisualizar; $('lev-camera').onchange=levPrevisualizar; $('lev-reg-form').onsubmit=e=>levSalvarRegistro(e,r);
}
function levAddMaterial(item){const m=item?.material_id?materiais.find(x=>x.id===item.material_id):null;const div=document.createElement('div');div.className='lev-mat-row';div.innerHTML=`<select class="lev-mat-id" required><option value="">Selecione o material cadastrado</option>${materiais.map(x=>`<option value="${levE(x.id)}" ${m?.id===x.id?'selected':''}>${levE(x.codigo||'')} — ${levE(x.nome)}</option>`).join('')}</select><input type="number" class="lev-mat-qtd" min="0.001" step="0.001" value="${Number(item?.quantidade||1)}" required title="Quantidade"><button type="button" class="btn secondary" onclick="this.parentElement.remove()">×</button>`;$('lev-mat-rows').appendChild(div)}
function levPrevisualizar(event){
 const input=event?.target;
 for(const file of Array.from(input?.files||[])){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>10485760){toast('Foto inválida ou acima de 10 MB: '+file.name);continue}
  levFotosPendentes.push(file);
 }
 if(input)input.value=''; // permite fotografar várias vezes e escolher novos arquivos
 const area=$('lev-prev-fotos');if(!area)return;area.innerHTML='';
 levFotosPendentes.forEach((f,i)=>{
  const box=document.createElement('div');box.className='lev-foto';
  const img=document.createElement('img');img.className='lev-prev-img';img.alt=f.name;
  const url=URL.createObjectURL(f);img.src=url;img.onload=()=>URL.revokeObjectURL(url);
  const btn=document.createElement('button');btn.type='button';btn.className='action-btn';btn.textContent='Remover';
  btn.onclick=()=>{levFotosPendentes.splice(i,1);levPrevisualizar()};
  box.append(img,btn);area.appendChild(box);
 });
}
async function levVerFotos(id){
 const fotos=levFotos.filter(f=>f.registro_id===id);
 openModal('Fotografias do levantamento',`<div id="lev-galeria" class="lev-preview-grid">Carregando fotos…</div><div class="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`);
 const area=$('lev-galeria');if(!area)return;
 if(!fotos.length){area.textContent='Nenhuma fotografia salva neste registro.';return}
 area.innerHTML='';
 for(const f of fotos){
  const {data,error}=await sb.storage.from('levantamento-obra').createSignedUrl(f.storage_path,3600);
  const item=document.createElement('div');item.className='lev-foto';
  if(error||!data?.signedUrl){item.textContent='Falha ao carregar '+(f.nome_arquivo||'foto')+': '+(error?.message||'sem acesso')}
  else {const link=document.createElement('a');link.href=data.signedUrl;link.target='_blank';link.rel='noopener';const img=document.createElement('img');img.src=data.signedUrl;img.alt=f.nome_arquivo||'Fotografia';img.className='lev-prev-img';link.appendChild(img);item.appendChild(link)}
  area.appendChild(item);
 }
}
async function levRenderFotos(id){const area=$('lev-fotos-atuais');if(!area)return;const fotos=levFotos.filter(f=>f.registro_id===id);area.innerHTML='<p>Fotos salvas:</p>';for(const f of fotos){const q=await sb.storage.from('levantamento-obra').createSignedUrl(f.storage_path,3600);const div=document.createElement('span');div.className='lev-foto';div.innerHTML=`${q.data?.signedUrl?`<a href="${levE(q.data.signedUrl)}" target="_blank" rel="noopener"><img src="${levE(q.data.signedUrl)}" alt="Foto da obra"></a>`:levE(f.nome_arquivo||'Foto')} <button type="button" class="action-btn" onclick="levRemoverFoto('${f.id}','${id}')">Excluir</button>`;area.appendChild(div)}}
async function levRemoverFoto(id,registro){if(!confirm('Excluir esta fotografia?'))return;const f=levFotos.find(x=>x.id===id);if(!f)return;const del=await sb.storage.from('levantamento-obra').remove([f.storage_path]);if(del.error)return levAviso(del.error);const q=await sb.from('levantamento_fotos').delete().eq('id',id);if(q.error)return levAviso(q.error);levFotos=levFotos.filter(x=>x.id!==id);levRenderFotos(registro)}
async function levSalvarRegistro(e,old){e.preventDefault();const btn=e.target.querySelector('button[type=submit],button.btn.primary');if(btn)btn.disabled=true;try{
 const pavimentoId=$('lev-pav-id').value||null,estruturaId=$('lev-estrutura-id').value||null,componenteId=$('lev-componente-id').value||null;
 if(componenteId){const componente=levComponentes.find(x=>x.id===componenteId);if(!estruturaId||!componente||componente.estrutura_id!==estruturaId)return toast('O componente selecionado não pertence ao quadro escolhido. Selecione novamente o quadro e o componente.');}
 if(estruturaId){const estrutura=levEstruturas.find(x=>x.id===estruturaId);if(!estrutura)return toast('O quadro selecionado não foi encontrado. Atualize o levantamento e tente novamente.');if(pavimentoId&&estrutura.pavimento_id!==pavimentoId)return toast('O quadro selecionado não pertence ao pavimento escolhido.');}
 const data={empresa_id:levEmpresa(),levantamento_id:levDoc.id,pavimento_id:pavimentoId,estrutura_id:estruturaId,componente_id:componenteId,pavimento:$('lev-pav-text').value.trim(),ambiente:$('lev-ambiente').value.trim(),ponto:$('lev-ponto').value.trim(),disciplina:$('lev-disciplina').value,situacao:$('lev-situacao').value,data_registro:$('lev-data').value||null,prazo:$('lev-prazo').value||null,responsavel:$('lev-responsavel').value.trim()||null,descricao:$('lev-descricao').value.trim(),updated_at:new Date().toISOString()};
 const rows=[...document.querySelectorAll('#lev-mat-rows .lev-mat-row')].map(x=>({material_id:x.querySelector('.lev-mat-id').value,quantidade:Number(x.querySelector('.lev-mat-qtd').value)}));if(rows.some(x=>!x.material_id||!(x.quantidade>0)))return toast('Confira os materiais e quantidades.');
 const q=old?await sb.from('levantamento_registros').update(data).eq('id',old.id).select().single():await sb.from('levantamento_registros').insert(data).select().single();if(q.error)return levAviso(q.error);const rid=q.data.id;const pontoModeloId=$('lev-ponto-modelo-id')?.value;if(pontoModeloId){const vinc=await sb.from('levantamento_pontos').update({registro_id:rid}).eq('id',pontoModeloId).eq('levantamento_id',levDoc.id);if(vinc.error)return levAviso(vinc.error);}
 // Regrava somente os itens deste registro. Se falhar, mostra erro para correção.
 const del=await sb.from('levantamento_materiais').delete().eq('registro_id',rid);if(del.error)return levAviso(del.error);
 if(rows.length){const add=await sb.from('levantamento_materiais').insert(rows.map(x=>({...x,empresa_id:levEmpresa(),registro_id:rid})));if(add.error)return levAviso(add.error)}
 let falhasFoto=[];
 for(const file of levFotosPendentes){
  const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
  const uuid=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const path=`${levEmpresa()}/${rid}/${uuid}.${ext}`;
  const up=await sb.storage.from('levantamento-obra').upload(path,file,{contentType:file.type,upsert:false});
  if(up.error){console.error('Falha ao enviar foto',up.error);falhasFoto.push(`${file.name}: ${up.error.message}`);continue}
  const meta=await sb.from('levantamento_fotos').insert({empresa_id:levEmpresa(),registro_id:rid,storage_path:path,nome_arquivo:file.name}).select('id').single();
  if(meta.error){console.error('Falha ao registrar foto',meta.error);await sb.storage.from('levantamento-obra').remove([path]);falhasFoto.push(`${file.name}: ${meta.error.message}`);continue}
 }
 if(falhasFoto.length){
  // Não fecha o modal: mantém os arquivos selecionados para tentar novamente.
  alert(`O registro foi salvo, mas ${falhasFoto.length} fotografia(s) NÃO foram salvas:\n\n${falhasFoto.join('\n')}\n\nConfira as políticas do Storage e tente salvar novamente.`);
  await levAbrir(levDoc.id,false);
  levFotosPendentes=levFotosPendentes.filter(f=>falhasFoto.some(msg=>msg.startsWith(f.name+':')));
  levPrevisualizar();
  const form=$('lev-reg-form');if(form)form.onsubmit=e=>levSalvarRegistro(e,{id:rid});
  return;
 }
 levFotosPendentes=[];
 closeModal();await levAbrir(levDoc.id);toast('Registro salvo.');
 }finally{if(btn)btn.disabled=false}}
async function levExcluirRegistro(id){if(!confirm('Excluir o registro e seus materiais e fotos?'))return;for(const f of levFotos.filter(x=>x.registro_id===id)){const q=await sb.storage.from('levantamento-obra').remove([f.storage_path]);if(q.error)return levAviso(q.error)}const u=await sb.from('levantamento_pontos').update({registro_id:null}).eq('registro_id',id).eq('levantamento_id',levDoc.id);if(u.error)return levAviso(u.error);const r=await sb.from('levantamento_registros').delete().eq('id',id);if(r.error)return levAviso(r.error);await levAbrir(levDoc.id)}
async function levExcluirDoc(id){if(!confirm('Excluir todo o levantamento, incluindo registros, materiais e fotos?'))return;await levAbrir(id,false);for(const f of levFotos){const q=await sb.storage.from('levantamento-obra').remove([f.storage_path]);if(q.error)return levAviso(q.error)}const r=await sb.from('levantamentos_obra').delete().eq('id',id);if(r.error)return levAviso(r.error);levDoc=null;await levInit()}
function levAgrupar(){const map=new Map();for(const x of levMateriais){const r=levRegistros.find(y=>y.id===x.registro_id),m=materiais.find(y=>y.id===x.material_id);if(!r||!m)continue;let item=map.get(m.id);if(!item){item={m,instalar:0,instalado:0,ajuste:0,verificar:0};map.set(m.id,item)}item[r.situacao]+=Number(x.quantidade)}return [...map.values()].sort((a,b)=>a.m.nome.localeCompare(b.m.nome))}
async function levGerarLista(){if(!levDoc)return;const items=levAgrupar().map(x=>({m:x.m,qtd:x.instalar+x.ajuste})).filter(x=>x.qtd>0);if(!items.length)return toast('Nenhum material a instalar ou ajustar.');if(!confirm(`Criar lista de materiais com ${items.length} itens no Core Orça?`))return;
 const h={nome:`Levantamento — ${levDoc.nome}`,data_lista:levData(),cliente_id:levDoc.cliente_id||null,responsavel_emissao:currentUserProfile?.nome||currentSession?.user?.email||'',tipo_vinculo:'sem_vinculo',observacoes:`Gerada a partir do levantamento em obra: ${levDoc.nome}. Inclui A instalar + Necessita ajuste.`,total:0,topicos:['Levantamento em Obra']};const a=await sb.from('listas_materiais').insert(h).select().single();if(a.error)return levAviso(a.error);const payload=items.map((x,i)=>({lista_id:a.data.id,material_id:x.m.id,codigo:x.m.codigo||null,descricao:x.m.nome,categoria:x.m.categoria||null,unidade:x.m.unidade||'un',quantidade:x.qtd,valor_unitario:0,observacoes:null,ordem:i,topico:'Levantamento em Obra'}));const b=await sb.from('lista_materiais_itens').insert(payload);if(b.error)return levAviso(b.error);await loadListasMateriais();toast('Lista criada no módulo Lista de Materiais.');}
function levBaixar(nome,conteudo,tipo){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([conteudo],{type:tipo}));a.href=url;a.download=nome;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
function levCSV(){const rows=[['Pavimento','Ambiente','Ponto','Disciplina','Situação','Descrição','Responsável','Prazo','Material','Código','Quantidade','Unidade']];for(const r of levRegistros){const ms=levMateriais.filter(x=>x.registro_id===r.id);for(const x of ms.length?ms:[null]){const m=materiais.find(z=>z.id===x?.material_id);rows.push([r.pavimento,r.ambiente,r.ponto,r.disciplina,levSituacoes[r.situacao],r.descricao,r.responsavel,r.prazo,m?.nome,m?.codigo,x?.quantidade,m?.unidade])}}levBaixar('levantamento-obra.csv','\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8')}
// Fotos convertidas em dados locais antes de abrir a impressão: não dependem
// da expiração de URLs assinadas nem de carregamento externo durante o PDF.
async function levFotoDataURL(path){
 const {data,error}=await sb.storage.from('levantamento-obra').download(path);
 if(error)throw error;
 return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(data)});
}
async function levImprimir(){
 if(!levDoc)return;
 const w=window.open('','_blank');if(!w)return toast('Permita janelas pop-up para imprimir.');
 w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Preparando relatório</title></head><body style="font:15px Arial;padding:32px">Preparando relatório e carregando fotografias…</body></html>');w.document.close();
 const fotos={};let falhas=0;
 for(const f of levFotos){try{(fotos[f.registro_id]??=[]).push(await levFotoDataURL(f.storage_path))}catch(err){console.warn('Foto não disponível para relatório',f.id,err);falhas++}}
 const e=typeof empresa==='object'&&empresa?empresa:{};
 const cliente=clientes.find(c=>c.id===levDoc.cliente_id),obra=levObras.find(o=>o.id===levDoc.obra_id);
 const logo=e.logo_url?`<img class="brand-logo" src="${levE(e.logo_url)}">`:'<div class="brand-mark">⚡</div>';
 const resumo=Object.keys(levSituacoes).map(k=>`<div class="stat"><b>${levRegistros.filter(r=>r.situacao===k).length}</b><span>${levE(levSituacoes[k])}</span></div>`).join('');
 const materiaisAgrupados=levAgrupar();
 const tabela=`<table><thead><tr><th>Código</th><th>Material</th><th>Un.</th><th>A instalar</th><th>Instalado</th><th>Ajuste</th></tr></thead><tbody>${materiaisAgrupados.map(x=>`<tr><td>${levE(x.m.codigo)}</td><td>${levE(x.m.nome)}</td><td>${levE(x.m.unidade)}</td><td>${x.instalar||0}</td><td>${x.instalado||0}</td><td>${x.ajuste||0}</td></tr>`).join('')||'<tr><td colspan="6">Nenhum material vinculado</td></tr>'}</tbody></table>`;
 const cards=levRegistros.map((r,i)=>{
  const ms=levMateriais.filter(x=>x.registro_id===r.id);
  return `<section class="registro"><div class="reg-head"><span class="reg-num">${String(i+1).padStart(2,'0')}</span><div><h3>${levE(r.ponto)}</h3><div class="muted">${levE(r.pavimento)} · ${levE(r.ambiente)} · ${levE(r.disciplina)}</div></div><span class="status">${levE(levSituacoes[r.situacao]||r.situacao)}</span></div><div class="reg-meta"><span><b>Data:</b> ${levE(r.data_registro||'—')}</span><span><b>Responsável:</b> ${levE(r.responsavel||'—')}</span><span><b>Prazo:</b> ${levE(r.prazo||'—')}</span></div><p class="desc">${levE(r.descricao)}</p>${ms.length?`<table><thead><tr><th>Código</th><th>Material</th><th>Quantidade</th></tr></thead><tbody>${ms.map(x=>{const m=(typeof materiais!=='undefined'?materiais:[]).find(z=>z.id===x.material_id);return `<tr><td>${levE(m?.codigo||'—')}</td><td>${levE(m?.nome||'Material indisponível')}</td><td>${Number(x.quantidade).toLocaleString('pt-BR')} ${levE(m?.unidade||'')}</td></tr>`}).join('')}</tbody></table>`:''}${(fotos[r.id]||[]).length?`<div class="photo-title">Registro fotográfico</div><div class="photo-grid">${fotos[r.id].map((src,j)=>`<figure><img src="${src}" alt="Foto ${j+1}"><figcaption>Foto ${j+1} · ${levE(r.ponto)}</figcaption></figure>`).join('')}</div>`:''}</section>`
 }).join('');
 const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Levantamento — ${levE(levDoc.nome)}</title><style>
 @page{size:A4;margin:13mm 14mm 15mm}*{box-sizing:border-box}body{font:11px/1.5 Arial,Helvetica,sans-serif;color:#172033;margin:0;background:white}.doc{max-width:190mm;margin:auto}.top{display:flex;justify-content:space-between;gap:22px;align-items:flex-start;border-bottom:2px solid #1f4fd6;padding-bottom:14px}.brand{display:flex;gap:12px;align-items:center}.brand-logo{max-width:145px;max-height:56px;object-fit:contain}.brand-mark{background:#1f4fd6;color:white;border-radius:9px;font-size:23px;padding:9px}.company h1{font-size:16px;margin:0}.company p{margin:2px 0;color:#667085;font-size:9px}.doc-title{text-align:right}.doc-title small{color:#667085;text-transform:uppercase;letter-spacing:1px}.doc-title h2{color:#1f4fd6;font-size:19px;margin:3px 0}.info{margin:16px 0 12px;padding:12px 14px;background:#f7f9fc;border:1px solid #e4e9f2;border-radius:9px;display:grid;grid-template-columns:1fr 1fr;gap:6px}.info span{display:block}.muted{color:#667085}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin:12px 0}.stat{border:1px solid #e4e9f2;border-radius:8px;padding:9px;text-align:center}.stat b{display:block;color:#1f4fd6;font-size:19px}.stat span{font-size:9px;color:#667085}.section-title{font-size:10px;text-transform:uppercase;letter-spacing:.7px;color:#475467;font-weight:700;border-bottom:1px solid #e4e9f2;padding-bottom:6px;margin:22px 0 10px}table{width:100%;border-collapse:collapse;margin:10px 0;border:1px solid #e4e9f2}th{background:#f2f5fa;color:#344054;text-transform:uppercase;font-size:8.5px;padding:8px;text-align:left}td{padding:7px 8px;border-top:1px solid #edf0f5;vertical-align:top}.registro{margin:18px 0 24px;break-inside:auto;border-top:1px solid #dce4ef;padding-top:12px}.reg-head{display:flex;align-items:center;gap:10px;break-after:avoid}.reg-num{background:#1f4fd6;color:#fff;border-radius:6px;padding:7px;font-weight:700}.reg-head h3{margin:0;font-size:13px}.status{margin-left:auto;border:1px solid #d0d5dd;border-radius:12px;padding:3px 8px;white-space:nowrap;font-size:9px}.reg-meta{display:flex;gap:18px;margin:10px 0;color:#475467}.desc{white-space:pre-wrap}.photo-title{font-weight:700;color:#475467;margin-top:12px}.photo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:8px 0}.photo-grid figure{margin:0;border:1px solid #e4e9f2;border-radius:8px;padding:6px;break-inside:avoid}.photo-grid img{display:block;width:100%;height:62mm;object-fit:contain;background:#f7f9fc}.photo-grid figcaption{color:#667085;text-align:center;font-size:8.5px;padding-top:4px}.footer{border-top:1px solid #e4e9f2;margin-top:25px;padding-top:8px;display:flex;justify-content:space-between;color:#98a2b3;font-size:8.5px}.actions{margin:16px 0;padding:12px;background:#f2f5fa;border-radius:8px}.actions button{padding:9px 14px;cursor:pointer}.warning{color:#a13d00}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.actions{display:none}}
 </style></head><body><div class="doc"><div class="actions"><button onclick="window.print()">Imprimir / Salvar PDF</button> <span>Escolha “Salvar como PDF” no destino da impressão.</span></div><header class="top"><div class="brand">${logo}<div class="company"><h1>${levE(e.nome_fantasia||e.razao_social||'Core Orça')}</h1><p>${levE([e.cnpj?`CNPJ ${e.cnpj}`:'',e.telefone,e.email].filter(Boolean).join(' • '))}</p><p>${levE([e.endereco,e.cidade,e.uf].filter(Boolean).join(' — '))}</p></div></div><div class="doc-title"><small>Relatório técnico</small><h2>Levantamento em Obra</h2></div></header><div class="info"><span><b>Levantamento:</b> ${levE(levDoc.nome)}</span><span><b>Emissão:</b> ${new Date().toLocaleString('pt-BR')}</span><span><b>Obra:</b> ${levE(obra?.nome||'—')}</span><span><b>Cliente:</b> ${levE(cliente?.nome||'—')}</span></div><div class="stats">${resumo}</div><div class="section-title">Materiais consolidados</div>${tabela}<div class="section-title">Registros de campo e fotografias</div>${cards||'<p>Nenhum registro cadastrado.</p>'}${falhas?`<p class="warning">Atenção: ${falhas} foto(s) não puderam ser carregadas. Verifique as permissões do armazenamento e gere novamente.</p>`:''}<footer class="footer"><span>${levE(e.rodape_documentos||'Documento emitido pelo Core Orça')}</span><span>${new Date().toLocaleDateString('pt-BR')}</span></footer></div><script>window.onload=()=>{const imagens=[...document.images];Promise.all(imagens.map(img=>img.decode?img.decode().catch(()=>{}):new Promise(resolve=>{if(img.complete)return resolve();img.onload=resolve;img.onerror=resolve}))).then(()=>setTimeout(()=>{window.focus();window.print()},800))};<\/script></body></html>`;
 w.document.open();w.document.write(html);w.document.close();
}
