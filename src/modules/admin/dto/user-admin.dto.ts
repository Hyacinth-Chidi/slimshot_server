import { Transform, Type } from 'class-transformer';
import { IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength, NotEquals, ValidateNested } from 'class-validator';

export class PageQueryDto {
  @IsOptional() @IsString() @MaxLength(200) cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class SearchUsersQueryDto extends PageQueryDto {
  /** Part of an email address or username. */
  @IsOptional() @IsString() @MaxLength(200) q?: string;
}

export class ReasonDto {
  @IsString() @MinLength(3) @MaxLength(500) reason!: string;
}

export class GiftDto {
  /** What the gift says to them; it has room for two short lines. Left out: a thank-you. */
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(120)
  message?: string;
}

export class AdjustCreditsDto extends ReasonDto {
  /** Positive grants, negative takes away. */
  @IsInt() @NotEquals(0) @Min(-1_000_000) @Max(1_000_000) amount!: number;

  /** Shown to them as a gift the next time they open the app. Only for credits added. */
  @IsOptional() @IsObject() @ValidateNested() @Type(() => GiftDto) gift?: GiftDto;
}

export class CreditStatsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days: number = 30;
}
