import sys,re
from lxml import etree as E
try:
 root=E.fromstring(sys.stdin.buffer.read(),E.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
 ns={'n':'http://www.sped.fazenda.gov.br/nfse'}
 cnpj=root.findtext('n:infDPS/n:prest/n:CNPJ',namespaces=ns) or ''
 if not re.fullmatch(r'[0-9]{14}',cnpj): raise ValueError()
 print(cnpj)
except Exception: sys.exit(1)
