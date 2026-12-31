// Lint tracked web source, JavaScript tooling, and lab code without running them.
const {ESLint}=require('eslint')
const fs=require('node:fs'),path=require('node:path')
const rules={
 'no-dupe-keys':'error','no-dupe-args':'error','no-duplicate-case':'error',
 'no-dupe-else-if':'error','no-unreachable':'error','no-unsafe-finally':'error',
 'no-func-assign':'error','no-const-assign':'error','no-self-assign':['error',{props:false}],
 'no-compare-neg-zero':'error','valid-typeof':'error','use-isnan':'error',
 'no-async-promise-executor':'error',
 'no-loss-of-precision':'error','no-unexpected-multiline':'error'
}
async function run(){
 const lint=new ESLint({overrideConfigFile:true,overrideConfig:{rules}})
 let count=0,errors=0
 const lab=path.join(process.env.NT_SERVICE||'../service','lab')
 const files=fs.globSync(['candidate115/stage/assets/*.js','candidate115/checks/*.cjs','app/assets/*.js','preview/**/*.js','preview/**/*.cjs','design/*.cjs','*.cjs'])
 for(const name of fs.readdirSync(lab))if(name.endsWith('.cjs')&&name!=='release.cjs')files.push(path.join(lab,name))
 for(const file of files.sort()){
  const [result]=await lint.lintText(fs.readFileSync(file,'utf8'),{filePath:path.basename(file)})
  count++;errors+=result.errorCount
  for(const m of result.messages)console.log(file,m.line,m.column,m.ruleId||'parse')
 }
 if(errors)throw Error(errors+' static checks failed')
 console.log('PASS static analysis of '+count+' files')
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
