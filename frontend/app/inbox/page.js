import MailCompassApp from "../components/MailCompassApp";

export const metadata = {
  title: "Inbox — MailCompass",
};

export default function InboxPage() {
  return <MailCompassApp initialTab="inbox" />;
}
