import { Transform, TransformFnParams } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

import { UPDATE_MODES, type UpdateMode } from '../../app-updates/app-updates.service';

/** Trimmed, and the lines left empty in the form dropped. */
const lines = ({ value }: TransformFnParams): unknown =>
  Array.isArray(value)
    ? value.map((l: unknown) => (typeof l === 'string' ? l.trim() : l)).filter((l) => l !== '')
    : value;

export class SaveAppUpdateDto {
  @IsIn(UPDATE_MODES) mode!: UpdateMode;
  /** As the store shows it: 3.0.1. */
  @Matches(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/) version!: string;
  @IsInt() @Min(1) @Max(2_000_000_000) build!: number;
  /** What's new, as the update screen lists it: it has room for four short lines. */
  @Transform(lines) @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) @MaxLength(80, { each: true }) notes!: string[];
}
