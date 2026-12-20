import MailCompassApp from "../components/MailCompassApp";

export const metadata = {
  title: "Settings — MailCompass",
};

export default function SettingsPage() {
  return <MailCompassApp initialTab="settings" />;
}
