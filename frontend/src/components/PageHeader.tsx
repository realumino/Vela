/**
 * The page's top-app-bar title and subtitle.
 *
 * WHY a context and not a URL-only derivation: the design titles a node
 * page with the node's label, which only the page that loaded the node
 * knows. A page calls usePageHeader with its own values and the shell
 * renders them; on unmount the URL-derived default returns.
 */
import { createContext, useContext, useEffect } from "react";

export interface PageHeaderValue {
  title: string;
  sub: string;
}

export const PageHeaderContext = createContext<
  (value: PageHeaderValue | null) => void
>(() => {});

export function usePageHeader(value: PageHeaderValue) {
  const setHeader = useContext(PageHeaderContext);

  useEffect(() => {
    setHeader(value);
    return () => setHeader(null);
  }, [setHeader, value.title, value.sub]);
}
