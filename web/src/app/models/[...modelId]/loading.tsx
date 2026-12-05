export default function ModelLoading() {
  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", paddingBottom: 40 }}>
      <div style={{ maxWidth: 1320, margin: "0 auto", padding: "28px 28px" }}>
        <div style={{ marginBottom: 24 }}>
          <span style={{ fontSize: 13, color: "var(--ink-3)" }}>Loading model...</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
          <div style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--bg-card)", border: "1px solid var(--border-strong)" }} />
          <div>
            <div style={{ height: 28, width: 300, background: "var(--bg-card-alt)", borderRadius: 4, marginBottom: 8 }} />
            <div style={{ height: 12, width: 200, background: "var(--bg-card-alt)", borderRadius: 4 }} />
          </div>
        </div>
        <div style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: 24, marginBottom: 28 }}>
          <div style={{ height: 22, width: 150, background: "var(--bg-card-alt)", borderRadius: 4, marginBottom: 16 }} />
          <div style={{ display: "flex", gap: 32 }}>
            <div style={{ height: 50, width: 100, background: "var(--bg-card-alt)", borderRadius: 4 }} />
            <div style={{ height: 50, width: 100, background: "var(--bg-card-alt)", borderRadius: 4 }} />
            <div style={{ height: 50, width: 100, background: "var(--bg-card-alt)", borderRadius: 4 }} />
            <div style={{ height: 50, width: 100, background: "var(--bg-card-alt)", borderRadius: 4 }} />
          </div>
        </div>
      </div>
    </div>
  );
}