import MailCompassApp from "../components/MailCompassApp";

export const metadata = {
  title: "Dashboard — MailCompass",
};

export default function DashboardPage() {
  return <MailCompassApp initialTab="dashboard" />;
}
