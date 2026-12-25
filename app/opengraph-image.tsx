import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt =
  "Khetan Dental Care, Raha, Nagaon, Assam — Dr. Prachi Khetan, BDS";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#FAF7F2",
          color: "#23291F",
          fontFamily: "Georgia, serif",
          textAlign: "center",
          padding: 60,
        }}
      >
        <div
          style={{
            fontSize: 28,
            letterSpacing: 6,
            textTransform: "uppercase",
            color: "#7A5A1E",
            fontFamily: "Arial, sans-serif",
          }}
        >
          Raha New Chariali · Nagaon, Assam 782103
        </div>
        <div style={{ fontSize: 92, fontWeight: 700, marginTop: 24, lineHeight: 1.05 }}>
          Khetan Dental Care
        </div>
        <div style={{ fontSize: 36, marginTop: 22, color: "#3E4638" }}>
          Dr. Prachi Khetan, BDS · Open all days, 10 AM – 7 PM
        </div>
        <div
          style={{
            fontSize: 30,
            marginTop: 34,
            color: "#7A5A1E",
            fontFamily: "Arial, sans-serif",
            border: "2px solid #B08A3C",
            borderRadius: 999,
            padding: "12px 34px",
          }}
        >
          Call / WhatsApp +91 93876 01866
        </div>
      </div>
    ),
    { ...size }
  );
}
