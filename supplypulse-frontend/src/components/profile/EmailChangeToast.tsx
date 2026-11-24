"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

/** Fires once after landing from an email-change confirmation link. */
export default function EmailChangeToast({ status }: { status?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current || !status) return;
    fired.current = true;

    if (status === "done") {
      toast.success("Email updated", {
        description: "Use your new address the next time you sign in.",
      });
    } else if (status === "pending") {
      toast.info("One more step", {
        description: "Now confirm the link we sent to your other email address.",
      });
    }

    router.replace(pathname, { scroll: false });
  }, [status, router, pathname]);

  return null;
}