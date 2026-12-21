// The root the notices of ui/notify.ts are drawn in: made at the body on the first one.
import {createRoot} from "react-dom/client";
import {Notices} from "./Notices.tsx";

export const mountNotices = () => {
  const element = document.createElement("div");
  document.body.append(element);
  createRoot(element).render(<Notices />);
};
