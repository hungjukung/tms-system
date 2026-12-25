import { useEffect, useRef, useState } from "react";
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs, { Dayjs } from "dayjs";
import {
  CeremonyDto,
  CeremonyFeeMode,
  CeremonyKind,
  CeremonyRegistrationDto,
  CeremonySession,
  PILGRIMAGE_BUS_SEAT_COUNT,
  GenerateLanternSlotsRequest,
  LanternSlotDto,
  LanternSlotStatus,
  LanternWallDto,
  TAISUI_LANTERN_TYPE,
  UserRole,
} from "@tms/shared";
import {
  createCeremony,
  deleteCeremony,
  getCeremonyReport,
  getCeremonySeats,
  listCeremonies,
  movePilgrimageBooking,
  updateCeremony,
} from "../api/ceremony";
import {
  createWall,
  deleteReceipt,
  deleteWall,
  generateSlots,
  getLanternTypes,
  getWallSlots,
  listWalls,
  updateClaim,
  updateWall,
} from "../api/lantern";
import { openPrintWindow } from "../api/client";
import { MemberSelect } from "../components/MemberSelect";
import { useAuth } from "../context/AuthContext";
import { ALL_TEMPLES, useTemple } from "../context/TempleContext";
import { exportRowsToExcel, exportSheetsToExcel } from "../utils/export";
import { buildPilgrimageWorkbook } from "../utils/pilgrimageReport";
import { exportLanternWallExcel } from "../utils/lanternWallExcel";
import { SHOW_PILGRIMAGE_BUS } from "../utils/features";
import { SlipExportButtons } from "../components/SlipExportButtons";
import { layoutDonationSlip } from "../utils/slips";
import {
  buildBusRosterHtml,
  buildParticipantRosterHtml,
  buildRoomRosterHtml,
  buildSettlementHtml,
  openHtmlPrintWindow,
} from "../utils/printReport";

type ActivityType = "ceremony" | "jigai" | "pilgrimage" | "lanternWall";

const activityTypeOptions: { label: string; value: ActivityType }[] = [
  { label: "餐會", value: "ceremony" },
  { label: "祭改", value: "jigai" },
  { label: "進香", value: "pilgrimage" },
  { label: "點燈牆", value: "lanternWall" },
];

const feeModeLabel: Record<CeremonyFeeMode, string> = {
  [CeremonyFeeMode.FREE_WILL]: "隨喜",
  [CeremonyFeeMode.FIXED_AMOUNT]: "固定金額",
};

/**
 * 報名名單上的座位欄：祭改顯示「上午場 3號」，進香顯示「雙人房 第2間」（同一間的參加者第幾間相同；
 * 改版前用遊覽車座位圖報名的舊資料顯示「3排2號」），一般活動維持原本的「桌-位」
 */
function registrationSeatText(r: CeremonyRegistrationDto, kind: CeremonyKind): string {
  if (r.queueNumber != null) {
    return `${r.session === CeremonySession.AM ? "上午場" : r.session === CeremonySession.PM ? "下午場" : ""} ${r.queueNumber}號`.trim();
  }
  if (r.roomType) {
    const room = r.roomNumber != null ? `${r.roomType} 第${r.roomNumber}間` : r.roomType;
    return SHOW_PILGRIMAGE_BUS && r.busNumber != null ? `第${r.busNumber}車 ${room}` : room;
  }
  if (SHOW_PILGRIMAGE_BUS && kind === CeremonyKind.PILGRIMAGE && r.busNumber != null) return `第${r.busNumber}車`;
  if (!r.seatNumber) return "-";
  if (kind === CeremonyKind.PILGRIMAGE) {
    const [row, seat] = r.seatNumber.split("-");
    return `${row}排${seat}號`;
  }
  return r.seatNumber;
}

/** 進香房型清單：每列是房型名稱、每間最多人數、每人費用與間數，至少要有一種房型 */
function RoomTypesField() {
  return (
    <Form.List
      name="roomTypes"
      rules={[
        {
          validator: async (_, value) => {
            if (!value?.length) throw new Error("請至少新增一種房型");
          },
        },
      ]}
    >
      {(fields, { add, remove }, { errors }) => (
        <Form.Item label="房型（報名人數不可超過每間人數，費用為每人價格，報名時依人數計算）" required>
          <Space direction="vertical" style={{ width: "100%" }}>
            {fields.map((field) => (
              <Space key={field.key} align="baseline" wrap>
                <Form.Item name={[field.name, "name"]} rules={[{ required: true, whitespace: true, message: "請輸入房型名稱" }]} noStyle>
                  <Input placeholder="房型，例如：雙人房" style={{ width: 150 }} maxLength={30} />
                </Form.Item>
                <Form.Item name={[field.name, "capacity"]} rules={[{ required: true, message: "請輸入每間人數" }]} noStyle>
                  <InputNumber placeholder="每間人數" min={1} max={45} addonBefore="每間最多" addonAfter="人" style={{ width: 190 }} />
                </Form.Item>
                <Form.Item name={[field.name, "fee"]} rules={[{ required: true, message: "請輸入每人費用" }]} noStyle>
                  <InputNumber placeholder="每人費用" min={0} addonBefore="每人 NT$" style={{ width: 190 }} />
                </Form.Item>
                <Form.Item name={[field.name, "roomCount"]} rules={[{ required: true, message: "請輸入間數" }]} noStyle>
                  <InputNumber placeholder="間數" min={1} max={500} addonBefore="共" addonAfter="間" style={{ width: 150 }} />
                </Form.Item>
                <Button danger size="small" onClick={() => remove(field.name)}>
                  刪除
                </Button>
              </Space>
            ))}
            <Button type="dashed" block onClick={() => add({})}>
              ＋ 新增房型
            </Button>
            <Form.ErrorList errors={errors} />
          </Space>
        </Form.Item>
      )}
    </Form.List>
  );
}

function BusCountField({ min = 1, registered }: { min?: number; registered?: number }) {
  return (
    <Form.Item
      label={`遊覽車台數（每台 ${PILGRIMAGE_BUS_SEAT_COUNT} 座，報名時選車次，該車坐滿就不能再選${registered != null ? `；目前已報名 ${registered} 人，已有人報名的車次不能刪除` : ""}）`}
      name="busCount"
      rules={[{ required: true, message: "請輸入遊覽車台數" }]}
    >
      <InputNumber style={{ width: "100%" }} min={min} max={50} placeholder="例如：2" addonAfter="台" />
    </Form.Item>
  );
}

function CreateCeremonyForm({ templeId, kind = CeremonyKind.GENERAL }: { templeId: string; kind?: CeremonyKind }) {
  const isJigai = kind === CeremonyKind.JIGAI;
  const isPilgrimage = kind === CeremonyKind.PILGRIMAGE;
  const usesTables = kind === CeremonyKind.GENERAL;
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const feeMode = Form.useWatch("feeMode", form) ?? CeremonyFeeMode.FREE_WILL;
  const tableCount = Form.useWatch("tableCount", form);
  const seatsPerTable = Form.useWatch("seatsPerTable", form);

  const mutation = useMutation({
    mutationFn: createCeremony,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ceremonies"] });
      form.resetFields();
      message.success("已建立活動");
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message;
      message.error(Array.isArray(msg) ? msg.join("；") : (msg ?? "建立失敗，請重試"));
    },
  });

  return (
    <Card title={isJigai ? "新增祭改活動" : isPilgrimage ? "新增進香活動" : "新增活動"}>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ feeMode: CeremonyFeeMode.FREE_WILL, date: dayjs(), roomTypes: isPilgrimage ? [{}] : undefined }}
        onFinish={(values) =>
          mutation.mutate({
            templeId,
            name: values.name,
            date: (values.date as Dayjs).format("YYYY-MM-DD"),
            // 進香的收費由房型決定，畫面上沒有收費方式欄位（不會出現在表單送出的值裡），固定送隨喜
            feeMode: isPilgrimage ? CeremonyFeeMode.FREE_WILL : values.feeMode,
            fixedAmount:
              !isPilgrimage && values.feeMode === CeremonyFeeMode.FIXED_AMOUNT ? values.fixedAmount : undefined,
            description: values.description,
            tableCount: usesTables ? values.tableCount || undefined : undefined,
            seatsPerTable: usesTables ? values.seatsPerTable || undefined : undefined,
            kind,
            morningCapacity: isJigai ? values.morningCapacity : undefined,
            afternoonCapacity: isJigai ? values.afternoonCapacity : undefined,
            registrationDeadline: values.registrationDeadline
              ? (values.registrationDeadline as Dayjs).format("YYYY-MM-DD")
              : undefined,
            roomTypes: isPilgrimage ? values.roomTypes : undefined,
            busCount: isPilgrimage ? values.busCount : undefined,
          })
        }
      >
        <Form.Item label="活動名稱" name="name" rules={[{ required: true }]}>
          <Input placeholder="例如：中元普渡、消災活動" />
        </Form.Item>
        <Form.Item label="日期" name="date" rules={[{ required: true }]}>
          <DatePicker style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item
          label="報名期限（選填，超過此日期後活動報名頁將自動隱藏此活動）"
          name="registrationDeadline"
        >
          <DatePicker style={{ width: "100%" }} placeholder="不填則不設限" />
        </Form.Item>
        {isPilgrimage ? (
          <>
            {SHOW_PILGRIMAGE_BUS && <BusCountField />}
            <RoomTypesField />
          </>
        ) : (
          <>
            <Form.Item label="收費方式" name="feeMode">
              <Radio.Group>
                <Radio.Button value={CeremonyFeeMode.FREE_WILL}>隨喜</Radio.Button>
                <Radio.Button value={CeremonyFeeMode.FIXED_AMOUNT}>固定金額</Radio.Button>
              </Radio.Group>
            </Form.Item>
            {feeMode === CeremonyFeeMode.FIXED_AMOUNT && (
              <Form.Item label="固定金額" name="fixedAmount" rules={[{ required: true }]}>
                <InputNumber style={{ width: "100%" }} min={0} />
              </Form.Item>
            )}
          </>
        )}
        <Form.Item label="說明" name="description">
          <Input.TextArea rows={2} />
        </Form.Item>
        {isJigai ? (
          <>
            <Space.Compact block>
              <Form.Item label="上午場人數" name="morningCapacity" rules={[{ required: true, message: "請輸入人數" }]} style={{ width: "50%" }}>
                <InputNumber style={{ width: "100%" }} min={1} placeholder="例如：30" />
              </Form.Item>
              <Form.Item label="下午場人數" name="afternoonCapacity" rules={[{ required: true, message: "請輸入人數" }]} style={{ width: "50%" }}>
                <InputNumber style={{ width: "100%" }} min={1} placeholder="例如：30" />
              </Form.Item>
            </Space.Compact>
            <Alert
              type="info"
              style={{ marginBottom: 16 }}
              message="報名時選擇上午場或下午場，各場依序給予號碼（從 1 號起），額滿後該場無法再報名，號碼會印在收據上"
            />
          </>
        ) : isPilgrimage ? (
          <Alert
            type="info"
            style={{ marginBottom: 16 }}
            message="報名時選房型，系統依序分配第幾間；房型訂滿就不能再報名"
          />
        ) : (
          <Space.Compact block>
            <Form.Item label="桌數（選填，設定後報名會自動配位）" name="tableCount" style={{ width: "50%" }}>
              <InputNumber style={{ width: "100%" }} min={1} placeholder="例如：10" />
            </Form.Item>
            <Form.Item label="每桌人數" name="seatsPerTable" style={{ width: "50%" }}>
              <InputNumber style={{ width: "100%" }} min={1} placeholder="例如：10" />
            </Form.Item>
          </Space.Compact>
        )}
        {usesTables && tableCount > 0 && seatsPerTable > 0 && (
          <Alert
            type="info"
            style={{ marginBottom: 16 }}
            message={`共 ${tableCount} 桌 × ${seatsPerTable} 人 = ${tableCount * seatsPerTable} 個座位，報名時將依序自動配發座位號碼（例如 1-1 代表第一桌一號）`}
          />
        )}
        <Button type="primary" htmlType="submit" block loading={mutation.isPending}>
          建立活動
        </Button>
      </Form>
    </Card>
  );
}

function EditCeremonyModal({ ceremony, onClose }: { ceremony: CeremonyDto; onClose: () => void }) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const feeMode = Form.useWatch("feeMode", form) ?? ceremony.feeMode;
  const hasRegistrations = ceremony.registrationCount > 0;
  const isJigai = ceremony.kind === CeremonyKind.JIGAI;
  const usesTables = ceremony.kind === CeremonyKind.GENERAL;
  const isPilgrimage = ceremony.kind === CeremonyKind.PILGRIMAGE;

  const mutation = useMutation({
    mutationFn: (values: Parameters<typeof updateCeremony>[1]) => updateCeremony(ceremony.id, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ceremonies"] });
      message.success("已更新活動");
      onClose();
    },
    onError: (err: any) => {
      message.error(err?.response?.data?.message ?? "更新失敗，請重試");
    },
  });

  return (
    <Modal title="編輯活動" open onCancel={onClose} footer={null} destroyOnClose>
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          name: ceremony.name,
          date: dayjs(ceremony.date),
          feeMode: ceremony.feeMode,
          fixedAmount: ceremony.fixedAmount ?? undefined,
          description: ceremony.description ?? undefined,
          tableCount: ceremony.tableCount ?? undefined,
          seatsPerTable: ceremony.seatsPerTable ?? undefined,
          morningCapacity: ceremony.morningCapacity ?? undefined,
          afternoonCapacity: ceremony.afternoonCapacity ?? undefined,
          registrationDeadline: ceremony.registrationDeadline ? dayjs(ceremony.registrationDeadline) : undefined,
          roomTypes: ceremony.roomTypes?.map((r) => ({
            name: r.name,
            capacity: r.capacity,
            fee: r.fee,
            roomCount: r.roomCount ?? undefined,
          })),
          busCount: ceremony.busCount ?? undefined,
        }}
        onFinish={(values) =>
          mutation.mutate({
            name: values.name,
            date: (values.date as Dayjs).format("YYYY-MM-DD"),
            ...(isPilgrimage
              ? { roomTypes: values.roomTypes ?? [], ...(SHOW_PILGRIMAGE_BUS ? { busCount: values.busCount } : {}) }
              : {
                  feeMode: values.feeMode,
                  fixedAmount: values.feeMode === CeremonyFeeMode.FIXED_AMOUNT ? values.fixedAmount : null,
                }),
            description: values.description || null,
            ...(isJigai
              ? { morningCapacity: values.morningCapacity, afternoonCapacity: values.afternoonCapacity }
              : usesTables
                ? { tableCount: values.tableCount || null, seatsPerTable: values.seatsPerTable || null }
                : {}),
            registrationDeadline: values.registrationDeadline
              ? (values.registrationDeadline as Dayjs).format("YYYY-MM-DD")
              : null,
          })
        }
      >
        <Form.Item label="活動名稱" name="name" rules={[{ required: true }]}>
          <Input placeholder="例如：中元普渡、消災活動" />
        </Form.Item>
        <Form.Item label="日期" name="date" rules={[{ required: true }]}>
          <DatePicker style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item
          label="報名期限（選填，超過此日期後活動報名頁將自動隱藏此活動）"
          name="registrationDeadline"
        >
          <DatePicker style={{ width: "100%" }} placeholder="不填則不設限" />
        </Form.Item>
        {isPilgrimage ? (
          <>
            {SHOW_PILGRIMAGE_BUS && (
              <BusCountField
                min={Math.max(1, ...(ceremony.busLoads ?? []).map((n, i) => (n > 0 ? i + 1 : 0)))}
                registered={ceremony.registrationCount}
              />
            )}
            <RoomTypesField />
            {hasRegistrations && (
              <Alert
                type="warning"
                style={{ marginBottom: 16 }}
                message="已有人預訂的房型不能刪除或改名，間數不能少於已訂間數，每間人數不能少於已入住的人數"
              />
            )}
          </>
        ) : (
          <>
            <Form.Item label="收費方式" name="feeMode">
              <Radio.Group>
                <Radio.Button value={CeremonyFeeMode.FREE_WILL}>隨喜</Radio.Button>
                <Radio.Button value={CeremonyFeeMode.FIXED_AMOUNT}>固定金額</Radio.Button>
              </Radio.Group>
            </Form.Item>
            {feeMode === CeremonyFeeMode.FIXED_AMOUNT && (
              <Form.Item label="固定金額" name="fixedAmount" rules={[{ required: true }]}>
                <InputNumber style={{ width: "100%" }} min={0} />
              </Form.Item>
            )}
          </>
        )}
        <Form.Item label="說明" name="description">
          <Input.TextArea rows={2} />
        </Form.Item>
        {isJigai ? (
          <Space.Compact block>
            <Form.Item label="上午場人數（不可低於已報名人數）" name="morningCapacity" rules={[{ required: true }]} style={{ width: "50%" }}>
              <InputNumber style={{ width: "100%" }} min={ceremony.morningRegistered || 1} />
            </Form.Item>
            <Form.Item label="下午場人數（不可低於已報名人數）" name="afternoonCapacity" rules={[{ required: true }]} style={{ width: "50%" }}>
              <InputNumber style={{ width: "100%" }} min={ceremony.afternoonRegistered || 1} />
            </Form.Item>
          </Space.Compact>
        ) : !usesTables ? null : (
          <Space.Compact block>
            <Form.Item label="桌數（可增加，不可低於目前已配發的座位）" name="tableCount" style={{ width: "50%" }}>
              <InputNumber style={{ width: "100%" }} min={1} placeholder="例如：10" />
            </Form.Item>
            <Form.Item label="每桌人數" name="seatsPerTable" style={{ width: "50%" }}>
              <InputNumber style={{ width: "100%" }} min={1} placeholder="例如：10" disabled={hasRegistrations} />
            </Form.Item>
          </Space.Compact>
        )}
        {usesTables && hasRegistrations && (
          <Alert
            type="warning"
            style={{ marginBottom: 16 }}
            message="此活動已有信眾報名，每桌人數無法再修改；桌數仍可增加以加開座位，但不能縮減到低於目前已配發的座位範圍"
          />
        )}
        <Button type="primary" htmlType="submit" block loading={mutation.isPending}>
          儲存變更
        </Button>
      </Form>
    </Modal>
  );
}

function CeremonyListCard({ templeId }: { templeId: string }) {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const [editingCeremony, setEditingCeremony] = useState<CeremonyDto | null>(null);
  const [detailCeremony, setDetailCeremony] = useState<CeremonyDto | null>(null);
  const [showExpired, setShowExpired] = useState(false);
  const ceremoniesQuery = useQuery({
    queryKey: ["ceremonies", templeId],
    queryFn: () => listCeremonies(templeId),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) => deleteCeremony(id, force),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ceremonies"] });
      message.success("已刪除活動");
    },
    onError: (err: any, variables) => {
      const registrationCount = err?.response?.data?.registrationCount;
      if (err?.response?.status === 409 && typeof registrationCount === "number" && !variables.force) {
        // 已有報名紀錄：再跟總幹事確認一次，確認後才強制刪除（報名紀錄會一併移除，收據金額仍保留在財務紀錄中）
        modal.confirm({
          title: "此活動已有信眾報名",
          content: `已有 ${registrationCount} 筆信眾報名並產生收據。再次確認後將一併刪除這些報名紀錄（收據金額仍會保留在財務紀錄中，但項目說明會顯示為空）。確定要刪除嗎？`,
          okText: "確定刪除",
          okButtonProps: { danger: true },
          cancelText: "取消",
          onOk: () => deleteMutation.mutate({ id: variables.id, force: true }),
        });
        return;
      }
      message.error(err?.response?.data?.message ?? "刪除失敗，請重試");
    },
  });

  const expireMutation = useMutation({
    mutationFn: (id: string) =>
      updateCeremony(id, { registrationDeadline: dayjs().subtract(1, "day").format("YYYY-MM-DD") }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ceremonies"] });
      message.success("已設定為過期");
    },
    onError: (err: any) => {
      message.error(err?.response?.data?.message ?? "設定失敗，請重試");
    },
  });

  // 報名期限未設定（不限）時，改以活動日期本身是否已過來判斷是否過期
  const isCeremonyExpired = (record: CeremonyDto) =>
    record.registrationDeadline
      ? dayjs(record.registrationDeadline).isBefore(dayjs(), "day")
      : dayjs(record.date).isBefore(dayjs(), "day");

  const ceremonies = ceremoniesQuery.data ?? [];
  const visibleCeremonies = showExpired ? ceremonies : ceremonies.filter((record) => !isCeremonyExpired(record));

  return (
    <Card
      title="活動列表"
      extra={
        <Space>
          <Typography.Text>顯示已過期</Typography.Text>
          <Switch checked={showExpired} onChange={setShowExpired} />
        </Space>
      }
    >
      <Table
        rowKey="id"
        loading={ceremoniesQuery.isLoading}
        dataSource={visibleCeremonies}
        pagination={false}
        columns={[
          {
            title: "名稱",
            dataIndex: "name",
            render: (name: string, record: CeremonyDto) => (
              <Typography.Link onClick={() => setDetailCeremony(record)}>{name}</Typography.Link>
            ),
          },
          { title: "日期", dataIndex: "date" },
          {
            title: "收費方式",
            dataIndex: "feeMode",
            render: (m: CeremonyFeeMode, record: CeremonyDto) => (
              <Tag>
                {record.roomTypes?.length
                  ? "依房型"
                  : `${feeModeLabel[m]}${m === CeremonyFeeMode.FIXED_AMOUNT ? ` NT$${record.fixedAmount}` : ""}`}
              </Tag>
            ),
          },
          { title: "說明", dataIndex: "description" },
          {
            title: "座位",
            render: (_: unknown, record: CeremonyDto) =>
              record.kind === CeremonyKind.JIGAI ? (
                <Space direction="vertical" size={2}>
                  <Tag color={record.morningRegistered >= (record.morningCapacity ?? 0) ? "red" : "green"}>
                    上午 {record.morningRegistered}/{record.morningCapacity}
                  </Tag>
                  <Tag color={record.afternoonRegistered >= (record.afternoonCapacity ?? 0) ? "red" : "green"}>
                    下午 {record.afternoonRegistered}/{record.afternoonCapacity}
                  </Tag>
                </Space>
              ) : record.kind === CeremonyKind.PILGRIMAGE ? (
                <Space direction="vertical" size={2}>
                  {SHOW_PILGRIMAGE_BUS && record.busCapacity != null && (
                    <Tag color={record.registrationCount >= record.busCapacity ? "red" : "green"}>
                      遊覽車 {record.registrationCount}/{record.busCapacity} 人
                      {record.busLoads && record.busLoads.length > 1
                        ? `（${record.busLoads.map((n, i) => `第${i + 1}車 ${n}`).join("、")}）`
                        : ""}
                    </Tag>
                  )}
                  {record.roomTypes?.map((r) => (
                    <Tag key={r.name} color={r.roomCount != null && r.roomsBooked >= r.roomCount ? "red" : "blue"}>
                      {r.name} {r.roomsBooked}/{r.roomCount ?? "不限"} 間
                    </Tag>
                  ))}
                </Space>
              ) : record.totalSeats ? (
                <Tag color={record.seatsAssigned >= record.totalSeats ? "red" : "green"}>
                  {record.seatsAssigned}/{record.totalSeats}（{record.tableCount} 桌 × {record.seatsPerTable} 人）
                </Tag>
              ) : (
                <Typography.Text type="secondary">未設定</Typography.Text>
              ),
          },
          {
            title: "報名期限",
            render: (_: unknown, record: CeremonyDto) => {
              const expired = isCeremonyExpired(record);
              if (!record.registrationDeadline) {
                return (
                  <Space size={4}>
                    <Typography.Text type="secondary">不限</Typography.Text>
                    {expired && <Tag color="red">已過期</Tag>}
                  </Space>
                );
              }
              return (
                <Space size={4}>
                  <span>{record.registrationDeadline}</span>
                  <Tag color={expired ? "red" : "green"}>{expired ? "已過期" : "報名中"}</Tag>
                </Space>
              );
            },
          },
          {
            title: "累計報名",
            render: (_: unknown, record: CeremonyDto) => `${record.registrationCount} 筆`,
          },
          {
            title: "累計收款",
            render: (_: unknown, record: CeremonyDto) => `NT$ ${record.totalAmount.toLocaleString()}`,
          },
          {
            title: "操作",
            render: (_: unknown, record: CeremonyDto) => (
              <Space>
                <Button size="small" onClick={() => setEditingCeremony(record)}>
                  編輯
                </Button>
                {!isCeremonyExpired(record) && (
                  <Popconfirm
                    title="確定要將此活動設為過期嗎？"
                    description="設定後活動報名頁將立即隱藏此活動，之後仍可在「編輯」中調整報名期限來恢復"
                    okText="設為過期"
                    cancelText="取消"
                    onConfirm={() => expireMutation.mutate(record.id)}
                  >
                    <Button size="small" loading={expireMutation.isPending}>
                      設為過期
                    </Button>
                  </Popconfirm>
                )}
                <Popconfirm
                  title="確定要刪除此活動嗎？"
                  description="若此活動已有信眾報名，會再跟你確認一次"
                  okText="刪除"
                  okButtonProps={{ danger: true }}
                  cancelText="取消"
                  onConfirm={() => deleteMutation.mutate({ id: record.id, force: false })}
                >
                  <Button danger size="small" loading={deleteMutation.isPending}>
                    刪除
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      {editingCeremony && (
        <EditCeremonyModal ceremony={editingCeremony} onClose={() => setEditingCeremony(null)} />
      )}
      {detailCeremony && (
        <CeremonyDetailModal ceremony={detailCeremony} onClose={() => setDetailCeremony(null)} />
      )}
    </Card>
  );
}

/**
 * 總幹事調整已報名的進香：同一間房的人一起換房型和／或車次。
 * 只列出每人費用相同的房型（收據金額才不會變）；費用不同要作廢收據重新報名。
 */
function MovePilgrimageModal({
  ceremony,
  registration,
  roommates,
  onClose,
}: {
  ceremony: CeremonyDto;
  registration: CeremonyRegistrationDto;
  roommates: string[];
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const currentRoom = ceremony.roomTypes?.find((r) => r.name === registration.roomType);
  const busCount = SHOW_PILGRIMAGE_BUS ? (ceremony.busCount ?? 0) : 0;

  const mutation = useMutation({
    mutationFn: (values: { roomType?: string; busNumber?: number }) => movePilgrimageBooking(registration.id, values),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["ceremony-report", ceremony.id] });
      queryClient.invalidateQueries({ queryKey: ["ceremonies"] });
      message.success(`已調整：${result.changes.join("；")}`);
      onClose();
    },
    onError: (err: any) => message.error(err?.response?.data?.message ?? "調整失敗，請重試"),
  });

  const roomOptions = (ceremony.roomTypes ?? []).map((r) => {
    const sameFee = !!currentRoom && Math.round(r.fee * 100) === Math.round(currentRoom.fee * 100);
    const fits = r.capacity >= roommates.length;
    const left = r.roomCount == null ? null : r.roomCount - r.roomsBooked;
    const isCurrent = r.name === registration.roomType;
    const reason = isCurrent ? "" : !sameFee ? "，每人費用不同" : !fits ? "，住不下" : left != null && left <= 0 ? "，已訂滿" : "";
    return {
      value: r.name,
      label: `${r.name}（每間 ${r.capacity} 人，每人 NT$ ${r.fee}${left != null ? `，剩 ${Math.max(left, 0)} 間` : ""}${isCurrent ? "，目前" : ""}${reason}）`,
      disabled: !isCurrent && (!sameFee || !fits || (left != null && left <= 0)),
    };
  });

  return (
    <Modal title="調整房型／車次" open onCancel={onClose} footer={null} destroyOnClose>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={`同一間房的人會一起調整：${roommates.join("、")}`}
        description="只能換成每人費用相同的房型（收據金額不變）；費用不同請作廢收據後重新報名。調整後收據備註會一起更新，並記在操作紀錄。"
      />
      <Form
        form={form}
        name="moveBooking"
        layout="vertical"
        initialValues={{ roomType: registration.roomType ?? undefined, busNumber: registration.busNumber ?? undefined }}
        onFinish={(values) =>
          mutation.mutate({
            roomType: registration.roomType && values.roomType !== registration.roomType ? values.roomType : undefined,
            busNumber: values.busNumber !== registration.busNumber ? values.busNumber : undefined,
          })
        }
      >
        {registration.roomType && (
          <Form.Item label={`房型（目前：${registration.roomType} 第${registration.roomNumber}間）`} name="roomType">
            <Select options={roomOptions} />
          </Form.Item>
        )}
        {busCount > 0 && (
          <Form.Item label={`車次（目前：${registration.busNumber != null ? `第${registration.busNumber}車` : "未指定"}）`} name="busNumber">
            <Select
              options={Array.from({ length: busCount }, (_, i) => {
                const left = PILGRIMAGE_BUS_SEAT_COUNT - (ceremony.busLoads?.[i] ?? 0);
                const isCurrent = registration.busNumber === i + 1;
                return {
                  value: i + 1,
                  label: `第 ${i + 1} 車（剩 ${Math.max(left, 0)} 位${isCurrent ? "，目前" : ""}）`,
                  disabled: !isCurrent && left < roommates.length,
                };
              })}
            />
          </Form.Item>
        )}
        <Button type="primary" htmlType="submit" block loading={mutation.isPending}>
          確認調整
        </Button>
      </Form>
    </Modal>
  );
}

function CeremonyDetailModal({ ceremony, onClose }: { ceremony: CeremonyDto; onClose: () => void }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const canDeleteReceipt = user?.role === UserRole.DIRECTOR;
  const canMoveBooking = user?.role === UserRole.DIRECTOR;
  const [movingRegistration, setMovingRegistration] = useState<CeremonyRegistrationDto | null>(null);
  const queryClient = useQueryClient();
  const reportQuery = useQuery({
    queryKey: ["ceremony-report", ceremony.id],
    queryFn: () => getCeremonyReport(ceremony.id),
  });
  const deleteReceiptMutation = useMutation({
    mutationFn: (receiptId: string) => deleteReceipt(receiptId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ceremony-report", ceremony.id] });
      queryClient.invalidateQueries({ queryKey: ["ceremonies"] });
    },
  });
  const seatsQuery = useQuery({
    queryKey: ["ceremony-seats", ceremony.id],
    queryFn: () => getCeremonySeats(ceremony.id),
    enabled: ceremony.totalSeats != null,
  });

  const registrations = reportQuery.data?.registrations ?? [];
  const seats = seatsQuery.data ?? [];
  const donations = reportQuery.data?.donations ?? [];
  const donationTotal = reportQuery.data?.donationTotal ?? 0;
  const expenses = reportQuery.data?.expenses ?? [];
  const expenseTotal = reportQuery.data?.expenseTotal ?? 0;

  // 捐獻紅單：勾選捐款後輸出（A4 橫式一頁 5 張）
  const donationKey = (d: (typeof donations)[number]) => `${d.payerName}-${d.amount}-${d.createdAt}`;
  const [slipKeys, setSlipKeys] = useState<string[]>([]);
  const [slipTitle, setSlipTitle] = useState(ceremony.kind === CeremonyKind.PILGRIMAGE ? "進香捐獻" : "捐獻");
  const slipDonations = donations.filter((d) => slipKeys.includes(donationKey(d)));
  const buildSlipStrips = () => slipDonations.map((d) => layoutDonationSlip({ payerName: d.payerName, amount: d.amount }, slipTitle));

  const handleExportDonations = () => {
    exportRowsToExcel(
      `活動捐獻_${ceremony.name}.xlsx`,
      "活動捐獻",
      ["捐款人", "金額", "備註", "時間"],
      donations.map((d) => [d.payerName || "（未留姓名）", d.amount, d.note ?? "", dayjs(d.createdAt).format("YYYY-MM-DD HH:mm")]),
    );
  };

  const handleExportExpenses = () => {
    exportRowsToExcel(
      `活動支出_${ceremony.name}.xlsx`,
      "活動支出",
      ["分類", "金額", "說明", "日期"],
      expenses.map((e) => [e.category, e.amount, e.description ?? "", e.occurredAt]),
    );
  };

  const printReport = (build: (report: NonNullable<typeof reportQuery.data>) => string) => {
    if (!reportQuery.data) return;
    if (!openHtmlPrintWindow(build(reportQuery.data))) message.error("瀏覽器封鎖了新視窗，請允許彈出視窗以列印");
  };

  const handleExportPilgrimageWorkbook = () => {
    if (!reportQuery.data) return;
    exportSheetsToExcel(`進香總表_${ceremony.name}.xlsx`, buildPilgrimageWorkbook(reportQuery.data));
  };

  const handleExportRoster = () => {
    exportRowsToExcel(
      `名單_${ceremony.name}.xlsx`,
      "報名名單",
      ["參加者", "金額", ceremony.kind === CeremonyKind.PILGRIMAGE ? "房間" : "座位", "報名時間"],
      registrations.map((r) => [
        r.participantName || "（未留姓名）",
        r.amount,
        registrationSeatText(r, ceremony.kind),
        dayjs(r.createdAt).format("YYYY-MM-DD HH:mm"),
      ]),
    );
  };

  const isPilgrimage = ceremony.kind === CeremonyKind.PILGRIMAGE;

  const handleExportSeatChart = () => {
    if (!ceremony.tableCount || !ceremony.seatsPerTable) return;
    const headers = ["桌次", ...Array.from({ length: ceremony.seatsPerTable }, (_, i) => `${i + 1}號`)];
    const rows: (string | number)[][] = Array.from({ length: ceremony.tableCount }, (_, t) => {
      const tableNumber = t + 1;
      const tableSeats = seats
        .filter((s) => s.tableNumber === tableNumber)
        .sort((a, b) => a.seatInTable - b.seatInTable);
      return [`第${tableNumber}桌`, ...tableSeats.map((s) => s.participantName || "")];
    });
    exportRowsToExcel(`座位表_${ceremony.name}.xlsx`, "座位表", headers, rows);
  };

  // 座位格實際寬 106px（含 padding/border，見 index.css 的 .fit-row）、間距 10px；
  // +90 是 Modal 與 Card 的左右內距。antd 會把 Modal 限制在視窗寬度內，放不下時由 .fit-row 讓座位縮窄
  const seatsPerTable = ceremony.seatsPerTable ?? 0;
  const seatRowWidth = seatsPerTable > 0 ? seatsPerTable * 106 + (seatsPerTable - 1) * 10 : 0;
  const modalWidth = Math.max(seatRowWidth + 90, 800);

  return (
    <Modal title={`活動詳情：${ceremony.name}`} open onCancel={onClose} footer={null} width={modalWidth}>
      <Space direction="vertical" style={{ width: "100%" }} size="large">
        <Descriptions bordered size="small" column={2}>
          <Descriptions.Item label="日期">{ceremony.date}</Descriptions.Item>
          <Descriptions.Item label="收費方式">
            {ceremony.roomTypes?.length
              ? `依房型每人計價：${ceremony.roomTypes.map((r) => `${r.name}（每間 ${r.capacity} 人）每人 NT$${r.fee}`).join("、")}`
              : `${feeModeLabel[ceremony.feeMode]}${
                  ceremony.feeMode === CeremonyFeeMode.FIXED_AMOUNT ? ` NT$${ceremony.fixedAmount}` : ""
                }`}
          </Descriptions.Item>
          <Descriptions.Item label="報名期限" span={2}>
            {ceremony.registrationDeadline ? (
              <Space size={4}>
                <span>{ceremony.registrationDeadline}</span>
                <Tag color={dayjs(ceremony.registrationDeadline).isBefore(dayjs(), "day") ? "red" : "green"}>
                  {dayjs(ceremony.registrationDeadline).isBefore(dayjs(), "day") ? "已過期" : "報名中"}
                </Tag>
              </Space>
            ) : (
              <Space size={4}>
                <span>不限</span>
                {dayjs(ceremony.date).isBefore(dayjs(), "day") && <Tag color="red">已過期</Tag>}
              </Space>
            )}
          </Descriptions.Item>
          {ceremony.description && (
            <Descriptions.Item label="說明" span={2}>
              {ceremony.description}
            </Descriptions.Item>
          )}
          {SHOW_PILGRIMAGE_BUS && isPilgrimage && ceremony.busCapacity != null && (
            <Descriptions.Item label="遊覽車" span={2}>
              已報名 {ceremony.registrationCount} / {ceremony.busCapacity} 人（{ceremony.busCount} 台 × {PILGRIMAGE_BUS_SEAT_COUNT} 座
              {ceremony.busLoads && ceremony.busLoads.length > 1
                ? `：${ceremony.busLoads.map((n, i) => `第${i + 1}車 ${n}/${PILGRIMAGE_BUS_SEAT_COUNT}`).join("、")}`
                : ""}
              ）
            </Descriptions.Item>
          )}
          {isPilgrimage && !!ceremony.roomTypes?.length && (
            <Descriptions.Item label="房間" span={2}>
              {ceremony.roomTypes
                .map((r) => `${r.name} 已訂 ${r.roomsBooked}/${r.roomCount ?? "不限"} 間`)
                .join("、")}
            </Descriptions.Item>
          )}
          {ceremony.totalSeats != null && (
            <Descriptions.Item label="座位" span={2}>
              {ceremony.seatsAssigned} / {ceremony.totalSeats}（{ceremony.tableCount} 桌 × {ceremony.seatsPerTable} 人）
            </Descriptions.Item>
          )}
        </Descriptions>

        <Space size="large" wrap>
          <Statistic title="累計報名" value={ceremony.registrationCount} suffix="筆" />
          <Statistic title="累計收款（報名費）" value={ceremony.totalAmount} prefix="NT$" />
          <Statistic title="活動本身的捐款" value={donationTotal} prefix="NT$" valueStyle={{ color: "#a8071a" }} />
          <Statistic title="列入活動計算的支出" value={expenseTotal} prefix="NT$" valueStyle={{ color: "#1a5c26" }} />
        </Space>

        <Space wrap>
          {isPilgrimage && (
            <Button type="primary" onClick={handleExportPilgrimageWorkbook} disabled={!reportQuery.data}>
              匯出進香總表 Excel（房型名單、車次名單、收入支出總表、收禮資訊）
            </Button>
          )}
          {isPilgrimage ? (
            <>
              {SHOW_PILGRIMAGE_BUS && (
                <Button onClick={() => printReport(buildBusRosterHtml)} disabled={!reportQuery.data}>
                  列印車次名單
                </Button>
              )}
              <Button onClick={() => printReport(buildRoomRosterHtml)} disabled={!reportQuery.data}>
                列印房型名單
              </Button>
            </>
          ) : (
            <Button onClick={() => printReport(buildParticipantRosterHtml)} disabled={!reportQuery.data}>
              列印報名名單
            </Button>
          )}
          <Button onClick={() => printReport(buildSettlementHtml)} disabled={!reportQuery.data}>
            列印結算摘要
          </Button>
        </Space>

        {ceremony.totalSeats != null && (
          <Card
            size="small"
            title="座位表"
            loading={seatsQuery.isLoading}
            extra={
              <Button size="small" onClick={handleExportSeatChart}>
                匯出座位表 Excel
              </Button>
            }
          >
            <Space direction="vertical" style={{ width: "100%" }} size="middle">
              {Array.from(new Set(seats.map((s) => s.tableNumber))).map((tableNumber) => (
                <div key={tableNumber}>
                  <Typography.Text strong style={{ display: "block", marginBottom: 6 }}>
                    第 {tableNumber} 桌
                  </Typography.Text>
                  <div className="table-seat-row fit-row">
                    {seats
                      .filter((s) => s.tableNumber === tableNumber)
                      .map((seat) => (
                        <div
                          key={seat.seatIndex}
                          className={`slot-cell ${seat.status === "EMPTY" ? "empty" : "claimed"}`}
                          title={seat.participantName || (seat.status === "EMPTY" ? "空位" : "已入座")}
                        >
                          <div>
                            {seat.tableNumber}桌{seat.seatInTable}號
                          </div>
                          {seat.participantName && <div style={{ fontSize: 12 }}>{seat.participantName}</div>}
                        </div>
                      ))}
                  </div>
                </div>
              ))}
            </Space>
          </Card>
        )}

        <Card
          size="small"
          title="報名名單"
          extra={
            <Button size="small" onClick={handleExportRoster}>
              匯出名單 Excel
            </Button>
          }
        >
          <Table
            size="small"
            rowKey="id"
            loading={reportQuery.isLoading}
            dataSource={registrations}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            columns={[
              { title: "參加者", dataIndex: "participantName", render: (v: string) => v || "（未留姓名）" },
              { title: "金額", dataIndex: "amount", render: (v: number) => `NT$ ${v.toLocaleString()}` },
              {
                title: ceremony.kind === CeremonyKind.JIGAI ? "場次號碼" : isPilgrimage ? "房間" : "座位",
                render: (_: unknown, r: CeremonyRegistrationDto) => registrationSeatText(r, ceremony.kind),
              },
              {
                title: "報名時間",
                dataIndex: "createdAt",
                render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm"),
              },
              {
                title: "操作",
                render: (_, record) =>
                  record.receiptId ? (
                    <Space wrap>
                      <Button size="small" onClick={() => openPrintWindow(`/print/receipt/${record.receiptId}`)}>
                        補印
                      </Button>
                      {isPilgrimage && canMoveBooking && (record.roomType || (SHOW_PILGRIMAGE_BUS && (ceremony.busCount ?? 0) > 1)) && (
                        <Button size="small" onClick={() => setMovingRegistration(record)}>
                          調整房型／車次
                        </Button>
                      )}
                      {canDeleteReceipt && (
                        <Popconfirm
                          title="確定要永久刪除這張收據嗎？"
                          description="此操作無法復原，會一併移除這筆報名紀錄並釋放座位，且會影響財務報表的歷史金額加總，僅建議用於清除明顯建錯/重複的報名。"
                          okText="永久刪除"
                          okButtonProps={{ danger: true, loading: deleteReceiptMutation.isPending }}
                          cancelText="取消"
                          onConfirm={() => deleteReceiptMutation.mutate(record.receiptId!)}
                        >
                          <Button danger size="small">
                            刪除收據
                          </Button>
                        </Popconfirm>
                      )}
                    </Space>
                  ) : (
                    <Typography.Text type="secondary">找不到收據</Typography.Text>
                  ),
              },
            ]}
          />
        </Card>
        {movingRegistration && (
          <MovePilgrimageModal
            ceremony={reportQuery.data?.ceremony ?? ceremony}
            registration={movingRegistration}
            roommates={
              movingRegistration.roomType
                ? registrations
                    .filter((r) => r.roomType === movingRegistration.roomType && r.roomNumber === movingRegistration.roomNumber)
                    .map((r) => r.participantName || "（未留姓名）")
                : [movingRegistration.participantName || "（未留姓名）"]
            }
            onClose={() => setMovingRegistration(null)}
          />
        )}

        <Card
          size="small"
          title="活動本身的捐款（獨立於報名費，不計入一般捐獻統計）"
          extra={
            donations.length > 0 && (
              <Button size="small" onClick={handleExportDonations}>
                匯出捐款明細 Excel
              </Button>
            )
          }
        >
          {donations.length > 0 && (
            <Space direction="vertical" size="small" style={{ width: "100%", marginBottom: 12 }}>
              <Space wrap>
                <span>紅單標題：</span>
                <Input
                  aria-label="紅單標題"
                  style={{ width: 160 }}
                  maxLength={8}
                  value={slipTitle}
                  onChange={(e) => setSlipTitle(e.target.value)}
                />
                <Button size="small" onClick={() => setSlipKeys(donations.map(donationKey))}>
                  全選
                </Button>
                <Button size="small" onClick={() => setSlipKeys([])} disabled={slipKeys.length === 0}>
                  取消全選
                </Button>
              </Space>
              <SlipExportButtons
                label="捐獻紅單"
                count={slipDonations.length}
                filename={`捐獻紅單_${ceremony.name}`}
                buildStrips={buildSlipStrips}
              />
            </Space>
          )}
          <Table
            size="small"
            rowKey={donationKey}
            rowSelection={{ selectedRowKeys: slipKeys, onChange: (keys) => setSlipKeys(keys as string[]) }}
            loading={reportQuery.isLoading}
            dataSource={donations}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            locale={{ emptyText: "此活動尚無指定捐款" }}
            columns={[
              { title: "捐款人", dataIndex: "payerName", render: (v: string) => v || "（未留姓名）" },
              { title: "金額", dataIndex: "amount", render: (v: number) => `NT$ ${v.toLocaleString()}` },
              { title: "備註", dataIndex: "note", render: (v: string | null) => v ?? "-" },
              {
                title: "時間",
                dataIndex: "createdAt",
                render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm"),
              },
            ]}
          />
        </Card>

        <Card
          size="small"
          title="列入活動計算的支出（仍計入財務報表總支出，此處僅為額外統計）"
          extra={
            expenses.length > 0 && (
              <Button size="small" onClick={handleExportExpenses}>
                匯出支出明細 Excel
              </Button>
            )
          }
        >
          <Table
            size="small"
            rowKey={(e) => `${e.category}-${e.amount}-${e.occurredAt}`}
            loading={reportQuery.isLoading}
            dataSource={expenses}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            locale={{ emptyText: "此活動尚無列入計算的支出" }}
            columns={[
              { title: "分類", dataIndex: "category" },
              { title: "金額", dataIndex: "amount", render: (v: number) => `NT$ ${v.toLocaleString()}` },
              { title: "說明", dataIndex: "description", render: (v: string | null) => v ?? "-" },
              { title: "日期", dataIndex: "occurredAt" },
            ]}
          />
        </Card>
      </Space>
    </Modal>
  );
}

function EditClaimModal({
  slot,
  wallName,
  wallIsTaisuiWall,
  wallTempleId,
  onClose,
}: {
  slot: LanternSlotDto;
  wallName?: string;
  wallIsTaisuiWall?: boolean;
  wallTempleId?: string;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const claim = slot.claim!;
  const payerMode = Form.useWatch("payerMode", form) ?? (claim.memberId ? "member" : "walkIn");
  // 金額已經開在收據上不能改，所以燈種只能換成價格相同的（目前這一種一定列在裡面）
  const typesQuery = useQuery({
    queryKey: ["lantern-types", wallTempleId],
    queryFn: () => getLanternTypes(wallTempleId!),
    enabled: !!wallTempleId,
  });
  const sameAmountTypes = (typesQuery.data ?? []).filter((t) => Math.round(t.price * 100) === Math.round(claim.amount * 100));
  const typeOptions = [
    ...(claim.lanternType && !sameAmountTypes.some((t) => t.name === claim.lanternType) ? [claim.lanternType] : []),
    ...sameAmountTypes.map((t) => t.name),
  ];

  const mutation = useMutation({
    mutationFn: (values: {
      memberId: string | null;
      walkInName: string | null;
      wishText: string | null;
      petitionText: string | null;
      lanternType: string | null;
    }) => updateClaim(claim.id, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wall-slots", slot.wallId] });
      message.success("已更新燈位資料");
      onClose();
    },
    onError: (err: any) => {
      message.error(err?.response?.data?.message ?? "更新失敗，請重試");
    },
  });

  return (
    <Modal title={`編輯燈位：${slot.code}`} open onCancel={onClose} footer={null} destroyOnClose>
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          payerMode: claim.memberId ? "member" : "walkIn",
          memberId: claim.memberId ?? undefined,
          walkInName: claim.memberId ? undefined : claim.memberName,
          wishText: claim.wishText ?? undefined,
          petitionText: claim.petitionText ?? undefined,
          lanternType: wallIsTaisuiWall ? TAISUI_LANTERN_TYPE : (claim.lanternType ?? undefined),
        }}
        onFinish={(values) =>
          mutation.mutate({
            memberId: values.payerMode === "member" ? values.memberId : null,
            walkInName: values.payerMode === "walkIn" ? values.walkInName : null,
            wishText: values.wishText || null,
            petitionText: values.petitionText || null,
            lanternType: values.lanternType ?? null,
          })
        }
      >
        <Form.Item label="類型" name="payerMode">
          <Radio.Group>
            <Radio.Button value="member">已建檔信徒</Radio.Button>
            <Radio.Button value="walkIn">臨櫃香客（免建檔）</Radio.Button>
          </Radio.Group>
        </Form.Item>
        {payerMode === "member" ? (
          <Form.Item label="信徒" name="memberId" rules={[{ required: true, message: "請選擇信徒" }]}>
            <MemberSelect />
          </Form.Item>
        ) : (
          <Form.Item label="姓名" name="walkInName" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
        )}
        <Form.Item
          label="點燈內容（燈種）"
          name="lanternType"
          rules={[{ required: true, message: "請選擇點燈內容" }]}
          extra={
            wallIsTaisuiWall
              ? "太歲燈牆固定點「太歲燈」，不開放更改"
              : `只能換成價格同為 NT$ ${claim.amount.toLocaleString()} 的燈種；價格不同請作廢收據後重新點燈`
          }
        >
          <Select
            disabled={wallIsTaisuiWall}
            loading={typesQuery.isLoading}
            options={typeOptions.map((v) => ({ value: v, label: v }))}
            placeholder="請選擇燈種"
          />
        </Form.Item>
        <Form.Item label="祈願內容" name="wishText">
          <Input.TextArea rows={2} placeholder="例如：闔家平安、事業順利" />
        </Form.Item>
        <Form.Item label="疏文" name="petitionText">
          <Input.TextArea rows={4} placeholder="正式祈福文書內容（選填）" />
        </Form.Item>
        <Alert
          type="info"
          style={{ marginBottom: 16 }}
          message={`此燈位金額 NT$ ${claim.amount.toLocaleString()}（金額已核發收據，如需更正請改用「作廢收據」重新開立）`}
        />
        <Button type="primary" htmlType="submit" block loading={mutation.isPending}>
          儲存變更
        </Button>
      </Form>
    </Modal>
  );
}

const DEFAULT_PICKER_ROWS = 5;
const DEFAULT_PICKER_COLUMNS = 10;

/**
 * 燈牆形狀畫布：預設 10x5 空格，可自行調整排數/每排格數；點擊或按住滑鼠左鍵拖曳來選取實際要建立燈位的格子
 * （由灰轉紅），因為實體燈牆形狀不一定是完整矩形，故改用逐格選取而非單純輸入排數 x 每排燈數。
 * 拖曳採矩形框選（從拖曳起點到目前游標位置之間的整個方形範圍），而非只選滑鼠實際劃過的路徑。
 */
function LanternSlotPicker({
  existingSlots,
  onSubmit,
  submitting,
  errorMessage,
}: {
  /** 這面燈牆已建立的燈位：畫在畫布上對應位置（不可再選），讓人看得出哪些格子已經有燈位 */
  existingSlots: LanternSlotDto[];
  onSubmit: (values: GenerateLanternSlotsRequest) => void;
  submitting: boolean;
  errorMessage?: string;
}) {
  const [prefix, setPrefix] = useState("A");
  const existingByKey = new Map(existingSlots.map((s) => [`${s.gridRow}-${s.gridColumn}`, s]));
  const existingMaxRow = Math.max(0, ...existingSlots.map((s) => s.gridRow));
  const existingMaxColumn = Math.max(0, ...existingSlots.map((s) => s.gridColumn));
  const [gridRows, setGridRows] = useState(Math.max(DEFAULT_PICKER_ROWS, existingMaxRow));
  const [gridColumns, setGridColumns] = useState(Math.max(DEFAULT_PICKER_COLUMNS, existingMaxColumn));
  const [horizontal, setHorizontal] = useState<"RTL" | "LTR">("RTL");
  const [vertical, setVertical] = useState<"TTB" | "BTT">("TTB");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // 編號以畫布邊緣起算（不以選取範圍起算），之後再補建同一面牆的其他排時編號才接得上
  const numberRow = (row: number) => (vertical === "TTB" ? row : gridRows - row + 1);
  const numberColumn = (col: number) => (horizontal === "LTR" ? col : gridColumns - col + 1);
  const draggingRef = useRef(false);
  const dragModeRef = useRef<"select" | "deselect">("select");
  const dragAnchorRef = useRef<{ row: number; col: number } | null>(null);
  const preDragSelectedRef = useRef<Set<string>>(new Set());

  const cellKey = (row: number, col: number) => `${row}-${col}`;

  // 既有燈位載入後，畫布至少要大到放得下它們
  useEffect(() => {
    setGridRows((r) => Math.max(r, existingMaxRow));
    setGridColumns((c) => Math.max(c, existingMaxColumn));
  }, [existingMaxRow, existingMaxColumn]);

  // 從拖曳起點到目前這格畫出矩形範圍，套用到拖曳開始前的選取狀態上（即時預覽，方形範圍內全部一起選取/取消選取）
  const applyRectFromAnchor = (row: number, col: number) => {
    const anchor = dragAnchorRef.current;
    if (!anchor) return;
    const rMin = Math.min(anchor.row, row);
    const rMax = Math.max(anchor.row, row);
    const cMin = Math.min(anchor.col, col);
    const cMax = Math.max(anchor.col, col);
    const next = new Set(preDragSelectedRef.current);
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        if (existingByKey.has(cellKey(r, c))) continue;
        if (dragModeRef.current === "select") next.add(cellKey(r, c));
        else next.delete(cellKey(r, c));
      }
    }
    setSelected(next);
  };

  const handleMouseDown = (row: number, col: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (existingByKey.has(cellKey(row, col))) return;
    dragModeRef.current = selected.has(cellKey(row, col)) ? "deselect" : "select";
    dragAnchorRef.current = { row, col };
    preDragSelectedRef.current = selected;
    draggingRef.current = true;
    applyRectFromAnchor(row, col);
  };

  const handleMouseEnter = (row: number, col: number) => () => {
    if (!draggingRef.current) return;
    applyRectFromAnchor(row, col);
  };

  useEffect(() => {
    const handleUp = () => {
      draggingRef.current = false;
      dragAnchorRef.current = null;
    };
    window.addEventListener("mouseup", handleUp);
    return () => window.removeEventListener("mouseup", handleUp);
  }, []);

  // 縮小畫布時，移除超出新範圍的選取，避免殘留看不到卻仍會送出的燈位
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set<string>();
      let changed = false;
      for (const k of prev) {
        const [r, c] = k.split("-").map(Number);
        if (r <= gridRows && c <= gridColumns) next.add(k);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [gridRows, gridColumns]);

  const rowsArray = Array.from({ length: gridRows }, (_, i) => i + 1);
  const colsArray = Array.from({ length: gridColumns }, (_, i) => i + 1);

  return (
    <Space direction="vertical" style={{ width: "100%" }} size="middle">
      <Space wrap>
        <Space>
          <Typography.Text>燈位前綴代碼</Typography.Text>
          <Input
            id="picker-prefix-input"
            style={{ width: 100 }}
            placeholder="例如：A"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
          />
        </Space>
        <Space>
          <Typography.Text>排數</Typography.Text>
          <InputNumber id="picker-rows-input" min={1} max={60} value={gridRows} onChange={(v) => setGridRows(v || 1)} />
        </Space>
        <Space>
          <Typography.Text>每排格數</Typography.Text>
          <InputNumber
            id="picker-columns-input"
            min={1}
            max={60}
            value={gridColumns}
            onChange={(v) => setGridColumns(v || 1)}
          />
        </Space>
        <Button onClick={() => setSelected(
              new Set(
                rowsArray.flatMap((r) => colsArray.map((c) => cellKey(r, c))).filter((k) => !existingByKey.has(k)),
              ),
            )
          }>
          全選
        </Button>
        <Button onClick={() => setSelected(new Set())}>清除選取</Button>
      </Space>
      <Space wrap>
        <Space>
          <Typography.Text>橫向編號</Typography.Text>
          <Radio.Group
            optionType="button"
            value={horizontal}
            onChange={(e) => setHorizontal(e.target.value)}
            options={[
              { label: "由右至左", value: "RTL" },
              { label: "由左至右", value: "LTR" },
            ]}
          />
        </Space>
        <Space>
          <Typography.Text>縱向編號</Typography.Text>
          <Radio.Group
            optionType="button"
            value={vertical}
            onChange={(e) => setVertical(e.target.value)}
            options={[
              { label: "上/前到下/後", value: "TTB" },
              { label: "下/後到上/前", value: "BTT" },
            ]}
          />
        </Space>
      </Space>
      <Typography.Text type="secondary">
        點擊格子切換選取（灰色→紅色表示已選取成功），也可以按住滑鼠左鍵拖曳，拖曳起點到目前位置之間的整個方形範圍會一起被選取；空格不夠可調整上方排數／每排格數，或按「清除選取」重新開始。
        綠色／粉紅色格子是這面燈牆已有的燈位（粉紅色已點亮），不能重複選取。紅色格子裡的數字是建立後的燈位號碼，01 號從{horizontal === "RTL" ? "最右邊" : "最左邊"}開始，第 1 排在
        {vertical === "TTB" ? "最上面／最前面" : "最下面／最後面"}
      </Typography.Text>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `auto repeat(${gridColumns}, minmax(24px, 40px))`,
          justifyContent: "start",
          gap: 4,
          alignItems: "center",
          userSelect: "none",
        }}
        onDragStart={(e) => e.preventDefault()}
        data-testid="lantern-slot-grid"
      >
        {rowsArray.flatMap((row) => [
          <Typography.Text key={`label-${row}`} type="secondary" style={{ fontSize: 12, paddingRight: 4 }}>
            第 {numberRow(row)} 排
          </Typography.Text>,
          ...colsArray.map((col) => {
            const isSelected = selected.has(cellKey(row, col));
            const existing = existingByKey.get(cellKey(row, col));
            return (
              <div
                key={cellKey(row, col)}
                title={existing ? `已有燈位 ${existing.code}${existing.claim ? `（${existing.claim.memberName}）` : ""}` : undefined}
                onMouseDown={handleMouseDown(row, col)}
                onMouseEnter={handleMouseEnter(row, col)}
                data-testid={`lantern-slot-cell-${row}-${col}`}
                data-selected={isSelected}
                style={{
                  width: "100%",
                  aspectRatio: "1 / 1",
                  borderRadius: 6,
                  cursor: existing ? "not-allowed" : "pointer",
                  background: existing
                    ? existing.claim
                      ? "#f3cfcb"
                      : "#d5efd8"
                    : isSelected
                      ? "#c0504d"
                      : "#d9d9d9",
                  color: existing ? (existing.claim ? "#7a1f16" : "#1a5c26") : "#fff",
                  fontSize: 11,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {existing ? existing.code.split("-").pop() : isSelected ? String(numberColumn(col)).padStart(2, "0") : null}
              </div>
            );
          }),
        ])}
      </div>
      <Alert type="info" message={`已選取 ${selected.size} 個燈位`} />
      <Button
        type="primary"
        block
        loading={submitting}
        disabled={!prefix.trim() || selected.size === 0}
        onClick={() =>
          onSubmit({
            prefix: prefix.trim(),
            positions: Array.from(selected).map((k) => {
              const [gridRow, gridColumn] = k.split("-").map(Number);
              return { row: numberRow(gridRow), column: numberColumn(gridColumn), gridRow, gridColumn };
            }),
          })
        }
      >
        建立燈位
      </Button>
      {errorMessage && (
        <Descriptions column={1}>
          <Descriptions.Item label="錯誤">{errorMessage}</Descriptions.Item>
        </Descriptions>
      )}
    </Space>
  );
}

function EditWallModal({ wall, onClose }: { wall: LanternWallDto; onClose: () => void }) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [name, setName] = useState(wall.name);
  const [isTaisuiWall, setIsTaisuiWall] = useState(wall.isTaisuiWall);

  const mutation = useMutation({
    mutationFn: () => updateWall(wall.id, { name, isTaisuiWall }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["walls"] });
      message.success("已更新燈牆");
      onClose();
    },
    onError: (err: any) => {
      message.error(err?.response?.data?.message ?? "更新失敗，請重試");
    },
  });

  return (
    <Modal
      title="編輯點燈內容"
      open
      onCancel={onClose}
      onOk={() => mutation.mutate()}
      okButtonProps={{ loading: mutation.isPending, disabled: !name.trim() }}
      destroyOnClose
    >
      <Typography.Paragraph type="secondary">
        修改後，之後補印該燈牆的單筆點燈收據會顯示新名稱；已開立的合併收據（與其他活動一起送出的收據）不受影響。
      </Typography.Paragraph>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：光明燈、平安燈" />
      <Checkbox
        checked={isTaisuiWall}
        onChange={(e) => setIsTaisuiWall(e.target.checked)}
        style={{ marginTop: 12 }}
      >
        太歲燈牆（點燈內容將固定鎖定為「太歲燈」，不開放選擇其他點燈內容）
      </Checkbox>
    </Modal>
  );
}

function LanternWallListCard({
  templeId,
  selectedWallId,
  onSelectWall,
  onWallDeleted,
}: {
  templeId: string;
  selectedWallId?: string;
  onSelectWall: (id: string) => void;
  onWallDeleted: (id: string) => void;
}) {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const [editingWall, setEditingWall] = useState<LanternWallDto | null>(null);
  const wallsQuery = useQuery({ queryKey: ["walls", templeId], queryFn: () => listWalls(templeId) });

  const [exportingWallId, setExportingWallId] = useState<string | null>(null);
  const handleExportSlots = async (wall: LanternWallDto) => {
    setExportingWallId(wall.id);
    try {
      const slots = await getWallSlots(wall.id);
      if (slots.length === 0) {
        message.warning("這面燈牆還沒有燈位");
        return;
      }
      await exportLanternWallExcel(wall, slots);
    } catch {
      message.error("匯出失敗，請重試");
    } finally {
      setExportingWallId(null);
    }
  };

  const deleteMutation = useMutation({
    mutationFn: ({ id, force }: { id: string; force: boolean }) => deleteWall(id, force),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["walls"] });
      queryClient.invalidateQueries({ queryKey: ["wall-slots"] });
      message.success("已刪除燈牆");
      onWallDeleted(variables.id);
    },
    onError: (err: any, variables) => {
      const claimedCount = err?.response?.data?.claimedCount;
      if (err?.response?.status === 409 && typeof claimedCount === "number" && !variables.force) {
        // 已有信眾點燈：再跟總幹事確認一次（多一道確認避免誤刪），確認後才強制刪除
        modal.confirm({
          title: "此燈牆已有信眾點燈",
          content: `已有 ${claimedCount} 盞燈被點亮並產生收據。再次確認後將一併刪除這面燈牆與所有燈位（收據金額仍會保留在財務紀錄中，但項目說明會顯示為空）。此操作無法復原，確定要刪除嗎？`,
          okText: "確定刪除",
          okButtonProps: { danger: true },
          cancelText: "取消",
          onOk: () => deleteMutation.mutate({ id: variables.id, force: true }),
        });
        return;
      }
      message.error(err?.response?.data?.message ?? "刪除失敗，請重試");
    },
  });

  return (
    <Card title="燈牆列表">
      <Table
        rowKey="id"
        loading={wallsQuery.isLoading}
        dataSource={wallsQuery.data ?? []}
        pagination={false}
        columns={[
          {
            title: "名稱",
            dataIndex: "name",
            render: (name: string, record: LanternWallDto) => (
              <Space size={4}>
                <Typography.Link onClick={() => onSelectWall(record.id)}>{name}</Typography.Link>
                {record.id === selectedWallId && <Tag color="blue">使用中</Tag>}
                {record.isTaisuiWall && <Tag color="purple">太歲燈牆</Tag>}
              </Space>
            ),
          },
          { title: "年度", dataIndex: "year" },
          {
            title: "點燈進度",
            render: (_: unknown, record: LanternWallDto) =>
              record.slotCount > 0 ? (
                <Tag color={record.claimedCount >= record.slotCount ? "red" : "green"}>
                  {record.claimedCount} / {record.slotCount}
                </Tag>
              ) : (
                <Typography.Text type="secondary">尚無燈位</Typography.Text>
              ),
          },
          {
            title: "累計收款",
            render: (_: unknown, record: LanternWallDto) => `NT$ ${record.totalAmount.toLocaleString()}`,
          },
          {
            title: "操作",
            render: (_: unknown, record: LanternWallDto) => (
              <Space wrap>
                <Button size="small" onClick={() => setEditingWall(record)}>
                  編輯
                </Button>
                <Button size="small" loading={exportingWallId === record.id} onClick={() => handleExportSlots(record)}>
                  匯出燈位 Excel
                </Button>
                <Popconfirm
                  title="確定要刪除此燈牆嗎？"
                  description="燈牆底下所有燈位也會一併刪除；若已有信眾點燈，會再跟你確認一次"
                  okText="刪除"
                  okButtonProps={{ danger: true }}
                  cancelText="取消"
                  onConfirm={() => deleteMutation.mutate({ id: record.id, force: false })}
                >
                  <Button danger size="small" loading={deleteMutation.isPending}>
                    刪除
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      {editingWall && <EditWallModal wall={editingWall} onClose={() => setEditingWall(null)} />}
    </Card>
  );
}

function CreateLanternWallSection({ templeId }: { templeId: string }) {
  const queryClient = useQueryClient();
  const [wallId, setWallId] = useState<string | undefined>();
  const [editingSlot, setEditingSlot] = useState<LanternSlotDto | null>(null);
  const [wallForm] = Form.useForm();
  const [pickerResetToken, setPickerResetToken] = useState(0);
  const slotCardRef = useRef<HTMLDivElement>(null);
  const [scrollToSlotCard, setScrollToSlotCard] = useState(0);

  // 等選定燈牆後的畫面更新完（畫布出現、頁面變長）再捲動，否則捲動當下頁面可能還不夠長而捲不到定位
  useEffect(() => {
    if (scrollToSlotCard) slotCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [scrollToSlotCard]);

  const wallsQuery = useQuery({ queryKey: ["walls", templeId], queryFn: () => listWalls(templeId) });
  const slotsQuery = useQuery({
    queryKey: ["wall-slots", wallId],
    queryFn: () => getWallSlots(wallId!),
    enabled: !!wallId,
  });

  const createWallMutation = useMutation({
    mutationFn: createWall,
    onSuccess: (newWall) => {
      queryClient.invalidateQueries({ queryKey: ["walls", templeId] });
      setWallId(newWall.id);
      wallForm.resetFields();
    },
  });

  const generateSlotsMutation = useMutation({
    mutationFn: (values: GenerateLanternSlotsRequest) =>
      generateSlots(wallId!, values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wall-slots", wallId] });
      setPickerResetToken((t) => t + 1);
    },
  });

  const wall = wallsQuery.data?.find((w) => w.id === wallId);

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Card title="新增燈牆">
        <Form
          form={wallForm}
          layout="vertical"
          initialValues={{ year: new Date().getFullYear() }}
          onFinish={(values) => createWallMutation.mutate({ ...values, templeId })}
        >
          <Form.Item label="燈牆名稱" name="name" rules={[{ required: true }]}>
            <Input placeholder="例如：大殿光明燈、太歲殿太歲燈" />
          </Form.Item>
          <Form.Item label="年度" name="year" rules={[{ required: true }]}>
            <InputNumber style={{ width: "100%" }} min={2000} />
          </Form.Item>
          <Form.Item name="isTaisuiWall" valuePropName="checked" initialValue={false}>
            <Checkbox>太歲燈牆（點燈內容將固定鎖定為「太歲燈」，不開放選擇其他點燈內容）</Checkbox>
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={createWallMutation.isPending}>
            建立燈牆
          </Button>
        </Form>
      </Card>

      <Card
        title="新增燈位"
        ref={slotCardRef}
        extra={
          wallId && (
            <Button
              onClick={() => {
                setWallId(undefined);
                generateSlotsMutation.reset();
              }}
            >
              取消
            </Button>
          )
        }
      >
        <Space direction="vertical" style={{ width: "100%" }}>
          <Space wrap>
            <Typography.Text strong>燈牆：</Typography.Text>
            <Select
              style={{ width: 240 }}
              value={wallId}
              onChange={setWallId}
              placeholder="請先建立或選擇燈牆"
              options={(wallsQuery.data ?? []).map((w) => ({ value: w.id, label: `${w.name}（${w.year}年）` }))}
            />
          </Space>

          {wallId && (
            <LanternSlotPicker
              key={pickerResetToken}
              existingSlots={slotsQuery.data ?? []}
              submitting={generateSlotsMutation.isPending}
              errorMessage={
                generateSlotsMutation.isError
                  ? ((generateSlotsMutation.error as any)?.response?.data?.message ?? "新增燈位失敗，請重試")
                  : undefined
              }
              onSubmit={(values) => generateSlotsMutation.mutate(values)}
            />
          )}
        </Space>
      </Card>

      {wallId && (
        <Card title={`燈位圖：${wall?.name ?? ""}`} loading={slotsQuery.isLoading}>
          {(slotsQuery.data ?? []).some((s) => s.claim) && (
            <Typography.Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
              點擊已點亮的燈位可修改姓名／祈願內容
            </Typography.Text>
          )}
          <Space direction="vertical" style={{ width: "100%" }} size="middle">
            {Array.from(new Set((slotsQuery.data ?? []).map((s) => s.gridRow)))
              .sort((a, b) => a - b)
              .map((gridRow) => (
                <div key={gridRow}>
                  <Typography.Text strong style={{ display: "block", marginBottom: 6 }}>
                    第{" "}
                    {Array.from(
                      new Set((slotsQuery.data ?? []).filter((s) => s.gridRow === gridRow).map((s) => s.row)),
                    ).join("、")}{" "}
                    排
                  </Typography.Text>
                  <div className="table-seat-row lantern-row">
                    {(slotsQuery.data ?? [])
                      .filter((s) => s.gridRow === gridRow)
                      .sort((a, b) => a.gridColumn - b.gridColumn)
                      .map((slot) => (
                        <div
                          key={slot.id}
                          className={`slot-cell ${slot.status === LanternSlotStatus.CLAIMED ? "claimed" : "empty"}`}
                          title={slot.claim ? `${slot.claim.memberName}（點擊可編輯）` : "空燈位"}
                          style={{ cursor: slot.claim ? "pointer" : "default" }}
                          onClick={() => slot.claim && setEditingSlot(slot)}
                        >
                          <div>{slot.code}</div>
                          {slot.claim && <div style={{ fontSize: 12 }}>{slot.claim.memberName}</div>}
                        </div>
                      ))}
                  </div>
                </div>
              ))}
          </Space>
          {(slotsQuery.data ?? []).length === 0 && (
            <Typography.Text type="secondary">此燈牆尚無燈位，請於上方設定數量與排列</Typography.Text>
          )}
        </Card>
      )}
      {editingSlot && (
        <EditClaimModal
          slot={editingSlot}
          wallName={wall?.name}
          wallIsTaisuiWall={wall?.isTaisuiWall}
          wallTempleId={templeId}
          onClose={() => setEditingSlot(null)}
        />
      )}
      <LanternWallListCard
        templeId={templeId}
        selectedWallId={wallId}
        onSelectWall={(id) => {
          setWallId(id);
          setScrollToSlotCard((n) => n + 1);
        }}
        onWallDeleted={(deletedId) => {
          if (deletedId === wallId) setWallId(undefined);
        }}
      />
    </Space>
  );
}

export function CreateActivityPage() {
  const [activityType, setActivityType] = useState<ActivityType>("ceremony");
  const { activeTempleId } = useTemple();
  const templeId = activeTempleId === ALL_TEMPLES ? undefined : activeTempleId;

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        建立活動
      </Typography.Title>

      <Card>
        <Space direction="vertical">
          <Typography.Text strong>選擇要建立的活動類型：</Typography.Text>
          <Radio.Group
            options={activityTypeOptions}
            optionType="button"
            value={activityType}
            onChange={(e) => setActivityType(e.target.value)}
          />
        </Space>
      </Card>

      {!templeId ? (
        <Alert type="info" showIcon message="請先在上方選擇一間廟宇，才能建立該廟的活動" />
      ) : (
        <>
          {activityType === "ceremony" && (
            <>
              <CreateCeremonyForm templeId={templeId} />
              <CeremonyListCard templeId={templeId} />
            </>
          )}
          {activityType === "jigai" && (
            <>
              <CreateCeremonyForm templeId={templeId} kind={CeremonyKind.JIGAI} />
              <CeremonyListCard templeId={templeId} />
            </>
          )}
          {activityType === "pilgrimage" && (
            <>
              <CreateCeremonyForm templeId={templeId} kind={CeremonyKind.PILGRIMAGE} />
              <CeremonyListCard templeId={templeId} />
            </>
          )}
          {activityType === "lanternWall" && <CreateLanternWallSection templeId={templeId} />}
        </>
      )}
    </Space>
  );
}
