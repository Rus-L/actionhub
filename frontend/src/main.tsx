import { AppRegistry } from "react-native";
import { BrowserRouter } from "react-router-dom";

import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "material-symbols/outlined.css";

import { App } from "./app/App";
import "./styles.css";

function Root() {
  return (
    <BrowserRouter>
      <App />
    </BrowserRouter>
  );
}

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js");
}

AppRegistry.registerComponent("ActionHub", () => Root);
const root = document.getElementById("root");
if (!root) {
  throw new Error("Нет корневого элемента");
}
AppRegistry.runApplication("ActionHub", { rootTag: root });
