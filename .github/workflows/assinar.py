import sys, pathlib, re, subprocess, resource, shutil, hashlib, base64, hmac
from lxml import etree as E
resource.setrlimit(resource.RLIMIT_CORE,(0,0))
p=pathlib.Path(sys.argv[1]); schema=pathlib.Path(sys.argv[2]).resolve()
ns='http://www.sped.fazenda.gov.br/nfse'; ds='http://www.w3.org/2000/09/xmldsig#'
parser=E.XMLParser(resolve_entities=False,no_network=True,load_dtd=False,remove_blank_text=False)
def q(n): return '{'+ns+'}'+n
def d(n): return '{'+ds+'}'+n
def diagnostico_xsd(error, tree):
 # Only names declared in the local schema or fixed XML namespaces are logged.
 # Never print error.message, XML values, attributes, or raw XPath.
 names=set()
 for f in schema.parent.rglob('*.xsd'):
  try:
   doc=E.parse(str(f),parser)
   names.update(doc.xpath('//*[local-name()="element"]/@name'))
  except (OSError,E.XMLSyntaxError):
   pass
 names.update(('DPS','infDPS','Signature','SignedInfo','Id'))
 def safe(name):
  return name if name in names and re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.-]{0,79}',name) else 'DESCONHECIDO'
 path=error.path or ''
 nodes=[]
 try:
  nodes=tree.xpath(path,namespaces={'ds':ds,'nfse':ns}) if path else []
 except E.XPathError:
  pass
 node=next((n for n in nodes if isinstance(n,E._Element)),None)
 if node is None:
  candidates=[n for n in tree.iter() if isinstance(n.tag,str) and n.sourceline==error.line]
  if len(candidates)==1: node=candidates[0]
 if node is not None:
  parts=[safe(E.QName(n).localname) for n in reversed(list(node.iterancestors()))]+[safe(E.QName(node).localname)]
  print('XSD_CAMINHO: '+ '/'.join(parts[-20:]),flush=True)
 # Extract only schema-declared element names from structural diagnostics.
 if error.type==1871:
  tail=re.split(r'Expected is(?: one of)?',error.message,maxsplit=1)
  if len(tail)==2:
   expected=[safe(n) for n in re.findall(r'\{[^}]+\}([A-Za-z_][A-Za-z0-9_.-]*)',tail[1])]
   if expected: print('XSD_ESPERADOS: '+','.join(dict.fromkeys(expected)),flush=True)
 kind=error.type_name or 'UNKNOWN'
 if re.fullmatch(r'[A-Z0-9_]{1,80}',kind): print('XSD_TIPO: '+kind,flush=True)

stage='XML_LEITURA'
try:
 root=E.parse(str(p/'dps.xml'),parser)
 print('XML_LEITURA: OK',flush=True)
 stage='XML_ESTRUTURA'
 assert not root.docinfo.doctype and root.getroot().tag==q('DPS') and root.getroot().get('versao')=='1.01'
 r=root.getroot(); info=r.find(q('infDPS')); assert info is not None and len(r)==1
 print('XML_ESTRUTURA: OK',flush=True)
 stage='XML_NAMESPACE'
 # Rebuild only the unsigned NFSe tree, with its default namespace.
 def rebuild(node, top=False):
  if not isinstance(node.tag,str) or E.QName(node).namespace!=ns: raise ValueError('NAMESPACE')
  out=E.Element(node.tag,nsmap={None:ns} if top else None)
  for k,v in node.attrib.items():
   if k.startswith('{'): raise ValueError('ATTRIBUTE_NAMESPACE')
   out.set(k,v)
  out.text=node.text; out.tail=node.tail
  for child in node: out.append(rebuild(child))
  return out
 r=rebuild(r,True); root=E.ElementTree(r); info=r.find(q('infDPS'))
 print('XML_NAMESPACE: OK',flush=True)
 stage='XML_ID_AMBIENTE'
 ident=info.get('Id',''); assert re.fullmatch(r'DPS[0-9]{42}',ident) and info.findtext(q('tpAmb'))=='2' and not info.findall('.//'+q('subst'))
 print('XML_ID_AMBIENTE: OK',flush=True)
 stage='XSD_CARREGAMENTO'
 xsd=E.XMLSchema(E.parse(str(schema),parser))
 print('XSD_CARREGAMENTO: OK',flush=True)
 stage='XML_ADEQUACAO'
 # Restricted environment only: regular DPS issued by the provider.
 if info.findtext(q('tpEmit'))!='1': raise ValueError('EMITENTE')
 serie=info.find(q('serie')); loc=info.find(q('cLocEmi')); num=info.findtext(q('nDPS'),'')
 if serie is None or loc is None or not re.fullmatch(r'[1-9][0-9]{0,14}',num): raise ValueError('CAMPOS')
 if not re.fullmatch(r'[0-9]{1,4}|[0-8][0-9]{4}',serie.text or ''):
  serie.text='1' # Explicit test-only fallback, not a production numbering policy.
  print('AJUSTE_SERIE: OK',flush=True)
 if info.find(q('finNFSe')) is None:
  fin=E.Element(q('finNFSe')); fin.text='0'
  anchor=info.find(q('chNFSeRej'))
  info.insert(info.index(anchor if anchor is not None else loc),fin)
  print('AJUSTE_FINNFSE: OK',flush=True)
 if info.find(q('indDest')) is None:
  if info.find(q('dest')) is not None: raise ValueError('DESTINATARIO')
  # Test assumption: no distinct recipient is specified in the source DPS.
  anchor=next((info.find(q(n)) for n in ('interm','serv') if info.find(q(n)) is not None),None)
  if anchor is None: raise ValueError('CAMPOS')
  dest=E.Element(q('indDest')); dest.text='0'; info.insert(info.index(anchor),dest)
  print('AJUSTE_INDDEST: OK',flush=True)
 # Preserve issuer identity, and refuse inconsistent municipality or tax ID.
 prest=info.find(q('prest')); cnpj=prest.findtext(q('CNPJ'),'') if prest is not None else ''; cpf=prest.findtext(q('CPF'),'') if prest is not None else ''
 if re.fullmatch(r'[0-9]{14}',cnpj) and not cpf: federal='2'+cnpj
 elif re.fullmatch(r'[0-9]{11}',cpf) and not cnpj: federal='1'+cpf.zfill(14)
 else: raise ValueError('INSCRICAO')
 municipio=loc.text or ''
 if not re.fullmatch(r'[0-9]{7}',municipio) or ident[:25]!='DPS'+municipio+federal: raise ValueError('IDENTIDADE')
 # Use test number 3 after the two rejected tests.
 if num in ('1','2'):
  num='3'; info.find(q('nDPS')).text=num
  print('AJUSTE_NUMERO: OK',flush=True)
 new_id='DPS'+municipio+federal+serie.text.zfill(5)+num.zfill(15)
 if new_id!=ident:
  ident=new_id; info.set('Id',ident); print('AJUSTE_ID: OK',flush=True)
 print('XML_ADEQUACAO: OK',flush=True)
 stage='XSD_PRE_VALIDACAO'
 if not xsd.validate(root):
  for e in list(xsd.error_log)[:10]:
   print('XSD_ERRO: '+str(e.type)+' LINHA: '+str(e.line),flush=True)
   diagnostico_xsd(e,root)
  raise ValueError('XSD')
 print('XSD_PRE_VALIDACAO: OK',flush=True)
 stage='XML_TEMPLATE'
 s=E.SubElement(r,d('Signature'),nsmap={None:ds}); si=E.SubElement(s,d('SignedInfo'))
 E.SubElement(si,d('CanonicalizationMethod'),Algorithm='http://www.w3.org/TR/2001/REC-xml-c14n-20010315'); E.SubElement(si,d('SignatureMethod'),Algorithm='http://www.w3.org/2001/04/xmldsig-more#rsa-sha256')
 ref=E.SubElement(si,d('Reference'),URI='#'+ident); ts=E.SubElement(ref,d('Transforms'))
 for alg in ['http://www.w3.org/2000/09/xmldsig#enveloped-signature','http://www.w3.org/TR/2001/REC-xml-c14n-20010315']: E.SubElement(ts,d('Transform'),Algorithm=alg)
 E.SubElement(ref,d('DigestMethod'),Algorithm='http://www.w3.org/2001/04/xmlenc#sha256'); E.SubElement(ref,d('DigestValue')); E.SubElement(s,d('SignatureValue')); E.SubElement(E.SubElement(E.SubElement(s,d('KeyInfo')),d('X509Data')),d('X509Certificate'))
 root.write(str(p/'template.xml'),encoding='UTF-8',xml_declaration=True)
 print('XML_TEMPLATE: OK',flush=True)
 def xmlsec_run(args):
  # Never emit raw stdout/stderr: these can contain fiscal data and paths.
  try:
   result=subprocess.run(['xmlsec1',*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=20)
  except FileNotFoundError:
   print('XMLSEC_DISPONIVEL: NAO',flush=True)
   print('XMLSEC_CATEGORIA: EXECUTAVEL_AUSENTE',flush=True); raise
  except subprocess.TimeoutExpired:
   print('XMLSEC_CATEGORIA: TIMEOUT',flush=True); raise
  except PermissionError:
   print('XMLSEC_CATEGORIA: PERMISSION',flush=True); raise
  print('XMLSEC_DISPONIVEL: SIM',flush=True)
  print('XMLSEC_EXIT: '+str(result.returncode),flush=True)
  if result.returncode:
   raw=(result.stderr+b'\n'+result.stdout).decode('utf-8',errors='replace')
   print('XMLSEC_STDOUT: '+('PRESENTE' if result.stdout else 'VAZIO'),flush=True)
   print('XMLSEC_STDERR: '+('PRESENTE' if result.stderr else 'VAZIO'),flush=True)
   # Only fixed categories and explicitly allowed library function names.
   rules=(
    ('ID',r'xpointer|xmlgetid|id attribute|failed to find.*id|duplicate id'),
    ('CANONICALIZATION',r'c14n|canonicaliz'),
    ('OPTION',r'unknown option|unsupported option|not supported.*option|invalid option|parameter.*not supported|parameter.*not recognized|parameter.*not supported|unrecognized option|unknown command|invalid parameter|parameter.*not available'),
    ('CERT',r'x509|certificate|cert-pem'),
    ('KEY',r'private key|privkey|key[- ]not[- ]found|key is not found|key data|keys?mngr|keyload|pem_read'),
    ('REFERENCE',r'reference|same-doc|uri type|uri is not allowed'),
    ('DIGEST',r'digest'),
    ('UNSUPPORTED',r'unsupported|not supported|unknown transform|algorithm'),
    ('NODE',r'node not found|failed to find.*node|invalid node'),
    ('PERMISSION',r'permission denied'),
    ('LOAD',r'failed to load|unable to load|failed to open|no such file'),
    ('CRYPTO',r'openssl|crypto|signature verification'),
    ('INTERNAL',r'internal error'))
   categories=[name for name,pattern in rules if re.search(pattern,raw,re.I)]
   for name in categories or ['UNCLASSIFIED']:
    print('XMLSEC_CATEGORIA: '+name,flush=True)
   allowed={'xmlSecXPathDataExecute','xmlSecTransformCtxUriExecute','xmlSecTransformCtxExecute','xmlSecDSigReferenceCtxProcessNode','xmlSecDSigCtxProcessReferences','xmlSecDSigCtxProcessSignatureNode','xmlSecDSigCtxSign','xmlSecDSigCtxVerify','xmlSecOpenSSLAppKeyLoad','xmlSecOpenSSLAppKeyLoadBIO','xmlSecOpenSSLAppKeyCertLoad','xmlSecOpenSSLAppKeyCertLoadBIO','xmlSecOpenSSLX509StoreVerify','xmlSecTransformC14NExecute','xmlSecTransformIdListFindByHref','xmlSecAddIDs','xmlSecOpenSSLEvpSignatureExecute','xmlSecOpenSSLEvpDigestVerify'}
   funcs=re.findall(r'func=(xmlSec[A-Za-z0-9_]+)(?=[:;\s]|$)',raw)
   for name in dict.fromkeys(funcs):
    if name in allowed: print('XMLSEC_FUNCAO: '+name,flush=True)
   for code in list(dict.fromkeys(re.findall(r'(?:^|[;:])\s*error=([0-9]{1,5})(?=[:;\s]|$)',raw,re.M)))[:20]:
    print('XMLSEC_ERRO_NUM: '+code,flush=True)
   raise RuntimeError('XMLSEC')
 stage='ASSINATURA'
 print('MOTOR_ASSINATURA: XMLSEC',flush=True)
 # Register the Id on the actual NFSe infDPS element (namespace URI plus local name).

 # Probe the actual binary without exposing any fiscal values.
 def probe(args):
  return subprocess.run(['xmlsec1',*args],capture_output=True,timeout=10)
 version=probe(['--version'])
 match=re.search(rb'xmlsec1\s+(\d+\.\d+\.\d+)',version.stdout+version.stderr)
 print('XMLSEC_VERSAO: '+(match.group(1).decode() if match else 'DESCONHECIDA'),flush=True)
 help_sign=probe(['--help-sign']); help_verify=probe(['--help-verify'])
 for label,help_result in [('SIGN',help_sign),('VERIFY',help_verify)]:
  help_text=help_result.stdout+help_result.stderr
  for option,name in [(b'--enabled-reference-uris','REFERENCE_URIS'),(b'--id-attr','ID_ATTR'),(b'--privkey-pem' if label=='SIGN' else b'--pubkey-cert-pem','KEY_PEM')]:
   print('XMLSEC_OPCAO_'+label+'_'+name+': '+('SIM' if option in help_text else 'NAO_CONFIRMADA'),flush=True)
 # Check uniqueness and exact reference before calling the signer.
 assert len(r.xpath('//*[@Id=$id]',id=ident))==1 and info.get('Id')==ident and ref.get('URI')=='#'+ident
 print('XMLSEC_ID_LOCAL: OK',flush=True)
 # RSA compatibility check: no key material is printed.
 rsa=subprocess.run(['openssl','rsa','-in',str(p/'key.pem'),'-check','-noout'],capture_output=True,timeout=10)
 print('XMLSEC_CHAVE_RSA: '+('OK' if rsa.returncode==0 else 'FALHA'),flush=True)
 if rsa.returncode: raise RuntimeError('RSA')
 # Synthetic-only diagnostics: isolated directory, no fiscal files or credentials.
 stage='XMLSEC_AUTOTESTE'
 import tempfile, os
 with tempfile.TemporaryDirectory(prefix='xmlsec-probe-') as td:
  t=pathlib.Path(td)
  def synthetic(args):
   return subprocess.run(['xmlsec1',*args],cwd=t,env={'PATH':os.environ['PATH'],'LANG':'C','LC_ALL':'C','HOME':td},capture_output=True,timeout=10)
  def report(label,result):
   print('XMLSEC_TESTE_'+label+': '+('OK' if result.returncode==0 else 'FALHA'),flush=True)
   if result.returncode:
    for channel,raw in [('STDERR',result.stderr),('STDOUT',result.stdout)]:
     # Only synthetic command output, bounded and stripped of control characters.
     for line in raw.decode('utf-8','replace').splitlines()[:15]:
      safe=re.sub(r'[^ -~]','?',line).replace('::',': :')[:600]
      print('XMLSEC_PROBE_'+channel+': '+safe,flush=True)
   return result.returncode==0
  backend=synthetic(['--version'])
  backend_text=(backend.stdout+backend.stderr).decode('utf-8','replace')
  match=re.search(r'\((openssl|gnutls|nss|gcrypt|mscrypto|mscng)\)',backend_text,re.I)
  print('XMLSEC_BACKEND: '+(match.group(1).upper() if match else 'DESCONHECIDO'),flush=True)
  gen=subprocess.run(['openssl','genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:2048','-out','probe-key.pem'],cwd=t,capture_output=True,timeout=15)
  if gen.returncode: raise RuntimeError('PROBE_KEY')
  pub=subprocess.run(['openssl','pkey','-in','probe-key.pem','-pubout','-out','probe-public.pem'],cwd=t,capture_output=True,timeout=10)
  if pub.returncode: raise RuntimeError('PROBE_PUBLIC')
  def template(namespaced, mode):
   # Construct independently; never copy any part of the fiscal XML.
   test=E.Element(q('DPS') if namespaced else 'DPS',nsmap={None:ns} if namespaced else None)
   E.SubElement(test,q('infDPS') if namespaced else 'infDPS',Id='TESTE').text='teste'
   sig=E.SubElement(test,d('Signature'),nsmap={None:ds}); si=E.SubElement(sig,d('SignedInfo'))
   E.SubElement(si,d('CanonicalizationMethod'),Algorithm='http://www.w3.org/TR/2001/REC-xml-c14n-20010315')
   E.SubElement(si,d('SignatureMethod'),Algorithm='http://www.w3.org/2001/04/xmldsig-more#rsa-sha256')
   ref=E.SubElement(si,d('Reference'),URI='#TESTE'); ts=E.SubElement(ref,d('Transforms'))
   for alg in ['http://www.w3.org/2000/09/xmldsig#enveloped-signature','http://www.w3.org/TR/2001/REC-xml-c14n-20010315']: E.SubElement(ts,d('Transform'),Algorithm=alg)
   E.SubElement(ref,d('DigestMethod'),Algorithm='http://www.w3.org/2001/04/xmlenc#sha256'); E.SubElement(ref,d('DigestValue')); E.SubElement(sig,d('SignatureValue'))
   if mode=='NAMED': E.SubElement(E.SubElement(sig,d('KeyInfo')),d('KeyName')).text='coreorca'
   if mode=='CERT': E.SubElement(E.SubElement(E.SubElement(sig,d('KeyInfo')),d('X509Data')),d('X509Certificate'))
   E.ElementTree(test).write(str(t/'probe.xml'),encoding='UTF-8',xml_declaration=True)
  certgen=subprocess.run(['openssl','req','-new','-x509','-key','probe-key.pem','-subj','/CN=CoreOrca Synthetic Test','-days','1','-out','probe-cert.pem'],cwd=t,capture_output=True,timeout=10)
  if certgen.returncode: raise RuntimeError('PROBE_CERT')
  helptext=synthetic(['--help-sign']); helptext=(helptext.stdout+helptext.stderr).decode('utf-8','replace')
  searchflag=['--lax-key-search'] if '--lax-key-search' in helptext else []
  results={}
  for label,mode,keyopt,keyfile in [('AUTO','NONE','--privkey-pem','probe-key.pem'),('NAMED','NAMED','--privkey-pem:coreorca','probe-key.pem'),('CERT','CERT','--privkey-pem','probe-key.pem,probe-cert.pem'),('CERT_NAMED','CERT','--privkey-pem:coreorca','probe-key.pem,probe-cert.pem'),('CERT_LAX','CERT','--privkey-pem','probe-key.pem,probe-cert.pem')]:
   if label=='CERT_LAX' and not searchflag: continue
   template(True,mode)
   opts=['--id-attr:Id',ns+':infDPS','--enabled-reference-uris','same-doc']
   (t/'probe-signed.xml').unlink(missing_ok=True)
   ok=report(label+'_SIGN',synthetic(['--sign',*opts,*(searchflag if label=='CERT_LAX' else []),keyopt,keyfile,'--output','probe-signed.xml','probe.xml']))
   if ok:
    verifyopts=['--pubkey-pem:coreorca' if mode=='NAMED' else '--pubkey-pem','probe-public.pem'] if mode!='CERT' else ['--pubkey-cert-pem','probe-cert.pem','--insecure']
    ok=report(label+'_VERIFY',synthetic(['--verify',*opts,*(searchflag if label=='CERT_LAX' else []),*verifyopts,'probe-signed.xml']))
   results[label]=ok
  # Only use a mode that preserves the fiscal X509Data template.
  selected=next((mode for mode in ('CERT_NAMED','CERT','CERT_LAX') if results.get(mode)),None)
  if selected is None: raise RuntimeError('PROBE_CERT_FAILED')
  print('XMLSEC_MODO_CHAVE: '+selected,flush=True)
  print('XMLSEC_AUTOTESTE: OK',flush=True)
 stage='ASSINATURA'
 print('XMLSEC_OPERACAO: ASSINAR_DPS',flush=True)
 idarg=ns+':infDPS'
 xmlsec_run(['--sign',*(searchflag if selected=='CERT_LAX' else []),'--id-attr:Id',idarg,'--enabled-reference-uris','same-doc',('--privkey-pem:coreorca' if selected=='CERT_NAMED' else '--privkey-pem'),str(p/'key.pem')+','+str(p/'cert.pem'),'--output',str(p/'signed.xml'),str(p/'template.xml')])
 print('ASSINATURA: OK',flush=True)
 stage='VERIFICACAO_ASSINATURA'
 check=E.parse(str(p/'signed.xml'),parser).getroot()
 assert all(isinstance(n.tag,str) and n.prefix is None and all(k is None for k in n.nsmap) for n in check.iter())
 print('XML_SEM_PREFIXOS: OK',flush=True)
 assert check.find(q('infDPS')).get('Id')==ident
 assert check.find(d('Signature')).find(d('SignedInfo')).find(d('Reference')).get('URI')=='#'+ident
 print('XMLSEC_OPERACAO: VERIFICAR_DPS',flush=True)
 xmlsec_run(['--verify',*(searchflag if selected=='CERT_LAX' else []),'--id-attr:Id',idarg,'--enabled-reference-uris','same-doc','--pubkey-cert-pem',str(p/'cert.pem'),'--insecure',str(p/'signed.xml')])
 print('VERIFICACAO_ASSINATURA: OK',flush=True)
 stage='XSD_VALIDACAO'
 signed=E.parse(str(p/'signed.xml'),parser)
 if not xsd.validate(signed):
  for e in list(xsd.error_log)[:10]:
   print('XSD_ERRO: '+str(e.type)+' LINHA: '+str(e.line),flush=True)
   diagnostico_xsd(e,signed)
  raise ValueError('XSD')
 print('XSD: OK',flush=True)
 (p/'id.txt').write_text(ident)
except Exception as exc:
 print('PYTHON_TIPO: '+type(exc).__name__,flush=True)
 print(stage+': FALHA',flush=True); sys.exit(1)
