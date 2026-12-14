import { applyDecorators } from "@nestjs/common";
import { IsString, Matches, MaxLength, ValidateIf } from "class-validator";

/** 選填的文字欄位：空白或沒填都可以，有填才檢查格式 */
export function OptionalMatches(pattern: RegExp, message: string) {
  return applyDecorators(
    ValidateIf((_, value) => value !== undefined && value !== null && value !== ""),
    IsString(),
    MaxLength(30),
    Matches(pattern, { message }),
  );
}

/** 身分證字號／居留證號：1 個英文字母＋9 碼（第 2 碼可為 1、2、A–D、8、9），不分大小寫 */
export const NATIONAL_ID_PATTERN = /^[A-Za-z][0-9A-Da-d]\d{8}$/;
/** 電話：數字、加號、減號、括號、#、空白，5–20 個字 */
export const PHONE_PATTERN = /^[0-9+\-()#\s]{5,20}$/;
