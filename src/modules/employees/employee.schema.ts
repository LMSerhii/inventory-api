import { z } from 'zod';

export const emailSchema = z.email().toLowerCase();

export const newEmployeeSchema = z.object({
  email: emailSchema.max(254),
  name: z
    .string()
    .trim()
    .min(1)
    .max(200)
    // PostgreSQL cannot store it.
    .refine((name) => !name.includes('\0'), 'Must not contain NUL characters'),
});

export type NewEmployee = z.infer<typeof newEmployeeSchema>;

/** The Roles that the API can give to an Employee. */
export const assignableRoleSchema = z.enum(['ADMIN', 'MANAGER', 'STAFF']);
