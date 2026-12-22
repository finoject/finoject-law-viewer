import { createRemoteJWKSet, jwtVerify } from 'jose';

const issuer = 'https://token.actions.githubusercontent.com';
const audience = 'https://finoject-proxy.kimihiro-mine.workers.dev/briefing';
const repo = 'finoject/finoject-reg-monitor';
const workflow = repo + '/.github/workflows/chaindetective-weekly.yml@refs/heads/main';
const keys = createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));

// ID はリポジトリの改名・移管・同名再作成による取り違えを防ぐ。
export async function verifyRun(token, keySet = keys) {
  const {payload:p} = await jwtVerify(token, keySet, {
    issuer, audience, algorithms:['RS256'], requiredClaims:['exp','iat'], maxTokenAge:'10m', clockTolerance:5
  });
  return p.repository_id === '1269799733' && p.repository_owner_id === '91297569' &&
    p.repository === repo && p.ref === 'refs/heads/main' && p.event_name === 'workflow_dispatch' &&
    p.workflow_ref === workflow && (!p.job_workflow_ref || p.job_workflow_ref === workflow);
}

export async function allowBriefing(request, env) {
  const token = (request.headers.get('x-briefing-token') || '').trim();
  if (!token || token.length > 8192) return false;
  // 既存の手動実行用シークレットが明示設定された環境のみ。未設定時は必ずOIDCを要求。
  const configured = (env?.BRIEFING_TOKEN || '').trim();
  if (configured && token === configured) return true;
  try { return await verifyRun(token); } catch { return false; }
}
