# PowerShell yardımcısının taklidi: /ping /state /snapshot /mouse + test kontrolü
import http.server, json, base64, os, sys, threading
D=sys.argv[1]; os.makedirs(D,exist_ok=True)
MOUSE={"down":True}
LOG=open(D+"/log.txt","a")
class H(http.server.BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def send(self,code,body=b"{}"):
        self.send_response(code)
        for k,v in [("Access-Control-Allow-Origin","*"),("Access-Control-Allow-Methods","GET, POST, OPTIONS"),("Access-Control-Allow-Headers","Content-Type"),("Access-Control-Allow-Private-Network","true"),("Connection","close")]: self.send_header(k,v)
        self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_OPTIONS(self): self.send(204,b"")
    def do_GET(self):
        LOG.write("GET "+self.path+"\n"); LOG.flush()
        if self.path=="/ping": return self.send(200,b'{"ok":true,"lockscreen":true}')
        if self.path=="/mouse": return self.send(200,json.dumps(MOUSE).encode())
        if self.path=="/state":
            p=D+"/state.json"
            return self.send(200,open(p,"rb").read()) if os.path.exists(p) else self.send(404)
        self.send(404)
    def do_POST(self):
        b=self.rfile.read(int(self.headers["Content-Length"]))
        LOG.write("POST %s %d\n"%(self.path,len(b))); LOG.flush()
        if self.path=="/state": open(D+"/state.json","wb").write(b); return self.send(200)
        if self.path=="/snapshot":
            open(D+"/lock.jpg","wb").write(base64.b64decode(b.decode().split(",",1)[1])); return self.send(200)
        if self.path=="/__mouse": MOUSE["down"]=json.loads(b)["down"]; return self.send(200)
        self.send(404)
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(("127.0.0.1",51777),H).serve_forever()
