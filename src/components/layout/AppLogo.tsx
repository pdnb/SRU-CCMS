import styles from "./AppLogo.module.css";

interface AppLogoProps {
  /** `onPrimary` inverts the mark, which would vanish on the blue title bar. */
  tone?: "default" | "onPrimary";
}

export function AppLogo({ tone = "default" }: AppLogoProps) {
  return (
    <div className={tone === "onPrimary" ? `${styles.logo} ${styles.onPrimary}` : styles.logo}>
      <span className={styles.mark} aria-hidden="true">
        CC
      </span>
      <span className={styles.text}>
        <strong>SRU-CCMS</strong>
        <small>ศูนย์คอมพิวเตอร์</small>
      </span>
    </div>
  );
}
