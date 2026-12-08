import { useEffect } from "react";

import { ADMIN_TITLE } from "./mount";

/** The design titles each view "<name> · Vela"; the base title returns on unmount. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Vela`;
    return () => {
      document.title = ADMIN_TITLE;
    };
  }, [title]);
}
