// Where the shell is: one page at a time, by its address, so a reload, Back and a link land on the same page. "/" is
// the chat, and every other page is its own name: "/settings", "/tricks", "/directory", "/computer", or an app's id.
// Settings' section rides on the address too ("/settings/memory").
import { useEffect, useState } from "react";

export type Place = { readonly page: string; readonly section: string };

const placeOf = (pathname: string): Place => {
  const [page = "", section = ""] = pathname.split("/").filter(Boolean);

  return { page: page || "chat", section };
};

function pathOf({ page, section }: Place) {
  if (page === "chat") {
    return "/";
  }

  return section ? `/${page}/${section}` : `/${page}`;
}

const listeners = new Set<(place: Place) => void>();

/** Opens a page; `replace` keeps Back from returning to the one it leaves. */
export function go(page: string, section = "", replace = false) {
  const path = pathOf({ page, section });

  if (path !== globalThis.location.pathname) {
    globalThis.history[replace ? "replaceState" : "pushState"](null, "", path);
  }

  const place = { page, section };

  for (const listener of listeners) {
    listener(place);
  }
}

globalThis.addEventListener("popstate", () => {
  const place = placeOf(globalThis.location.pathname);

  for (const listener of listeners) {
    listener(place);
  }
});

export function usePlace() {
  const [place, setPlace] = useState(() =>
    placeOf(globalThis.location.pathname)
  );

  useEffect(() => {
    listeners.add(setPlace);

    return () => {
      listeners.delete(setPlace);
    };
  }, []);

  return place;
}
