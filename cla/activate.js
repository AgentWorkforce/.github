// Maintainer operation from a reviewed checkout of AgentWorkforce/.github.
'use strict';
const {execFileSync} = require('node:child_process');
const {hash,digest,version,statement,hub,configPath,branch} = require('./index');

function github(route, body) {
  const args = ['api','repos/' + hub + '/' + route];
  if (body) args.push('--method',body.method,'--input','-');
  return JSON.parse(execFileSync('gh',args,{encoding:'utf8',
    input:body ? JSON.stringify(body.data) : undefined}));
}

function activate(revision, publish, request = github) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Supply the reviewed commit SHA.');
  const file = ref => Buffer.from(request('contents/CLA.md?ref=' + ref).content,'base64');
  if (hash(file(revision)) !== digest || hash(file('main')) !== digest)
    throw Error('Approved text must match the reviewed revision and main.');
  const url = 'https://github.com/' + hub + '/blob/' + revision + '/CLA.md';
  const issue = {
    title:'Sign the Agent Workforce CLA v' + version,
    body:'Read the [full agreement](' + url + ') before signing. You keep ownership and grant Agent Workforce, Inc. rights including commercial relicensing and a patent license. Confirm your authority, including any employer permission.\n\n' +
      'To accept for all covered public projects, post this exact statement as a new comment from your own account. Your username, account ID, acceptance, time and a link to the comment will be public and retained in the signature history. Do not include personal details.\n\n' +
      '~~~\n' + statement + '\n~~~\n\nWait for the 🚀 reaction. Then comment `/cla recheck` on your pull request. For help contact founders@agentrelay.com.'
  };
  if (!publish) return issue;
  const ref = 'heads/' + branch;
  const refs = request('git/matching-refs/' + ref);
  if (!refs.some(r=>r.ref === 'refs/' + ref))
    request('git/refs',{method:'POST',data:{ref:'refs/' + ref,sha:revision}});
  const existing = request('git/trees/' + branch + '?recursive=1');
  if (existing.truncated || existing.tree.some(e=>e.path === configPath))
    throw Error('Cannot verify an unused version. Do not overwrite an agreement.');
  const opened = request('issues',{method:'POST',data:issue});
  console.log('Created',opened.html_url);
  const config = {version,statement,revision,digest,issue:opened.number};
  request('contents/' + configPath,{method:'PUT',data:{
    branch,message:'Activate CLA v' + version,
    content:Buffer.from(JSON.stringify(config,null,2)+'\n').toString('base64')
  }});
  return config;
}

if (require.main === module) console.log(activate(process.argv[2],process.argv[3] === '--publish'));
module.exports = activate;
