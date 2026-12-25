import { useState } from "react";
import { App, Button, Modal, Space, Typography } from "antd";
import { exportSlipsDocx, exportSlipsPdf, previewPages, STRIPS_PER_PAGE, Strip } from "../utils/slips";

interface Props {
  /** 目前勾選的項目排好的條子；按下按鈕時才呼叫，沒勾選就傳空陣列 */
  buildStrips: () => Strip[];
  count: number;
  /** 檔名（不含副檔名） */
  filename: string;
  /** 例如「捐獻紅單」 */
  label: string;
}

/** 勾選後輸出：預覽、Word、PDF（A4 橫式一頁 5 張） */
export function SlipExportButtons({ buildStrips, count, filename, label }: Props) {
  const { message } = App.useApp();
  const [pages, setPages] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const pageCount = Math.ceil(count / STRIPS_PER_PAGE);

  const run = async (action: () => void | Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      message.error(`輸出失敗：${err instanceof Error ? err.message : "請重試"}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Space wrap>
        <Typography.Text type="secondary">
          已勾選 {count} 張{count > 0 ? `（A4 橫式 ${pageCount} 頁，一頁 ${STRIPS_PER_PAGE} 張）` : "：請先在下方勾選要輸出的項目"}
        </Typography.Text>
        <Button size="small" disabled={count === 0} onClick={() => setPages(previewPages(buildStrips()))}>
          預覽{label}
        </Button>
        <Button
          size="small"
          loading={busy}
          disabled={count === 0}
          onClick={() => run(() => exportSlipsDocx(`${filename}.docx`, buildStrips()))}
        >
          輸出 Word
        </Button>
        <Button
          size="small"
          type="primary"
          loading={busy}
          disabled={count === 0}
          onClick={() => run(() => exportSlipsPdf(`${filename}.pdf`, buildStrips()))}
        >
          輸出 PDF
        </Button>
      </Space>
      <Modal title={`${label}預覽`} open={!!pages} onCancel={() => setPages(null)} footer={null} width={900}>
        <Space direction="vertical" style={{ width: "100%" }}>
          {pages?.map((src, i) => (
            <img key={i} src={src} alt={`${label}第 ${i + 1} 頁`} style={{ width: "100%", border: "1px solid #ddd" }} />
          ))}
        </Space>
      </Modal>
    </>
  );
}
