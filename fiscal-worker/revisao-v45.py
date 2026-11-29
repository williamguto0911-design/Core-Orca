import sys, pathlib, json
from decimal import Decimal
from lxml import etree
try:
 p=pathlib.Path(sys.argv[1]); ns='{http://www.sped.fazenda.gov.br/nfse}'
 parser=etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False)
 a=etree.parse(str(p/'preview.xml'),parser); b=etree.parse(str(p/'signed.xml'),parser)
 assert not a.docinfo.doctype and not b.docinfo.doctype
 def tree(e): return (e.tag, sorted(e.attrib.items()),e.text or '',tuple(tree(c) for c in e if isinstance(c.tag,str)))
 x=a.getroot().find(ns+'infDPS'); y=b.getroot().find(ns+'infDPS'); assert tree(x)==tree(y)
 o=json.loads((p/'origin.json').read_text()); assert o['tipo'] in ('orcamento','os','recibo')
 assert Decimal(str(o['valor']))==Decimal(y.findtext(ns+'valores/'+ns+'vServPrest/'+ns+'vServ'))
 # The official CLI verifies the signature separately. This is an additional diagnostic.
 import hashlib, base64, copy
 ds='{http://www.w3.org/2000/09/xmldsig#}'
 digest=base64.b64decode(b.getroot().findtext('.//'+ds+'DigestValue'),validate=True)
 raw=etree.tostring(y,method='c14n',with_comments=False)
 normalized=etree.tostring(etree.fromstring(etree.tostring(y,with_tail=False),parser),method='c14n',with_comments=False)
 context=hashlib.sha256(raw).digest()==digest
 isolated=hashlib.sha256(normalized).digest()==digest
 # Diagnose serializer discrepancy only; never modify signed bytes.
 profile=all(isinstance(n.tag,str) and n.tag.startswith(ns) and n.prefix is None and n.nsmap=={None:ns[1:-1]} and all(not k.startswith('{') for k in n.attrib) for n in y.iter())
 profile=profile and all(not k.startswith('{http://www.w3.org/XML/1998/namespace}') for n in y.iterancestors() for k in n.attrib)
 artifact=profile and not context and isolated and raw.replace(b' xmlns=""',b'')==normalized
 print('C14N_NAMESPACE_SERIALIZADOR: '+('CONFIRMADO' if artifact else 'NAO_CONFIRMADO'))
 print('C14N_PERFIL: '+('OK' if profile else 'DIVERGENCIA'))
 # The worker has already verified the original document with xmlsec1 and XSD.
 print('C14N_DIGEST_MATERIALIZADO: '+('OK' if isolated and profile else 'DIVERGENCIA'))
 code=y.findtext(ns+'serv/'+ns+'cServ/'+ns+'cTribNac')
 regime=y.findtext(ns+'prest/'+ns+'regTrib/'+ns+'opSimpNac')
 print('C14N_CONTEXTO: '+('OK' if context else 'DIVERGENCIA'))
 print('C14N_ISOLADO: '+('OK' if isolated else 'DIVERGENCIA'))
 assert code is not None and len(code)==6 and code.isascii() and code.isdigit()
 print('CODIGO_TRIBUTARIO: '+code)
 print('REGIME_MEI: '+('SIM' if regime=='2' else 'NAO'))
 # Fail closed for any unexplained digest discrepancy. Original XML is verified by xmlsec1 before this step.
 assert profile and isolated and (context or artifact)
 print('BARREIRA_CRIPTOGRAFICA: OK')
 print('REVISAO_TRIBUTARIA: PENDENTE')
except Exception: sys.exit(1)
