const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 let pathname;
 try { pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname); } catch {res.writeHead(400);return res.end();}
 const target=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!target.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 const extension=path.extname(target);
 if(!types[extension]){res.writeHead(404);return res.end();}
 fs.readFile(target,(error,data)=>{if(error){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[extension],'Cache-Control':'no-cache'});res.end(data);});
});
server.listen(4173,'127.0.0.1',()=>console.log(`FES ARENA hazır: http://127.0.0.1:${server.address().port}`));
