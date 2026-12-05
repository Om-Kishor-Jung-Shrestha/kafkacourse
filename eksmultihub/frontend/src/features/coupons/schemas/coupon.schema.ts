import { IsDateString, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

/** A coupon a creator / admin creates. Code is validated AFTER normalisation (upper-case). */
export class CouponSchema {
  @Matches(/^[A-Z0-9_-]{3,32}$/, { message: 'Use 3–32 letters, numbers, "-" or "_" for the code.' })
  code!: string;

  @IsInt({ message: 'Discount must be a whole number.' })
  @Min(1, { message: 'Discount must be at least 1%.' })
  @Max(100, { message: 'Discount cannot be more than 100%.' })
  percentOff!: number;

  @IsOptional()
  @IsString()
  courseId?: string;

  @IsOptional()
  @IsInt({ message: 'Max uses must be a whole number.' })
  @Min(1, { message: 'Max uses must be at least 1.' })
  maxUses?: number;

  @IsOptional()
  @IsDateString({}, { message: 'Enter a valid expiry date.' })
  expiresAt?: string;
}
