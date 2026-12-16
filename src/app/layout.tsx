import type { Metadata } from "next";
import type { ReactNode } from "react";
import ChatWidget from "@/components/chat/ChatWidget";
import EngineeringBackground from "@/components/ui/EngineeringBackground";
import "./globals.css";

export const metadata: Metadata = {
  title: "PulmoSight CDSS — Chest X-Ray & Explainable AI Decision Support",
  description:
    "Clinical Decision Support System for Chest Disease Assessment: Radiograph classification, Grad-CAM / LIME / SHAP explainability, LeMoF symptom correlation, and evidence-based test recommendations.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-ink font-display text-snow antialiased">
        <EngineeringBackground />
        {children}
        <ChatWidget />
      </body>
    </html>
  );
}
