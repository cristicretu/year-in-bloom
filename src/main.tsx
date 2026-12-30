import { createRoot } from "react-dom/client";
import "@fontsource-variable/hanken-grotesk";
import "./ui/app.css";
import { App } from "./ui/App";

createRoot(document.getElementById("root")!).render(<App />);
