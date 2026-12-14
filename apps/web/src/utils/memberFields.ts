/** 身分證字號／居留證號：1 個英文字母＋9 碼，不分大小寫（可空白，空白不檢查） */
export const NATIONAL_ID_PATTERN = /^[A-Za-z][0-9A-Da-d]\d{8}$/;
/** 電話：數字、加號、減號、括號、#、空白，5–20 個字（可空白，空白不檢查） */
export const PHONE_PATTERN = /^[0-9+\-()#\s]{5,20}$/;
