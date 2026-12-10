import "./globals.css";

export const metadata = {
  title: "LeadMail",
  description:
    "Upload a lead spreadsheet, research businesses online, and draft personalized outreach emails.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
