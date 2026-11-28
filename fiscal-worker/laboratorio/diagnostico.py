import os, sys, subprocess, tempfile, pathlib, json, hashlib, shutil, base64, traceback
from lxml import etree as E
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography import x509
D='http://www.w3.org/2000/09/xmldsig#'; N='http://www.sped.fazenda.gov.br/nfse'; C='http://www.w3.org/TR/2001/REC-xml-c14n-20010315'; R='http://www.w3.org/2001/04/xmldsig-more#rsa-sha256'; H='http://www.w3.org/2001/04/xmlenc#sha256'
repo=pathlib.Path.cwd(); out=repo/'lab-results'; out.mkdir(exist_ok=True); results=[]
def run(args):
 p=subprocess.run(args,capture_output=True,text=True,timeout=90); print('$', ' '.join(map(str,args)), '\n',p.stdout,p.stderr,flush=True); return p
def must(args):
 p=run(args); assert p.returncode==0, f'exit {p.returncode}'; return p
def test(name,fn):
 try: fn(); status='OK'
 except Exception as e: status='FALHA'; print(type(e).__name__,str(e),flush=True)
 results.append({'teste':name,'status':status}); print(name,status,flush=True)
def q(n): return '{'+D+'}'+n
def template(ns,mode):
 root=E.Element('{'+N+'}DPS' if ns else 'DPS',nsmap={None:N} if ns else None); info=E.SubElement(root,'{'+N+'}infDPS' if ns else 'infDPS',Id='DPS123'); E.SubElement(info,'{'+N+'}valor' if ns else 'valor').text='100.00'; sig=E.SubElement(root,q('Signature'),nsmap={'ds':D}); si=E.SubElement(sig,q('SignedInfo')); E.SubElement(si,q('CanonicalizationMethod'),Algorithm=C); E.SubElement(si,q('SignatureMethod'),Algorithm=R); ref=E.SubElement(si,q('Reference'),URI='#DPS123'); tr=E.SubElement(ref,q('Transforms')); E.SubElement(tr,q('Transform'),Algorithm=D+'enveloped-signature'); E.SubElement(tr,q('Transform'),Algorithm=C); E.SubElement(ref,q('DigestMethod'),Algorithm=H); E.SubElement(ref,q('DigestValue')); E.SubElement(sig,q('SignatureValue'))
 if mode!='auto':
  ki=E.SubElement(sig,q('KeyInfo'))
  if mode=='named': E.SubElement(ki,q('KeyName')).text='lab'
  else: E.SubElement(E.SubElement(ki,q('X509Data')),q('X509Certificate'))
 return root
def write(root,path): E.ElementTree(root).write(str(path),encoding='UTF-8',xml_declaration=True)
def canon(node): return E.tostring(node,method='c14n',exclusive=False,with_comments=False)
def independent(path):
 root=E.parse(str(path)).getroot(); info=root[0]; sig=root.find(q('Signature')); si=sig.find(q('SignedInfo')); ref=si.find(q('Reference')); assert ref.get('URI')=='#'+info.get('Id'); assert base64.b64decode(ref.findtext(q('DigestValue')))==hashlib.sha256(canon(info)).digest(); cert.public_key().verify(base64.b64decode(sig.findtext(q('SignatureValue'))),canon(si),padding.PKCS1v15(),hashes.SHA256())
def cross(path,ns):
 args=['xmlsec1','--verify','--pubkey-pem','pub.pem','--id-attr:Id',N+':infDPS' if ns else 'infDPS',str(path)]; must(args)
with tempfile.TemporaryDirectory() as tmp:
 os.chdir(tmp)
 for cmd in [['git','-C',str(repo),'rev-parse','HEAD'],['openssl','version','-a'],['xmlsec1','--version'],['xmlsec1','--list-transforms'],['xmlsec1','--list-key-data'],['xmlsec1','--help-sign'],['cat','/etc/os-release']]: test(' '.join(cmd),lambda cmd=cmd:must(cmd))
 for name in ['assinar.py','homolog.mjs','laboratorio/diagnostico.py']:
  p=repo/'fiscal-worker'/name
  if p.exists(): print(name,hashlib.sha256(p.read_bytes()).hexdigest())
 must(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout','key.pem','-out','cert.pem','-days','2','-subj','/CN=LAB-FICTICIO']); must(['openssl','pkey','-in','key.pem','-pubout','-out','pub.pem']); cert=x509.load_pem_x509_certificate(pathlib.Path('cert.pem').read_bytes()); pathlib.Path('message').write_bytes(b'LAB'); test('OPENSSL_SIGN_VERIFY',lambda:(must(['openssl','dgst','-sha256','-sign','key.pem','-out','message.sig','message']),must(['openssl','dgst','-sha256','-verify','pub.pem','-signature','message.sig','message'])))
 for ns in [False,True]:
  for mode in ['auto','named','cert','lax']:
   for restricted in [False,True]:
    name=f'CLI_{ns}_{mode}_{restricted}'; dest=out/(name+'.xml')
    def cli():
     write(template(ns,mode),'probe.xml'); args=['xmlsec1','--sign','--id-attr:Id',N+':infDPS' if ns else 'infDPS']; args+=['--enabled-reference-uris','same-doc'] if restricted else []; args+=['--lax-key-search'] if mode=='lax' else []; args+=['--privkey-pem:lab' if mode=='named' else '--privkey-pem','key.pem,cert.pem' if mode in ('cert','lax') else 'key.pem','--output',str(dest),'probe.xml']; must(args)
    test(name,cli)
    if dest.exists(): test(name+'_CRYPTO',lambda:independent(dest)); test(name+'_CROSS',lambda:cross(dest,ns))
 def pyxml():
  import xmlsec
  print('python xmlsec',xmlsec.__version__); root=template(True,'cert'); xmlsec.tree.add_ids(root,['Id']); ctx=xmlsec.SignatureContext(); ctx.key=xmlsec.Key.from_file('key.pem',xmlsec.KeyFormat.PEM); ctx.key.load_cert_from_file('cert.pem',xmlsec.KeyFormat.PEM); ctx.sign(root.find(q('Signature'))); write(root,out/'python-xmlsec.xml')
 def signxml():
  from signxml import XMLSigner, methods
  root=template(True,'auto'); root.remove(root.find(q('Signature'))); signer=XMLSigner(method=methods.detached,signature_algorithm='rsa-sha256',digest_algorithm='sha256',c14n_algorithm=C); sig=signer.sign(root,key=pathlib.Path('key.pem').read_bytes(),cert=pathlib.Path('cert.pem').read_bytes(),reference_uri='#DPS123',id_attribute='Id'); root.append(sig); write(root,out/'signxml.xml')
 for name,fn in [('python-xmlsec',pyxml),('signxml',signxml)]:
  test(name,fn); dest=out/(name+'.xml');
  if dest.exists(): test(name+'_CRYPTO',lambda:independent(dest)); test(name+'_CROSS',lambda:cross(dest,True))
(out/'resultados.json').write_text(json.dumps(results,indent=2)); print(json.dumps(results,indent=2))
