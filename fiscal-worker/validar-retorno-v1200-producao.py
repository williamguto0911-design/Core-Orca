import sys
from pathlib import Path
from lxml import etree
from decimal import Decimal
try:
 p=Path(sys.argv[1]); dps,chave=sys.argv[2:]; ns={'n':'http://www.sped.fazenda.gov.br/nfse'}
 def parse(name):
  t=etree.parse(str(p/name),etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False)); assert not t.docinfo.doctype; return t
 a=parse('nfse.xml'); b=parse('signed.xml'); info=a.xpath('/n:NFSe/n:infNFSe',namespaces=ns); assert len(info)==1 and info[0].get('Id')=='NFS'+chave
 x=info[0].xpath('./n:DPS/n:infDPS',namespaces=ns); y=b.xpath('/n:DPS/n:infDPS',namespaces=ns); assert len(x)==len(y)==1 and x[0].get('Id')==y[0].get('Id')==dps
 def val(e,path): return e.xpath('string('+path+')',namespaces=ns)
 assert val(x[0],'n:tpAmb')=='1'
 for field in ['n:prest/n:CNPJ','n:toma/n:CPF','n:toma/n:CNPJ','n:serv/n:cServ/n:cTribNac','n:serv/n:cServ/n:xDescServ','n:cLocEmi']:
  assert val(x[0],field)==val(y[0],field)
 assert Decimal(val(x[0],'n:valores/n:vServPrest/n:vServ'))==Decimal(val(y[0],'n:valores/n:vServPrest/n:vServ'))
except Exception: sys.exit(1)
