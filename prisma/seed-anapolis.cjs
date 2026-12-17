// Seed de demonstração (Anápolis-GO): apaga os dados do app e recria um conjunto realista.
// Uso: DATABASE_URL=... SEED_PASSWORD=... node prisma/seed-anapolis.cjs [--commit]
// Sem --commit roda tudo numa transação e desfaz no fim (ensaio).
// As colunas são timestamp sem fuso e o Prisma as lê como UTC: o driver precisa gravar em UTC.
process.env.TZ = 'UTC';
const { Client } = require('pg');
const bcrypt = require('bcrypt');
const { randomUUID, randomBytes } = require('crypto');

const COMMIT = process.argv.includes('--commit');
const PASSWORD = process.env.SEED_PASSWORD;
if (!PASSWORD) throw new Error('Defina SEED_PASSWORD');

// PRNG determinístico, para o resultado ser sempre o mesmo
let s = 20261217;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));

const dv = (base, pesos) => {
  const r = base.reduce((t, d, i) => t + d * pesos[i], 0) % 11;
  return r < 2 ? 0 : 11 - r;
};
const cpf = () => {
  const b = Array.from({ length: 9 }, () => int(0, 9));
  b.push(dv(b, [10, 9, 8, 7, 6, 5, 4, 3, 2]));
  b.push(dv(b, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]));
  return b.join('');
};
const cnpj = () => {
  const b = [...Array.from({ length: 8 }, () => int(0, 9)), 0, 0, 0, 1];
  b.push(dv(b, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  b.push(dv(b, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  return b.join('');
};
const phone = () => `(62) 9${int(8100, 9999)}-${int(1000, 9999)}`;

// Horário de Brasília (UTC-3, sem horário de verão)
const today = new Date(new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00-03:00');
const at = (dayOffset, hour) => new Date(today.getTime() + dayOffset * 86400e3 + hour * 3600e3);

const CATEGORIES = ['Futebol Society', 'Futsal', 'Vôlei', 'Vôlei de Praia', 'Beach Tennis', 'Basquete', 'Tênis', 'Padel'];

const COMPANIES = [
  {
    email: 'futarena@quadraconnect.com.br', name: 'FutArena Anápolis',
    description: 'Complexo de futebol society e futsal no Jundiaí, com vestiário, estacionamento e lanchonete.',
    units: [
      { name: 'FutArena - Anápolis', cat: 'Futebol Society', price: 180, conf: true, bail: 50, open: '08:00', close: '23:00',
        address: 'Av. Brasil Sul, 2150 - Jundiaí', description: 'Gramado sintético 40x20 m, iluminação em LED e arquibancada. Reserva sujeita à confirmação do locador.' },
      { name: 'FutArena - Futsal', cat: 'Futsal', price: 120, conf: false, bail: null, open: '08:00', close: '23:00',
        address: 'Av. Brasil Sul, 2150 - Jundiaí', description: 'Quadra coberta com piso de madeira e traves oficiais.' },
    ],
  },
  {
    email: 'arenashark@quadraconnect.com.br', name: 'Arena Shark Esportes de Areia',
    description: 'Quadras de areia e padel perto da UniEVANGÉLICA, abertas desde cedo.',
    units: [
      { name: 'Arena Shark', cat: 'Beach Tennis', price: 90, conf: false, bail: null, open: '06:00', close: '22:00',
        address: 'Av. Universitária, 3480 - Cidade Universitária', description: 'Areia tratada, rede oficial e aluguel de raquetes no local.' },
      { name: 'Arena Shark - Vôlei de Praia', cat: 'Vôlei de Praia', price: 80, conf: false, bail: null, open: '06:00', close: '22:00',
        address: 'Av. Universitária, 3480 - Cidade Universitária', description: 'Quadra de areia com medidas oficiais e iluminação noturna.' },
      { name: 'Arena Shark - Padel', cat: 'Padel', price: 150, conf: true, bail: 40, open: '07:00', close: '22:00',
        address: 'Av. Universitária, 3480 - Cidade Universitária', description: 'Quadra panorâmica de vidro temperado e grama sintética.' },
    ],
  },
  {
    email: 'seuze@quadraconnect.com.br', name: 'Quadra Seu Zé',
    description: 'Espaço de bairro na Vila Jaiara, tradicional entre os grupos de pelada da cidade.',
    units: [
      { name: 'Quadra Seu Zé', cat: 'Futebol Society', price: 140, conf: false, bail: null, open: '07:00', close: '23:00',
        address: 'Av. Fernando Costa, 845 - Vila Jaiara', description: 'Society com grama sintética, churrasqueira e estacionamento.' },
      { name: 'Seu Zé - Poliesportiva', cat: 'Basquete', price: 90, conf: false, bail: null, open: '07:00', close: '22:00',
        address: 'Av. Fernando Costa, 845 - Vila Jaiara', description: 'Quadra coberta para basquete e vôlei, com tabelas reguláveis.' },
      { name: 'Seu Zé - Tênis', cat: 'Tênis', price: 100, conf: true, bail: 30, open: '07:00', close: '21:00',
        address: 'Av. Fernando Costa, 845 - Vila Jaiara', description: 'Quadra de saibro com manutenção diária.' },
    ],
  },
];

const CUSTOMERS = [
  ['Lucas Martins', 'lucas.martins@email.com'], ['Mariana Rocha', 'mariana.rocha@email.com'],
  ['Pedro Henrique Alves', 'pedro.alves@email.com'], ['Juliana Ferreira', 'juliana.ferreira@email.com'],
  ['Rafael Gomes', 'rafael.gomes@email.com'], ['Camila Ribeiro', 'camila.ribeiro@email.com'],
  ['Thiago Carvalho', 'thiago.carvalho@email.com'], ['Beatriz Mendes', 'beatriz.mendes@email.com'],
  ['Gabriel Oliveira', 'gabriel.oliveira@email.com'], ['Larissa Santos', 'larissa.santos@email.com'],
  ['Felipe Costa', 'felipe.costa@email.com'], ['Ana Clara Moreira', 'anaclara.moreira@email.com'],
];

const COMMENTS = {
  high: ['Quadra impecável, voltaremos!', 'Iluminação ótima para jogar à noite.', 'Atendimento rápido e reserva sem complicação.',
    'Melhor society da cidade.', 'Vestiário limpo e estacionamento fácil.', 'Areia muito bem cuidada.', 'Pontualidade perfeita, liberaram a quadra na hora.'],
  mid: ['Boa quadra, mas o estacionamento lota cedo.', 'Gostamos, só faltou água gelada na lanchonete.', 'Bom custo-benefício.'],
  low: ['A rede estava frouxa no começo do jogo.'],
};

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const ins = (table, row) => {
    const cols = Object.keys(row);
    return c.query(`insert into "${table}" (${cols.map((k) => `"${k}"`).join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
  };
  const hash = await bcrypt.hash(PASSWORD, 10);
  const ts = (d) => ({ created_at: d, updated_at: d });

  await c.query('begin');
  try {
    await c.query(`truncate table reports, reviews, transactions, reservation_participants, reservations,
      community_members, communities, units, categories, customers, companies, users restart identity cascade`);

    const cat = {};
    for (const name of CATEGORIES) { cat[name] = randomUUID(); await ins('categories', { id: cat[name], name, ...ts(at(-200, 0)) }); }

    const newUser = async (email, role, created) => {
      const id = randomUUID();
      await ins('users', { id, email, password: hash, role, email_verified: true, ...ts(created) });
      return id;
    };
    await newUser('admin@quadraconnect.com.br', 'ADMIN', at(-200, 9));

    const units = [];
    const companies = [];
    for (const [i, co] of COMPANIES.entries()) {
      const userId = await newUser(co.email, 'LOCATOR', at(-180 + i * 12, 10));
      const id = randomUUID();
      await ins('companies', { id, user_id: userId, name: co.name, description: co.description, cnpj: cnpj(), phone: phone(), evaluation: 0, ...ts(at(-180 + i * 12, 10)) });
      companies.push({ id, units: [] });
      for (const u of co.units) {
        const unit = { id: randomUUID(), companyId: id, ...u, openH: +u.open.slice(0, 2), closeH: +u.close.slice(0, 2) };
        await ins('units', {
          id: unit.id, company_id: id, category_id: cat[u.cat], name: u.name, description: u.description, address: u.address,
          city: 'Anápolis', state: 'GO', price_per_hour: u.price, requires_confirmation: u.conf, bail_value: u.bail,
          open_time: u.open, close_time: u.close, ...ts(at(-175 + i * 12, 11)),
        });
        units.push(unit);
        companies[i].units.push(unit);
      }
    }

    const customers = [];
    for (const [i, [name, email]] of CUSTOMERS.entries()) {
      const created = at(-150 + i * 9, 14);
      const userId = await newUser(email, 'CUSTOMER', created);
      const cu = { id: randomUUID(), name, userId, deposits: 0, refunds: 0, forfeits: 0, punish: 0 };
      customers.push(cu);
      await ins('customers', { id: cu.id, user_id: userId, name, cpf: cpf(), phone: phone(), balance: 0, punishment_count: 0, ...ts(created) });
      // Recarga inicial de saldo via Pix para parte dos clientes
      if (i % 3 !== 2) {
        const amount = pick([50, 100, 150, 200]);
        cu.deposits += amount;
        await ins('transactions', { id: randomUUID(), customer_id: cu.id, amount, type: 'DEPOSIT', status: 'COMPLETED',
          pix_code: 'E' + randomBytes(15).toString('hex').toUpperCase(), ...ts(at(-140 + i * 8, 19)) });
      }
    }
    // Uma recarga que falhou, para o histórico ter esse estado
    await ins('transactions', { id: randomUUID(), customer_id: customers[4].id, amount: 100, type: 'DEPOSIT', status: 'FAILED',
      pix_code: null, ...ts(at(-20, 21)) });

    // Reservas: 60 dias para trás e 14 para frente, sem sobreposição e dentro do horário de funcionamento
    const busy = new Set();
    const demoUnit = units[0]; // FutArena - Anápolis fica livre nos dias 0, +1 e +2 (ensaio e banca)
    const reservations = [];
    const tryBook = (unit, day, hour, hours) => {
      if (hour < unit.openH || hour + hours > unit.closeH) return null;
      if (unit === demoUnit && day >= 0 && day <= 2) return null;
      const keys = Array.from({ length: hours }, (_, k) => `${unit.id}|${day}|${hour + k}`);
      if (keys.some((k) => busy.has(k))) return null;
      keys.forEach((k) => busy.add(k));
      return { unit, day, start: at(day, hour), end: at(day, hour + hours), total: unit.price * hours };
    };
    const eveningHours = [18, 19, 19, 20, 20, 21];
    for (let day = -60; day <= 14; day++) {
      if (day === 0) continue;
      const n = new Date(at(day, 12)).getUTCDay() % 6 === 0 ? int(4, 6) : int(1, 3); // fim de semana mais cheio
      for (let k = 0; k < n; k++) {
        const unit = pick(units);
        const hour = rnd() < 0.75 ? pick(eveningHours) : int(unit.openH, unit.closeH - 2);
        const r = tryBook(unit, day, hour, rnd() < 0.8 ? 1 : 2);
        if (!r) continue;
        r.customer = pick(customers);
        const x = rnd();
        if (day < 0) r.status = x < 0.84 ? 'COMPLETED' : x < 0.94 ? 'CANCELLED' : unit.conf ? 'REJECTED' : 'CANCELLED';
        else r.status = unit.conf && x < 0.45 ? 'PENDING' : x < 0.92 ? 'CONFIRMED' : 'CANCELLED';
        reservations.push(r);
      }
    }
    // Reserva confirmada do Lucas (cliente da demo) no próximo fim de semana, para "Minhas reservas" ter conteúdo
    const lucasRes = tryBook(units[3], 4, 9, 1) || tryBook(units[3], 5, 9, 1);
    if (lucasRes) reservations.push({ ...lucasRes, customer: customers[0], status: 'CONFIRMED' });

    let splitCount = 0;
    for (const r of reservations) {
      const id = randomUUID();
      const created = new Date(r.start.getTime() - int(1, 6) * 86400e3 - int(1, 10) * 3600e3);
      const paidStatus = ['CONFIRMED', 'COMPLETED'].includes(r.status);
      const isSplit = paidStatus && r.unit.cat.includes('Futebol') && splitCount < 6 && rnd() < 0.3;
      await ins('reservations', {
        id, customer_id: r.customer.id, unit_id: r.unit.id, start_time: r.start, end_time: r.end, status: r.status,
        total_price: r.total, bail_paid: paidStatus && !!r.unit.bail, is_split: isSplit, created_at: created,
        updated_at: r.status === 'PENDING' ? created : new Date(Math.min(created.getTime() + 5 * 3600e3, r.end.getTime())),
      });

      if (isSplit) {
        splitCount++;
        const others = customers.filter((cu) => cu !== r.customer).sort(() => rnd() - 0.5).slice(0, int(2, 4));
        const share = Math.round((r.total / (others.length + 1)) * 100) / 100;
        for (const cu of [r.customer, ...others]) {
          await ins('reservation_participants', { id: randomUUID(), reservation_id: id, customer_id: cu.id, amount: share,
            paid: r.status === 'COMPLETED' || cu === r.customer, ...ts(created) });
        }
      }

      const pix = () => 'E' + randomBytes(15).toString('hex').toUpperCase();
      if (paidStatus || r.status === 'CANCELLED') {
        await ins('transactions', { id: randomUUID(), customer_id: r.customer.id, company_id: r.unit.companyId, reservation_id: id,
          amount: r.total, type: 'PAYMENT', status: 'COMPLETED', pix_code: pix(), ...ts(created) });
      }
      if (r.status === 'CANCELLED') {
        r.customer.refunds += r.total;
        await ins('transactions', { id: randomUUID(), customer_id: r.customer.id, company_id: r.unit.companyId, reservation_id: id,
          amount: r.total, type: 'REFUND', status: 'COMPLETED', pix_code: null, ...ts(new Date(created.getTime() + 86400e3)) });
      }

      if (r.status === 'COMPLETED' && rnd() < 0.55) {
        const x = rnd();
        const rating = x < 0.7 ? int(8, 10) : x < 0.95 ? int(6, 7) : int(4, 5);
        const comment = rnd() < 0.15 ? null : pick(rating >= 8 ? COMMENTS.high : rating >= 6 ? COMMENTS.mid : COMMENTS.low);
        await ins('reviews', { id: randomUUID(), reservation_id: id, customer_id: r.customer.id, unit_id: r.unit.id, rating, comment,
          ...ts(new Date(r.end.getTime() + int(1, 20) * 3600e3)) });
      }
    }

    // Uma falta sem aviso: caução retida e punição registrada
    const noShow = reservations.find((r) => r.status === 'COMPLETED' && r.unit.bail);
    if (noShow) {
      noShow.customer.forfeits += noShow.unit.bail;
      noShow.customer.punish = 1;
      await ins('transactions', { id: randomUUID(), customer_id: noShow.customer.id, company_id: noShow.unit.companyId,
        amount: noShow.unit.bail, type: 'BAIL_FORFEIT', status: 'COMPLETED', pix_code: null, ...ts(noShow.end) });
      await c.query('update customers set last_punished_at = $1 where id = $2', [noShow.end, noShow.customer.id]);
    }
    for (const cu of customers) {
      await c.query('update customers set balance = $1, punishment_count = $2 where id = $3',
        [Math.max(0, cu.deposits + cu.refunds - cu.forfeits), cu.punish, cu.id]);
    }

    // Nota média das empresas (0 a 10) a partir das avaliações
    await c.query(`update companies co set evaluation = coalesce((select round(avg(rv.rating)::numeric, 1) from reviews rv
      join units un on un.id = rv.unit_id where un.company_id = co.id), 0)`);

    const COMMUNITIES = [
      { owner: 0, name: 'Pelada de Quinta - UniEVANGÉLICA', description: 'Society toda quinta à noite. Racha a quadra no app.', isPrivate: true, members: [0, 2, 4, 6, 8, 10] },
      { owner: 1, name: 'Beach Tennis Anápolis', description: 'Grupo aberto para marcar jogos de beach tennis na Arena Shark.', isPrivate: false, members: [1, 3, 5, 7, 11] },
      { owner: 6, name: 'Basquete da Jaiara', description: 'Rachão de basquete aos sábados de manhã.', isPrivate: true, members: [6, 8, 9] },
    ];
    for (const [i, cm] of COMMUNITIES.entries()) {
      const id = randomUUID();
      await ins('communities', { id, owner_id: customers[cm.owner].id, name: cm.name, description: cm.description,
        invite_token: randomBytes(12).toString('hex'), is_private: cm.isPrivate, ...ts(at(-90 + i * 15, 20)) });
      for (const [j, m] of cm.members.entries()) {
        await ins('community_members', { id: randomUUID(), community_id: id, customer_id: customers[m].id, joined_at: at(-90 + i * 15 + j, 21) });
      }
    }

    const counts = (await c.query(`select 'users' t, count(*) from users union all select 'companies', count(*) from companies
      union all select 'customers', count(*) from customers union all select 'categories', count(*) from categories
      union all select 'units', count(*) from units union all select 'reservations', count(*) from reservations
      union all select 'participants', count(*) from reservation_participants union all select 'transactions', count(*) from transactions
      union all select 'reviews', count(*) from reviews union all select 'communities', count(*) from communities
      union all select 'community_members', count(*) from community_members`)).rows;
    console.table(counts);
    console.table((await c.query(`select status, count(*) from reservations group by 1 order by 1`)).rows);
    console.table((await c.query(`select co.name, co.evaluation from companies co order by 1`)).rows);
    const demo = await c.query(`select count(*) from reservations where unit_id = $1 and start_time >= $2 and start_time < $3`,
      [demoUnit.id, at(0, 0), at(3, 0)]);
    console.log('reservas na FutArena - Anápolis de hoje a +2 dias:', demo.rows[0].count);

    await c.query(COMMIT ? 'commit' : 'rollback');
    console.log(COMMIT ? 'COMMIT: dados gravados.' : 'ROLLBACK: ensaio, nada foi gravado.');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    await c.end();
  }
}

main().catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
