import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';

const defaultOrigins = 'http://localhost:5173,http://localhost:5174';

// Configuração HTTP compartilhada entre main.ts e os testes de segurança.
export function configureApp(app: NestExpressApplication): void {
  // A API roda atrás do Function URL da AWS: confiar em 1 proxy faz o req.ip
  // ser o IP real do cliente (X-Forwarded-For), e não o do proxy. Sem isso,
  // o limite de tentativas por IP seria compartilhado por todos os usuários.
  app.set('trust proxy', 1);

  // Cabeçalhos HTTP de segurança (X-Content-Type-Options, HSTS, etc.)
  app.use(helmet());

  app.enableCors({
    origin: (process.env.CORS_ORIGINS ?? defaultOrigins)
      .split(',')
      .map((origin) => origin.trim()),
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
