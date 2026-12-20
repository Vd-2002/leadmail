import MailCompassApp from "../components/MailCompassApp";

export const metadata = {
  title: "Follow-ups — MailCompass",
};

export default function FollowupsPage() {
  return <MailCompassApp initialTab="followups" />;
}
