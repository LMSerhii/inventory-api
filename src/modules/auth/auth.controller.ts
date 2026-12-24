import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import { emailSchema } from '../employees/employee.schema.js';
import { AllowTemporaryPassword } from './allow-temporary-password.decorator.js';
import { AuthService } from './auth.service.js';
import { CurrentSession } from './current-session.decorator.js';
import { Public } from './public.decorator.js';

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(12).max(128),
  })
  .refine((body) => body.newPassword !== body.currentPassword, {
    path: ['newPassword'],
    message: 'The new password must differ from the current one',
  });

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>,
  ) {
    return { token: await this.auth.login(body.email, body.password) };
  }

  @AllowTemporaryPassword()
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

  @AllowTemporaryPassword()
  @UseGuards(ThrottlerGuard)
  @Post('change-password')
  @HttpCode(204)
  async changePassword(
    @CurrentSession() session: CurrentSession,
    @Body({ schema: changePasswordSchema })
    body: z.infer<typeof changePasswordSchema>,
  ) {
    await this.auth.changePassword(
      session,
      body.currentPassword,
      body.newPassword,
    );
  }

  @Get('me')
  me(@CurrentSession() { employee }: CurrentSession) {
    const { id, email, name, role } = employee;
    return { id, email, name, role };
  }
}
