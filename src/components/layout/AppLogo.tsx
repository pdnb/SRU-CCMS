import styles from "./AppLogo.module.css";

export function AppLogo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className={styles.logo}>
      <span className={styles.mark} aria-hidden="true">
        CC
      </span>
      {collapsed ? null : (
        <span className={styles.text}>
          <strong>SRU-CCMS</strong>
          <small>ศูนย์คอมพิวเตอร์</small>
        </span>
      )}
    </div>
  );
}
