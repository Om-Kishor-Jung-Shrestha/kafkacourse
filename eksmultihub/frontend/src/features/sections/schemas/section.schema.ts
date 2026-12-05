import { IsString, MaxLength, MinLength } from 'class-validator';

/** A section title (add / rename). Same limits the backend enforces. */
export class SectionSchema {
  @IsString()
  @MinLength(1, { message: 'Give the section a title' })
  @MaxLength(200, { message: 'Section titles can be at most 200 characters' })
  title!: string;
}
