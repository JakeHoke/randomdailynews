import {mkdir,cp,rm} from "node:fs/promises";
await rm("dist",{recursive:true,force:true});
await mkdir("dist");
for (const path of ["index.html","article.html","components","css","js","_routes.json","_headers"]) await cp(path,"dist/"+path,{recursive:true});
