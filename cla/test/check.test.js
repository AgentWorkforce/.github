'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {run, hash, digest, statement, version, hub, receiptPath, configPath, branch} = require('../index');
const terms = fs.readFileSync(path.join(__dirname, '../../CLA.md'));
const user = {id: 42, login: 'person', type: 'User'};
const config = {version, statement, digest, issue: 17, revision: 'a'.repeat(40)};
const comment = {id: 231, user, body: statement, created_at:'2026-09-14T12:00:00Z',updated_at:'2026-09-14T12:00:00Z'};
const event = {repository:{full_name:hub}, action:'created', sender:user, issue:{number:17,state:'open'},comment};
function fixture() {
  const files = new Map([[configPath, JSON.stringify(config)]]);
  const statuses = [], writes = [];
  let author = user;
  async function request(route, method = 'GET', body) {
    const prefix = hub + '/contents/';
    if (route.startsWith(prefix)) {
      const [name,ref] = route.slice(prefix.length).split('?ref=');
      if (method === 'PUT') {
        assert.equal(body.branch,branch);
        assert.equal(name,receiptPath(user.id));
        assert.ok(!files.has(name));
        files.set(name,Buffer.from(body.content,'base64').toString());
        writes.push(name);
        return;
      }
      assert.equal(ref,name === 'CLA.md' ? config.revision : branch);
      const value = name === 'CLA.md' ? terms : files.get(name);
      if (value === undefined) throw Object.assign(Error('missing'),{status:404});
      return {encoding:'base64',type:'file',content:Buffer.from(value).toString('base64')};
    }
    if (route === hub + '/issues/comments/231/reactions') return;
    if (route.endsWith('/pulls/3')) return {state:'open',user:author,
      base:{repo:{full_name:route.split('/pulls/')[0]}},head:{sha:'f'.repeat(40)}};
    assert.equal(method,'POST');
    assert.ok(route.endsWith('/statuses/'+'f'.repeat(40)));
    statuses.push(body);
  }
  return {request,files,statuses,writes,author:value=>{author=value;},
    sign:(overrides={})=>run({...event,...overrides},'issue_comment',request),
    pr:(repo='relay')=>run({repository:{full_name:'AgentWorkforce/'+repo},
      pull_request:{number:3}},'pull_request_target',request)};
}
test('terms match pinned digest',()=>assert.equal(hash(terms),digest));
test('sign once, recheck original PR, reuse across projects after rename',async()=>{
  const f=fixture();
  assert.equal(await f.pr(),false);
  assert.equal(f.statuses[0].state,'failure');
  await f.sign();
  await f.sign();
  assert.equal(f.writes.length,1);
  assert.equal(JSON.parse(f.files.get(receiptPath(42))).accepted,comment.created_at);
  await run({...event,repository:{full_name:'AgentWorkforce/relay'},issue:{number:3,pull_request:{}},
    comment:{body:'/cla recheck'}},'issue_comment',f.request);
  assert.equal(f.statuses.at(-1).state,'success');
  f.author({...user,login:'renamed'});
  assert.equal(await f.pr('infra'),true);
  f.author({...user,id:43});
  assert.equal(await f.pr(),false);
});
test('ignore edits, quotes, other issues, bots, spoofed actors, private and unrelated repos',async()=>{
  const f=fixture();
  for (const data of [{action:'edited'},{comment:{...comment,updated_at:'later'}},
    {comment:{...comment,body:'> '+statement}},{issue:{number:18,state:'open'}},
    {comment:{...comment,user:{...user,type:'Bot'}}},{sender:{id:41}},
    {repository:{full_name:hub,private:true}},{repository:{full_name:'elsewhere/.github'}},
    {repository:{full_name:'AgentWorkforce/relay'}},{issue:{number:17,state:'open',pull_request:{}}}])
    await f.sign(data);
  assert.equal(f.writes.length,0);
});
test('unknown version, corrupted records and API errors fail closed',async()=>{
  const f=fixture();
  f.files.set(receiptPath(42),'{"id":42}');
  await assert.rejects(f.pr(),/Invalid acceptance/);
  f.files.set(configPath,JSON.stringify({...config,version:'2.0'}));
  await assert.rejects(f.pr(),/Unrecognized/);
  f.files.delete(configPath);
  await assert.rejects(f.pr(),/missing/);
  assert.deepEqual(f.statuses.map(s=>s.state),['error','error','error']);
});
test('only named dependency bots are exempt',async()=>{
  const f=fixture();
  f.author({...user,type:'Bot',login:'dependabot[bot]'});
  await f.pr();
  assert.equal(f.statuses[0].state,'success');
  f.author({...user,type:'Bot',login:'another[bot]'});
  assert.equal(await f.pr(),false);
});
const activate = require('../activate');
test('activation previews without writes, pins exact terms, refuses a second activation',()=>{
  let writes=0;
  let active=false;
  function request(route,body) {
    if (body) writes++;
    if (route.startsWith('contents/CLA.md')) return {content:terms.toString('base64')};
    if (route.startsWith('git/matching-refs/')) return [{ref:'refs/heads/'+branch}];
    if (route.startsWith('git/trees/')) return {tree:active?[{path:configPath}]:[]};
    if (route==='issues') return {number:config.issue,html_url:'test'};
    assert.equal(route,'contents/'+configPath);
    assert.deepEqual(JSON.parse(Buffer.from(body.data.content,'base64')),config);
    active=true;
  }
  assert.ok(activate(config.revision,false,request).body.includes(statement));
  assert.equal(writes,0);
  assert.deepEqual(activate(config.revision,true,request),config);
  assert.throws(()=>activate(config.revision,true,request),/unused version/);
  assert.equal(writes,2);
});
