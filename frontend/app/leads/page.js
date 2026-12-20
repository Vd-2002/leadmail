import MailCompassApp from "../components/MailCompassApp";

export const metadata = {
  title: "Company Leads — MailCompass",
};

export default function LeadsPage() {
  return <MailCompassApp initialTab="leads" />;
}
