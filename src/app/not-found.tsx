import Link from "next/link";
import { Button, Result } from "antd";

export default function NotFound() {
  return (
    <Result
      status="404"
      title="ไม่พบหน้าที่ต้องการ"
      subTitle="หน้าเว็บที่คุณเรียกอาจถูกย้ายหรือไม่มีอยู่ในระบบ"
      extra={
        <Link href="/dashboard">
          <Button type="primary">กลับไปแดชบอร์ด</Button>
        </Link>
      }
    />
  );
}
