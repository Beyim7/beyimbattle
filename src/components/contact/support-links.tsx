const email = "beyimsupport@gmail.com";

export function SupportEmail() {
  return <a href={`mailto:${email}`} className="hover:text-brand hover:underline">{email}</a>;
}

export function SupportWhatsApp() {
  return <a href="https://wa.me/923359390698" className="hover:text-brand hover:underline">03359390698</a>;
}

export function SupportLinks() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-arena-muted [overflow-wrap:anywhere]">
      <span>WhatsApp <SupportWhatsApp /></span>
      <span>Email <SupportEmail /></span>
    </div>
  );
}
