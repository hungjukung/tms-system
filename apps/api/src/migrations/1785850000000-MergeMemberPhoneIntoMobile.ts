import { MigrationInterface, QueryRunner } from "typeorm";

/** 信徒原本的「電話」併入「行動電話」：已有行動電話的不覆蓋，然後移除舊的電話欄位 */
export class MergeMemberPhoneIntoMobile1785850000000 implements MigrationInterface {
    name = 'MergeMemberPhoneIntoMobile1785850000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`UPDATE "members" SET "mobilePhone" = "phone" WHERE "mobilePhone" IS NULL AND "phone" IS NOT NULL`);
        await queryRunner.query(`ALTER TABLE "members" DROP COLUMN "phone"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "members" ADD "phone" character varying`);
        await queryRunner.query(`UPDATE "members" SET "phone" = "mobilePhone"`);
    }

}
