import { useEffect, useState } from "react";
import { Alert, App, Button, Card, Checkbox, Col, DatePicker, Input, InputNumber, Radio, Row, Select, Space, Table, Tag, Typography } from "antd";
import { PrinterOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { getWallSlots, listWalls } from "../api/lantern";
import { getMember } from "../api/households";
import { getCeremonyReport, listCeremonies } from "../api/ceremony";
import { CeremonyKind, CeremonySession, Gender } from "@tms/shared";
import { SlipExportButtons } from "../components/SlipExportButtons";
import { layoutDonationSlip, layoutJigaiSlip } from "../utils/slips";
import { ALL_TEMPLES, useTemple } from "../context/TempleContext";
import { buildGeneralDonationListHtml, openHtmlPrintWindow } from "../utils/printReport";
import { getRangeReport } from "../api/finance";
import dayjs, { Dayjs } from "dayjs";
import {
  buildLanternStickersHtml,
  DEFAULT_STICKER_HEIGHT_MM,
  DEFAULT_STICKER_WIDTH_MM,
  STICKER_LANTERN_TYPES,
  stickerLines,
} from "../utils/lanternStickers";
import { buildTaisuiPlatesHtml, nominalAge, rocBirthText } from "../utils/taisuiPlates";

/**
 * 資料列印：總幹事專用。每一種文件各有自己的版面格式，格式確定後在這裡接上列印功能。
 * `ready` 為 false 的項目還沒有版面格式，按鈕先停用。
 */
interface PrintDoc {
  key: string;
  title: string;
  description: string;
  ready: boolean;
}

const MAIN_DOCS: PrintDoc[] = [
  { key: "mailing-label", title: "郵寄標籤", description: "信徒郵寄用的地址標籤", ready: false },
  { key: "inner-guangming-plate", title: "內殿光明燈燈牌", description: "內殿光明燈燈位上的名牌", ready: false },
  { key: "inner-pingan-plate", title: "內殿平安燈燈牌", description: "內殿平安燈燈位上的名牌", ready: false },
];

const SHUWEN_DOCS: PrintDoc[] = [
  { key: "shuwen-jigai", title: "疏文：祭改", description: "祭改疏文", ready: false },
  { key: "shuwen-pudu", title: "疏文：普渡", description: "普渡疏文", ready: false },
  { key: "shuwen-jinxing", title: "疏文：進香", description: "進香疏文", ready: false },
  { key: "shuwen-niansong", title: "疏文：念經", description: "念經疏文", ready: false },
];

/** 一面燈牆上有人點燈的燈位：姓名、燈種，以及建檔信徒的生日（臨櫃香客沒有生日） */
function useWallPeople(wallId?: string) {
  return useQuery({
    queryKey: ["wall-people", wallId],
    enabled: !!wallId,
    queryFn: async () => {
      const slots = (await getWallSlots(wallId!)).filter((s) => s.claim);
      return Promise.all(
        slots.map(async (s) => {
          const memberId = s.claim!.memberId;
          const member = memberId ? await getMember(memberId).catch(() => null) : null;
          return {
            key: s.id,
            code: s.code,
            name: s.claim!.memberName,
            lanternType: s.claim!.lanternType,
            birthDateSolar: member?.birthDateSolar ?? null,
          };
        }),
      );
    },
  });
}

/** 光明燈／文昌燈／發財燈貼紙：選一面燈牆，依燈種篩選並勾選要印的人；兩列：姓名＋歲數、出生年月日 */
function LanternStickerCard() {
  const { message } = App.useApp();
  const { activeTempleId } = useTemple();
  const templeId = activeTempleId === ALL_TEMPLES ? undefined : activeTempleId;
  const [wallId, setWallId] = useState<string | undefined>();
  const [types, setTypes] = useState<string[]>([...STICKER_LANTERN_TYPES]);
  const [width, setWidth] = useState<number | null>(DEFAULT_STICKER_WIDTH_MM / 10);
  const [height, setHeight] = useState<number | null>(DEFAULT_STICKER_HEIGHT_MM / 10);
  const [checked, setChecked] = useState<string[]>([]);

  const wallsQuery = useQuery({ queryKey: ["walls", templeId], queryFn: () => listWalls(templeId), enabled: !!templeId });
  const walls = (wallsQuery.data ?? []).filter((w) => !w.isTaisuiWall);
  const wall = walls.find((w) => w.id === wallId);
  const peopleQuery = useWallPeople(wallId);
  const people = (peopleQuery.data ?? []).filter((p) => p.lanternType && types.includes(p.lanternType));
  useEffect(() => setChecked(people.map((p) => p.key)), [peopleQuery.data, types]); // eslint-disable-line react-hooks/exhaustive-deps

  const missingBirth = people.filter((p) => checked.includes(p.key) && !p.birthDateSolar).length;
  const sizeOk = !!width && !!height && width > 0 && height > 0;

  const print = () => {
    if (!wall || !sizeOk) return;
    const stickers = people.filter((p) => checked.includes(p.key));
    const ok = openHtmlPrintWindow(
      buildLanternStickersHtml(stickers, {
        year: wall.year,
        widthMm: width! * 10,
        heightMm: height! * 10,
        title: `${wall.name} 燈貼紙`,
      }),
    );
    if (!ok) message.error("瀏覽器封鎖了新視窗，請允許彈出視窗以列印");
  };

  return (
    <Card size="small" title="光明燈／文昌燈／發財燈貼紙">
      <Space direction="vertical" style={{ width: "100%" }}>
        <Typography.Text type="secondary">
          兩列：第一列姓名＋歲數、第二列出生年月日。歲數為虛歲，以燈牆年度計算；貼紙上的紅字請用預先印好的紙。
        </Typography.Text>
        <Space wrap>
          <Select
            style={{ minWidth: 260 }}
            placeholder={walls.length ? "選擇燈牆" : "尚無燈牆"}
            value={wallId}
            onChange={setWallId}
            options={walls.map((w) => ({ value: w.id, label: `${w.name}（${w.year}年）` }))}
          />
          <Checkbox.Group options={[...STICKER_LANTERN_TYPES]} value={types} onChange={(v) => setTypes(v as string[])} />
        </Space>
        <Space wrap>
          <span>貼紙尺寸（公分）：長</span>
          <InputNumber aria-label="貼紙長度" min={1} max={19} step={0.1} value={width} onChange={setWidth} />
          <span>× 寬</span>
          <InputNumber aria-label="貼紙寬度" min={0.5} max={27} step={0.1} value={height} onChange={setHeight} />
          <Button type="primary" icon={<PrinterOutlined />} disabled={!wall || !sizeOk || checked.length === 0} onClick={print}>
            列印（{checked.length} 張）
          </Button>
        </Space>
        {wall && missingBirth > 0 && (
          <Alert type="warning" showIcon message={`有 ${missingBirth} 位沒有建檔生日（臨櫃香客或未填），只會印姓名`} />
        )}
        {wall && (
          <Table
            size="small"
            rowKey="key"
            loading={peopleQuery.isLoading}
            dataSource={people}
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            locale={{ emptyText: "這面燈牆沒有符合燈種的人" }}
            rowSelection={{ selectedRowKeys: checked, onChange: (keys) => setChecked(keys as string[]) }}
            columns={[
              { title: "燈位", dataIndex: "code", width: 90 },
              { title: "燈種", dataIndex: "lanternType" },
              { title: "姓名", dataIndex: "name" },
              { title: "貼紙第一列", render: (_: unknown, r) => stickerLines(r, wall.year).first },
              { title: "貼紙第二列", render: (_: unknown, r) => stickerLines(r, wall.year).second || "—" },
            ]}
          />
        )}
      </Space>
    </Card>
  );
}

/** 太歲燈牌：選一面太歲燈燈牆，勾選要印的人；左格姓名、右格歲數與出生年月日 */
function TaisuiPlateCard() {
  const { message } = App.useApp();
  const { activeTempleId } = useTemple();
  const templeId = activeTempleId === ALL_TEMPLES ? undefined : activeTempleId;
  const [wallId, setWallId] = useState<string | undefined>();
  const [redText, setRedText] = useState(true);
  const [checked, setChecked] = useState<string[]>([]);

  const wallsQuery = useQuery({ queryKey: ["walls", templeId], queryFn: () => listWalls(templeId), enabled: !!templeId });
  const taisuiWalls = (wallsQuery.data ?? []).filter((w) => w.isTaisuiWall);
  const wall = taisuiWalls.find((w) => w.id === wallId);

  const peopleQuery = useWallPeople(wallId);
  const people = peopleQuery.data ?? [];
  useEffect(() => setChecked(people.map((p) => p.key)), [peopleQuery.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const missingBirth = people.filter((p) => checked.includes(p.key) && !p.birthDateSolar).length;

  const print = () => {
    if (!wall) return;
    const plates = people.filter((p) => checked.includes(p.key));
    const ok = openHtmlPrintWindow(buildTaisuiPlatesHtml(plates, { year: wall.year, redText, title: `${wall.name} 太歲燈牌` }));
    if (!ok) message.error("瀏覽器封鎖了新視窗，請允許彈出視窗以列印");
  };

  return (
    <Card size="small" title="太歲燈牌">
      <Space direction="vertical" style={{ width: "100%" }}>
        <Typography.Text type="secondary">
          左格紅框牌子（姓名＋兩側紅字）、右格兩列歲數與出生年月日（各 4 公分 × 1.8 公分）。歲數為虛歲，以燈牆年度計算。
        </Typography.Text>
        <Space wrap>
          <Select
            style={{ minWidth: 260 }}
            placeholder={taisuiWalls.length ? "選擇太歲燈燈牆" : "尚無太歲燈燈牆"}
            value={wallId}
            onChange={setWallId}
            options={taisuiWalls.map((w) => ({ value: w.id, label: `${w.name}（${w.year}年）` }))}
          />
          <Checkbox checked={redText} onChange={(e) => setRedText(e.target.checked)}>
            印紅框與紅字（闔家平安／元神光彩）；用預先印好的紙就取消勾選
          </Checkbox>
          <Button type="primary" icon={<PrinterOutlined />} disabled={!wall || checked.length === 0} onClick={print}>
            列印（{checked.length} 張）
          </Button>
        </Space>
        {wall && missingBirth > 0 && (
          <Alert type="warning" showIcon message={`有 ${missingBirth} 位沒有建檔生日（臨櫃香客或未填），右格會留白`} />
        )}
        {wall && (
          <Table
            size="small"
            rowKey="key"
            loading={peopleQuery.isLoading}
            dataSource={people}
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            locale={{ emptyText: "這面燈牆還沒有人點燈" }}
            rowSelection={{ selectedRowKeys: checked, onChange: (keys) => setChecked(keys as string[]) }}
            columns={[
              { title: "燈位", dataIndex: "code", width: 90 },
              { title: "姓名", dataIndex: "name" },
              {
                title: "歲數",
                render: (_: unknown, r) => {
                  const age = nominalAge(r.birthDateSolar, wall.year);
                  return age == null ? "—" : `${age} 歲`;
                },
              },
              { title: "出生年月日", render: (_: unknown, r) => rocBirthText(r.birthDateSolar) || "—" },
            ]}
          />
        )}
      </Space>
    </Card>
  );
}

/** 祭改名條：選一場祭改活動，勾選要印的報名者；A4 橫式一頁 5 張，輸出 Word 或 PDF */
function JigaiSlipCard() {
  const { activeTempleId } = useTemple();
  const templeId = activeTempleId === ALL_TEMPLES ? undefined : activeTempleId;
  const [ceremonyId, setCeremonyId] = useState<string | undefined>();
  const [checked, setChecked] = useState<string[]>([]);

  const ceremoniesQuery = useQuery({
    queryKey: ["ceremonies", templeId, "all"],
    queryFn: () => listCeremonies(templeId),
    enabled: !!templeId,
  });
  const jigaiCeremonies = (ceremoniesQuery.data ?? []).filter((c) => c.kind === CeremonyKind.JIGAI);
  const ceremony = jigaiCeremonies.find((c) => c.id === ceremonyId);

  const peopleQuery = useQuery({
    queryKey: ["jigai-slips", ceremonyId],
    enabled: !!ceremonyId,
    queryFn: async () => {
      const report = await getCeremonyReport(ceremonyId!);
      return Promise.all(
        report.registrations.map(async (r) => {
          const member = r.memberId ? await getMember(r.memberId).catch(() => null) : null;
          return {
            key: r.id,
            name: r.participantName,
            queue: r.session != null && r.queueNumber != null ? `${r.session === CeremonySession.AM ? "上午" : "下午"}場 ${r.queueNumber} 號` : "-",
            gender: member?.gender ?? null,
            birthDateSolar: member?.birthDateSolar ?? null,
            address: r.participantAddress ?? member?.address ?? null,
          };
        }),
      );
    },
  });
  const people = peopleQuery.data ?? [];
  useEffect(() => setChecked([]), [ceremonyId]);

  const year = ceremony ? new Date(ceremony.date).getFullYear() : new Date().getFullYear();
  const selected = people.filter((p) => checked.includes(p.key));
  const genderText = (g: Gender | null) => (g === Gender.MALE ? "男" : g === Gender.FEMALE ? "女" : "-");

  return (
    <Card size="small" title="祭改名條">
      <Space direction="vertical" style={{ width: "100%" }}>
        <Typography.Text type="secondary">
          格式：右欄善信（男／女圈起來）、姓名、年齡（虛歲，以活動年度計算）、生於；左欄住址（依縣市、鄉鎮區、村里、路街、段、巷、弄、號、樓分開）。
          沒有建檔的資料（臨櫃香客）會留白可手寫。
        </Typography.Text>
        <Space wrap>
          <Select
            style={{ minWidth: 280 }}
            placeholder={jigaiCeremonies.length ? "選擇祭改活動" : "尚無祭改活動"}
            value={ceremonyId}
            onChange={setCeremonyId}
            options={jigaiCeremonies.map((c) => ({ value: c.id, label: `${c.name}（${c.date}）` }))}
          />
          <Button size="small" disabled={people.length === 0} onClick={() => setChecked(people.map((p) => p.key))}>
            全選
          </Button>
          <Button size="small" disabled={checked.length === 0} onClick={() => setChecked([])}>
            取消全選
          </Button>
        </Space>
        {ceremony && (
          <>
            <SlipExportButtons
              label="祭改名條"
              count={selected.length}
              filename={`祭改名條_${ceremony.name}`}
              buildStrips={() => selected.map((p) => layoutJigaiSlip({ ...p, year }))}
            />
            <Table
              size="small"
              rowKey="key"
              loading={peopleQuery.isLoading}
              dataSource={people}
              pagination={{ pageSize: 20, hideOnSinglePage: true }}
              locale={{ emptyText: "這場活動還沒有人報名" }}
              rowSelection={{ selectedRowKeys: checked, onChange: (keys) => setChecked(keys as string[]) }}
              columns={[
                { title: "場次號碼", dataIndex: "queue", width: 120 },
                { title: "姓名", dataIndex: "name" },
                { title: "性別", render: (_: unknown, r) => genderText(r.gender), width: 70 },
                { title: "出生年月日", render: (_: unknown, r) => rocBirthText(r.birthDateSolar) || "—" },
                { title: "地址", dataIndex: "address", render: (v: string | null) => v ?? "—" },
              ]}
            />
          </>
        )}
      </Space>
    </Card>
  );
}

type DonationPeriod = "day" | "month" | "year" | "range";

function GeneralDonationCard() {
  const { message } = App.useApp();
  const { activeTempleId } = useTemple();
  const templeId = activeTempleId === ALL_TEMPLES ? undefined : activeTempleId;
  const [period, setPeriod] = useState<DonationPeriod>("day");
  const [day, setDay] = useState<Dayjs>(dayjs());
  const [month, setMonth] = useState<Dayjs>(dayjs());
  const [year, setYear] = useState<Dayjs>(dayjs());
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);

  const [start, end] =
    period === "day"
      ? [day, day]
      : period === "month"
        ? [month.startOf("month"), month.endOf("month")]
        : period === "year"
          ? [year.startOf("year"), year.endOf("year")]
          : range ?? [null, null];
  const startText = start?.format("YYYY-MM-DD");
  const endText = end?.format("YYYY-MM-DD");
  const periodLabel = startText === endText ? (startText ?? "") : `${startText} ～ ${endText}`;

  const query = useQuery({
    queryKey: ["general-donation-print", templeId, startText, endText],
    queryFn: () => getRangeReport(startText!, endText!, templeId),
    enabled: !!startText && !!endText,
  });
  const rows = (query.data?.incomeDetails ?? [])
    .filter((d) => d.label === "一般捐獻")
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
    .map((d, i) => ({ ...d, key: `${i}-${d.receiptNo}` }));
  const [slipKeys, setSlipKeys] = useState<string[]>([]);
  const [slipTitle, setSlipTitle] = useState("一般捐獻");
  useEffect(() => setSlipKeys([]), [startText, endText, templeId]);
  const slipRows = rows.filter((r) => slipKeys.includes(r.key));
  const total = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <Card size="small" title="一般捐獻明細">
      <Space direction="vertical" style={{ width: "100%" }}>
        <Typography.Text type="secondary">依期間列出一般捐獻（不含指定給活動的捐獻）：可列印 A4 明細表，也可勾選後輸出捐獻紅單（A4 橫式一頁 5 張，Word 或 PDF）。</Typography.Text>
        <Space wrap>
          <Radio.Group value={period} onChange={(e) => setPeriod(e.target.value)} optionType="button">
            <Radio value="day">當日</Radio>
            <Radio value="month">當月</Radio>
            <Radio value="year">年度</Radio>
            <Radio value="range">自訂區間</Radio>
          </Radio.Group>
          {period === "day" && <DatePicker allowClear={false} value={day} onChange={(v) => v && setDay(v)} />}
          {period === "month" && <DatePicker picker="month" allowClear={false} value={month} onChange={(v) => v && setMonth(v)} />}
          {period === "year" && <DatePicker picker="year" allowClear={false} value={year} onChange={(v) => v && setYear(v)} />}
          {period === "range" && (
            <DatePicker.RangePicker value={range} onChange={(v) => setRange(v && v[0] && v[1] ? [v[0], v[1]] : null)} />
          )}
          <Button
            type="primary"
            icon={<PrinterOutlined />}
            disabled={!startText || query.isLoading}
            onClick={() => {
              if (!openHtmlPrintWindow(buildGeneralDonationListHtml(periodLabel, rows))) {
                message.error("瀏覽器擋下了彈出視窗，請允許本站的彈出視窗後再試一次");
              }
            }}
          >
            列印明細
          </Button>
        </Space>
        <Typography.Text>
          {startText ? `${periodLabel}：共 ${rows.length} 筆，合計 NT$ ${total.toLocaleString("en-US")}` : "請選擇起訖日期"}
        </Typography.Text>
        <Space wrap>
          <Typography.Text>捐獻紅單標題</Typography.Text>
          <Input aria-label="紅單標題" style={{ width: 140 }} value={slipTitle} onChange={(e) => setSlipTitle(e.target.value)} />
          <Button size="small" disabled={rows.length === 0} onClick={() => setSlipKeys(rows.map((r) => r.key))}>
            全選
          </Button>
          <Button size="small" disabled={slipKeys.length === 0} onClick={() => setSlipKeys([])}>
            取消全選
          </Button>
        </Space>
        <SlipExportButtons
          label="捐獻紅單"
          count={slipRows.length}
          filename={`捐獻紅單_一般捐獻_${periodLabel.replace(/ ～ /g, "_")}`}
          buildStrips={() => slipRows.map((r) => layoutDonationSlip({ payerName: r.payerName, amount: r.amount }, slipTitle))}
        />
        <Table
          size="small"
          rowKey="key"
          rowSelection={{ selectedRowKeys: slipKeys, onChange: (keys) => setSlipKeys(keys as string[]) }}
          loading={query.isLoading}
          dataSource={rows}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: "這段期間沒有一般捐獻" }}
          columns={[
            { title: "日期", dataIndex: "occurredAt", render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm"), width: 160 },
            { title: "收據號碼", dataIndex: "receiptNo", width: 160 },
            { title: "捐款人", dataIndex: "payerName", render: (v: string) => v || "（未留姓名）" },
            { title: "金額", dataIndex: "amount", align: "right" as const, render: (v: number) => v.toLocaleString("en-US") },
          ]}
        />
      </Space>
    </Card>
  );
}

function DocCard({ doc }: { doc: PrintDoc }) {
  return (
    <Card size="small" title={doc.title} extra={doc.ready ? undefined : <Tag>格式待提供</Tag>}>
      <Space direction="vertical" style={{ width: "100%" }}>
        <Typography.Text type="secondary">{doc.description}</Typography.Text>
        <Button icon={<PrinterOutlined />} disabled={!doc.ready}>
          列印
        </Button>
      </Space>
    </Card>
  );
}

function Group({ title, docs }: { title: string; docs: PrintDoc[] }) {
  return (
    <Space direction="vertical" style={{ width: "100%" }}>
      <Typography.Title level={5} style={{ margin: 0 }}>
        {title}
      </Typography.Title>
      <Row gutter={[16, 16]}>
        {docs.map((d) => (
          <Col key={d.key} xs={24} sm={12} lg={8}>
            <DocCard doc={d} />
          </Col>
        ))}
      </Row>
    </Space>
  );
}

export function PrintCenterPage() {
  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        資料列印
      </Typography.Title>
      <Alert type="info" showIcon message="每種文件的版面格式確定後，才能列印；標示「格式待提供」的項目按鈕為停用。" />
      <TaisuiPlateCard />
      <LanternStickerCard />
      <JigaiSlipCard />
      <GeneralDonationCard />
      <Group title="其他標籤與牌位" docs={MAIN_DOCS} />
      <Group title="疏文" docs={SHUWEN_DOCS} />
    </Space>
  );
}
