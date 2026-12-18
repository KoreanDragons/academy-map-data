// 나이스 학원교습소정보·학교기본정보를 받아 동네(시군구)마다 파일을 만든다.
//
//   node data-pipeline/build.mjs --out <폴더> [--only B10,J10] [--zone 강남구] [--today 2026-12-14]
//
// - 인증키: 환경변수 OPEN_NEIS_API_KEY. 없으면 이 프로젝트의 .env, 그 위 폴더의 .env 에서 읽는다.
// - 지난 파일: <폴더>/r/<id>.json 이 있으면 그것과 비교해 소식(새로 생김·쉬기 시작·목록에서 빠짐)을 만든다.
// - 좌표: 환경변수 KAKAO_REST_KEY 가 있으면 도로명 주소를 좌표로 바꾼다. 결과는 <폴더>/geo-cache.json 에 남겨
//   다음 실행에서 다시 묻지 않는다. 키가 없으면 좌표 없이 만든다(앱은 학교와 같은 동의 학원을 보여 준다).
// - 교육청 하나를 받다 실패하거나 학원 수가 지난번보다 10% 넘게 줄면 그 교육청은 지난 파일을 그대로 둔다.
// - 유치원: 환경변수 KINDER_API_KEY(유치원알리미 Open API)가 있으면 시군구마다 일반현황·통학차량·급식·방과후를 받아
//   동네 파일의 kg 에 넣는다. 한 시·도에서 한 번이라도 실패하면 그 시·도는 지난 파일의 유치원을 그대로 쓴다.
// - 급식·학사일정: 학교마다 나이스에 물어 d/<id>.json 을 만든다(이번 주~다음 주 중식, 오늘부터 60일 학사일정,
//   어제까지 30일 1반 시간표로 학년·요일별 마지막 교시). 방학이라 시간표가 비면 지난 파일 값을 둔다.
//   --no-daily 로 건너뛴다. 동네에서 절반 넘게 실패하면 그 동네는 지난 파일을 둔다.
// - 체육시설: 환경변수 DATA_GO_KR_API_KEY(공공데이터포털 인증키)가 있으면 행정안전부 지방행정 인허가 자료에서
//   체육도장업·수영장업·종합체육시설업·빙상장업·승마장업의 영업 중·휴업 시설을 받아 동네 파일의 sp 에 넣는다.
//   업종 하나를 받다 실패하면(활용신청을 안 한 업종 포함) 그 업종은 지난 파일 것을 그대로 쓴다. --no-sports 로 건너뛴다.
//   업종마다 하루 500번까지 부를 수 있다(한 번에 100곳).
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OFFICES, regionId } from '../src/lib/region.ts';
import {
  buildEvents,
  calendarRanges,
  calendarWindow,
  gradePeriods,
  isRecentDisclosure,
  looksBroken,
  mealDays,
  mealWindow,
  offRanges,
  parseSggTable,
  shapeAcademy,
  shapeKinder,
  shapeSchool,
  shapeSport,
  sidoCandidates,
  sportKey,
  SPORT_SERVICES,
  timetableService,
  timetableWindow,
  zoneOfAddress,
} from '../src/lib/shape.ts';
import { parseDailyFile, parseRegionFile } from '../src/lib/region.ts';
import { marketSummary } from '../src/lib/market.ts';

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

function env(key) {
  return process.env[key] || readEnvFile(path.join(root, '.env'), key) || readEnvFile(path.join(root, '..', '.env'), key);
}

const OUT = arg('out');
if (!OUT) {
  console.error('사용법: node data-pipeline/build.mjs --out <폴더> [--only B10] [--zone 강남구]');
  process.exit(1);
}
const KEY = env('OPEN_NEIS_API_KEY');
if (!KEY) {
  console.error('OPEN_NEIS_API_KEY 가 없어요.');
  process.exit(1);
}
const KAKAO = env('KAKAO_REST_KEY');
const KG_KEY = env('KINDER_API_KEY');
const NO_KINDER = process.argv.includes('--no-kinder');
const DATA_KEY_RAW = env('DATA_GO_KR_API_KEY');
// 포털의 "Encoding" 키를 넣었으면 풀어서 쓴다
const DATA_KEY = DATA_KEY_RAW && DATA_KEY_RAW.includes('%') ? decodeURIComponent(DATA_KEY_RAW) : DATA_KEY_RAW;
const NO_SPORTS = process.argv.includes('--no-sports');
const NO_DAILY = process.argv.includes('--no-daily');
const ONLY = arg('only')?.split(',');
const ZONE = arg('zone');
const GEO_LIMIT = Number(arg('geo-limit') ?? 90000);

/** 한국 날짜 YYYY-MM-DD */
function kstToday() {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}
const TODAY = arg('today') ?? kstToday();
const TODAY_YMD = TODAY.replaceAll('-', '');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 나이스 한 쪽. 데이터가 없으면 [] , 실패하면 예외 */
async function neisPage(service, params, page) {
  const q = new URLSearchParams({ KEY, Type: 'json', pIndex: String(page), pSize: '1000', ...params });
  const url = `https://open.neis.go.kr/hub/${service}?${q}`;
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.RESULT) {
        if (json.RESULT.CODE === 'INFO-200') return { rows: [], total: 0 };
        throw new Error(`${json.RESULT.CODE} ${json.RESULT.MESSAGE}`);
      }
      const body = json[service];
      const head = body[0].head;
      const code = head[1].RESULT.CODE;
      if (code !== 'INFO-000') throw new Error(code);
      return { rows: body[1].row, total: head[0].list_total_count };
    } catch (error) {
      lastError = error;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastError;
}

async function neisAll(service, params) {
  const rows = [];
  let total = Infinity;
  for (let page = 1; rows.length < total; page += 1) {
    const result = await neisPage(service, params, page);
    total = result.total;
    rows.push(...result.rows);
    if (result.rows.length < 1000) break;
  }
  if (rows.length !== total) throw new Error(`${service} 행 수가 맞지 않아요: ${rows.length}/${total}`);
  return rows;
}

/** 할 일을 limit 개씩 동시에 돌린다 */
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

// ---------- 유치원알리미 ----------

/** 유치원알리미 API 한 번. 실패하면 예외 */
async function kgCall(name, sidoCode, sggCode) {
  const url = `https://e-childschoolinfo.moe.go.kr/api/notice/${name}.do?key=${encodeURIComponent(KG_KEY)}&sidoCode=${sidoCode}&sggCode=${sggCode}`;
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status !== 'SUCCESS') throw new Error(`${name} ${json.status}`);
      return Array.isArray(json.kinderInfo) ? json.kinderInfo : [];
    } catch (error) {
      lastError = error;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw new Error(String(lastError?.message ?? lastError).replaceAll(KG_KEY, '***'));
}

let sggTable = null;
async function loadSggTable() {
  if (sggTable) return sggTable;
  const res = await fetch('https://e-childschoolinfo.moe.go.kr/openApi/sidoSigunguCode.do', { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`시군구 코드표 HTTP ${res.status}`);
  sggTable = parseSggTable(await res.text());
  if (sggTable.length < 200) throw new Error(`시군구 코드표가 짧아요: ${sggTable.length}줄`);
  return sggTable;
}

/** 시·도 하나의 유치원을 받아 시군구 이름(zoneNames 중)별로 나눈다. 실패하면 null */
async function kindersOf(sido, zoneNames) {
  const table = await loadSggTable();
  const rows = table.filter((row) => row.sido === sido && (!ZONE || row.sgg.includes(ZONE)));
  const byZone = new Map();
  for (const row of rows) {
    const [basic, bus, meal, after] = await Promise.all(
      ['basicInfo2', 'schoolBus', 'schoolMeal', 'afterSchoolPresent'].map((name) => kgCall(name, row.sidoCode, row.sggCode)),
    );
    const index = (list) => new Map(list.map((item) => [item.kindercode, item]));
    const [busOf, mealOf, afterOf] = [index(bus), index(meal), index(after)];
    const latest = basic.reduce((max, item) => (String(item.pbnttmng ?? '') > max ? String(item.pbnttmng) : max), '');
    for (const item of basic) {
      if (!isRecentDisclosure(String(item.pbnttmng ?? ''), latest)) continue;
      const kinder = shapeKinder(item, { bus: busOf.get(item.kindercode), meal: mealOf.get(item.kindercode), after: afterOf.get(item.kindercode) });
      const zone = kinder && zoneOfAddress(kinder.a, zoneNames);
      if (!kinder || !zone) continue;
      if (!byZone.has(zone)) byZone.set(zone, new Map());
      byZone.get(zone).set(kinder.i, kinder);
    }
  }
  return new Map([...byZone].map(([zone, map]) => [zone, [...map.values()].sort((a, b) => a.m.localeCompare(b.m, 'ko'))]));
}

// ---------- 체육시설(행정안전부 지방행정 인허가 자료) ----------

/** 업종 한 쪽(100곳). 실패하면 예외. 인증키가 그 업종에 등록되지 않았으면 다시 해 보지 않는다 */
async function sportPage(service, status, page) {
  const q = new URLSearchParams({ serviceKey: DATA_KEY, pageNo: String(page), numOfRows: '100', returnType: 'json', 'cond[SALS_STTS_CD::EQ]': status });
  if (ZONE) q.set('cond[ROAD_NM_ADDR::LIKE]', ZONE);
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
  throw new Error(String(lastError?.message ?? lastError).replaceAll(DATA_KEY, '***'));
}

/** 업종 하나의 영업 중(01)·휴업(02) 시설을 모두 받는다 */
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

/** 시·도 짧은 이름 → 체육시설 목록. 받지 못한 업종 이름은 sportFailed 에 넣는다(그 업종은 지난 파일 것을 쓴다) */
const sportsBySido = new Map();
const sportFailed = new Set();
let sportCount = 0;
async function loadSports() {
  for (const [service, kind] of SPORT_SERVICES) {
    if (!DATA_KEY || NO_SPORTS) {
      sportFailed.add(kind);
      continue;
    }
    try {
      const rows = await sportRows(service);
      let used = 0;
      for (const row of rows) {
        const sport = shapeSport(row, kind, TODAY_YMD);
        const sidos = sport ? sidoCandidates(sport.a) : [];
        if (!sport || sidos.length === 0) continue;
        // 합쳐진 시·도(전남광주)는 두 곳에 다 넣어 두고, 아래에서 시군구 이름이 맞는 쪽에만 들어간다
        for (const sido of sidos) {
          if (!sportsBySido.has(sido)) sportsBySido.set(sido, []);
          sportsBySido.get(sido).push(sport);
        }
        used += 1;
      }
      sportLog.push(`${kind} ${used}곳`);
    } catch (error) {
      sportFailed.add(kind);
      sportLog.push(`${kind} 받기 실패, 지난 파일 유지 (${error.message})`);
    }
  }
}
const sportLog = [];

// ---------- 급식·학사일정 ----------

const [MEAL_FROM, MEAL_TO] = mealWindow(TODAY);
const [CAL_FROM, CAL_TO] = calendarWindow(TODAY);
const [TT_FROM, TT_TO] = timetableWindow(TODAY);

/** 지난 d 파일의 시간표(방학이면 이것을 그대로 둔다) */
async function readPrevTimetable(id) {
  const file = path.join(OUT, 'd', `${id}.json`);
  if (!existsSync(file)) return {};
  try {
    return parseDailyFile(JSON.parse(await readFile(file, 'utf8')))?.tt ?? {};
  } catch {
    return {};
  }
}

/** 동네 학교들의 급식·학사일정·시간표. 급식·학사일정이 절반 넘게 실패하면 null */
async function dailyOf(office, schools, prevTt) {
  const meal = {};
  const cal = {};
  const off = {};
  const tt = {};
  let failed = 0;
  await pool(schools, 6, async (school) => {
    try {
      const [meals, events] = await Promise.all([
        neisAll('mealServiceDietInfo', { ATPT_OFCDC_SC_CODE: office, SD_SCHUL_CODE: school.i, MLSV_FROM_YMD: MEAL_FROM, MLSV_TO_YMD: MEAL_TO }),
        neisAll('SchoolSchedule', { ATPT_OFCDC_SC_CODE: office, SD_SCHUL_CODE: school.i, AA_FROM_YMD: CAL_FROM, AA_TO_YMD: CAL_TO }),
      ]);
      const days = mealDays(meals);
      const ranges = calendarRanges(events);
      if (days.length > 0) meal[school.i] = days;
      if (ranges.length > 0) cal[school.i] = ranges;
      const offs = offRanges(events);
      if (offs.length > 0) off[school.i] = offs;
    } catch {
      failed += 1;
    }
    // 시간표는 따로: 실패하거나 비면(방학) 지난 값을 둔다
    let periods = null;
    try {
      const rows = await neisAll(timetableService(school.g), {
        ATPT_OFCDC_SC_CODE: office,
        SD_SCHUL_CODE: school.i,
        CLASS_NM: '1',
        TI_FROM_YMD: TT_FROM,
        TI_TO_YMD: TT_TO,
      });
      periods = gradePeriods(rows);
    } catch {
      timetableFailed += 1;
    }
    if (periods) tt[school.i] = periods;
    else if (prevTt[school.i]) tt[school.i] = prevTt[school.i];
  });
  return schools.length > 0 && failed > schools.length / 2 ? null : { meal, cal, off, tt, failed };
}

// ---------- 좌표 ----------

const geoFile = path.join(OUT, 'geo-cache.json');
const geo = existsSync(geoFile) ? JSON.parse(await readFile(geoFile, 'utf8')) : {};
let geoAsked = 0;

/** 도로명 주소 → [위도, 경도]. 못 찾으면 null 을 캐시에 남겨 다시 묻지 않는다 */
async function geocode(address) {
  if (!address) return null;
  if (address in geo) return geo[address];
  if (!KAKAO || geoAsked >= GEO_LIMIT) return null;
  geoAsked += 1;
  try {
    const res = await fetch(`https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(address)}`, {
      headers: { Authorization: `KakaoAK ${KAKAO}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) {
      geoAsked = GEO_LIMIT; // 오늘 한도를 다 썼다
      return null;
    }
    if (!res.ok) return null;
    const doc = (await res.json()).documents?.[0];
    const value = doc ? [Math.round(Number(doc.y) * 1e5) / 1e5, Math.round(Number(doc.x) * 1e5) / 1e5] : null;
    geo[address] = value;
    return value;
  } catch {
    return null;
  }
}

// ---------- 만들기 ----------

await mkdir(path.join(OUT, 'r'), { recursive: true });
await mkdir(path.join(OUT, 'd'), { recursive: true });

const prevIndexFile = path.join(OUT, 'index.json');
const prevIndex = existsSync(prevIndexFile) ? JSON.parse(await readFile(prevIndexFile, 'utf8')) : null;
const entries = new Map((prevIndex?.regions ?? []).map((entry) => [entry.i, entry]));

async function readPrev(id) {
  const file = path.join(OUT, 'r', `${id}.json`);
  if (!existsSync(file)) return null;
  try {
    return parseRegionFile(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return null;
  }
}

const log = [];
await loadSports();
let kinderCount = 0;
let dailySchools = 0;
let dailyFailed = 0;
let timetableFailed = 0;
for (const [office, sido] of Object.entries(OFFICES)) {
  if (ONLY && !ONLY.includes(office)) continue;
  let academyRows;
  let schoolRows;
  try {
    academyRows = await neisAll('acaInsTiInfo', { ATPT_OFCDC_SC_CODE: office, ...(ZONE ? { ADMST_ZONE_NM: ZONE } : {}) });
    schoolRows = await neisAll('schoolInfo', { ATPT_OFCDC_SC_CODE: office });
  } catch (error) {
    log.push(`${sido}: 받기 실패, 지난 파일 유지 (${error.message})`);
    continue;
  }

  // 시군구별로 묶는다
  const zones = new Map();
  for (const row of academyRows) {
    const zone = String(row.ADMST_ZONE_NM ?? '').trim();
    const academy = shapeAcademy(row, TODAY_YMD);
    if (!zone || !academy) continue;
    if (!zones.has(zone)) zones.set(zone, { academies: [], roads: new Map(), schools: [], sports: [] });
    zones.get(zone).academies.push(academy);
    zones.get(zone).roads.set(academy.n, String(row.FA_RDNMA ?? '').trim());
  }
  const zoneNames = [...zones.keys()];
  for (const sport of sportsBySido.get(sido) ?? []) {
    const zone = ZONE ? (sport.a.split(/\s+/).includes(ZONE) ? ZONE : null) : zoneOfAddress(sport.a, zoneNames);
    if (zone && zones.has(zone)) zones.get(zone).sports.push(sport);
  }

  let kinders = null;
  if (KG_KEY && !NO_KINDER) {
    try {
      kinders = await kindersOf(sido, zoneNames);
    } catch (error) {
      log.push(`${sido}: 유치원 받기 실패, 지난 파일의 유치원 유지 (${error.message})`);
    }
  }
  for (const row of schoolRows) {
    const school = shapeSchool(row);
    const address = String(row.ORG_RDNMA ?? '');
    // --zone 으로 한 곳만 만들 때는 주소에 그 이름이 있는 학교만(zoneOfAddress 는 동네가 하나면 모두 그 동네로 본다)
    const zone = school && (ZONE ? (address.split(/\s+/).includes(ZONE) ? ZONE : null) : zoneOfAddress(address, zoneNames));
    if (!school || !zone) continue;
    const road = String(row.ORG_RDNMA ?? '').trim();
    zones.get(zone).schools.push({ school, road });
  }

  for (const [zone, group] of zones) {
    const id = regionId(office, zone);
    const prev = await readPrev(id);
    if (prev && looksBroken(prev.ac.length, group.academies.length) && !ZONE) {
      log.push(`${sido} ${zone}: 학원 수가 ${prev.ac.length} → ${group.academies.length}로 줄어 지난 파일 유지`);
      continue;
    }
    for (const academy of group.academies) {
      const point = await geocode(group.roads.get(academy.n));
      if (point) [academy.y, academy.x] = point;
    }
    const schools = [];
    for (const { school, road } of group.schools) {
      const point = await geocode(road);
      if (point) [school.y, school.x] = point;
      schools.push(school);
    }
    group.academies.sort((a, b) => a.m.localeCompare(b.m, 'ko'));
    schools.sort((a, b) => a.m.localeCompare(b.m, 'ko'));
    const { ev, evBase } = buildEvents(prev, group.academies, TODAY);
    const kg = kinders ? (kinders.get(zone) ?? []) : (prev?.kg ?? []);
    // 받지 못한 업종은 지난 파일 것을 그대로 둔다
    const sp = [...group.sports, ...(prev?.sp ?? []).filter((item) => sportFailed.has(item.f))].sort((a, b) => a.m.localeCompare(b.m, 'ko'));
    sportCount += sp.length;
    const file = { v: 1, id, s: sido, name: zone, date: TODAY, ac: group.academies, sc: schools, ev, evBase, kg, sp };
    await writeFile(path.join(OUT, 'r', `${id}.json`), JSON.stringify(file));
    if (!NO_DAILY) {
      const daily = await dailyOf(office, schools, await readPrevTimetable(id));
      if (daily) {
        await writeFile(
          path.join(OUT, 'd', `${id}.json`),
          JSON.stringify({ v: 1, id, date: TODAY, meal: daily.meal, cal: daily.cal, off: daily.off, tt: daily.tt }),
        );
        dailyFailed += daily.failed;
        dailySchools += schools.length;
      } else {
        log.push(`${sido} ${zone}: 급식·학사일정 절반 넘게 실패, 지난 파일 유지`);
      }
    }
    kinderCount += kg.length;
    entries.set(id, { i: id, s: sido, n: zone, a: group.academies.length });
  }
  log.push(`${sido}: 학원 ${academyRows.length}곳, 학교 ${schoolRows.length}곳, 시군구 ${zones.size}개`);
}

const regions = [...entries.values()].sort(
  (a, b) => Object.values(OFFICES).indexOf(a.s) - Object.values(OFFICES).indexOf(b.s) || a.n.localeCompare(b.n, 'ko'),
);
await writeFile(prevIndexFile, JSON.stringify({ v: 1, date: TODAY, regions }));

// 시·도 전체 시세. 동네에 교습비가 공개된 곳이 적을 때 앱이 대신 보여 준다
const bySido = new Map();
for (const entry of regions) {
  const file = await readPrev(entry.i);
  if (!file) continue;
  if (!bySido.has(entry.s)) bySido.set(entry.s, []);
  bySido.get(entry.s).push(...file.ac);
}
const cells = {};
for (const [sido, academies] of bySido) cells[sido] = marketSummary(academies);
await writeFile(path.join(OUT, 'm.json'), JSON.stringify({ v: 1, date: TODAY, cells }));
if (KAKAO || Object.keys(geo).length > 0) await writeFile(geoFile, JSON.stringify(geo));

console.log(log.join('\n'));
console.log(`체육시설 ${sportCount}곳${DATA_KEY ? '' : ' (DATA_GO_KR_API_KEY 없음: 지난 파일 유지)'}${NO_SPORTS ? ' (건너뜀)' : ''}: ${sportLog.join(', ')}`);
console.log(`동네 ${regions.length}개, 좌표 새로 물어본 주소 ${geoAsked}개${KAKAO ? '' : ' (KAKAO_REST_KEY 없음: 좌표 없이 만듦)'}`);
console.log(
  `유치원 ${kinderCount}곳${KG_KEY ? '' : ' (KINDER_API_KEY 없음: 지난 파일 유지)'}, 급식·학사일정 학교 ${dailySchools}곳 중 실패 ${dailyFailed}곳, 시간표 실패 ${timetableFailed}곳${NO_DAILY ? ' (건너뜀)' : ''}`,
);
