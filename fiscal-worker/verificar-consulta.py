import sys, pathlib, base64, subprocess
from lxml import etree
from cryptography import x509
from cryptography.hazmat.primitives import serialization
p=pathlib.Path(sys.argv[1]); ns='http://www.sped.fazenda.gov.br/nfse'; ds='http://www.w3.org/2000/09/xmldsig#'
try:
 parser=etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False)
 root=etree.parse(str(p/'signed.xml'),parser); assert not root.docinfo.doctype
 r=root.getroot(); info=r.find('{'+ns+'}infDPS'); sig=r.find('{'+ds+'}Signature'); assert len(r)==2 and info is not None and sig is not None
 assert info.findtext('{'+ns+'}tpAmb')=='2'; id=info.get('Id'); assert sig.find('{'+ds+'}SignedInfo/{'+ds+'}Reference').get('URI')=='#'+id
 cert=x509.load_pem_x509_certificate((p/'cert.pem').read_bytes()); embedded=base64.b64decode(sig.findtext('.//{'+ds+'}X509Certificate')); assert embedded==cert.public_bytes(serialization.Encoding.DER)
 schema=etree.XMLSchema(etree.parse('fiscal-worker/xsd/DPS_v1.01.xsd',parser)); schema.assertValid(root)
 (p/'pub.pem').write_bytes(cert.public_key().public_bytes(serialization.Encoding.PEM,serialization.PublicFormat.SubjectPublicKeyInfo))
 result=subprocess.run(['xmlsec1','--verify','--pubkey-pem',str(p/'pub.pem'),'--id-attr:Id',ns+':infDPS','--enabled-reference-uris','same-doc',str(p/'signed.xml')],capture_output=True,timeout=20); assert result.returncode==0
 print(id)
except Exception: sys.exit(1)
