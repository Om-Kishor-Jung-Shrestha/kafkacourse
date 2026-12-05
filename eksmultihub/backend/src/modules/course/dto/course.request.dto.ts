import { IsString, IsInt, IsOptional, IsEnum, IsArray, Min, Max, MaxLength, MinLength, ArrayMaxSize } from 'class-validator';
import { Type } from 'class-transformer';

const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS'];

/** Safety bound only (not a product limit): keeps one request from storing an absurd amount of text. */
export const MAX_LIST_ITEMS = 100;
export const MAX_LIST_ITEM_LENGTH = 500;

/** Fields shared by creating a DRAFT and editing a course — every one is optional once the course exists. */
class CourseFields {
  @IsOptional() @IsString() @MaxLength(200) subtitle?: string; // short description
  @IsOptional() @IsString() @MaxLength(5000) description?: string; // detailed description
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsString() @MaxLength(80) subcategory?: string;
  @IsOptional() @IsEnum(LEVELS) level?: string;
  @IsOptional() @IsString() @MaxLength(10) language?: string;
  @IsOptional() @IsInt() @Min(0) @Type(() => Number) priceCents?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60 * 24 * 365) @Type(() => Number) estimatedDurationMinutes?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(50, { each: true }) @ArrayMaxSize(30) tags?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(MAX_LIST_ITEM_LENGTH, { each: true }) @ArrayMaxSize(MAX_LIST_ITEMS) prerequisites?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(MAX_LIST_ITEM_LENGTH, { each: true }) @ArrayMaxSize(MAX_LIST_ITEMS) learningOutcomes?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(MAX_LIST_ITEM_LENGTH, { each: true }) @ArrayMaxSize(MAX_LIST_ITEMS) benefits?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(MAX_LIST_ITEM_LENGTH, { each: true }) @ArrayMaxSize(MAX_LIST_ITEMS) requirements?: string[];
  /** Link to an intro video; '' clears it. Validated server-side (http/https, YouTube/Vimeo/direct file). */
  @IsOptional() @IsString() @MaxLength(500) promoVideoUrl?: string;
}

/** A draft only needs a title; everything else is completed (and validated) before submission for review. */
export class CreateCourseDto extends CourseFields {
  @IsString() @MinLength(3) @MaxLength(200) title: string;
}

export class UpdateCourseDto extends CourseFields {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(200) title?: string;
}

export class RejectCourseDto {
  @IsString() @MaxLength(500) reason: string;
}

export class ListCoursesQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) limit?: number = 20;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() q?: string;
}
