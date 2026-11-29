"""Offline synthetic schema/signature matrix. Never reads secrets or sends requests."""
import argparse, pathlib, tempfile, subprocess, sys
from datetime import datetime, timezone, timedelta
from lxml import etree as E
p=argparse.ArgumentParser(); p.add_argument('--assinar',action='store_true'); args=p.parse_args()
base=pathlib.Path(__file__).resolve().parent
schema=base/'xsd/DPS_v1.01.xsd'; xsd=E.XMLSchema(E.parse(str(schema)))
now=datetime.now(timezone(timedelta(hours=-3))); cnpj='11222333000181'; mun='4208302'
for i,(reg,op) in enumerate([('MEI','2'),('SN','3'),('LP','1'),('LR','1')],1):
 ap='<regApTribSN>1</regApTribSN>' if op=='3' else ''
 total='<indTotTrib>0</indTotTrib>' if op=='2' else '<pTotTribSN>6.00</pTotTribSN>' if op=='3' else '<pTotTrib><pTotTribFed>5.00</pTotTribFed><pTotTribEst>0.00</pTotTribEst><pTotTribMun>3.00</pTotTribMun></pTotTrib>'
 ident=f'DPS{mun}2{cnpj}80001{i:015d}'
 xml=f'''<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infDPS Id="{ident}"><tpAmb>2</tpAmb><dhEmi>{now.isoformat(timespec='seconds')}</dhEmi><verAplic>CoreOrca-059.12.07</verAplic><serie>80001</serie><nDPS>{i}</nDPS><dCompet>{now.date()}</dCompet><tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>{mun}</cLocEmi><prest><CNPJ>{cnpj}</CNPJ><regTrib><opSimpNac>{op}</opSimpNac>{ap}<regEspTrib>0</regEspTrib></regTrib></prest><toma><CPF>12345678909</CPF><xNome>Tomador sintetico</xNome></toma><indDest>0</indDest><serv><locPrest><cLocPrestacao>{mun}</cLocPrestacao></locPrest><cServ><cTribNac>{'140101' if op=='2' else '070101'}</cTribNac><xDescServ>Teste sintetico sem valor fiscal</xDescServ></cServ></serv><valores><vServPrest><vServ>100.00</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib>{total}</totTrib></trib></valores></infDPS></DPS>'''
 xsd.assertValid(E.fromstring(xml.encode())); print(reg+'_XSD: OK',flush=True)
 if args.assinar:
  with tempfile.TemporaryDirectory() as d:
   t=pathlib.Path(d); (t/'dps.xml').write_text(xml); (t/'municipio.txt').write_text(mun)
   subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=TESTE LOCAL SEM VALOR FISCAL','-keyout',str(t/'key.pem'),'-out',str(t/'cert.pem')],check=True,capture_output=True)
   subprocess.run([sys.executable,str(base/'assinar-real.py'),d,str(schema)],check=True)
   print(reg+'_ASSINATURA_LOCAL: OK',flush=True)
print('MATRIZ CONCLUIDA; NENHUMA TRANSMISSAO',flush=True)
