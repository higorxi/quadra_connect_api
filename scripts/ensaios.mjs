// Ensaios da seção 24 do documento, contra a API em execução.
//
//   1. Concorrência (RF-005 / RNF-003): N pedidos simultâneos para o mesmo
//      horário da mesma quadra, em várias rodadas. Esperado: 1 reserva por rodada.
//   2. Tempo de login (RNF-002): M logins seguidos; média e percentil 95 (< 1 s).
//   3. Limite de tentativas (RNF-001): a 6ª tentativa de login do mesmo IP
//      em menos de 1 minuto recebe HTTP 429.
//
// Uso (API local, com o banco populado pelo seed):
//   EMAIL=cliente1@quadra.com PASSWORD=... node scripts/ensaios.mjs
// Variáveis opcionais: API_URL (padrão http://localhost:3000), UNIT_ID,
// ROUNDS (5), CONCURRENCY (20), LOGINS (200).
//
// O script manda um X-Forwarded-For diferente por requisição nos ensaios 1 e 2
// para medir a API sem o limitador por IP interferir. Isso só funciona com a
// API local: em produção o proxy da AWS acrescenta o IP real e o limite vale.

const API_URL = process.env.API_URL ?? 'http://localhost:3000';
const { EMAIL, PASSWORD } = process.env;
const ROUNDS = Number(process.env.ROUNDS ?? 5);
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 20);
const LOGINS = Number(process.env.LOGINS ?? 200);

if (!EMAIL || !PASSWORD) {
  console.error('Defina EMAIL e PASSWORD de um cliente (ex.: contas do seed).');
  process.exit(1);
}

let ipCounter = 0;
const nextIp = () => `198.51.100.${(ipCounter++ % 250) + 1}`;

async function call(path, { method = 'GET', token, body, ip = nextIp() } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': ip,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

async function login(ip) {
  return call('/auth/login', {
    method: 'POST',
    body: { email: EMAIL, password: PASSWORD },
    ip,
  });
}

let failed = false;
const check = (ok, message) => {
  console.log(`${ok ? '✅' : '❌'} ${message}`);
  if (!ok) failed = true;
};

// --- preparação ---
const auth = await login();
if (auth.status !== 201 && auth.status !== 200) {
  console.error('Login falhou:', auth.status, auth.data);
  process.exit(1);
}
const token = auth.data.accessToken;

let unitId = process.env.UNIT_ID;
if (!unitId) {
  const units = await call('/units', { token });
  unitId = units.data?.[0]?.id;
}
if (!unitId) {
  console.error('Nenhuma quadra encontrada. Rode o seed ou informe UNIT_ID.');
  process.exit(1);
}

// --- 1. concorrência ---
console.log(
  `\n1) Concorrência: ${CONCURRENCY} pedidos simultâneos x ${ROUNDS} rodadas`,
);
// Dia futuro aleatório para não colidir com reservas de execuções anteriores.
const baseDay = new Date();
baseDay.setUTCDate(baseDay.getUTCDate() + 60 + Math.floor(Math.random() * 300));
baseDay.setUTCHours(10, 0, 0, 0);

for (let round = 0; round < ROUNDS; round++) {
  const start = new Date(baseDay.getTime() + round * 2 * 3_600_000);
  const end = new Date(start.getTime() + 3_600_000);
  const results = await Promise.all(
    Array.from({ length: CONCURRENCY }, () =>
      call('/reservations', {
        method: 'POST',
        token,
        body: {
          unitId,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      }),
    ),
  );
  const created = results.filter((r) => r.status === 201).length;
  const conflicts = results.filter((r) =>
    String(r.data?.message).includes('Já existe uma reserva'),
  ).length;
  const others = results.filter(
    (r) =>
      r.status !== 201 &&
      !String(r.data?.message).includes('Já existe uma reserva'),
  );
  check(
    created === 1 && others.length === 0,
    `rodada ${round + 1}: ${created} criada, ${conflicts} recusadas por conflito` +
      (others.length
        ? `, ${others.length} com outro erro (ex.: ${others[0].status} ${JSON.stringify(others[0].data?.message)})`
        : ''),
  );
}

// --- 2. tempo de login ---
console.log(`\n2) Tempo de login: ${LOGINS} requisições`);
const times = [];
for (let i = 0; i < LOGINS; i++) {
  const t0 = performance.now();
  const { status } = await login();
  times.push(performance.now() - t0);
  if (status !== 201 && status !== 200) {
    check(false, `login ${i + 1} respondeu ${status}`);
    break;
  }
}
times.sort((a, b) => a - b);
const avg = times.reduce((sum, t) => sum + t, 0) / times.length;
const p95 = times[Math.ceil(times.length * 0.95) - 1];
check(
  p95 < 1000,
  `média ${avg.toFixed(0)} ms, p95 ${p95.toFixed(0)} ms (limite 1000 ms)`,
);

// --- 3. limite de tentativas ---
console.log('\n3) Limite de tentativas de login (mesmo IP)');
// IP novo a cada execução, para não herdar tentativas da execução anterior.
const sameIp = `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
const statuses = [];
for (let i = 0; i < 6; i++) {
  statuses.push((await login(sameIp)).status);
}
check(
  statuses.slice(0, 5).every((s) => s !== 429) && statuses[5] === 429,
  `respostas: ${statuses.join(', ')} (6ª deve ser 429)`,
);

process.exit(failed ? 1 : 0);
