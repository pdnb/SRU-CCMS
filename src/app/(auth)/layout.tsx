import { AppLogo } from "@/components/layout/AppLogo";
import { appConfig } from "@/config/app";
import styles from "./auth-layout.module.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.root}>
      <div className={styles.shell}>
        <aside className={styles.brand} aria-hidden="true">
          <AppLogo />
          <div className={styles.brandBody}>
            <h1 className={styles.brandTitle}>ระบบบริหารจัดการศูนย์คอมพิวเตอร์</h1>
            <p className={styles.brandText}>
              {appConfig.organizationTh}
              <br />
              Computer Center Management System
            </p>
          </div>
          <p className={styles.brandFooter}>
            เข้าระบบเพื่อจัดการงาน บุคลากร ทรัพย์สิน และบริการไอทีของหน่วยงาน
          </p>
        </aside>
        <section className={styles.panel} aria-label="เข้าสู่ระบบ">
          <div className={styles.formWrap}>{children}</div>
          <p className={styles.copyright}>
            SRU-CCMS v{appConfig.version} · {appConfig.organizationTh}
          </p>
        </section>
      </div>
    </main>
  );
}
