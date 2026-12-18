// 이 컴퓨터(또는 작업 서버)에서 자료 원천 세 곳에 닿는지 한 번씩 불러 본다. 키는 찍지 않는다.
//   node data-pipeline/probe.mjs
// 왜 있나: 2026-12-18 주간 작업에서 공공데이터포털·유치원알리미가 "fetch failed" 로만 끝나 원인을 알 수 없었다.
import { existsSync, readFileSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
function env(key) {
  if (process.env[key]) return process.env[key];
  for (const file of [path.join(root, '.env'), path.join(root, '..', '.env')]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(`${key}=`));
    if (line) return line.slice(key.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  return '';
}
const rawData = env('DATA_GO_KR_API_KEY');
const dataKey = rawData.includes('%') ? decodeURIComponent(rawData) : rawData;
const neisKey = env('OPEN_NEIS_API_KEY');
const kgKey = env('KINDER_API_KEY');
const secrets = [dataKey, encodeURIComponent(dataKey), neisKey, kgKey, encodeURIComponent(kgKey)].filter(Boolean);
const mask = (text) => secrets.reduce((out, secret) => out.replaceAll(secret, '***'), String(text));

const targets = [
  ['나이스', `https://open.neis.go.kr/hub/schoolInfo?KEY=${neisKey}&Type=json&pIndex=1&pSize=1&ATPT_OFCDC_SC_CODE=B10`],
  ['유치원알리미', `https://e-childschoolinfo.moe.go.kr/api/notice/basicInfo2.do?key=${encodeURIComponent(kgKey)}&sidoCode=11&sggCode=11680`],
  ['공공데이터포털(체육도장업)', `https://apis.data.go.kr/1741000/martial_arts_dojo/info?${new URLSearchParams({ serviceKey: dataKey, pageNo: '1', numOfRows: '1', returnType: 'json' })}`],
  ['공공데이터포털(수영장업)', `https://apis.data.go.kr/1741000/swimming_pools/info?${new URLSearchParams({ serviceKey: dataKey, pageNo: '1', numOfRows: '1', returnType: 'json' })}`],
];

try {
  const trace = await (await fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(10_000) })).text();
  console.log(`이 컴퓨터가 있는 곳: ${trace.match(/^loc=(.*)$/m)?.[1] ?? '?'} (ip ${trace.match(/^ip=(.*)$/m)?.[1] ?? '?'})`);
} catch (error) {
  console.log(`있는 곳 확인 실패: ${error.message}`);
}

let failed = 0;
for (const [name, url] of targets) {
  const host = new URL(url).hostname;
  let address = '';
  try {
    address = (await lookup(host)).address;
  } catch (error) {
    address = `DNS 실패 ${error.code ?? error.message}`;
  }
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const started = Date.now();
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      const text = await res.text();
      console.log(`[${res.ok ? '됨' : '안 됨'}] ${name} (${host} → ${address}) ${attempt}번째: HTTP ${res.status}, ${Date.now() - started}ms, ${mask(text.slice(0, 80).replace(/\s+/g, ' '))}`);
      if (!res.ok) failed += 1;
    } catch (error) {
      failed += 1;
      const cause = error.cause ?? {};
      console.log(`[안 됨] ${name} (${host} → ${address}) ${attempt}번째: ${error.name} ${mask(error.message)} / 원인 ${cause.code ?? ''} ${mask(cause.message ?? '')}, ${Date.now() - started}ms`);
    }
  }
}
console.log(failed === 0 ? '모두 닿았어요.' : `실패 ${failed}번`);
