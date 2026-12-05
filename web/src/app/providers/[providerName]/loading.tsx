export default function ProviderLoading() {
  return (
    <div style={{ background: "var(--bg)", minHeight: "100vh", paddingBottom: 40 }}>
      <div style={{ maxWidth: 1320, margin: "0 auto", padding: "28px 28px" }}>
        <div style={{ marginBottom: 24 }}>
          <span style={{ fontSize: 13, color: "var(--ink-3)" }}>Loading provider...</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
          <div style={{ width: 48, height: 48, borderRadius: "50%", background: "var(--bg-card)", border: "1px solid var(--border-strong)" }} />
          <div>
            <div style={{ height: 28, width: 200, background: "var(--bg-card-alt)", borderRadius: 4, marginBottom: 8 }} />
            <div style={{ height: 12, width: 150, background: "var(--bg-card-alt)", borderRadius: 4 }} />
          </div>
        </div>
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} style={{ background: "var(--bg-card)", border: "1px solid var(--ink-3)", borderRadius: 8, padding: 20, marginBottom: 16 }}>
            <div style={{ height: 16, width: 120, background: "var(--bg-card-alt)", borderRadius: 4, marginBottom: 12 }} />
            <div style={{ display: "flex", gap: 16 }}>
              <div style={{ height: 40, flex: 1, background: "var(--bg-card-alt)", borderRadius: 4 }} />
              <div style={{ height: 40, flex: 1, background: "var(--bg-card-alt)", borderRadius: 4 }} />
              <div style={{ height: 40, flex: 1, background: "var(--bg-card-alt)", borderRadius: 4 }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}