import { MigrationInterface, QueryRunner } from "typeorm";

/** 信徒新增身分證字號、行動電話、市內電話（皆可空白） */
export class AddMemberIdentityAndPhones1785840000000 implements MigrationInterface {
    name = 'AddMemberIdentityAndPhones1785840000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "members" ADD "nationalId" character varying`);
        await queryRunner.query(`ALTER TABLE "members" ADD "mobilePhone" character varying`);
        await queryRunner.query(`ALTER TABLE "members" ADD "landlinePhone" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "members" DROP COLUMN "landlinePhone"`);
        await queryRunner.query(`ALTER TABLE "members" DROP COLUMN "mobilePhone"`);
        await queryRunner.query(`ALTER TABLE "members" DROP COLUMN "nationalId"`);
    }

}
