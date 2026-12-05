import 'reflect-metadata';
import { registerDecorator, type ValidationArguments, type ValidationOptions } from 'class-validator';

/** class-validator decorator: the decorated property must equal another property of the same object (e.g. confirm password). */
export function Match(property: string, validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'match',
      target: object.constructor,
      propertyName,
      constraints: [property],
      options: validationOptions,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const [related] = args.constraints;
          return value === (args.object as Record<string, unknown>)[related];
        },
      },
    });
  };
}

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

/**
 * Validates a plain object against a class-validator schema and returns the FIRST error message (or null when valid).
 * For inline checks outside React Hook Form (modals, one-field inputs, pre-flight validation before an API call).
 */
export async function firstError<T extends object>(schema: new () => T, input: Record<string, unknown>): Promise<string | null> {
  const errors = await validate(plainToInstance(schema, input));
  for (const e of errors) {
    const message = e.constraints ? Object.values(e.constraints)[0] : undefined;
    if (message) return message;
  }
  return null;
}
