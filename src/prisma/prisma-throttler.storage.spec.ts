import { PrismaService } from './prisma.service';
import { PrismaThrottlerStorage } from './prisma-throttler.storage';

// Roda contra um PostgreSQL de verdade (o SQL é a regra). Sem a variável, pula:
//   THROTTLER_TEST_DATABASE_URL=postgresql://... yarn test prisma-throttler
const url = process.env.THROTTLER_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('PrismaThrottlerStorage (PostgreSQL)', () => {
  let prisma: PrismaService;
  let storage: PrismaThrottlerStorage;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    await prisma.$executeRawUnsafe('DELETE FROM throttler_hits');
    storage = new PrismaThrottlerStorage(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('bloqueia a 6ª tentativa com limite 5 e mantém o bloqueio', async () => {
    const results: Awaited<ReturnType<typeof storage.increment>>[] = [];
    for (let i = 0; i < 7; i++) {
      results.push(await storage.increment('ip-a', 60_000, 5, 60_000, 'login'));
    }
    expect(results.slice(0, 5).every((r) => !r.isBlocked)).toBe(true);
    expect(results[4].totalHits).toBe(5);
    expect(results[5].isBlocked).toBe(true);
    expect(results[6].isBlocked).toBe(true);
    expect(results[5].timeToBlockExpire).toBeGreaterThan(55);
  });

  it('conta pedidos simultâneos sem perder nenhum', async () => {
    await Promise.all(
      Array.from({ length: 20 }, () =>
        storage.increment('ip-b', 60_000, 100, 60_000, 'default'),
      ),
    );
    const last = await storage.increment(
      'ip-b',
      60_000,
      100,
      60_000,
      'default',
    );
    expect(last.totalHits).toBe(21);
  });

  it('separa IPs e throttlers diferentes', async () => {
    const a = await storage.increment('ip-c', 60_000, 5, 60_000, 'login');
    const b = await storage.increment('ip-c', 60_000, 5, 60_000, 'default');
    expect(a.totalHits).toBe(1);
    expect(b.totalHits).toBe(1);
  });

  it('recomeça a contagem quando a janela e o bloqueio expiram', async () => {
    for (let i = 0; i < 3; i++) {
      await storage.increment('ip-d', 300, 2, 300, 'login');
    }
    await new Promise((r) => setTimeout(r, 400));
    const after = await storage.increment('ip-d', 300, 2, 300, 'login');
    expect(after).toMatchObject({ totalHits: 1, isBlocked: false });
  });
});
