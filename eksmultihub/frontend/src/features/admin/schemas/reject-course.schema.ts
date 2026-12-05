import { IsString, MaxLength, MinLength } from 'class-validator';

/** The reason an admin gives when rejecting a course — shown to the creator, so it must say something. */
export class RejectCourseSchema {
  @IsString()
  @MinLength(10, { message: 'Explain the rejection in at least 10 characters so the creator knows what to fix.' })
  @MaxLength(1000, { message: 'Keep the reason under 1000 characters.' })
  reason!: string;
}
