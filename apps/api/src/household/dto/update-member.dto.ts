import { Gender, MemberTagType } from "@tms/shared";
import { IsArray, IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import { NATIONAL_ID_PATTERN, OptionalMatches, PHONE_PATTERN } from "./optional-matches";

export class UpdateMemberDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @OptionalMatches(NATIONAL_ID_PATTERN, "身分證字號格式不正確（1 個英文字母＋9 碼數字）")
  nationalId?: string;

  @OptionalMatches(PHONE_PATTERN, "行動電話格式不正確")
  mobilePhone?: string;

  @OptionalMatches(PHONE_PATTERN, "市內電話格式不正確")
  landlinePhone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @IsOptional()
  @IsDateString({ strict: true })
  birthDateSolar?: string;

  @IsOptional()
  @IsString()
  birthDateLunar?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(MemberTagType, { each: true })
  tags?: MemberTagType[];

  @IsOptional()
  @IsUUID()
  householdId?: string;
}
