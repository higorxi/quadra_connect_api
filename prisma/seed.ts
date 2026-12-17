import 'dotenv/config';
import { hash } from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client/client';

/**
 * Seed idempotente para o quadra_connect_api.
 *
 * - Usa UUIDs fixos + upsert, então pode rodar quantas vezes quiser sem duplicar.
 * - Senha padrão de TODAS as contas: `Senha@123`
 *
 * Contas principais:
 *   ADMIN     -> admin@quadra.com
 *   LOCATOR   -> locador1@quadra.com / locador2@quadra.com / locador3@quadra.com  (login do painel admin)
 *   CUSTOMER  -> cliente1@quadra.com ... cliente5@quadra.com
 */

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const PASSWORD = 'Senha@123';

// uuid v4 determinístico para o upsert: prefixo em hex (só 0-9a-f é UUID válido)
const id = (prefix: string, n: number) =>
  `${Buffer.from(prefix).toString('hex').padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;

// relativo a hoje, para as reservas futuras do seed continuarem no futuro na demo
const now = new Date();
const daysFromNow = (d: number, hour = 18) => {
  const dt = new Date(now);
  dt.setUTCDate(dt.getUTCDate() + d);
  dt.setUTCHours(hour, 0, 0, 0);
  return dt;
};

async function main() {
  const passwordHash = await hash(PASSWORD, 10);

  // ----------------------------------------------------------------------- //
  // Categorias
  // ----------------------------------------------------------------------- //
  const categoryNames = [
    'Futebol Society',
    'Beach Tennis',
    'Vôlei de Praia',
    'Basquete',
    'Tênis',
    'Padel',
  ];
  const categories: Record<string, string> = {};
  for (let i = 0; i < categoryNames.length; i++) {
    const cId = id('cat', i + 1);
    const c = await prisma.category.upsert({
      where: { name: categoryNames[i] },
      update: {},
      create: { id: cId, name: categoryNames[i] },
    });
    categories[categoryNames[i]] = c.id;
  }

  // ----------------------------------------------------------------------- //
  // Admin
  // ----------------------------------------------------------------------- //
  await prisma.user.upsert({
    where: { email: 'admin@quadra.com' },
    update: { password: passwordHash, role: 'ADMIN', emailVerified: true },
    create: {
      id: id('admin', 1),
      email: 'admin@quadra.com',
      password: passwordHash,
      role: 'ADMIN',
      emailVerified: true,
    },
  });

  // ----------------------------------------------------------------------- //
  // Locadores (Company) — login do painel admin
  // ----------------------------------------------------------------------- //
  const companyDefs = [
    {
      n: 1,
      email: 'locador1@quadra.com',
      name: 'Arena Premium SP',
      cnpj: '11.111.111/0001-11',
      phone: '(11) 99999-0001',
      description: 'Centro esportivo completo na zona sul de São Paulo.',
      evaluation: 4.7,
    },
    {
      n: 2,
      email: 'locador2@quadra.com',
      name: 'Beach Sports Recife',
      cnpj: '22.222.222/0001-22',
      phone: '(81) 99999-0002',
      description: 'Arenas de beach tennis e vôlei à beira-mar.',
      evaluation: 4.9,
    },
    {
      n: 3,
      email: 'locador3@quadra.com',
      name: 'Centro Esportivo Rio',
      cnpj: '33.333.333/0001-33',
      phone: '(21) 99999-0003',
      description: 'Quadras de basquete e tênis no coração do Rio.',
      evaluation: 4.3,
    },
  ];
  const companies: Record<number, string> = {};
  for (const c of companyDefs) {
    const userId = id('locusr', c.n);
    const companyId = id('comp', c.n);
    await prisma.user.upsert({
      where: { email: c.email },
      update: { password: passwordHash, role: 'LOCATOR', emailVerified: true },
      create: {
        id: userId,
        email: c.email,
        password: passwordHash,
        role: 'LOCATOR',
        emailVerified: true,
      },
    });
    await prisma.company.upsert({
      where: { id: companyId },
      update: {
        name: c.name,
        cnpj: c.cnpj,
        phone: c.phone,
        description: c.description,
        evaluation: c.evaluation,
      },
      create: {
        id: companyId,
        userId,
        name: c.name,
        cnpj: c.cnpj,
        phone: c.phone,
        description: c.description,
        evaluation: c.evaluation,
      },
    });
    companies[c.n] = companyId;
  }

  // ----------------------------------------------------------------------- //
  // Clientes (Customer) — usados pela aplicação cliente
  // ----------------------------------------------------------------------- //
  const customerDefs = [
    {
      n: 1,
      email: 'cliente1@quadra.com',
      name: 'Ana Souza',
      cpf: '111.111.111-11',
      phone: '(11) 98888-0001',
      balance: 150.0,
    },
    {
      n: 2,
      email: 'cliente2@quadra.com',
      name: 'Bruno Lima',
      cpf: '222.222.222-22',
      phone: '(11) 98888-0002',
      balance: 80.5,
    },
    {
      n: 3,
      email: 'cliente3@quadra.com',
      name: 'Carla Dias',
      cpf: '333.333.333-33',
      phone: '(81) 98888-0003',
      balance: 0.0,
    },
    {
      n: 4,
      email: 'cliente4@quadra.com',
      name: 'Diego Alves',
      cpf: '444.444.444-44',
      phone: '(21) 98888-0004',
      balance: 300.0,
    },
    {
      n: 5,
      email: 'cliente5@quadra.com',
      name: 'Eduarda Melo',
      cpf: '555.555.555-55',
      phone: '(21) 98888-0005',
      balance: 25.0,
      punishmentCount: 1,
      lastPunishedAt: daysFromNow(-20),
    },
  ];
  const customers: Record<number, string> = {};
  for (const c of customerDefs) {
    const userId = id('cliusr', c.n);
    const customerId = id('cust', c.n);
    await prisma.user.upsert({
      where: { email: c.email },
      update: { password: passwordHash, role: 'CUSTOMER', emailVerified: true },
      create: {
        id: userId,
        email: c.email,
        password: passwordHash,
        role: 'CUSTOMER',
        emailVerified: true,
      },
    });
    await prisma.customer.upsert({
      where: { id: customerId },
      update: {
        name: c.name,
        cpf: c.cpf,
        phone: c.phone,
        balance: c.balance,
        punishmentCount: c.punishmentCount ?? 0,
        lastPunishedAt: c.lastPunishedAt ?? null,
      },
      create: {
        id: customerId,
        userId,
        name: c.name,
        cpf: c.cpf,
        phone: c.phone,
        balance: c.balance,
        punishmentCount: c.punishmentCount ?? 0,
        lastPunishedAt: c.lastPunishedAt ?? null,
      },
    });
    customers[c.n] = customerId;
  }

  // ----------------------------------------------------------------------- //
  // Unidades (quadras)
  // ----------------------------------------------------------------------- //
  const unitDefs = [
    {
      n: 1,
      company: 1,
      category: 'Futebol Society',
      name: 'Quadra Society 1',
      address: 'Av. Ibirapuera, 1000',
      city: 'São Paulo',
      state: 'SP',
      pricePerHour: 120.0,
      requiresConfirmation: false,
      bailValue: 50.0,
      description: 'Grama sintética, iluminação noturna.',
    },
    {
      n: 2,
      company: 1,
      category: 'Futebol Society',
      name: 'Quadra Society 2',
      address: 'Av. Ibirapuera, 1000',
      city: 'São Paulo',
      state: 'SP',
      pricePerHour: 110.0,
      requiresConfirmation: true,
      bailValue: 50.0,
      description: 'Coberta, ideal para dias de chuva.',
    },
    {
      n: 3,
      company: 1,
      category: 'Padel',
      name: 'Quadra Padel Premium',
      address: 'Av. Ibirapuera, 1000',
      city: 'São Paulo',
      state: 'SP',
      pricePerHour: 90.0,
      requiresConfirmation: false,
      bailValue: null,
      description: 'Quadra de padel com paredes de vidro.',
    },
    {
      n: 4,
      company: 2,
      category: 'Beach Tennis',
      name: 'Arena Beach Tennis 1',
      address: 'Av. Boa Viagem, 200',
      city: 'Recife',
      state: 'PE',
      pricePerHour: 80.0,
      requiresConfirmation: false,
      bailValue: 30.0,
      description: 'Areia importada, vista para o mar.',
    },
    {
      n: 5,
      company: 2,
      category: 'Beach Tennis',
      name: 'Arena Beach Tennis 2',
      address: 'Av. Boa Viagem, 200',
      city: 'Recife',
      state: 'PE',
      pricePerHour: 80.0,
      requiresConfirmation: true,
      bailValue: 30.0,
      description: 'Arquibancada e bar.',
    },
    {
      n: 6,
      company: 2,
      category: 'Vôlei de Praia',
      name: 'Quadra Vôlei de Praia',
      address: 'Av. Boa Viagem, 200',
      city: 'Recife',
      state: 'PE',
      pricePerHour: 70.0,
      requiresConfirmation: false,
      bailValue: null,
      description: 'Rede oficial, areia tratada.',
    },
    {
      n: 7,
      company: 3,
      category: 'Basquete',
      name: 'Quadra Basquete Central',
      address: 'Rua do Catete, 50',
      city: 'Rio de Janeiro',
      state: 'RJ',
      pricePerHour: 100.0,
      requiresConfirmation: false,
      bailValue: 40.0,
      description: 'Piso oficial, tabela de vidro.',
    },
    {
      n: 8,
      company: 3,
      category: 'Tênis',
      name: 'Quadra Tênis Saibro',
      address: 'Rua do Catete, 50',
      city: 'Rio de Janeiro',
      state: 'RJ',
      pricePerHour: 95.0,
      requiresConfirmation: true,
      bailValue: 40.0,
      description: 'Saibro profissional.',
    },
  ];
  const units: Record<
    number,
    { id: string; price: number; bail: number | null }
  > = {};
  for (const u of unitDefs) {
    const unitId = id('unit', u.n);
    await prisma.unit.upsert({
      where: { id: unitId },
      update: {
        companyId: companies[u.company],
        categoryId: categories[u.category],
        name: u.name,
        description: u.description,
        address: u.address,
        city: u.city,
        state: u.state,
        pricePerHour: u.pricePerHour,
        requiresConfirmation: u.requiresConfirmation,
        bailValue: u.bailValue,
        openTime: '07:00',
        closeTime: '23:00',
      },
      create: {
        id: unitId,
        companyId: companies[u.company],
        categoryId: categories[u.category],
        name: u.name,
        description: u.description,
        address: u.address,
        city: u.city,
        state: u.state,
        pricePerHour: u.pricePerHour,
        requiresConfirmation: u.requiresConfirmation,
        bailValue: u.bailValue,
        openTime: '07:00',
        closeTime: '23:00',
      },
    });
    units[u.n] = { id: unitId, price: u.pricePerHour, bail: u.bailValue };
  }

  // ----------------------------------------------------------------------- //
  // Reservas (vários status / passado e futuro)
  // ----------------------------------------------------------------------- //
  type ResStatus =
    | 'PENDING'
    | 'CONFIRMED'
    | 'REJECTED'
    | 'CANCELLED'
    | 'COMPLETED';
  const reservationDefs: {
    n: number;
    customer: number;
    unit: number;
    dayOffset: number;
    hour: number;
    hours: number;
    status: ResStatus;
    bailPaid?: boolean;
    isSplit?: boolean;
  }[] = [
    {
      n: 1,
      customer: 1,
      unit: 1,
      dayOffset: -30,
      hour: 19,
      hours: 1,
      status: 'COMPLETED',
      bailPaid: true,
    },
    {
      n: 2,
      customer: 2,
      unit: 4,
      dayOffset: -14,
      hour: 9,
      hours: 2,
      status: 'COMPLETED',
      bailPaid: true,
    },
    {
      n: 3,
      customer: 4,
      unit: 7,
      dayOffset: -7,
      hour: 20,
      hours: 1,
      status: 'COMPLETED',
      bailPaid: true,
    },
    {
      n: 4,
      customer: 3,
      unit: 5,
      dayOffset: -3,
      hour: 10,
      hours: 1,
      status: 'CANCELLED',
    },
    {
      n: 5,
      customer: 5,
      unit: 2,
      dayOffset: -2,
      hour: 18,
      hours: 1,
      status: 'REJECTED',
    },
    {
      n: 6,
      customer: 1,
      unit: 3,
      dayOffset: 2,
      hour: 19,
      hours: 1,
      status: 'CONFIRMED',
      bailPaid: false,
    },
    {
      n: 7,
      customer: 2,
      unit: 4,
      dayOffset: 3,
      hour: 8,
      hours: 1,
      status: 'PENDING',
    },
    {
      n: 8,
      customer: 4,
      unit: 8,
      dayOffset: 5,
      hour: 17,
      hours: 2,
      status: 'PENDING',
    },
    {
      n: 9,
      customer: 1,
      unit: 1,
      dayOffset: 7,
      hour: 21,
      hours: 1,
      status: 'CONFIRMED',
      bailPaid: true,
      isSplit: true,
    },
    {
      n: 10,
      customer: 3,
      unit: 6,
      dayOffset: 10,
      hour: 16,
      hours: 1,
      status: 'CONFIRMED',
      bailPaid: false,
    },
  ];
  const reservations: Record<
    number,
    { id: string; total: number; customer: number; unit: number }
  > = {};
  for (const r of reservationDefs) {
    const reservationId = id('resv', r.n);
    const unit = units[r.unit];
    const total = unit.price * r.hours;
    const start = daysFromNow(r.dayOffset, r.hour);
    const end = new Date(start);
    end.setUTCHours(end.getUTCHours() + r.hours);
    await prisma.reservation.upsert({
      where: { id: reservationId },
      update: {
        customerId: customers[r.customer],
        unitId: unit.id,
        startTime: start,
        endTime: end,
        status: r.status,
        totalPrice: total,
        bailPaid: r.bailPaid ?? false,
        isSplit: r.isSplit ?? false,
      },
      create: {
        id: reservationId,
        customerId: customers[r.customer],
        unitId: unit.id,
        startTime: start,
        endTime: end,
        status: r.status,
        totalPrice: total,
        bailPaid: r.bailPaid ?? false,
        isSplit: r.isSplit ?? false,
      },
    });
    reservations[r.n] = {
      id: reservationId,
      total,
      customer: r.customer,
      unit: r.unit,
    };
  }

  // ----------------------------------------------------------------------- //
  // Participantes de reserva (reserva dividida nº 9)
  // ----------------------------------------------------------------------- //
  const splitRes = reservations[9];
  const splitParticipants = [
    { n: 1, customer: 1, amount: splitRes.total / 3, paid: true },
    { n: 2, customer: 2, amount: splitRes.total / 3, paid: true },
    { n: 3, customer: 4, amount: splitRes.total / 3, paid: false },
  ];
  for (const p of splitParticipants) {
    await prisma.reservationParticipant.upsert({
      where: {
        reservationId_customerId: {
          reservationId: splitRes.id,
          customerId: customers[p.customer],
        },
      },
      update: { amount: Number(p.amount.toFixed(2)), paid: p.paid },
      create: {
        id: id('part', p.n),
        reservationId: splitRes.id,
        customerId: customers[p.customer],
        amount: Number(p.amount.toFixed(2)),
        paid: p.paid,
      },
    });
  }

  // ----------------------------------------------------------------------- //
  // Avaliações (somente reservas concluídas)
  // ----------------------------------------------------------------------- //
  const reviewDefs = [
    {
      n: 1,
      reservation: 1,
      rating: 9,
      comment: 'Quadra excelente, gramado em ótimo estado!',
    },
    {
      n: 2,
      reservation: 2,
      rating: 10,
      comment: 'Areia impecável e vista linda.',
    },
    {
      n: 3,
      reservation: 3,
      rating: 7,
      comment: 'Boa quadra, mas o vestiário precisa de melhorias.',
    },
  ];
  for (const rv of reviewDefs) {
    const res = reservations[rv.reservation];
    await prisma.review.upsert({
      where: { reservationId: res.id },
      update: { rating: rv.rating, comment: rv.comment },
      create: {
        id: id('rev', rv.n),
        reservationId: res.id,
        customerId: customers[res.customer],
        unitId: units[res.unit].id,
        rating: rv.rating,
        comment: rv.comment,
      },
    });
  }

  // ----------------------------------------------------------------------- //
  // Transações
  // ----------------------------------------------------------------------- //
  type TxType = 'DEPOSIT' | 'PAYMENT' | 'REFUND' | 'BAIL_FORFEIT';
  type TxStatus = 'PENDING' | 'COMPLETED' | 'FAILED';
  const txDefs: {
    n: number;
    customer: number;
    company?: number;
    reservation?: number;
    amount: number;
    type: TxType;
    status: TxStatus;
    pixCode?: string;
  }[] = [
    {
      n: 1,
      customer: 1,
      amount: 200.0,
      type: 'DEPOSIT',
      status: 'COMPLETED',
      pixCode: 'PIX-DEP-0001',
    },
    {
      n: 2,
      customer: 1,
      company: 1,
      reservation: 1,
      amount: 120.0,
      type: 'PAYMENT',
      status: 'COMPLETED',
      pixCode: 'PIX-PAY-0001',
    },
    {
      n: 3,
      customer: 2,
      amount: 100.0,
      type: 'DEPOSIT',
      status: 'COMPLETED',
      pixCode: 'PIX-DEP-0002',
    },
    {
      n: 4,
      customer: 2,
      company: 2,
      reservation: 2,
      amount: 160.0,
      type: 'PAYMENT',
      status: 'COMPLETED',
      pixCode: 'PIX-PAY-0002',
    },
    {
      n: 5,
      customer: 4,
      company: 3,
      reservation: 3,
      amount: 100.0,
      type: 'PAYMENT',
      status: 'COMPLETED',
      pixCode: 'PIX-PAY-0003',
    },
    {
      n: 6,
      customer: 3,
      reservation: 4,
      amount: 80.0,
      type: 'REFUND',
      status: 'COMPLETED',
      pixCode: 'PIX-REF-0001',
    },
    {
      n: 7,
      customer: 5,
      company: 1,
      reservation: 5,
      amount: 50.0,
      type: 'BAIL_FORFEIT',
      status: 'COMPLETED',
    },
    {
      n: 8,
      customer: 4,
      amount: 300.0,
      type: 'DEPOSIT',
      status: 'PENDING',
      pixCode: 'PIX-DEP-0003',
    },
    {
      n: 9,
      customer: 1,
      company: 1,
      reservation: 6,
      amount: 90.0,
      type: 'PAYMENT',
      status: 'PENDING',
      pixCode: 'PIX-PAY-0004',
    },
  ];
  for (const t of txDefs) {
    await prisma.transaction.upsert({
      where: { id: id('tx', t.n) },
      update: {
        amount: t.amount,
        type: t.type,
        status: t.status,
        pixCode: t.pixCode ?? null,
      },
      create: {
        id: id('tx', t.n),
        customerId: customers[t.customer],
        companyId: t.company ? companies[t.company] : null,
        reservationId: t.reservation ? reservations[t.reservation].id : null,
        amount: t.amount,
        type: t.type,
        status: t.status,
        pixCode: t.pixCode ?? null,
      },
    });
  }

  // ----------------------------------------------------------------------- //
  // Comunidades + membros
  // ----------------------------------------------------------------------- //
  const communityDefs = [
    {
      n: 1,
      owner: 1,
      name: 'Pelada de Quinta',
      description: 'Galera do futebol society toda quinta-feira.',
      inviteToken: 'invite-pelada-quinta',
      isPrivate: false,
      members: [1, 2, 4],
    },
    {
      n: 2,
      owner: 4,
      name: 'Beach Tennis RJ',
      description: 'Comunidade de beach tennis do Rio.',
      inviteToken: 'invite-beach-rj',
      isPrivate: true,
      members: [4, 3],
    },
  ];
  for (const com of communityDefs) {
    const communityId = id('commu', com.n);
    await prisma.community.upsert({
      where: { id: communityId },
      update: {
        name: com.name,
        description: com.description,
        inviteToken: com.inviteToken,
        isPrivate: com.isPrivate,
      },
      create: {
        id: communityId,
        ownerId: customers[com.owner],
        name: com.name,
        description: com.description,
        inviteToken: com.inviteToken,
        isPrivate: com.isPrivate,
      },
    });
    let memberSeq = com.n * 100;
    for (const m of com.members) {
      memberSeq++;
      await prisma.communityMember.upsert({
        where: {
          communityId_customerId: {
            communityId,
            customerId: customers[m],
          },
        },
        update: {},
        create: {
          id: id('cmem', memberSeq),
          communityId,
          customerId: customers[m],
        },
      });
    }
  }

  // ----------------------------------------------------------------------- //
  // Resumo
  // ----------------------------------------------------------------------- //
  const counts = {
    users: await prisma.user.count(),
    companies: await prisma.company.count(),
    customers: await prisma.customer.count(),
    categories: await prisma.category.count(),
    units: await prisma.unit.count(),
    reservations: await prisma.reservation.count(),
    reservationParticipants: await prisma.reservationParticipant.count(),
    reviews: await prisma.review.count(),
    transactions: await prisma.transaction.count(),
    communities: await prisma.community.count(),
    communityMembers: await prisma.communityMember.count(),
  };
  console.log('✅ Seed concluído. Totais no banco:');
  console.table(counts);
  console.log('\n🔑 Senha de todas as contas: Senha@123');
  console.log('   Admin    : admin@quadra.com');
  console.log(
    '   Locadores: locador1@quadra.com, locador2@quadra.com, locador3@quadra.com',
  );
  console.log('   Clientes : cliente1@quadra.com ... cliente5@quadra.com');
}

main()
  .catch((e) => {
    console.error('❌ Erro no seed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
