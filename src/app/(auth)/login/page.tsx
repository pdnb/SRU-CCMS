import type { Metadata } from "next";
import { redirectIfAuthenticated } from "@/lib/auth/page-guard";
import { safeCallbackUrl } from "@/modules/identity/auth-policy";
import { LoginForm } from "@/modules/identity/components/LoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ",
};

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function pick(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function noticeFor(error: string | undefined): string | undefined {
  switch (error) {
    case "AccessDenied":
      return "บัญชี Google นี้ไม่ได้รับอนุญาตให้เข้าใช้งานระบบ กรุณาติดต่อผู้ดูแลระบบ";
    case "OAuthAccountNotLinked":
      return "บัญชี Google นี้ผูกกับผู้ใช้อื่นอยู่แล้ว กรุณาติดต่อผู้ดูแลระบบ";
    case "OAuthSignin":
    case "OAuthCallback":
      return "ไม่สามารถเชื่อมต่อกับ Google ได้ กรุณาลองใหม่อีกครั้ง";
    case "Configuration":
      return "ระบบยืนยันตัวตนยังตั้งค่าไม่ครบ กรุณาติดต่อผู้ดูแลระบบ";
    case "CredentialsSignin":
      return "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชีถูกล็อกชั่วคราว";
    case undefined:
      return undefined;
    default:
      return "ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง";
  }
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  await redirectIfAuthenticated();

  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(pick(params.callbackUrl));
  const error = pick(params.error);
  const passwordChanged = pick(params.passwordChanged) === "1";
  const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

  const notice = passwordChanged ? "เปลี่ยนรหัสผ่านเรียบร้อยแล้ว กรุณาเข้าสู่ระบบใหม่" : noticeFor(error);

  return (
    <LoginForm
      callbackUrl={callbackUrl}
      googleEnabled={googleEnabled}
      notice={notice}
      noticeType={passwordChanged ? "success" : "error"}
    />
  );
}
