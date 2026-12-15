import { z } from 'zod';

import { isValidDate } from './dates';

/** An error whose message is written for the user. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function check<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new AppError(issue.message, issue.path.join('.') || undefined);
}

export const nameField = z.string().trim().min(1, 'Enter a name').max(60, 'Use a name of 60 characters or fewer');
export const dateField = z.string().refine(isValidDate, 'Choose a valid date');
export const centavos = z.number().int('Enter a valid amount');
export const positiveAmount = centavos.positive('Enter an amount of more than zero');
export const idField = (message: string) => z.number({ error: message }).int().positive(message);
export const noteField = z
  .string()
  .trim()
  .max(500, 'Use a note of 500 characters or fewer')
  .nullish()
  .transform((note) => note || null);
