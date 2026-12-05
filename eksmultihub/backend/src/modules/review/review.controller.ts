import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CreateReviewDto, ListReviewsQueryDto, UpdateReviewDto } from './dto/review.request.dto';
import { ReviewService } from './review.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { LIMITS, RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('api')
export class ReviewController {
  constructor(private reviews: ReviewService) {}

  /** Public: one page of reviews + the rating summary. Contains no private learner data. */
  @Get('courses/:id/reviews')
  list(@Param('id') courseId: string, @Query() q: ListReviewsQueryDto) {
    return this.reviews.list(courseId, q);
  }

  /** The signed-in learner's own review of this course (null when none). */
  @UseGuards(JwtAuthGuard)
  @Get('courses/:id/reviews/mine')
  async mine(@CurrentUser() user: any, @Param('id') courseId: string) {
    return { review: await this.reviews.mine(user.id, courseId) };
  }

  /** Whether the signed-in learner may write a review, and (if not) a coarse reason the UI can explain. */
  @UseGuards(JwtAuthGuard)
  @Get('courses/:id/reviews/eligibility')
  eligibility(@CurrentUser() user: any, @Param('id') courseId: string) {
    return this.reviews.eligibility(user.id, courseId);
  }

  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit(LIMITS.reviewWrite)
  @Post('reviews')
  create(@CurrentUser() user: any, @Body() dto: CreateReviewDto) {
    return this.reviews.create(user.id, dto.courseId, dto.rating, dto.comment);
  }

  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit(LIMITS.reviewWrite)
  @Patch('reviews/:id')
  update(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateReviewDto) {
    return this.reviews.update(user.id, id, dto);
  }

  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit(LIMITS.reviewWrite)
  @Delete('reviews/:id')
  remove(@CurrentUser() user: any, @Param('id') id: string) {
    return this.reviews.remove(user.id, id);
  }
}
