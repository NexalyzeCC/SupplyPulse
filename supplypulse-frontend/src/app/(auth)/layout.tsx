import SiteFooter from "@/components/layout/SiteFooter";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // <body> is a flex row; one column wrapper keeps the footer below the page.
  return (
    <div className="flex min-h-screen w-full flex-col">
      <div className="w-full flex-1">{children}</div>
      <SiteFooter />
    </div>
  );
}
