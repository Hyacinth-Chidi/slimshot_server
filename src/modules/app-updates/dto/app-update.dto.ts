import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CheckAppUpdateDto {
  @IsIn(['android']) platform!: 'android';
  /** What the install runs. */
  @IsString() @MaxLength(32) version!: string;
  @IsInt() @Min(0) @Max(2_000_000_000) build!: number;
  /** The install's own token, if it has one: who runs what is counted by it. */
  @IsOptional() @IsString() @MaxLength(200) deviceToken?: string;
}
