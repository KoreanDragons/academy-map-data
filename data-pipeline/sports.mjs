// 체육시설만 받아 이미 만들어진 동네 파일(r/<id>.json)의 sp 를 바꿔 쓴다. 다른 항목은 건드리지 않는다.
//   node data-pipeline/sports.mjs --data <data 폴더> [--today 2026-12-18] [--like 전남광주통합특별시]
//   --like <낱말>: 도로명 주소에 그 낱말이 든 시설만 받아, 있던 sp 에 더하거나 같은 시설을 바꿔 넣는다(나머지 sp 는 그대로).
//     하루 500번 제한(업종마다) 때문에 전국을 다시 받기 어려울 때 일부만 고치는 데 쓴다. 전국 한 번은 도장만 약 170번이다.
// 왜 따로 있나: GitHub Actions(해외 서버)에서는 apis.data.go.kr 이 fetch failed 로 막힌다(2026-12-18 실행에서 다섯 업종 모두 실패).
//   그래서 한국 PC 에서 이 스크립트로 받아 gh-pages 의 data 폴더에 합쳐 올린다. 주간 작업은 받지 못한 업종의 sp 를 지난 파일 그대로 둔다.
// 받지 못한 업종은 지난 sp 를 그대로 두고, 다섯 업종을 모두 못 받으면 아무 파일도 쓰지 않는다.
// 받는 방법(sportPage·sportRows)은 build.mjs 와 같다. 한쪽을 고치면 다른 쪽도 고친다.
import { existsSync, readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { shapeSport, sidoCandidates, sportKey, SPORT_SERVICES, zoneOfAddress } from '../src/lib/shape.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function readEnvFile(file, key) {
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, '') : undefined;
}

const DATA = arg('data');
if (!DATA || !existsSync(path.join(DATA, 'index.json'))) {
  console.error('사용법: node data-pipeline/sports.mjs --data <index.json 이 있는 data 폴더>');
  process.exit(1);
}
const RAW_KEY =
  process.env.DATA_GO_KR_API_KEY ||
  readEnvFile(path.join(root, '.env'), 'DATA_GO_KR_API_KEY') ||
  readEnvFile(path.join(root, '..', '.env'), 'DATA_GO_KR_API_KEY');
if (!RAW_KEY) {
  console.error('DATA_GO_KR_API_KEY 가 없어요.');
  process.exit(1);
}
const KEY = RAW_KEY.includes('%') ? decodeURIComponent(RAW_KEY) : RAW_KEY;
const LIKE = arg('like');
const TODAY_YMD = (arg('today') ?? new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)).replaceAll('-', '');

async function pool(items, limit, work) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await work(item);
    }
  });
  await Promise.all(runners);
}

async function sportPage(service, status, page) {
  const q = new URLSearchParams({ serviceKey: KEY, pageNo: String(page), numOfRows: '100', returnType: 'json', 'cond[SALS_STTS_CD::EQ]': status });
  if (LIKE) q.set('cond[ROAD_NM_ADDR::LIKE]', LIKE);
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(`https://apis.data.go.kr/1741000/${service}/info?${q}`, { signal: AbortSignal.timeout(60_000) });
      if (res.status === 401 || res.status === 403) {
        lastError = new Error(`HTTP ${res.status} (활용신청이 안 됐거나 아직 반영 전)`);
        break;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const code = String(json.response?.header?.resultCode ?? '');
      if (code !== '0' && code !== '00') throw new Error(`${service} ${code} ${json.response?.header?.resultMsg ?? ''}`);
      const body = json.response.body ?? {};
      const item = body.items?.item ?? [];
      return { rows: Array.isArray(item) ? item : [item], total: Number(body.totalCount ?? 0) };
    } catch (error) {
      lastError = error;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw new Error(String(lastError?.message ?? lastError).replaceAll(KEY, '***'));
}

async function sportRows(service) {
  const rows = new Map();
  for (const status of ['01', '02']) {
    const first = await sportPage(service, status, 1);
    const pages = [];
    for (let page = 2; page <= Math.ceil(first.total / 100); page += 1) pages.push(page);
    const rest = [];
    await pool(pages, 3, async (page) => {
      rest.push(...(await sportPage(service, status, page)).rows);
    });
    for (const row of [...first.rows, ...rest]) rows.set(sportKey(row), row);
  }
  return [...rows.values()];
}

// 동네 목록: 시·도 짧은 이름 → 시군구 이름 → 동네 id
const index = JSON.parse(await readFile(path.join(DATA, 'index.json'), 'utf8'));
const zonesBySido = new Map();
for (const entry of index.regions ?? []) {
  if (!zonesBySido.has(entry.s)) zonesBySido.set(entry.s, new Map());
  zonesBySido.get(entry.s).set(entry.n, entry.i);
}

const byRegion = new Map(); // 동네 id → 체육시설
const failed = new Set();
const log = [];
let noZone = 0;
const noZoneHeads = new Map();
for (const [service, kind] of SPORT_SERVICES) {
  try {
    const rows = await sportRows(service);
    let used = 0;
    for (const row of rows) {
      const sport = shapeSport(row, kind, TODAY_YMD);
      if (!sport) continue;
      let id;
      for (const sido of sidoCandidates(sport.a)) {
        const zones = zonesBySido.get(sido);
        const zone = zones && zoneOfAddress(sport.a, [...zones.keys()]);
        if (zone) {
          id = zones.get(zone);
          break;
        }
      }
      if (!id) {
        noZone += 1;
        const head = sport.a.trim().split(/\s+/).slice(0, 2).join(' ');
        noZoneHeads.set(head, (noZoneHeads.get(head) ?? 0) + 1);
        continue;
      }
      if (!byRegion.has(id)) byRegion.set(id, []);
      byRegion.get(id).push(sport);
      used += 1;
    }
    log.push(`${kind} ${used}곳`);
  } catch (error) {
    failed.add(kind);
    log.push(`${kind} 받기 실패, 지난 것 유지 (${error.message})`);
  }
}

if (failed.size === SPORT_SERVICES.length) {
  console.error(`모두 받지 못해 아무것도 쓰지 않았어요: ${log.join(', ')}`);
  process.exit(1);
}

let total = 0;
let files = 0;
for (const entry of index.regions ?? []) {
  const file = path.join(DATA, 'r', `${entry.i}.json`);
  if (!existsSync(file)) continue;
  const region = JSON.parse(await readFile(file, 'utf8'));
  const fresh = byRegion.get(entry.i) ?? [];
  if (LIKE && fresh.length === 0) {
    total += Array.isArray(region.sp) ? region.sp.length : 0;
    continue;
  }
  const freshIds = new Set(fresh.map((item) => item.n));
  // 전국을 받았으면 받지 못한 업종만 지난 것을 두고, 일부만 받았으면(--like) 이번에 받지 않은 시설을 모두 둔다
  const kept = (Array.isArray(region.sp) ? region.sp : []).filter((item) => (LIKE ? !freshIds.has(item.n) : failed.has(item.f)));
  region.sp = [...fresh, ...kept].sort((a, b) => a.m.localeCompare(b.m, 'ko'));
  total += region.sp.length;
  files += 1;
  await writeFile(file, JSON.stringify(region));
}
console.log(`체육시설 ${total}곳(동네 파일 ${files}개를 고쳐 씀${LIKE ? `, 주소에 "${LIKE}" 든 곳만 받음` : ''}): ${log.join(', ')} (동네를 못 찾아 뺀 곳 ${noZone})`);
const heads = [...noZoneHeads].sort((a, b) => b[1] - a[1]).slice(0, 12);
if (heads.length > 0) console.log(`동네를 못 찾은 주소 앞머리: ${heads.map(([head, count]) => `${head} ${count}`).join(', ')}`);
