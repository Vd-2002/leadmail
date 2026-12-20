import MailCompassApp from "../../components/MailCompassApp";

export const metadata = {
  title: "Conversation — MailCompass",
};

export default function ConversationPage({ params }) {
  return (
    <MailCompassApp
      initialTab="inbox"
      initialConversationId={params?.id}
    />
  );
}
