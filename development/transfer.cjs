// Exercise the real Java updater against synthetic, ephemeral distribution data.
const fs=require('node:fs'),crypto=require('node:crypto'),cp=require('node:child_process')
process.chdir(process.argv[2])
const key=fs.readFileSync('assets/lab-update.bin')
for(const file of ['verify.apk','multi.bin']){
 if(file==='multi.bin')fs.writeFileSync(file,Buffer.concat([fs.readFileSync('verify.apk'),Buffer.alloc(524289)]))
 const body=fs.readFileSync(file),sha=crypto.createHash('sha256').update(body).digest('hex')
 const chunks=[]
 for(let i=0;i<body.length;i+=524288){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(sha+':'+i,'ascii'))
  chunks.push(iv,cipher.update(body.subarray(i,i+524288)),cipher.final(),cipher.getAuthTag())
 }
 fs.writeFileSync('stream',Buffer.concat(chunks))
 fs.writeFileSync('resume',Buffer.concat(chunks).subarray(body.length>524288?524288+28:0))
 cp.execFileSync('java',['-Djava.io.tmpdir='+process.cwd(),'-cp','check','app.neartalk.lab04.BlockTest',file,'stream','assets/lab-update.bin',sha,'resume'],{stdio:'inherit'})
}
