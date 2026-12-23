import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';
import { emailSchema } from '../employees/employee.schema.js';
import { AuthService } from './auth.service.js';
import { CurrentSession } from './current-session.decorator.js';
import { Public } from './public.decorator.js';

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>,
  ) {
    return { token: await this.auth.login(body.email, body.password) };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentSession() session: CurrentSession) {
    await this.auth.logout(session.id);
  }

  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentSession() session: CurrentSession) {
    await this.auth.logoutAll(session.employeeId);
  }

  @Get('me')
  me(@CurrentSession() { employee }: CurrentSession) {
    const { id, email, name, role } = employee;
    return { id, email, name, role };
  }
}
