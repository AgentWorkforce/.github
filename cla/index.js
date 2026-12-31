'use strict';
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const path = require('node:path');

const hub = 'AgentWorkforce/.github';
const version = '1.0';
const digest = 'd125d37c97beb95c1179b341b1746a6eed8b7b8ea0047ed56149e0cc95eacb4a';
const statement = 'I have read and agree to the Agent Workforce Contributor License Agreement v1.0.';
const branch = 'cla-signatures';
const context = 'Agent Workforce CLA';
const configPath = 'v' + version + '/agreement.json';
const receiptPath = id => 'v' + version + '/signatures/' + id + '.json';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function api(route, method = 'GET', body) {
  const response = await fetch('https://api.github.com/repos/' + route, {
    method, redirect: 'error',
    headers: {Authorization: 'Bearer ' + process.env.GITHUB_TOKEN,
      Accept: 'application/vnd.github+json', 'Content-Type': 'application/json'},
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Object.assign(new Error(method + ' ' + route + ' returned ' + response.status),
    {status: response.status});
  return response.json();
}

async function read(request, file, ref = branch) {
  const item = await request(hub + '/contents/' + file + '?ref=' + ref);
  if (item.type !== 'file' || item.encoding !== 'base64') throw Error('Invalid file response');
  return Buffer.from(item.content, 'base64');
}

async function agreement(request) {
  const config = JSON.parse(await read(request, configPath));
  if (!Number.isSafeInteger(config.issue) || config.issue < 1 || config.version !== version ||
      config.digest !== digest || !/^[0-9a-f]{40}$/.test(config.revision) ||
      config.statement !== statement || hash(await read(request, 'CLA.md', config.revision)) !== digest)
    throw Error('Unrecognized agreement. Check the signing configuration.');
  return config;
}

async function signed(request, config, id) {
  if (!Number.isSafeInteger(id) || id <= 0) throw Error('Invalid account');
  let record;
  try { record = JSON.parse(await read(request, receiptPath(id))); }
  catch (error) { if (error.status === 404) return false; throw error; }
  if (record.id !== id || record.issue !== config.issue || record.digest !== digest ||
      record.version !== version || record.statement !== statement || record.revision !== config.revision ||
      !Number.isSafeInteger(record.comment) || !record.login || !Date.parse(record.accepted))
    throw Error('Invalid acceptance record');
  return true;
}

async function record(event, request) {
  const {issue, comment, sender} = event;
  if (event.action !== 'created' || issue.pull_request || comment.body.trim() !== statement ||
      comment.user.type !== 'User' || comment.user.id !== sender.id ||
      comment.created_at !== comment.updated_at) return;
  const config = await agreement(request);
  if (issue.number !== config.issue || issue.state !== 'open') return;
  const {id, login} = comment.user;
  const entry = {...config, id, login, comment: comment.id, accepted: comment.created_at,
    url: 'https://github.com/' + hub + '/issues/' + config.issue + '#issuecomment-' + comment.id};
  if (!await signed(request, config, id)) {
    try {
      await request(hub + '/contents/' + receiptPath(id), 'PUT', {
        message: 'Record CLA v' + version + ' acceptance for GitHub account ' + id, branch,
        content: Buffer.from(JSON.stringify(entry, null, 2) + '\n').toString('base64')
      });
    } catch (error) {
      // Concurrent delivery may already have created the same account's record.
      if (![409,422].includes(error.status) || !await signed(request, config, id)) throw error;
    }
  }
  await request(hub + '/issues/comments/' + comment.id + '/reactions', 'POST', {content: 'rocket'});
}

async function check(event, request) {
  const repo = event.repository.full_name;
  const number = event.pull_request?.number ?? event.issue?.number;
  if (!Number.isSafeInteger(number) || number < 1) throw Error('Invalid pull request');
  const pr = await request(repo + '/pulls/' + number);
  if (pr.state !== 'open' || pr.base.repo.full_name !== repo) return;
  const sha = pr.head.sha;
  if (!/^[0-9a-f]{40}$/.test(sha)) throw Error('Invalid head');
  const status = (state, description, target_url) =>
    request(repo + '/statuses/' + sha, 'POST', {context, state, description, target_url});
  const docs = 'https://github.com/' + hub + '/blob/main/CONTRIBUTING.md';
  try {
    const config = await agreement(request);
    const link = 'https://github.com/' + hub + '/issues/' + config.issue;
    const automation = pr.user.type === 'Bot' && ['dependabot[bot]','renovate[bot]'].includes(pr.user.login);
    if (automation) return await status('success', 'Dependency update bot. Review third-party licenses separately.', docs);
    if (pr.user.type !== 'User' || !await signed(request, config, pr.user.id)) {
      await status('failure', 'PR author must sign once, then comment /cla recheck on this PR.', link);
      console.log('Sign at ' + link + ' and comment /cla recheck on the pull request.');
      return false;
    }
    await status('success', 'PR author accepted CLA v' + version + '.', link);
    return true;
  } catch (error) {
    await status('error', 'Unable to verify CLA. Ask a maintainer to retry.', docs);
    throw error;
  }
}

async function run(event, name, request = api) {
  const repo = event.repository;
  if (repo.private || !/^AgentWorkforce\/[A-Za-z0-9_.-]+$/.test(repo.full_name)) return;
  if (name === 'issue_comment' && event.action === 'created') {
    if (event.issue.pull_request && event.comment.body.trim() === '/cla recheck')
      return check(event, request);
    if (!event.issue.pull_request && repo.full_name === hub) return record(event, request);
  }
  if (name === 'pull_request_target') return check(event, request);
}

if (require.main === module) {
  run(JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH)), process.env.GITHUB_EVENT_NAME)
    .then(result => { if (result === false) process.exitCode = 1; })
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = {run, hash, digest, version, statement, hub, configPath, receiptPath, branch, signed, agreement};
