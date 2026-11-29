import sys, re, pathlib
from lxml import etree as E
from cryptography import x509
from cryptography.x509.oid import ObjectIdentifier

def audit(xml, cert, municipio):
 ns={'n':'http://www.sped.fazenda.gov.br/nfse'}
 root=E.fromstring(xml,E.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
 info=root.find('n:infDPS',ns)
 def val(path): return info.findtext(path, namespaces=ns) or ''
 for name,path,pattern in [('MUNICIPIO','n:cLocEmi',r'\d{7}'),('TPEMIT','n:tpEmit',r'[123]'),('OPSIMPNAC','n:prest/n:regTrib/n:opSimpNac',r'[123]'),('REGAPTRIBSN','n:prest/n:regTrib/n:regApTribSN',r'[123]'),('REGESPTRIB','n:prest/n:regTrib/n:regEspTrib',r'\d{1,2}'),('DHEMI','n:dhEmi',r'\d{4}-\d{2}-\d{2}T[0-9:+Z-]{8,20}'),('DCOMPET','n:dCompet',r'\d{4}-\d{2}-\d{2}')]:
  v=val(path);
  if name=='REGAPTRIBSN' and not v and val('n:prest/n:regTrib/n:opSimpNac')=='2':
   print('AUDIT_REGAPTRIBSN: AUSENTE_MEI'); continue
  print('AUDIT_'+name+': '+(v if re.fullmatch(pattern,v) else 'AUSENTE_OU_INVALIDO'))
 cnpj=val('n:prest/n:CNPJ'); ident=info.get('Id',''); ok=bool(re.fullmatch(r'\d{14}',cnpj) and re.fullmatch(r'[0-9]{7}',municipio) and val('n:cLocEmi')==municipio and ident.startswith('DPS'+municipio+'2'+cnpj))
 print('AUDIT_CNPJ_ID: '+('OK' if ok else 'FALHA'))
 if not ok: return False
 # ICP-Brasil otherName CNPJ OID, DER string with 14 digits only.
 try: names=cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.OtherName)
 except x509.ExtensionNotFound: names=[]
 values=[]
 for n in names:
  if n.type_id==ObjectIdentifier('2.16.76.1.3.3'):
   m=re.fullmatch(rb'[\x04\x0c\x13\x16]\x0e([0-9]{14})',n.value)
   if m: values.append(m.group(1).decode())
 match=bool(values and all(v==cnpj for v in values))
 print('AUDIT_CNPJ_CERT: '+('OK' if match else 'DIVERGENTE' if values else 'NAO_IDENTIFICADO'))
 return match
if __name__=='__main__':
 try:
  p=pathlib.Path(sys.argv[1]); ok=audit((p/'signed.xml').read_bytes(),x509.load_pem_x509_certificate((p/'cert.pem').read_bytes()),(p/'municipio.txt').read_text().strip()); sys.exit(0 if ok else 1)
 except Exception: print('AUDIT_EXECUCAO: FALHA'); sys.exit(1)
