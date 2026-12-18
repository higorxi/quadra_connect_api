import { Injectable } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { PrismaService } from './prisma.service';

type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;
type Row = { hits: number; expires_ms: number; block_ms: number | null };

// O armazenamento padrão do throttler fica na memória de cada instância: na
// Lambda, cada instância tinha o seu contador e ele sumia na inicialização a
// frio. Aqui o contador fica no PostgreSQL e vale para todas as instâncias.
// Janela fixa: a contagem recomeça quando expires_at passa.
// ponytail: uma escrita no banco por requisição; Redis se o volume crescer.
@Injectable()
export class PrismaThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly prisma: PrismaService) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const id = `${throttlerName}:${key}`;
    // Um único upsert atômico: dois pedidos simultâneos não perdem contagem.
    const [row] = await this.prisma.$queryRaw<Row[]>`
      INSERT INTO throttler_hits AS t (key, hits, expires_at)
      VALUES (${id}, 1, now() + ${ttl} * interval '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE
          WHEN t.blocked_until > now() THEN t.hits
          WHEN t.expires_at <= now() THEN 1
          ELSE t.hits + 1 END,
        expires_at = CASE
          WHEN t.blocked_until > now() THEN t.expires_at
          WHEN t.expires_at <= now() THEN EXCLUDED.expires_at
          ELSE t.expires_at END,
        blocked_until = CASE
          WHEN t.blocked_until > now() THEN t.blocked_until
          WHEN t.expires_at > now() AND t.hits + 1 > ${limit}
            THEN now() + ${blockDuration} * interval '1 millisecond'
          ELSE NULL END
      RETURNING hits,
        extract(epoch FROM expires_at - now()) * 1000 AS expires_ms,
        extract(epoch FROM blocked_until - now()) * 1000 AS block_ms`;

    // Limpeza ocasional das janelas antigas, sem tarefa agendada.
    if (Math.random() < 0.01) {
      await this.prisma.$executeRaw`
        DELETE FROM throttler_hits
        WHERE expires_at < now() - interval '1 hour'
          AND (blocked_until IS NULL OR blocked_until < now())`;
    }

    const blockMs = Number(row.block_ms ?? 0);
    const isBlocked = blockMs > 0;
    return {
      totalHits: Number(row.hits) + (isBlocked ? 1 : 0),
      timeToExpire: Math.max(0, Math.ceil(Number(row.expires_ms) / 1000)),
      isBlocked,
      timeToBlockExpire: isBlocked ? Math.ceil(blockMs / 1000) : 0,
    };
  }
}
