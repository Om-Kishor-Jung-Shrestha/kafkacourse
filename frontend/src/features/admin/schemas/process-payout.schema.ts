import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Optional note an admin attaches when marking a payout processed / failed. */
export class ProcessPayoutSchema {
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Notes can be at most 500 characters.' })
  adminNotes?: string;
}
