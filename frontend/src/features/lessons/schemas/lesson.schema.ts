import { IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

/** Validation for the lesson form (class-validator via React Hook Form). Mirrors the backend's lesson DTO limits. */
export class LessonSchema {
  @IsString()
  @MinLength(1, { message: 'Give the lesson a title' })
  @MaxLength(200, { message: 'Title is too long (200 characters max)' })
  title!: string;

  /** Minutes, e.g. "12" or "7.5". Empty means "auto-detect from the uploaded video". */
  @IsOptional()
  @Matches(/^(\d+(\.\d+)?)?$/, { message: 'Enter the duration as a number of minutes' })
  minutes!: string;

  @IsOptional()
  @IsString()
  content!: string;

  /** Pasted video link; only checked when something was typed. */
  @ValidateIf((o: LessonSchema) => !!o.videoUrl)
  @IsUrl({ require_protocol: true }, { message: 'Enter a full link starting with https://' })
  videoUrl!: string;
}
