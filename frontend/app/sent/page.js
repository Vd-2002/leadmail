import MailCompassApp from "../components/MailCompassApp";

export const metadata = {
  title: "Sent Emails — MailCompass",
};

export default function SentPage() {
  return <MailCompassApp initialTab="sent" />;
}
