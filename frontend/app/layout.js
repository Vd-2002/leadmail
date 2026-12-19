import "./globals.css";

export const metadata = {
  title: "LeadMail – AI-Powered Personalized Email Outreach Platform",
  description:
    "Generate personalized sales emails with LeadMail. Research prospects, import CSV and Excel leads, create AI-powered outreach emails and send through Gmail from one workspace.",
  keywords: [
    "AI Email Generator",
    "Cold Email Generator",
    "AI Cold Email Writer",
    "Personalized Email Generator",
    "Sales Email Generator",
    "Email Outreach Tool",
    "AI Lead Research Tool",
    "Gmail Outreach Tool",
  ],
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className="font-sans antialiased bg-white text-[#0F172A]">{children}</body>
    </html>
  );
}
