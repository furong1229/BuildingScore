import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const f=readFileSync(process.argv[2]||new URL('./app.mjs',import.meta.url),'utf8')
const block=f.slice(f.indexOf('function analysisProblem('),f.indexOf('async function recognizePhoto('))
const service=f.slice(f.indexOf('function showService('),f.indexOf('const partColors='))
const ui={uploadPurpose:{},aiStatus:{textContent:'检查中'}}
const show=new Function('$','photoFile','uploadPurpose','modelStatus',service+';return showService')(
  key=>ui[key],new Blob(['library photo']),'上传','检查中')
show(false)
assert.match(ui.aiStatus.textContent,/离线/)
show(true)
assert.match(ui.aiStatus.textContent,/就绪/)
assert.equal(ui.uploadPurpose.textContent,'上传')
ui.aiStatus.textContent='已生成乐谱'
show(false)
show(true)
assert.equal(ui.aiStatus.textContent,'已生成乐谱')
const id='1234567890123-00000000-0000-0000-0000-000000000000'
const pending=()=>Response.json({jobId:id},{status:202})
const fault=(code=502)=>new Response('<html>not data</html>',{status:code})
async function run(samples,stale=false,local=false){
 let post=0,poll=0
 const messages=[]
 const f=async (path,options)=>{
   if(local)assert.equal(options.headers['X-BuildingScore-Job'],id)
   if(options.method==='POST'){post++;assert.equal(path,'/api/analyze')}
   else {poll++;assert.equal(path,'/api/jobs/'+id)}
   const v=samples.shift();assert.ok(v,'too many calls');if(v instanceof Error)throw v;return v
 }
 const {analysisReply,analysisProblem}=new Function('fetch','analysisStatus','setTimeout',block+';return {analysisReply,analysisProblem}')(f,m=>messages.push(m),fn=>fn())
 try{
  const {result,response}=await analysisReply('/api/analyze',new Blob(['test']),()=>!stale||poll<1,local?id:null)
  return {poll,messages,result,msg:result?.building?'ok':(response?analysisProblem(response,result):'discard')}
 }catch(e){return {poll,messages,msg:e.message}}
 finally {assert.equal(post,1)}
}
const success=()=>Response.json({building:{components:[]}})
assert.equal((await run([new TypeError('connection lost'),pending(),success()],false,true)).msg,'ok')
assert.equal((await run([fault(200),success()],false,true)).msg,'ok')
assert.equal((await run([fault(415)],false,true)).poll,0)
assert.equal((await run([success()],false,true)).poll,0)
const good=Response.json({building:{components:[]}})
const v=await run([pending(),fault(),new TypeError('interrupted'),pending(),new DOMException('timed out','TimeoutError'),good])
assert.equal(v.msg,'ok')
assert.equal(v.poll,5)
assert.equal(v.messages.length,4)
assert.match((await run([fault(415)])).msg,/静态/)
assert.match((await run([fault(413)])).msg,/过大/)
assert.match((await run([fault(404)])).msg,/地址/)
assert.match((await run([fault(502)])).msg,/502/)
assert.equal((await run([pending(),Response.json({error:'格式提示'},{status:415})])).msg,'格式提示')
assert.equal((await run([pending(),fault(),fault(),fault(),fault()])).poll,4)
assert.equal((await run([pending(),fault()],true)).poll,1)
assert.match((await run([Response.json({jobId:'not-an-id'},{status:202})])).msg,/有效任务/)
console.log('PASS upload errors, recovery from invalid gateway/network replies, no duplicate photo, backoff and stale selection')
