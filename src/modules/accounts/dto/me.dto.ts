import { ArrayMaxSize, ArrayMinSize, Equals, IsArray, IsOptional, IsString, MaxLength } from 'class-validator';

export class UsernameDto {
  @IsString()
  @MaxLength(40)
  username!: string;
}

export class ClaimDto extends UsernameDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  referralCode?: string;
}

/** The gifts the app has shown. */
export class GiftsSeenDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(40, { each: true }) ids!: string[];
}

export class DeleteMeDto {
  @Equals('DELETE', { message: 'Send {"confirm":"DELETE"} to delete the account.' })
  confirm!: 'DELETE';
}
