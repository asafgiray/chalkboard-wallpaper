# PowerShell yardımcısının taklidi: /ping /state /snapshot
import http.server, json, base64, os, sys, threading, re
D=sys.argv[1]; os.makedirs(D,exist_ok=True)
LOG=open(D+"/log.txt","a")
class H(http.server.BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def allowed(self):
        o=self.headers.get("Origin")
        return (not o) or re.match(r"^https?://([a-z0-9-]+\.)*localhost(:\d+)?$",o) or re.match(r"^http://127\.0\.0\.1(:\d+)?$",o)
    def send(self,code,body=b"{}"):
        self.send_response(code)
        o=self.headers.get("Origin")
        if o and self.allowed(): self.send_header("Access-Control-Allow-Origin",o); self.send_header("Vary","Origin")
        for k,v in [("Access-Control-Allow-Methods","GET, POST, OPTIONS"),("Access-Control-Allow-Headers","Content-Type"),("Access-Control-Allow-Private-Network","true"),("Connection","close")]: self.send_header(k,v)
        self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_OPTIONS(self):
        if not self.allowed(): return self.send(403)
        self.send(204,b"")
    def do_GET(self):
        if not self.allowed(): return self.send(403)

        LOG.write("GET "+self.path+"\n"); LOG.flush()
        if self.path=="/ping": return self.send(200,b'{"ok":true,"lockscreen":true}')
        if self.path=="/state":
            p=D+"/state.json"
            return self.send(200,open(p,"rb").read()) if os.path.exists(p) else self.send(404)
        self.send(404)
    def do_POST(self):
        if not self.allowed(): return self.send(403)

        b=self.rfile.read(int(self.headers["Content-Length"]))
        LOG.write("POST %s %d\n"%(self.path,len(b))); LOG.flush()
        if self.path=="/state":   # gerçek helper gibi: önce geçici dosya, sonra yer değiştir (yarım dosya kalmaz)
            open(D+"/state.json.tmp","wb").write(b); os.replace(D+"/state.json.tmp",D+"/state.json"); return self.send(200)
        if self.path=="/snapshot":
            if not (b[:2]==b"\xff\xd8" or b[:4]==b"\x89PNG"): return self.send(400)   # gerçek helper gibi: ham JPEG/PNG
            open(D+"/lock.jpg","wb").write(b); return self.send(200)
        self.send(404)
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(("127.0.0.1",51777),H).serve_forever()
