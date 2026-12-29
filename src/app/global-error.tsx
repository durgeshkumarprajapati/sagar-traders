"use client";
export default function GlobalError() {
  const dark = typeof document !== "undefined" && /(^|; )theme=dark/.test(document.cookie);
  return (
    <html lang="en" suppressHydrationWarning><body suppressHydrationWarning style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: dark ? "#0c100e" : "#0b3d2e", color: "#fff", font: "18px/1.5 system-ui,sans-serif" }}>
      <main style={{ maxWidth: "26rem", padding: 24 }}><title>Sagar Traders</title><h1>The app could not open</h1><p>Please wait a minute and try again. Orders and payments already made are safe.</p>
        <p lang="hi">ऐप नहीं खुल पाया। एक मिनट रुककर फिर कोशिश करें। पहले किए गए ऑर्डर और भुगतान सुरक्षित हैं।</p>
        <button type="button" onClick={() => location.reload()} style={{ font: "inherit", fontWeight: 700, color: "#fff", background: dark ? "#050706" : "#062a1f", border: "2px solid #fff", borderRadius: 6, padding: "10px 20px" }}>Try again / फिर कोशिश करें</button></main>
    </body></html>
  );
}
