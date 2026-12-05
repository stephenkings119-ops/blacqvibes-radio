import { useContext } from "react";
import RadioPlayerContext from "./radioPlayerContext";

export function useRadioPlayer() {
  const context = useContext(RadioPlayerContext);
  if (!context) {
    throw new Error("useRadioPlayer must be used within RadioPlayerProvider");
  }
  return context;
}
