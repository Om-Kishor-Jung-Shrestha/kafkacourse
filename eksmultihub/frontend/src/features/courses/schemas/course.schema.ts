import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** The "Basic information" fields that must be valid before a course draft can be saved. */
export class CourseBasicsSchema {
  @IsString()
  @MinLength(3, { message: 'Give the course a title (at least 3 characters) first.' })
  @MaxLength(200, { message: 'The course title can be at most 200 characters.' })
  title!: string;

  /** Dollars, e.g. "0", "19" or "19.99". Empty = not set yet. */
  @IsOptional()
  @Matches(/^(\d+(\.\d{1,2})?)?$/, { message: 'Enter a valid price (0 for free).' })
  price?: string;
}
