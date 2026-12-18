/**
 * 지방행정 인허가 자료의 좌표(EPSG:5174, 보정 안 한 Bessel 중부원점 TM)를 위도·경도(WGS84)로 바꾼다.
 * 데이터 저장소는 의존 패키지를 깔지 않으므로 직접 계산한다.
 *
 * EPSG:5174: Bessel 1841, 원점 위도 38°, 경도 127.0028902777778°, 축척 1, 가산값 동 200000 m·북 500000 m,
 * WGS84 로 옮기는 7변수 -115.80, 474.99, 674.11, 1.16, -2.31, -1.63, 6.43
 */

const RAD = Math.PI / 180;

const BESSEL_A = 6377397.155;
const BESSEL_F = 1 / 299.1528128;
const WGS_A = 6378137;
const WGS_F = 1 / 298.257223563;

const LAT0 = 38 * RAD;
const LON0 = 127.0028902777778 * RAD;
const FALSE_E = 200000;
const FALSE_N = 500000;

const SHIFT = { dx: -115.8, dy: 474.99, dz: 674.11, rx: 1.16, ry: -2.31, rz: -1.63, s: 6.43 };

/** 적도에서 위도 lat 까지의 자오선 호 길이 */
function meridian(lat: number, a: number, e2: number): number {
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  return (
    a *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * lat -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * lat) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * lat) -
      ((35 * e6) / 3072) * Math.sin(6 * lat))
  );
}

/** TM 평면 좌표 → Bessel 타원체 위도·경도(라디안) */
function tmInverse(x: number, y: number): [number, number] {
  const a = BESSEL_A;
  const e2 = 2 * BESSEL_F - BESSEL_F * BESSEL_F;
  const ep2 = e2 / (1 - e2);
  const m = meridian(LAT0, a, e2) + (y - FALSE_N);
  const mu = m / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const lat1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(lat1);
  const cos1 = Math.cos(lat1);
  const tan1 = Math.tan(lat1);
  const c1 = ep2 * cos1 * cos1;
  const t1 = tan1 * tan1;
  const n1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
  const r1 = (a * (1 - e2)) / (1 - e2 * sin1 * sin1) ** 1.5;
  const d = (x - FALSE_E) / n1;
  const lat =
    lat1 -
    ((n1 * tan1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ep2 - 3 * c1 * c1) * d ** 6) / 720);
  const lon =
    LON0 +
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ep2 + 24 * t1 * t1) * d ** 5) / 120) / cos1;
  return [lat, lon];
}

/** Bessel 위도·경도 → WGS84 위도·경도(라디안). 지심 좌표로 바꿔 7변수 변환을 한다 */
function besselToWgs(lat: number, lon: number): [number, number] {
  const e2 = 2 * BESSEL_F - BESSEL_F * BESSEL_F;
  const n = BESSEL_A / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  const x = n * Math.cos(lat) * Math.cos(lon);
  const y = n * Math.cos(lat) * Math.sin(lon);
  const z = n * (1 - e2) * Math.sin(lat);

  const sec = Math.PI / 648000;
  const rx = SHIFT.rx * sec;
  const ry = SHIFT.ry * sec;
  const rz = SHIFT.rz * sec;
  const k = 1 + SHIFT.s * 1e-6;
  const x2 = SHIFT.dx + k * (x - rz * y + ry * z);
  const y2 = SHIFT.dy + k * (rz * x + y - rx * z);
  const z2 = SHIFT.dz + k * (-ry * x + rx * y + z);

  const we2 = 2 * WGS_F - WGS_F * WGS_F;
  const p = Math.hypot(x2, y2);
  let outLat = Math.atan2(z2, p * (1 - we2));
  for (let i = 0; i < 6; i += 1) {
    const wn = WGS_A / Math.sqrt(1 - we2 * Math.sin(outLat) ** 2);
    outLat = Math.atan2(z2 + we2 * wn * Math.sin(outLat), p);
  }
  return [outLat, Math.atan2(y2, x2)];
}

/**
 * EPSG:5174 좌표(동 x, 북 y, 미터) → [위도, 경도] 소수 5자리.
 * 숫자가 아니거나 우리나라 범위를 벗어나면 null
 */
export function tmToLatLon(x: number, y: number): [number, number] | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x <= 0 || y <= 0) return null;
  const [bLat, bLon] = tmInverse(x, y);
  const [lat, lon] = besselToWgs(bLat, bLon);
  const outLat = Math.round((lat / RAD) * 1e5) / 1e5;
  const outLon = Math.round((lon / RAD) * 1e5) / 1e5;
  if (outLat < 33 || outLat > 39 || outLon < 124 || outLon > 132) return null;
  return [outLat, outLon];
}
