"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="th">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f5f5f5",
          color: "rgba(0, 0, 0, 0.88)",
          fontFamily: "'Anuphan','Segoe UI', sans-serif",
        }}
      >
        <main style={{ maxWidth: 520, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, marginBottom: 8 }}>เกิดข้อผิดพลาดร้ายแรง</h1>
          <p style={{ color: "rgba(0, 0, 0, 0.65)", marginBottom: 20 }}>
            ระบบไม่สามารถเริ่มต้นได้ กรุณาติดต่อผู้ดูแลระบบ
            {error.digest ? ` (รหัสอ้างอิง: ${error.digest})` : ""}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              padding: "8px 20px",
              borderRadius: 6,
              border: "none",
              background: "#0958d9",
              color: "#ffffff",
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            ลองใหม่
          </button>
        </main>
      </body>
    </html>
  );
}
