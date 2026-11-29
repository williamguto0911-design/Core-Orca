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
except Exception: sys.exit(1)
