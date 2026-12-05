import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** A learner's review: 1–5 stars and an optional comment (limits mirror the backend). */
export class ReviewSchema {
  @IsInt({ message: 'Choose a star rating' })
  @Min(1, { message: 'Choose a star rating' })
  @Max(5, { message: 'Rating cannot be higher than 5' })
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Keep your review under 1000 characters' })
  comment?: string;
}
