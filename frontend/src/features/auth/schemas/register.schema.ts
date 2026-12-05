import { IsEmail, IsNotEmpty, IsOptional, Matches, MaxLength, MinLength } from 'class-validator';
import { Match } from '@/shared/lib/validators';

/** Validation for the sign-up form. The password rules mirror the backend so users never hit a surprise 400. */
export class RegisterSchema {
  @IsNotEmpty({ message: 'First name is required' })
  @MaxLength(60, { message: 'First name is too long' })
  firstName!: string;

  @IsOptional()
  @MaxLength(60, { message: 'Last name is too long' })
  lastName?: string;

  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @MinLength(8, { message: 'Use at least 8 characters' })
  @Matches(/[A-Z]/, { message: 'Add an uppercase letter' })
  @Matches(/[a-z]/, { message: 'Add a lowercase letter' })
  @Matches(/\d/, { message: 'Add a number' })
  password!: string;

  @Match('password', { message: 'Passwords do not match.' })
  confirm!: string;
}
