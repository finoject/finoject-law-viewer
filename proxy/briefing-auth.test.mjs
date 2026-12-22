import {generateKeyPair, SignJWT} from 'jose';
import assert from 'node:assert/strict';
import {verifyRun} from './briefing-auth.js';
const {privateKey,publicKey}=await generateKeyPair('RS256');
const repo='finoject/finoject-reg-monitor';
const claims={repository:repo,repository_id:'1269799733',repository_owner_id:'91297569',ref:'refs/heads/main',
  event_name:'workflow_dispatch',workflow_ref:repo+'/.github/workflows/chaindetective-weekly.yml@refs/heads/main',
  aud:'https://finoject-proxy.kimihiro-mine.workers.dev/briefing',iss:'https://token.actions.githubusercontent.com'};
const check=async (changes,exp='3m')=>{
  const token=await new SignJWT({...claims,...changes}).setProtectedHeader({alg:'RS256'}).setIssuedAt().setExpirationTime(exp).sign(privateKey);
  return verifyRun(token,publicKey).catch(()=>false);
};
assert.equal(await check({}),true);
for(const field of [...Object.keys(claims),'job_workflow_ref']) assert.equal(await check({[field]:'other'}),false,field);
assert.equal(await check({},1),false);
console.log('OIDC policy tests OK');
