import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-[22px] font-semibold">Page not found</h1>
      <p className="mt-2 text-[15px] text-fg-2">That lesson or page doesn&apos;t exist.</p>
      <LinkButton href="/" variant="primary" className="mt-6">Back to Today</LinkButton>
    </div>
  );
}
