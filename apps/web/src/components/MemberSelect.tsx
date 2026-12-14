import { CSSProperties, useMemo, useState } from "react";
import { App, Button, Form, Input, Modal, Radio, Select, Spin } from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Gender } from "@tms/shared";
import { createMember, searchMembers } from "../api/households";
import { PHONE_PATTERN } from "../utils/memberFields";

interface Props {
  id?: string;
  value?: string;
  onChange?: (memberId: string) => void;
  /** 選定/清空信徒時一併回傳姓名，供不需要另外查詢的畫面顯示用（例如尚未送出的暫存項目預覽） */
  onSelectMember?: (member: { id: string; name: string } | undefined) => void;
  style?: CSSProperties;
  /** 一開始就選定的信徒（例如剛建檔後從信徒頁帶入），讓欄位直接顯示姓名而不是 id */
  preset?: { id: string; name: string; mobilePhone?: string | null };
  /** 查無資料時提供「新增信徒」的捷徑：直接在原畫面彈出新增視窗，建檔後自動選定這位信徒，不會離開目前畫面 */
  offerCreate?: boolean;
}

export function MemberSelect({
  id,
  value,
  onChange,
  onSelectMember,
  style,
  preset,
  offerCreate = true,
}: Props) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm] = Form.useForm();
  const [keyword, setKeyword] = useState("");
  // 選定後 antd 會清掉搜尋字，搜尋結果跟著消失；記住已選的那一位，否則欄位會只剩一串 id
  const [chosen, setChosen] = useState<
    { value: string; label: string; name: string } | undefined
  >(
    preset
      ? {
          value: preset.id,
          label: `${preset.name}（${preset.mobilePhone ?? "無電話"}）`,
          name: preset.name,
        }
      : undefined,
  );
  const openCreate = () => {
    createForm.resetFields();
    createForm.setFieldsValue({ name: keyword.trim(), gender: Gender.UNKNOWN });
    setCreateOpen(true);
  };
  const createMutation = useMutation({
    mutationFn: createMember,
    onSuccess: (m) => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["households"] });
      setCreateOpen(false);
      message.success(`已建檔「${m.name}」`);
      // 建檔後直接選定這位信徒
      setChosen({
        value: m.id,
        label: `${m.name}（${m.mobilePhone ?? "無電話"}）`,
        name: m.name,
      });
      onChange?.(m.id);
      onSelectMember?.({ id: m.id, name: m.name });
    },
  });
  const query = useQuery({
    queryKey: ["member-select", keyword],
    queryFn: () => searchMembers(keyword, 1, 20),
    enabled: keyword.length > 0,
  });

  const options = useMemo(
    () =>
      (query.data?.items ?? []).map((m) => ({
        value: m.id,
        label: `${m.name}（${m.mobilePhone ?? "無電話"}）`,
        name: m.name,
      })),
    [query.data],
  );
  const shownOptions =
    value && chosen?.value === value && !options.some((o) => o.value === value)
      ? [chosen, ...options]
      : options;

  return (
    <>
      <Select
        id={id}
        showSearch
        style={style}
        value={value}
        placeholder="輸入姓名或電話搜尋信徒"
        filterOption={false}
        onSearch={setKeyword}
        onChange={(val, option) => {
          onChange?.(val);
          const picked = Array.isArray(option) ? option[0] : option;
          setChosen(
            val && picked
              ? {
                  value: val,
                  label: (picked as { label: string }).label,
                  name: (picked as { name: string }).name,
                }
              : undefined,
          );
          if (!onSelectMember) return;
          const opt = Array.isArray(option) ? option[0] : option;
          onSelectMember(
            val && opt
              ? { id: val, name: (opt as { name: string }).name }
              : undefined,
          );
        }}
        notFoundContent={
          query.isFetching ? (
            <Spin size="small" />
          ) : offerCreate && keyword.trim() ? (
            <div style={{ textAlign: "center" }}>
              <div>查無資料</div>
              <Button type="link" onClick={openCreate}>
                新增信徒「{keyword.trim()}」
              </Button>
            </div>
          ) : (
            "查無資料"
          )
        }
        options={shownOptions}
      />
      <Modal
        title="新增信徒"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => createForm.submit()}
        confirmLoading={createMutation.isPending}
        destroyOnClose
      >
        <Form
          form={createForm}
          layout="vertical"
          onFinish={(v) => createMutation.mutate(v)}
        >
          <Form.Item
            label="姓名"
            name="name"
            rules={[{ required: true, message: "請輸入姓名" }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            label="戶籍地址"
            name="householdAddress"
            rules={[{ required: true, message: "請輸入戶籍地址" }]}
            extra="跟現有戶籍地址完全相同會自動歸入該戶，否則會自動建立新戶籍"
          >
            <Input />
          </Form.Item>
          <Form.Item label="行動電話" name="mobilePhone" rules={[{ pattern: PHONE_PATTERN, message: "行動電話格式不正確" }]}>
            <Input />
          </Form.Item>
          <Form.Item label="性別" name="gender">
            <Radio.Group>
              <Radio.Button value={Gender.MALE}>男</Radio.Button>
              <Radio.Button value={Gender.FEMALE}>女</Radio.Button>
              <Radio.Button value={Gender.UNKNOWN}>未填</Radio.Button>
            </Radio.Group>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
