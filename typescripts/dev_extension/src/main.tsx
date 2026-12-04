import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { SessionProvider } from "./lib/session";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ChakraProvider value={defaultSystem}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </ChakraProvider>
  </StrictMode>,
);
