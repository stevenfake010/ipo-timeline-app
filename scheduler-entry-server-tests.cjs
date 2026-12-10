const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const handler=require('./api/workspace');
const key='a'.repeat(64);
process.env.IPO_ENTRY_SIGNING_KEY=key;
process.env.IPO_ENTRY_CREDENTIAL_MAC=createHmac('sha256',key).update('login:'+JSON.stringify(['Test','001'])).digest('hex');
async function call(url,req={}){
  let result;
  await handler({url,method:'GET',headers:{},...req},{writeHead(status,headers){result={status,headers};},end(body){result.body=body;}});
  return result;
}
const form=(number,headers={})=>({method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...headers},body:{name:'Test',number}});
(async()=>{
  const publicPage=await call('/scheduler.html');
  assert.match(publicPage.body,/登录工作台/);
  assert.doesNotMatch(publicPage.body,/createDialog|sessionStorage/);
  assert.equal((await call('/scheduler-app.js')).status,401);
  assert.equal((await call('/api/workspace.js?asset=scheduler-app.js')).status,401);
  assert.equal((await call('/api/workspace',form('001',{'sec-fetch-site':'cross-site'}))).status,403);
  assert.equal((await call('/api/workspace',form('002'))).status,401);
  const login=await call('/api/workspace',form('001'));
  assert.equal(login.status,303);
  assert.match(login.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Strict/);
  const cookie=login.headers['Set-Cookie'].split(';')[0];
  assert.match((await call('/scheduler.html',{headers:{cookie}})).body,/createDialog/);
  assert.equal((await call('/scheduler-app.js',{headers:{cookie:cookie+'z'}})).status,401);
  assert.equal((await call('/scheduler-app.js',{headers:{cookie}})).status,200);
  assert.equal((await call('/api/workspace.js?asset=../api/workspace.js',{headers:{cookie}})).status,404);
  for(let i=0;i<6;i++)assert.equal((await call('/api/workspace',form('bad'))).status,401);
  assert.equal((await call('/api/workspace',form('001'))).status,429);
  delete process.env.IPO_ENTRY_SIGNING_KEY;
  assert.equal((await call('/api/workspace',form('001'))).status,503);
  console.log('PASS: server login, signed session, direct access, request throttling, fail closed');
})().catch(e=>{console.error(e);process.exitCode=1;});
