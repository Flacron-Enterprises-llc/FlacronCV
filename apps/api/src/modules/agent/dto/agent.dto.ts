import { ArrayMaxSize, IsArray, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { API_KEY_SCOPES } from '../api-keys.service';

export class CreateApiKeyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(API_KEY_SCOPES.length)
  @IsIn([...API_KEY_SCOPES], { each: true })
  scopes?: string[];
}

export class AgentAtsCheckDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(15000)
  jobDescription!: string;
}

export const AGENT_TONES = ['professional', 'friendly', 'enthusiastic', 'formal'] as const;

export class AgentDraftCoverLetterDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  cvId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  jobTitle!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  companyName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(15000)
  jobDescription?: string;

  @IsOptional()
  @IsIn([...AGENT_TONES])
  tone?: string;

  /** Human-readable output language, for example "English" or "French". */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  language?: string;
}
