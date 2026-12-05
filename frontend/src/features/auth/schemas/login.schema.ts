import { IsEmail, IsNotEmpty } from 'class-validator';

/** Validation for the login form (class-validator, enforced through React Hook Form). */
export class LoginSchema {
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @IsNotEmpty({ message: 'Enter your password' })
  password!: string;
}
