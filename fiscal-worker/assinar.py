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
 # Use a distinct test number only for the explicitly rejected DPS number 1.
 if num=='1':
  num='2'; info.find(q('nDPS')).text=num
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
 def canon(node):
  return E.tostring(node,method='c14n',exclusive=False,with_comments=False)
 def openssl(args, payload=None):
  result=subprocess.run(['openssl',*args],input=payload,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=20)
  if result.returncode:
   print('OPENSSL_EXIT: '+str(result.returncode),flush=True)
   raise RuntimeError('OPENSSL')
  return result.stdout
 stage='ASSINATURA'
 print('MOTOR_ASSINATURA: OPENSSL',flush=True)
 # infDPS does not contain Signature: enveloped transform is a no-op.
 ref.find(d('DigestValue')).text=base64.b64encode(hashlib.sha256(canon(info)).digest()).decode('ascii')
 cert=openssl(['x509','-in',str(p/'cert.pem'),'-outform','DER'])
 s.find('.//'+d('X509Certificate')).text=base64.b64encode(cert).decode('ascii')
 signature=openssl(['dgst','-sha256','-sign',str(p/'key.pem'),'-sigopt','rsa_padding_mode:pkcs1'],canon(si))
 s.find(d('SignatureValue')).text=base64.b64encode(signature).decode('ascii')
 root.write(str(p/'signed.xml'),encoding='UTF-8',xml_declaration=True)
 print('ASSINATURA: OK',flush=True)
 stage='VERIFICACAO_ASSINATURA'
 check=E.parse(str(p/'signed.xml'),parser).getroot()
 assert all(isinstance(n.tag,str) and n.prefix is None and all(k is None for k in n.nsmap) for n in check.iter())
 print('XML_SEM_PREFIXOS: OK',flush=True)
 ci=check.find(q('infDPS')); cs=check.find(d('Signature')); csi=cs.find(d('SignedInfo'))
 expected=base64.b64decode(csi.find(d('Reference')).findtext(d('DigestValue')),validate=True)
 assert hmac.compare_digest(expected,hashlib.sha256(canon(ci)).digest())
 (p/'signature.bin').write_bytes(base64.b64decode(cs.findtext(d('SignatureValue')),validate=True))
 (p/'public.pem').write_bytes(openssl(['x509','-in',str(p/'cert.pem'),'-pubkey','-noout']))
 openssl(['dgst','-sha256','-verify',str(p/'public.pem'),'-signature',str(p/'signature.bin'),'-sigopt','rsa_padding_mode:pkcs1'],canon(csi))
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
