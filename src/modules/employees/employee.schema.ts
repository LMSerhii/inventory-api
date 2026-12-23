import { z } from 'zod';

export const emailSchema = z.email().toLowerCase();

export const newEmployeeSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(1),
});

export type NewEmployee = z.infer<typeof newEmployeeSchema>;
