import { DynamicModule, Module } from '@nestjs/common';
import { RefreshTokenHandler } from '../auth/commands/refresh-token.handler';
import { env } from '../../config/env';
import { TestSupportController } from './test-support.controller';

@Module({})
export class TestSupportModule {
  /** An empty module unless explicitly enabled — in production the routes do not exist at all (404). */
  static register(): DynamicModule {
    const on = env.testSupport.enabled && env.nodeEnv !== 'production' && !!env.testSupport.token;
    return { module: TestSupportModule, controllers: on ? [TestSupportController] : [], providers: on ? [RefreshTokenHandler] : [] };
  }
}
