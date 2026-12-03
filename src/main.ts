import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);
  await app.listen(process.env.BACKEND_PORT ?? 3000);
  console.log(`Server is running on port ${process.env.BACKEND_PORT ?? 3000}`);
}
void bootstrap();
