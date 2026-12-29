/** De longitude e latitude (graus) para UTM em metros, na `zona` dada (WGS84; erro de milímetros perto da zona). */
export function grausParaUtm(lng: number, lat: number, zona: number): [leste: number, norte: number] {
  const rad = Math.PI / 180;
  const a = 6_378_137;
  const e2 = 0.00669437999014;
  const k0 = 0.9996;
  const ep2 = e2 / (1 - e2);
  const f = lat * rad;
  const sen = Math.sin(f);
  const cos = Math.cos(f);
  const n = a / Math.sqrt(1 - e2 * sen * sen);
  const t = (sen / cos) ** 2;
  const c = ep2 * cos * cos;
  const A = (lng - (zona * 6 - 183)) * rad * cos;
  const m =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * f -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * f) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * f) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * f));
  const leste = k0 * n * (A + ((1 - t + c) * A ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * A ** 5) / 120) + 500_000;
  const norte = k0 * (m + n * (sen / cos) * ((A * A) / 2 + ((5 - t + 9 * c + 4 * c * c) * A ** 4) / 24 + ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * A ** 6) / 720));
  return [leste, lat < 0 ? norte + 10_000_000 : norte];
}

export const zonaUtm = (lng: number) => Math.min(60, Math.floor((lng + 180) / 6) + 1);

const FAIXAS = 'CDEFGHJKLMNPQRSTUVWX';
const COLUNAS = ['STUVWXYZ', 'ABCDEFGH', 'JKLMNPQR'];
const LINHAS = 'ABCDEFGHJKLMNPQRSTUV';

/**
 * O quadrado de 100 km do satélite Sentinel-2 onde o ponto está, como a pasta do arquivo: "22/H/CJ". Perto da divisa de
 * duas zonas ele pode só existir na vizinha, por isso a `zona` pode ser dada.
 */
export function quadradoDoSatelite(lng: number, lat: number, zona = zonaUtm(lng)): string {
  const [leste, norte] = grausParaUtm(lng, lat, zona);
  const faixa = FAIXAS[Math.min(19, Math.floor((lat + 80) / 8))]!;
  const coluna = COLUNAS[zona % 3]![Math.floor(leste / 100_000) - 1]!;
  const linha = LINHAS[(Math.floor(norte / 100_000) + (zona % 2 === 0 ? 5 : 0)) % 20]!;
  return `${zona}/${faixa}/${coluna}${linha}`;
}
