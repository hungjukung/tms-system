import { CSSProperties, useMemo, useState } from "react";
import { App, Button, Select, Spin } from "antd";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { searchMembers } from "../api/households";

interface Props {
  id?: string;
  value?: string;
  onChange?: (memberId: string) => void;
  /** 選定/清空信徒時一併回傳姓名，供不需要另外查詢的畫面顯示用（例如尚未送出的暫存項目預覽） */
  onSelectMember?: (member: { id: string; name: string } | undefined) => void;
  style?: CSSProperties;
  /** 一開始就選定的信徒（例如剛建檔後從信徒頁帶入），讓欄位直接顯示姓名而不是 id */
  preset?: { id: string; name: string; phone?: string | null };
  /** 查無資料時提供「新增信徒」的捷徑（會先詢問，同意才跳轉到信徒頁，建檔後可回到目前畫面） */
  offerCreate?: boolean;
}

export function MemberSelect({ id, value, onChange, onSelectMember, style, preset, offerCreate = true }: Props) {
  const { modal } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [keyword, setKeyword] = useState("");
  // 選定後 antd 會清掉搜尋字，搜尋結果跟著消失；記住已選的那一位，否則欄位會只剩一串 id
  const [chosen, setChosen] = useState<{ value: string; label: string; name: string } | undefined>(
    preset ? { value: preset.id, label: `${preset.name}（${preset.phone ?? "無電話"}）`, name: preset.name } : undefined,
  );
  const askCreate = () => {
    const name = keyword.trim();
    modal.confirm({
      title: "查無此信徒",
      content: `找不到「${name}」。是否前往新增信徒畫面？（目前在本頁填寫的內容不會保留）`,
      okText: "前往新增信徒",
      cancelText: "取消",
      onOk: () => navigate("/households", { state: { createMember: { name, returnTo: location.pathname } } }),
    });
  };
  const query = useQuery({
    queryKey: ["member-select", keyword],
    queryFn: () => searchMembers(keyword, 1, 20),
    enabled: keyword.length > 0,
  });

  const options = useMemo(
    () =>
      (query.data?.items ?? []).map((m) => ({
        value: m.id,
        label: `${m.name}（${m.phone ?? "無電話"}）`,
        name: m.name,
      })),
    [query.data],
  );
  const shownOptions =
    value && chosen?.value === value && !options.some((o) => o.value === value) ? [chosen, ...options] : options;

  return (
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
        setChosen(val && picked ? { value: val, label: (picked as { label: string }).label, name: (picked as { name: string }).name } : undefined);
        if (!onSelectMember) return;
        const opt = Array.isArray(option) ? option[0] : option;
        onSelectMember(val && opt ? { id: val, name: (opt as { name: string }).name } : undefined);
      }}
      notFoundContent={
        query.isFetching ? (
          <Spin size="small" />
        ) : offerCreate && keyword.trim() ? (
          <div style={{ textAlign: "center" }}>
            <div>查無資料</div>
            <Button type="link" onClick={askCreate}>
              新增信徒「{keyword.trim()}」
            </Button>
          </div>
        ) : (
          "查無資料"
        )
      }
      options={shownOptions}
    />
  );
}
