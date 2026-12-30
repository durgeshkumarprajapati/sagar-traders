import { Refresher } from "./shell";

const now = () => Date.now();
/** Keeps a live screen current. Knows when the page was made, so one reopened from the phone's memory is shown at once and then updated. */
export const AutoRefresh = () => <Refresher madeAt={now()} />;
