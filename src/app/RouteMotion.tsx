import { createContext, useContext, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";

const PreviousPathContext = createContext<string | null>(null);

export function RouteMotion() {
  const { pathname } = useLocation();
  const [route, setRoute] = useState<{ path: string; previous: string | null }>({ path: pathname, previous: null });

  if (route.path !== pathname) {
    setRoute({ path: pathname, previous: route.path });
  }

  return <PreviousPathContext.Provider value={route.previous}><Outlet /></PreviousPathContext.Provider>;
}

export function usePreviousPath() {
  return useContext(PreviousPathContext);
}
