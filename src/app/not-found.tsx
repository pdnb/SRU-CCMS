import { Result } from "antd";
import { LinkButton } from "@/components/common/LinkButton";

export default function NotFound() {
  return (
    <Result
      status="404"
      title="ไม่พบหน้าที่ต้องการ"
      subTitle="หน้าเว็บที่คุณเรียกอาจถูกย้ายหรือไม่มีอยู่ในระบบ"
      extra={
        <LinkButton href="/dashboard" back type="primary">
          กลับไปแดชบอร์ด
        </LinkButton>
      }
    />
  );
}
